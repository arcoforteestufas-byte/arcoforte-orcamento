"use server"

import { revalidatePath } from "next/cache"
import { createAdminClient, createClient, obterUsuario } from "@/utils/supabase/server"
import { getCamposFaltando } from "@/utils/proposta-requisitos"
import {
  CONFIG_PADRAO,
  calcularScore,
  hojeISO,
  type CrmAtividade,
  type CrmCampo,
  type CrmCliente,
  type CrmConfig,
  type CrmEtapa,
  type CrmFichaLead,
  type CrmFunil,
  type CrmItemLista,
  type CrmLead,
  type CrmQuadro,
  type CrmOrcamentoResumo,
  type CrmTarefa,
  type ComparacaoOrcamentos,
  type CrmHistoricoLead,
} from "@/lib/crm-types"
import { validarDataOpcional } from "@/app/(app)/crm/crm-utils"
import { totalLiquidoOrcamento } from "@/lib/orcamento-totais"
import { ehRetirada } from "@/lib/tipo-orcamento"
import { nomeEscolha, naoInformado, parteDaEstufa } from "@/lib/comparar-opcoes"
import { completarMedidas, ehListaDeEstufa, medidasDosItens, medidasDosParametros, parametrosDasMedidas, type MedidasEstufa } from "@/lib/medidas-estufa"
import { criarEntregaDoGanho } from "@/app/actions/entregas"

const MOTIVOS_PERDA_PADRAO: CrmItemLista[] = [
  { id: "fallback:Preço", nome: "Preço", ordem: 0, ativo: true },
  { id: "fallback:Prazo de entrega", nome: "Prazo de entrega", ordem: 1, ativo: true },
  { id: "fallback:Fechou com concorrente", nome: "Fechou com concorrente", ordem: 2, ativo: true },
  { id: "fallback:Desistiu do projeto", nome: "Desistiu do projeto", ordem: 3, ativo: true },
  { id: "fallback:Sem crédito / financiamento negado", nome: "Sem crédito / financiamento negado", ordem: 4, ativo: true },
  { id: "fallback:Sem retorno do cliente", nome: "Sem retorno do cliente", ordem: 5, ativo: true },
]

type Resultado<T = undefined> = { ok: true; dados?: T } | { ok: false; erro: string }
type Supa = Awaited<ReturnType<typeof createClient>>

async function sessao() {
  const supabase = await createClient()
  const user = await obterUsuario()
  return { supabase, user }
}

function ehAdmin(user: { user_metadata?: Record<string, unknown> } | null) {
  return user?.user_metadata?.cargo === "Administrador"
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null
  let s = String(v).trim().replace(/[R$\s]/g, "")
  // formato brasileiro "150.000,50": tira os pontos de milhar e troca a vírgula
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".")
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** Medidas da estufa a partir dos parâmetros salvos no orçamento */
function medidas(p: Record<string, unknown> | null | undefined) {
  if (!p) return { largura: null, comprimento: null }
  const nMod = num(p.n_modulos)
  const lMod = num(p.largura_modulo)
  const largura = nMod && lMod ? nMod * lMod : null
  let comprimento = num(p.comprimento_estufa)
  if (!comprimento) {
    const vao = num(p.vao)
    const nVaos = num(p.n_vaos)
    comprimento = vao && nVaos ? vao * nVaos : null
  }
  return { largura, comprimento }
}

async function registrar(supabase: Supa, leadId: string, tipo: string, descricao: string) {
  await supabase.from("crm_lead_atividades").insert({ lead_id: leadId, tipo, descricao })
}

/**
 * Propostas dos orçamentos, da mais nova para a mais antiga.
 * Alguns bancos têm "created_at" em vez de "criado_em" (até rodar o SQL propostas-envio):
 * tenta as duas formas para a ficha do lead sempre enxergar a proposta.
 */
async function lerPropostasDosOrcamentos(supabase: Supa, ids: string[]) {
  type P = { id: string; status: string; criado_em: string; enviada_em?: string | null; orcamento_id: string }
  if (!ids.length) return [] as P[]
  for (const cols of ["id, status, orcamento_id, criado_em, enviada_em", "id, status, orcamento_id, criado_em", "id, status, orcamento_id, created_at"]) {
    const { data, error } = await supabase.from("propostas").select(cols).in("orcamento_id", ids)
    if (error) continue
    return ((data || []) as unknown as Record<string, any>[])
      .map(p => ({ id: p.id, status: p.status, orcamento_id: p.orcamento_id, criado_em: p.criado_em || p.created_at || "", enviada_em: p.enviada_em ?? null }))
      .filter(p => p.orcamento_id)
      .sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em))) as P[]
  }
  return [] as P[]
}

function revalidar(leadId?: string) {
  revalidatePath("/crm")
  if (leadId) revalidatePath(`/crm/lead/${leadId}`)
}

async function lerCampos(supabase: Supa): Promise<CrmCampo[]> {
  const { data } = await supabase.from("crm_campos").select("*").order("ordem")
  return (data || []) as CrmCampo[]
}

/** Limpa os valores dos campos personalizados (só ids conhecidos, sem vazios) */
function limparCampos(campos: CrmCampo[], valores: unknown): Record<string, unknown> {
  const saida: Record<string, unknown> = {}
  if (!valores || typeof valores !== "object") return saida
  const v = valores as Record<string, unknown>
  for (const c of campos) {
    let x = v[c.id]
    if (typeof x === "string") x = x.trim()
    if (x === undefined || x === null || x === "") continue
    saida[c.id] = x
  }
  return saida
}

/**
 * Funis da função da pessoa: vendedor = funil de vendas (e o Follow-up dele); SDR = funil de SDR
 * (o que tem "SDR" no nome ou manda os leads para o de vendas). Quem o admin pôs na equipe de um funil
 * também trabalha nele. Os outros funis a pessoa só olha. null = sem restrição (admin e demais cargos).
 */
function funisDaFuncao(todos: CrmFunil[], user: { id: string; user_metadata?: Record<string, unknown> }): Set<string> | null {
  const cargo = String(user.user_metadata?.cargo || "")
  if (cargo !== "Vendedor" && cargo !== "SDR") return null
  const vendas = todos.filter(f => f.permite_ganho && !f.funil_pai_id)
  if (!vendas.length) return null // nenhum funil marcado como de vendas: não restringe
  const idsVendas = new Set(vendas.map(f => f.id))
  const deVendas = (f: CrmFunil) => idsVendas.has(f.id) || (!!f.funil_pai_id && idsVendas.has(f.funil_pai_id))
  const deSdr = (f: CrmFunil) => !f.permite_ganho && !f.funil_pai_id
    && (/\bsdr\b/i.test(f.nome) || (!!f.proximo_funil_id && idsVendas.has(f.proximo_funil_id)))
  const proprios = new Set<string>()
  for (const f of todos) {
    const membro = !!f.usuarios?.includes(user.id)
    if (membro || (cargo === "Vendedor" ? deVendas(f) : deSdr(f))) proprios.add(f.id)
  }
  // Follow-up acompanha o funil pai
  for (const f of todos) if (f.funil_pai_id && proprios.has(f.funil_pai_id)) proprios.add(f.id)
  return proprios
}

/**
 * Funil que abre quando a pessoa entra no CRM sem escolher um:
 * - SDR: o funil de SDR dele;
 * - quem está na equipe do funil de Marketing (e não é vendedor nem SDR): o Marketing;
 * - todos os outros (vendedor, administrador...): o funil de vendas.
 */
function funilInicial(funis: CrmFunil[], user: { id: string; user_metadata?: Record<string, unknown> }, proprios: Set<string> | null): CrmFunil | undefined {
  const cargo = String(user.user_metadata?.cargo || "")
  const principais = funis.filter(f => !f.funil_pai_id)
  const vendas = principais.filter(f => f.permite_ganho)
  const membro = (f: CrmFunil) => !!f.usuarios?.includes(user.id)
  if (cargo === "SDR") {
    const doSdr = principais.filter(f => !f.permite_ganho && proprios?.has(f.id))
    return doSdr.find(f => /\bsdr\b/i.test(f.nome)) || doSdr.find(f => !/marketing/i.test(f.nome)) || doSdr[0]
  }
  if (cargo !== "Vendedor") {
    const mkt = principais.find(f => /marketing/i.test(f.nome) && membro(f))
    if (mkt) return mkt
  }
  return vendas.find(f => membro(f) && (!proprios || proprios.has(f.id)))
    || vendas.find(f => !proprios || proprios.has(f.id))
    || vendas[0]
}

const MSG_SO_OLHAR = "Este funil não é da sua função: aqui você só pode olhar. Quem trabalha nele é que mexe no lead."

/** Bloqueia alterações de vendedor/SDR em leads de funis que não são da função deles (devolve a mensagem ou null) */
async function bloqueioFunil(
  supabase: Supa, user: { id: string; user_metadata?: Record<string, unknown> } | null,
  ref: { leadId?: string; funilId?: string; tarefaId?: string; atividadeId?: string },
): Promise<string | null> {
  const cargo = String(user?.user_metadata?.cargo || "")
  if (!user || (cargo !== "Vendedor" && cargo !== "SDR")) return null
  let funilId = ref.funilId
  if (!funilId) {
    let leadId = ref.leadId
    if (!leadId && ref.tarefaId) leadId = (await supabase.from("crm_lead_tarefas").select("lead_id").eq("id", ref.tarefaId).maybeSingle()).data?.lead_id
    if (!leadId && ref.atividadeId) leadId = (await supabase.from("crm_lead_atividades").select("lead_id").eq("id", ref.atividadeId).maybeSingle()).data?.lead_id
    if (!leadId) return null
    funilId = (await supabase.from("crm_leads").select("funil_id").eq("id", leadId).maybeSingle()).data?.funil_id
  }
  if (!funilId) return null
  const [funisR, acessosR] = await Promise.all([
    supabase.from("crm_funis").select("*"),
    supabase.from("crm_funil_usuarios").select("funil_id, usuario_id"),
  ])
  if (funisR.error || acessosR.error) return null
  const todos = (funisR.data || []).map(f => normalizarFunil(f, acessosR.data || []))
  for (const f of todos) if (f.funil_pai_id) f.usuarios = todos.find(p => p.id === f.funil_pai_id)?.usuarios || f.usuarios
  const proprios = funisDaFuncao(todos, user)
  return !proprios || proprios.has(funilId) ? null : MSG_SO_OLHAR
}

function normalizarFunil(f: Record<string, any>, acessos: { funil_id: string; usuario_id: string }[]): CrmFunil {
  return {
    ...f,
    cor: f.cor || "#d97021",
    descricao: f.descricao ?? null,
    proximo_funil_id: f.proximo_funil_id ?? null,
    membros_veem_todos: !!f.membros_veem_todos,
    membros_editam_todos: !!f.membros_editam_todos,
    distribuicao_automatica: !!f.distribuicao_automatica,
    // antes do SQL v7 a coluna não existe: mantém o comportamento antigo (permite)
    permite_ganho: f.permite_ganho === undefined ? true : !!f.permite_ganho,
    funil_pai_id: f.funil_pai_id ?? null,
    usuarios: acessos.filter(a => a.funil_id === f.id).map(a => a.usuario_id),
  } as CrmFunil
}

const MSG_SEM_TABELAS =
  "As tabelas do CRM ainda não estão atualizadas neste banco. Rode as migrações 20261113000000_crm.sql, 20261114000000_crm_v2.sql e 20261115000000_crm_v3.sql."

// =====================================================================
// LEITURA
// =====================================================================

export async function obterQuadro(funilId?: string, opcoes?: { semLeads?: boolean }): Promise<CrmQuadro> {
  const { supabase, user } = await sessao()
  const vazio: CrmQuadro = {
    funis: [], funilAtual: null, etapas: [], leads: [], usuarios: [], origens: [], motivos: [], campos: [],
    contagemFunis: {}, config: CONFIG_PADRAO, isAdmin: false, userId: "", restrito: false, liberadoVerTodos: false, ehLogistica: false,
  }
  if (!user) return { ...vazio, erro: "Não autenticado" }
  const isAdmin = ehAdmin(user)
  const ehLogistica = user.user_metadata?.cargo === "Logística"

  const [funisR, acessosR, configR, usuariosR, origensR, motivosR, camposR, contagemR, permR] = await Promise.all([
    supabase.from("crm_funis").select("*").eq("ativo", true).order("ordem"),
    supabase.from("crm_funil_usuarios").select("funil_id, usuario_id"),
    supabase.from("crm_config").select("*").eq("id", 1).maybeSingle(),
    supabase.from("usuarios").select("id, nome").order("nome"),
    supabase.from("crm_origens").select("*").order("ordem"),
    supabase.from("crm_motivos_perda").select("*").order("ordem"),
    supabase.from("crm_campos").select("*").order("ordem"),
    supabase.from("crm_leads").select("funil_id").eq("status", "aberto"),
    // liberação dada pelo admin (tabela do CRM v5; se ainda não existir, vem erro e vale "não liberado")
    supabase.from("crm_permissoes_usuario").select("ver_todos").eq("usuario_id", user.id).maybeSingle(),
  ])
  const liberadoVerTodos = !permR.error && !!permR.data?.ver_todos
  // vendedor sem liberação só enxerga os próprios leads
  const restrito = !isAdmin && user.user_metadata?.cargo === "Vendedor" && !liberadoVerTodos

  if (funisR.error || acessosR.error) {
    const msg = (funisR.error || acessosR.error)!.message
    return {
      ...vazio, userId: user.id, isAdmin, restrito, liberadoVerTodos, ehLogistica, cargo: String(user.user_metadata?.cargo || ""),
      erro: /crm_funis|crm_funil_usuarios|membros_veem_todos|column/.test(msg) ? MSG_SEM_TABELAS : msg,
    }
  }

  const acessos = acessosR.data || []
  // Só os funis em que o usuário trabalha (lista vazia = todos)
  const todos = (funisR.data || []).map(f => normalizarFunil(f, acessos))
  // funil filho (Follow-up) usa a equipe do funil pai
  for (const f of todos) {
    if (f.funil_pai_id) f.usuarios = todos.find(p => p.id === f.funil_pai_id)?.usuarios || f.usuarios
  }
  const funis = todos
    // logística abre leads ganhos de qualquer funil (só leitura), então enxerga todos os funis
    .filter(f => isAdmin || ehLogistica || !f.usuarios!.length || f.usuarios!.includes(user.id))
  // vendedor e SDR focam no funil da função deles; os outros funis eles só olham
  const proprios = funisDaFuncao(funis, user)
  const inicial = funilInicial(funis, user, proprios)
    || (proprios ? funis.find(f => proprios.has(f.id) && !f.funil_pai_id) : undefined)
  const funilAtual = funis.find(f => f.id === funilId) || inicial || funis[0] || null
  const somenteLeitura = !!proprios && !!funilAtual && !proprios.has(funilAtual.id)

  const contagemFunis: Record<string, number> = {}
  for (const l of contagemR.data || []) contagemFunis[l.funil_id] = (contagemFunis[l.funil_id] || 0) + 1

  let etapas: CrmEtapa[] = []
  let leads: CrmLead[] = []

  if (funilAtual) {
    const [etapasR, leadsR] = await Promise.all([
      supabase.from("crm_etapas").select("*").eq("funil_id", funilAtual.id).order("ordem"),
      opcoes?.semLeads
        ? Promise.resolve({ data: [] as Record<string, any>[], error: null })
        : supabase
          .from("crm_leads")
          .select("*, clientes(nome), orcamentos!orcamentos_lead_id_fkey(id, valor_total), crm_lead_tarefas(id, concluida, vence_em)")
          .eq("funil_id", funilAtual.id)
          .order("ordem"),
    ])
    etapas = (etapasR.data || []) as CrmEtapa[]

    const hoje = hojeISO()
    leads = (leadsR.data || []).map((l: Record<string, any>) => {
      const orcs = (l.orcamentos || []) as { valor_total: number }[]
      const tarefas = ((l.crm_lead_tarefas || []) as { concluida: boolean; vence_em: string | null }[])
        .filter(t => !t.concluida)
      const { clientes, orcamentos, crm_lead_tarefas, ...resto } = l
      return {
        ...resto,
        campos: resto.campos || {},
        score: Number(resto.score) || 0,
        cliente_nome: clientes?.nome ?? null,
        qtd_orcamentos: orcs.length,
        maior_orcamento: orcs.reduce((m, o) => Math.max(m, Number(o.valor_total) || 0), 0),
        tarefas_abertas: tarefas.length,
        tarefa_atrasada: tarefas.some(t => t.vence_em && t.vence_em < hoje),
      } as CrmLead
    })
    if (leadsR.error) console.error("obterQuadro leads", leadsR.error)
  }

  const motivosLista = (motivosR.data && motivosR.data.length > 0)
    ? motivosR.data
    : MOTIVOS_PERDA_PADRAO

  return {
    funis,
    funilAtual,
    etapas,
    leads,
    usuarios: usuariosR.data || [],
    origens: origensR.data || [],
    motivos: motivosLista,
    campos: ((camposR.data || []) as CrmCampo[]),
    contagemFunis,
    config: { ...CONFIG_PADRAO, ...(configR.data || {}) } as CrmConfig,
    isAdmin,
    userId: user.id,
    restrito,
    liberadoVerTodos,
    ehLogistica,
    cargo: String(user.user_metadata?.cargo || ""),
    funisDaFuncao: proprios ? [...proprios] : null,
    somenteLeitura,
  }
}

export async function obterFichaLead(id: string): Promise<Resultado<CrmFichaLead>> {
  const { supabase, user } = await sessao()
  if (!user) return { ok: false, erro: "Não autenticado" }

  // tudo o que depende só do id vai junto com o lead (uma ida ao banco em vez de duas)
  const [leadR, orcR, atvR, tarR, histR, etapasNomesR] = await Promise.all([
    supabase
      .from("crm_leads")
      .select("*, clientes(id, nome, tipo_documento, documento, telefone, email, cidade_uf, endereco, contato, contato_telefone, nome_fantasia)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("orcamentos")
      .select("*, clientes(telefone, documento, cidade_uf, endereco)")
      .eq("lead_id", id)
      .order("criado_em", { ascending: false }),
    supabase.from("crm_lead_atividades").select("*").eq("lead_id", id).order("criado_em", { ascending: false }),
    supabase.from("crm_lead_tarefas").select("*").eq("lead_id", id).order("concluida").order("vence_em", { nullsFirst: false }),
    supabase.from("crm_lead_historico").select("tipo, funil_id, de_id, para_id, usuario_id, criado_em").eq("lead_id", id).order("criado_em"),
    supabase.from("crm_etapas").select("id, nome, cor, funil_id"),
  ])
  const { data: lead, error } = leadR
  if (error) return { ok: false, erro: error.message }
  if (!lead) return { ok: false, erro: "Lead não encontrado ou sem permissão." }

  // Propostas geradas a partir dos orçamentos do lead (consulta separada: se falhar, o resto continua)
  const ids = (orcR.data || []).map(o => o.id)
  const [podeR, propostasLidas] = await Promise.all([
    supabase.rpc("crm_pode_editar_lead", { p_funil: lead.funil_id, p_vendedor: lead.vendedor_id }),
    lerPropostasDosOrcamentos(supabase, ids),
  ])

  // orçamentos sem medidas (pedido do Sensio, materiais): estima as medidas pelos produtos
  const semMedidas = (orcR.data || []).filter((o: Record<string, any>) => !medidasDosParametros(o.parametros_utilizados)).map(o => o.id)
  const itensPorOrc: Record<string, { descricao: string; quantidade: number }[]> = {}
  if (semMedidas.length) {
    const { data: its } = await supabase.from("orcamento_itens")
      .select("orcamento_id, quantidade, descricao_customizada, produtos ( descricao )").in("orcamento_id", semMedidas)
    for (const i of (its || []) as Record<string, any>[]) {
      const prod = Array.isArray(i.produtos) ? i.produtos[0] : i.produtos
      ;(itensPorOrc[i.orcamento_id] ||= []).push({ descricao: String(i.descricao_customizada || prod?.descricao || ""), quantidade: Number(i.quantidade) || 0 })
    }
  }

  const propostasPorOrc: Record<string, { id: string; status: string; criado_em: string; enviada_em?: string | null }> = {}
  for (const p of propostasLidas) if (!propostasPorOrc[p.orcamento_id]) propostasPorOrc[p.orcamento_id] = p

  // mais de uma opção: carrega o nome das escolhas para mostrar o que muda em cada cartão
  const defsEscolhas = (orcR.data || []).length > 1 ? await lerDefsParametros().catch(() => [] as DefParametro[]) : []
  // medidas já aparecem no cartão
  const MEDIDAS = new Set(["largura_modulo", "n_modulos", "n_vaos", "vao", "pe_direito", "comprimento_estufa", "largura_estufa", "vao_ultimo"])
  const escolhasDe = (p: Record<string, unknown> | null | undefined) => {
    if (!defsEscolhas.length) return undefined
    const out: Record<string, string> = {}
    for (const d of defsEscolhas) if (!MEDIDAS.has(d.nome_tecnico)) out[d.rotulo || d.nome_tecnico] = textoEscolha(p?.[d.nome_tecnico], d.tipo, d.opcoes)
    return out
  }
  const orcamentos: CrmOrcamentoResumo[] = (orcR.data || []).map((o: Record<string, any>) => ({
    id: o.id,
    numero_pedido: o.numero_pedido ?? null,
    status: o.status,
    valor_total: Number(o.valor_total) || 0,
    criado_em: o.criado_em,
    ...medidas(o.parametros_utilizados),
    pe_direito: num(o.parametros_utilizados?.pe_direito),
    escolhas: escolhasDe(o.parametros_utilizados),
    faltam_para_proposta: getCamposFaltando(o).map(c => c.label),
    proposta: propostasPorOrc[o.id] || null,
    frete: Number(o.frete) || 0,
    desconto: Number(o.desconto) || 0,
    desconto_frete: Number(o.desconto_frete) || 0,
    outras_despesas: Number(o.outras_despesas) || 0,
    tipo_frete: o.tipo_frete ?? null,
    forma_pagamento: o.forma_pagamento ?? null,
    condicoes_pagamento: o.condicoes_pagamento ?? null,
    endereco_entrega: o.endereco_entrega ?? null,
    prazo_texto: o.prazo_entrega ?? null,
    descricao_proposta: o.descricao_proposta ?? null,
    parametros: o.parametros_utilizados ?? null,
    data_validade: o.data_validade ?? null,
    cultura: o.cultura ?? null,
    croqui_url: o.parametros_utilizados?.croqui_url || null,
    medidas: medidasDosParametros(o.parametros_utilizados),
    medidas_a_conferir: o.parametros_utilizados?.medidas_origem === "sensio",
    medidas_sugeridas: itensPorOrc[o.id] && o.parametros_utilizados?.pedido_tipo !== "insumos" ? medidasDosItens(itensPorOrc[o.id]) : null,
    // orçamento rápido de estufa: medidas vêm do formulário; pedido do Sensio / materiais: medidas na negociação
    medidas_editaveis: o.parametros_utilizados?.pedido_tipo !== "insumos"
      && (o.parametros_utilizados?.tipo_orcamento === "insumos" || o.tipo === "insumos" || o.parametros_utilizados?.origem === "sensio"),
    // pedido do Sensio: o vendedor disse na importação; senão, pelas medidas ou pela lista (tem arco ou poste)
    eh_estufa: o.parametros_utilizados?.pedido_tipo === "estufa" ? true : o.parametros_utilizados?.pedido_tipo === "insumos" ? false
      : !!medidasDosParametros(o.parametros_utilizados) || (itensPorOrc[o.id] ? ehListaDeEstufa(itensPorOrc[o.id]) : true),
  }))

  const { clientes, ...resto } = lead as Record<string, any>
  return {
    ok: true,
    dados: {
      lead: { ...resto, campos: resto.campos || {}, score: Number(resto.score) || 0, cliente_nome: clientes?.nome ?? null } as CrmLead,
      cliente: (clientes as CrmCliente) || null,
      orcamentos,
      atividades: atvR.data || [],
      tarefas: tarR.data || [],
      podeEditar: podeR.data === true,
      historico: histR.error ? [] : (histR.data || []) as CrmHistoricoLead[],
      etapasNomes: (etapasNomesR.data || []) as { id: string; nome: string; cor: string; funil_id: string }[],
    },
  }
}

/** Clientes que o usuário pode ver, para ligar ao lead */
export async function listarClientesParaLead(): Promise<{ id: string; nome: string; cidade_uf: string | null; documento: string | null; telefone: string | null }[]> {
  const { supabase } = await sessao()
  const { data } = await supabase.from("clientes").select("id, nome, cidade_uf, documento, telefone").order("nome").limit(1000)
  return data || []
}

/** Orçamentos sem lead, para ligar a um lead existente */
export async function listarOrcamentosSemLead(clienteId?: string | null) {
  const { supabase } = await sessao()
  let q = supabase
    .from("orcamentos")
    .select("id, numero_pedido, status, valor_total, criado_em, clientes(nome)")
    .is("lead_id", null)
    .order("criado_em", { ascending: false })
    .limit(50)
  if (clienteId) q = q.eq("cliente_id", clienteId)
  const { data } = await q
  return (data || []).map((o: Record<string, any>) => ({
    id: o.id as string,
    numero_pedido: o.numero_pedido as string | null,
    status: o.status as string,
    valor_total: Number(o.valor_total) || 0,
    criado_em: o.criado_em as string,
    cliente_nome: (o.clientes?.nome as string) || "",
  }))
}

// =====================================================================
// LEADS
// =====================================================================

const CAMPOS_LEAD = [
  "titulo", "contato_nome", "telefone", "email", "cidade", "uf", "origem_id", "cultura",
  "area_m2", "valor_estimado", "vendedor_id", "cliente_id", "proxima_acao_em", "observacoes", "prazo_entrega",
] as const

function limparLead(dados: Record<string, unknown>) {
  const saida: Record<string, unknown> = {}
  for (const c of CAMPOS_LEAD) {
    if (!(c in dados)) continue
    let v = dados[c]
    if (typeof v === "string") v = v.trim()
    if (v === "") v = null
    if (c === "area_m2" || c === "valor_estimado") v = num(v) ?? (c === "valor_estimado" ? 0 : null)
    if (c === "uf" && typeof v === "string") v = v.toUpperCase().slice(0, 2)
    saida[c] = v
  }
  return saida
}

export async function criarLead(
  dados: Record<string, unknown> & { funil_id: string; etapa_id?: string; campos?: Record<string, unknown> }
): Promise<Resultado<{ id: string; lead: CrmLead }>> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { funilId: String(dados.funil_id || "") })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const campos = limparLead(dados)
  if (!campos.titulo) return { ok: false, erro: "Informe o nome do lead." }
  if (!campos.prazo_entrega) delete campos.prazo_entrega // vazio: não manda (funciona mesmo antes do SQL v7)

  let etapaId = dados.etapa_id
  if (!etapaId) {
    const { data: primeira } = await supabase
      .from("crm_etapas").select("id").eq("funil_id", dados.funil_id).eq("tipo", "aberta")
      .order("ordem").limit(1).maybeSingle()
    etapaId = primeira?.id
  }
  if (!etapaId) return { ok: false, erro: "Este funil não tem etapas. Configure em Configurações → CRM." }

  if (!campos.vendedor_id || !ehAdmin(user)) campos.vendedor_id = user.id

  // Evita lead repetido por clique duplo / envio duplo: mesmo nome, mesmo funil, criado há menos de 2 minutos
  const doisMinAtras = new Date(Date.now() - 2 * 60 * 1000).toISOString()
  const { data: repetido } = await supabase
    .from("crm_leads").select("id")
    .eq("funil_id", dados.funil_id).ilike("titulo", String(campos.titulo).replace(/[\\%_]/g, "\\$&")).gte("criado_em", doisMinAtras)
    .limit(1).maybeSingle()
  if (repetido) return { ok: false, erro: "Um lead com este nome acabou de ser criado neste funil. Confira no quadro antes de criar de novo." }

  const defs = await lerCampos(supabase)
  const valoresCampos = limparCampos(defs, dados.campos)

  const { data, error } = await supabase
    .from("crm_leads")
    .insert({
      ...campos, funil_id: dados.funil_id, etapa_id: etapaId, ordem: Date.now(),
      campos: valoresCampos, score: calcularScore(defs, valoresCampos),
    })
    .select("*, clientes(nome)")
    .single()
  if (error) return { ok: false, erro: error.message }

  await registrar(supabase, data.id, "sistema", "Lead criado")
  revalidar()

  const { clientes, ...resto } = data as Record<string, any>
  const novoLead: CrmLead = {
    ...(resto as CrmLead),
    campos: resto.campos || {},
    score: Number(resto.score) || 0,
    cliente_nome: clientes?.nome ?? null,
    qtd_orcamentos: 0,
    maior_orcamento: 0,
    tarefas_abertas: 0,
    tarefa_atrasada: false,
  }
  return { ok: true, dados: { id: data.id, lead: novoLead } }
}

export async function atualizarLead(id: string, dados: Record<string, unknown> & { campos?: Record<string, unknown> }): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const campos: Record<string, unknown> = limparLead(dados)
  if ("titulo" in campos && !campos.titulo) return { ok: false, erro: "Informe o nome do lead." }
  if ("vendedor_id" in campos && !ehAdmin(user)) delete campos.vendedor_id

  if ("campos" in dados) {
    const defs = await lerCampos(supabase)
    const valores = limparCampos(defs, dados.campos)
    campos.campos = valores
    campos.score = calcularScore(defs, valores)
  }

  // Prazo de entrega de venda fechada é contratual: só o admin altera, e fica no histórico
  let prazoAnterior: string | null | undefined
  if ("prazo_entrega" in campos) {
    const { data: atual } = await supabase.from("crm_leads").select("*").eq("id", id).maybeSingle()
    const antes = (atual?.prazo_entrega as string | null | undefined) ?? null
    if (antes === (campos.prazo_entrega ?? null)) {
      delete campos.prazo_entrega // não mudou
    } else if (atual?.status === "ganho") {
      if (!ehAdmin(user)) return { ok: false, erro: "O prazo de entrega de uma venda fechada é contratual: só o administrador pode alterar." }
      if (!campos.prazo_entrega) return { ok: false, erro: "Venda fechada precisa ter prazo de entrega." }
      // com o registro de alterações (SQL v9), a mudança passa pelo "Alterar prazo", que exige motivo
      const { error: semTabela } = await supabase.from("crm_prazo_alteracoes").select("id").limit(1)
      if (!semTabela) return { ok: false, erro: "Use o botão \"Alterar prazo\" no cartão Prazo do contrato: a mudança precisa de motivo registrado." }
      prazoAnterior = antes
    }
  }

  let { data, error } = await supabase
    .from("crm_leads")
    .update({ ...campos, atualizado_em: new Date().toISOString() })
    .eq("id", id)
    .select("id")
  // antes do SQL v7 a coluna prazo_entrega não existe: salva o resto
  if (error && /prazo_entrega/.test(error.message) && "prazo_entrega" in campos) {
    if (campos.prazo_entrega) return { ok: false, erro: "Para salvar o prazo de entrega, rode a migração 20261124000000_crm_v7_ganho_vendas.sql." }
    delete campos.prazo_entrega
    ;({ data, error } = await supabase.from("crm_leads").update({ ...campos, atualizado_em: new Date().toISOString() }).eq("id", id).select("id"))
  }
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para editar este lead." }

  if (prazoAnterior !== undefined && campos.prazo_entrega) {
    const br = (iso: string | null) => iso ? iso.split("-").reverse().join("/") : "—"
    await registrar(supabase, id, "sistema", `Prazo de entrega contratual alterado: ${br(prazoAnterior)} → ${br(String(campos.prazo_entrega))}`)
    // entrega ainda não programada que estava com o prazo antigo acompanha o novo
    if (prazoAnterior) {
      await supabase.from("ent_entregas").update({ chegada_prevista: campos.prazo_entrega })
        .eq("lead_id", id).eq("status", "a_programar").eq("chegada_prevista", prazoAnterior)
    }
  }

  revalidar(id)
  return { ok: true }
}

export async function excluirLead(id: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data, error } = await supabase.from("crm_leads").delete().eq("id", id).select("id")
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Só o administrador pode excluir leads." }
  revalidar()
  return { ok: true }
}

/** Move o cartão para uma etapa ABERTA (ganho/perdido têm funções próprias). */
export async function moverLead(id: string, etapaId: string, ordem: number): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }

  const [{ data: lead }, { data: etapa }] = await Promise.all([
    supabase.from("crm_leads").select("etapa_id, funil_id, status, crm_etapas(nome)").eq("id", id).maybeSingle(),
    supabase.from("crm_etapas").select("id, nome, tipo, funil_id").eq("id", etapaId).maybeSingle(),
  ])
  if (!lead || !etapa) return { ok: false, erro: "Lead ou etapa não encontrados." }
  // A tela pode estar desatualizada (ex.: o lead acabou de ser enviado para outro funil).
  // Sem esta trava o lead ficava com etapa de outro funil e sumia do quadro.
  if (etapa.funil_id !== lead.funil_id) {
    return { ok: false, erro: "Este lead já está em outro funil. A tela foi atualizada; tente de novo." }
  }
  if (etapa.tipo !== "aberta") return { ok: false, erro: "Use Ganho/Perdido para fechar o lead." }

  const mudouEtapa = lead.etapa_id !== etapaId
  const update: Record<string, unknown> = { etapa_id: etapaId, ordem, atualizado_em: new Date().toISOString() }
  if (mudouEtapa) update.etapa_desde = new Date().toISOString()
  if (lead.status !== "aberto") {
    Object.assign(update, {
      status: "aberto", ganho_em: null, perdido_em: null, motivo_perda_id: null,
      motivo_perda_obs: null, orcamento_ganho_id: null, valor_fechado: null,
    })
  }

  const { data, error } = await supabase.from("crm_leads").update(update).eq("id", id).select("id")
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para mover este lead." }

  if (mudouEtapa) {
    const de = (lead as Record<string, any>).crm_etapas?.nome || "?"
    await registrar(
      supabase, id, "etapa",
      lead.status !== "aberto" ? `Lead reaberto em "${etapa.nome}"` : `Etapa: ${de} → ${etapa.nome}`
    )
  }
  revalidar(id)
  return { ok: true }
}

/** Envia o lead para outro funil (ex.: Marketing → SDR → Vendedores). */
export async function enviarLeadParaFunil(id: string, funilId: string, vendedorId: string | null): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data, error } = await supabase.rpc("crm_enviar_lead", {
    p_lead: id, p_funil: funilId, p_vendedor: vendedorId || null,
  })
  if (error) {
    return { ok: false, erro: error.message.includes("crm_enviar_lead") ? MSG_SEM_TABELAS : error.message }
  }
  if (data) return { ok: false, erro: String(data) }
  revalidar(id)
  return { ok: true }
}

/**
 * Move o lead entre o funil de vendas e o Follow-up dele (ida e volta), mantendo o responsável.
 * Devolve o funil de destino.
 */
export async function alternarFollowup(id: string): Promise<Resultado<{ funilId: string }>> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data, error } = await supabase.rpc("crm_alternar_followup", { p_lead: id })
  if (error) {
    return {
      ok: false,
      erro: error.message.includes("crm_alternar_followup")
        ? "Falta rodar o SQL do Follow-up (20261127000000_crm_v9_followup.sql) no Supabase."
        : error.message,
    }
  }
  if (data) return { ok: false, erro: String(data) }
  const { data: l } = await supabase.from("crm_leads").select("funil_id").eq("id", id).maybeSingle()
  revalidar(id)
  return { ok: true, dados: { funilId: l?.funil_id || "" } }
}

/** Quem trabalha num funil com fila compartilhada pega o lead para si. */
export async function assumirLead(id: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data, error } = await supabase.rpc("crm_assumir_lead", { p_lead: id })
  if (error) {
    return { ok: false, erro: error.message.includes("crm_assumir_lead") ? MSG_SEM_TABELAS : error.message }
  }
  if (data) return { ok: false, erro: String(data) }
  revalidar(id)
  revalidatePath("/clientes")
  return { ok: true }
}

/**
 * Marca o lead como Ganho.
 * - Só no funil de vendas.
 * - Prazo de entrega obrigatório e não pode ser data passada (vai para o contrato; atraso gera multa).
 * - Pelo menos um orçamento fechado: o valor fechado é SEMPRE a soma dos orçamentos aprovados.
 * - A venda entra em Entregas como "a programar", com o prazo como data prevista.
 */
export async function marcarGanho(
  id: string,
  etapaId: string,
  orcamentoIds: string[],
  prazoEntrega: string
): Promise<Resultado<{ aviso?: string }>> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }

  const { data: etapa } = await supabase.from("crm_etapas").select("nome, tipo, funil_id").eq("id", etapaId).maybeSingle()
  if (etapa?.tipo !== "ganho") return { ok: false, erro: "Etapa inválida para ganho." }

  // Ganho só no funil de vendas
  const { data: lead } = await supabase.from("crm_leads").select("funil_id").eq("id", id).maybeSingle()
  if (!lead) return { ok: false, erro: "Lead não encontrado ou sem permissão." }
  if (etapa.funil_id !== lead.funil_id) return { ok: false, erro: "Essa etapa é de outro funil. Atualize a página." }
  const { data: funil } = await supabase.from("crm_funis").select("*").eq("id", lead.funil_id).maybeSingle()
  if (funil && funil.permite_ganho === false) {
    return { ok: false, erro: "Lead só pode ser marcado como Ganho no funil de vendas. Envie o lead para o funil de vendas primeiro." }
  }

  // Orçamento fechado obrigatório (o valor vem dele)
  const ids = Array.from(new Set((orcamentoIds || []).filter(Boolean)))
  if (!ids.length) return { ok: false, erro: "Marque qual orçamento o cliente fechou. O valor da venda vem do orçamento." }
  const { data: orcs, error: eSel } = await supabase.from("orcamentos").select("*").in("id", ids)
  if (eSel) return { ok: false, erro: eSel.message }
  if ((orcs?.length || 0) < ids.length) return { ok: false, erro: "Algum orçamento marcado não foi encontrado ou é de outro vendedor." }
  if (orcs!.some(o => o.lead_id && o.lead_id !== id)) return { ok: false, erro: "Algum orçamento marcado pertence a outro lead." }
  // valor da venda = total para o cliente (itens - descontos + frete + outras despesas)
  const valor = Math.round(orcs!.reduce((s, o) => s + totalLiquidoOrcamento(o), 0) * 100) / 100

  // Prazo de entrega: obrigatório e não pode ser passado (cliente retira na fábrica: opcional)
  const retira = orcs!.every(o => ehRetirada(o.tipo_frete))
  if (!prazoEntrega && !retira) return { ok: false, erro: "Prazo de entrega: escolha a data prometida ao cliente." }
  if (prazoEntrega && !/^\d{4}-\d{2}-\d{2}$/.test(prazoEntrega)) return { ok: false, erro: "Prazo de entrega: data inválida." }
  if (prazoEntrega && prazoEntrega < hojeISO()) return { ok: false, erro: "Prazo de entrega: a data já passou. Escolha uma data a partir de hoje." }

  // 1) fecha o lead (se algo travar aqui, nenhum orçamento é alterado)
  const agora = new Date().toISOString()
  const { data, error } = await supabase.from("crm_leads").update({
    etapa_id: etapaId, status: "ganho", ganho_em: agora, perdido_em: null, etapa_desde: agora,
    motivo_perda_id: null, motivo_perda_obs: null,
    orcamento_ganho_id: ids[0], valor_fechado: valor, atualizado_em: agora,
    prazo_entrega: prazoEntrega || null,
  }).eq("id", id).select("id")
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para alterar este lead." }

  // 2) orçamentos fechados viram "Aprovado"
  let aviso: string | undefined
  const { data: aprov, error: eOrc } = await supabase
    .from("orcamentos").update({ status: "Aprovado", lead_id: id }).in("id", ids).select("id")
  if (eOrc || (aprov?.length || 0) < ids.length) {
    aviso = "Venda registrada, mas algum orçamento não pôde ser marcado como Aprovado. Marque \"Cliente fechou\" no cartão do lead."
  }

  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
  const [a, m, d] = (prazoEntrega || "").split("-")
  await registrar(supabase, id, "ganho",
    `Lead GANHO — ${brl.format(valor)} (${ids.length} orçamento${ids.length > 1 ? "s" : ""} aprovado${ids.length > 1 ? "s" : ""}) · ${prazoEntrega ? `${retira ? "retirada combinada para" : "prazo de entrega contratual"} ${d}/${m}/${a}` : "cliente retira na fábrica"}`)

  // 3) a venda entra no fluxo de entregas
  try {
    // retirada sem data: a entrega fica disponível a partir de hoje
    const ent = await criarEntregaDoGanho(id, prazoEntrega || hojeISO())
    if (!ent.ok) aviso = `Venda registrada, mas a entrega não foi criada: ${ent.erro} Crie em Entregas → Vendas fechadas.`
  } catch {
    aviso = "Venda registrada, mas a entrega não foi criada. Crie em Entregas → Vendas fechadas."
  }

  revalidar(id)
  revalidatePath("/orcamentos")
  revalidatePath("/entregas")
  return { ok: true, dados: { aviso } }
}

/**
 * Lead já ganho: marca/desmarca um orçamento como fechado pelo cliente.
 * O valor fechado do lead é sempre a soma dos orçamentos aprovados (precisa sobrar pelo menos um).
 */
export async function definirOrcamentoFechado(leadId: string, orcamentoId: string, fechado: boolean): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }

  const { data: lead } = await supabase.from("crm_leads").select("id, status, orcamento_ganho_id").eq("id", leadId).maybeSingle()
  if (!lead) return { ok: false, erro: "Lead não encontrado." }
  if (lead.status !== "ganho") return { ok: false, erro: "Marque o lead como Ganho para escolher os orçamentos fechados." }

  if (!fechado) {
    const { data: outros } = await supabase.from("orcamentos").select("id")
      .eq("lead_id", leadId).eq("status", "Aprovado").neq("id", orcamentoId).limit(1)
    if (!outros?.length) return { ok: false, erro: "A venda precisa de pelo menos um orçamento fechado. Marque outro antes de desmarcar este." }
  }

  let novoStatus = "Aprovado"
  if (!fechado) {
    // volta para Enviado se já tem proposta, senão Rascunho
    const prop = await lerPropostasDosOrcamentos(supabase, [orcamentoId])
    novoStatus = prop?.length ? "Enviado" : "Rascunho"
  }
  const { data: orc, error: eOrc } = await supabase.from("orcamentos")
    .update({ status: novoStatus }).eq("id", orcamentoId).eq("lead_id", leadId).select("id, numero_pedido")
  if (eOrc) return { ok: false, erro: eOrc.message }
  if (!orc?.length) return { ok: false, erro: "Sem permissão para alterar esse orçamento." }

  const { data: aprovados } = await supabase.from("orcamentos").select("*").eq("lead_id", leadId).eq("status", "Aprovado")
  const soma = Math.round((aprovados || []).reduce((s, o) => s + totalLiquidoOrcamento(o), 0) * 100) / 100
  const ganhoId = (aprovados || []).some(o => o.id === lead.orcamento_ganho_id) ? lead.orcamento_ganho_id : (aprovados?.[0]?.id || null)

  const { data, error } = await supabase.from("crm_leads").update({
    orcamento_ganho_id: ganhoId, valor_fechado: soma, atualizado_em: new Date().toISOString(),
  }).eq("id", leadId).select("id")
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para alterar este lead." }

  const nome = orc[0].numero_pedido || "#" + orcamentoId.slice(0, 8).toUpperCase()
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
  await registrar(supabase, leadId, "sistema", `Orçamento ${nome} ${fechado ? "marcado como fechado" : "desmarcado"} — valor fechado: ${brl.format(soma)}`)
  revalidar(leadId)
  revalidatePath("/orcamentos")
  return { ok: true }
}

export async function marcarPerdido(
  id: string,
  etapaId: string,
  motivoId: string | null,
  obs: string | null,
  perderOrcamentos: boolean,
  foraDoPerfil = false
): Promise<Resultado<{ nutricao: string | null }>> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }

  const [{ data: etapa }, { data: cfg }] = await Promise.all([
    supabase.from("crm_etapas").select("tipo").eq("id", etapaId).maybeSingle(),
    supabase.from("crm_config").select("motivo_perda_obrigatorio").eq("id", 1).maybeSingle(),
  ])
  if (etapa?.tipo !== "perdido") return { ok: false, erro: "Etapa inválida para perda." }
  // lead fora do perfil (entrou por engano) não precisa de motivo de negociação
  if (!foraDoPerfil && (cfg?.motivo_perda_obrigatorio ?? true) && !motivoId) return { ok: false, erro: "Motivo da perda é obrigatório" }

  const ehFallback = motivoId?.startsWith("fallback:")
  const motivoUuid = ehFallback ? null : motivoId
  const nomeFallback = ehFallback ? motivoId!.replace(/^fallback:/, "") : ""
  const obsFinal = [foraDoPerfil ? "Fora do perfil (entrou por engano)" : "", nomeFallback, obs?.trim()].filter(Boolean).join(" — ") || null

  const agora = new Date().toISOString()
  const { data, error } = await supabase.from("crm_leads").update({
    etapa_id: etapaId, status: "perdido", perdido_em: agora, ganho_em: null, etapa_desde: agora,
    motivo_perda_id: motivoUuid, motivo_perda_obs: obsFinal,
    orcamento_ganho_id: null, valor_fechado: null, atualizado_em: agora,
  }).eq("id", id).select("id")
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para alterar este lead." }

  if (perderOrcamentos) {
    await supabase.from("orcamentos").update({ status: "Perdido" }).eq("lead_id", id).in("status", ["Rascunho", "Enviado"])
  }

  let nomeMotivo = nomeFallback
  if (motivoUuid) {
    const { data: m } = await supabase.from("crm_motivos_perda").select("nome").eq("id", motivoUuid).maybeSingle()
    nomeMotivo = m?.nome || ""
  }
  await registrar(supabase, id, "perdido",
    `Lead PERDIDO${foraDoPerfil ? " — FORA DO PERFIL (não vai para nutrição)" : ""}${nomeMotivo ? ` — ${nomeMotivo}` : ""}${obs?.trim() ? `: ${obs.trim()}` : ""}`)

  let nutricao: string | null = null
  if (foraDoPerfil) {
    // marca no lead para ninguém voltar a trabalhar nele
    const { data: l } = await supabase.from("crm_leads").select("campos").eq("id", id).maybeSingle()
    await supabase.from("crm_leads").update({ campos: { ...((l?.campos as Record<string, unknown>) || {}), fora_do_perfil: true } }).eq("id", id)
  } else {
    nutricao = await enviarParaNutricao(supabase, id)
  }
  revalidar(id)
  revalidatePath("/orcamentos")
  return { ok: true, dados: { nutricao } }
}

/**
 * Lead perdido que está no perfil da ArcoForte vai para o funil de Marketing (o funil com
 * "Marketing" no nome), na etapa de nutrição, com próxima ação em 30 dias. A perda fica
 * registrada no histórico. Se não houver funil de Marketing (ou o envio falhar), o lead
 * continua Perdido. Devolve o nome do funil para onde foi, ou null.
 */
async function enviarParaNutricao(supabase: Supa, leadId: string): Promise<string | null> {
  const { data: lead } = await supabase.from("crm_leads").select("funil_id").eq("id", leadId).maybeSingle()
  const { data: funis } = await supabase.from("crm_funis").select("id, nome, ativo, ordem").ilike("nome", "%marketing%").order("ordem")
  const destino = (funis || []).find(f => f.ativo !== false && f.id !== lead?.funil_id)
  if (!destino) return null

  let { data: msg, error } = await supabase.rpc("crm_enviar_lead", { p_lead: leadId, p_funil: destino.id, p_vendedor: null })
  if (!error && msg) {
    // o responsável atual não trabalha no Marketing: entrega para alguém da equipe do Marketing
    const { data: equipe } = await supabase.from("crm_funil_usuarios").select("usuario_id").eq("funil_id", destino.id).limit(1)
    if (equipe?.[0]) {
      ;({ data: msg, error } = await supabase.rpc("crm_enviar_lead", { p_lead: leadId, p_funil: destino.id, p_vendedor: equipe[0].usuario_id }))
    }
  }
  if (error || msg) return null

  const { data: etapas } = await supabase.from("crm_etapas").select("id, nome")
    .eq("funil_id", destino.id).eq("tipo", "aberta").ilike("nome", "%nutri%").order("ordem").limit(1)
  const etapa = etapas?.[0]
  const daqui30 = new Date(Date.now() + 30 * 86400000)
  const proxima = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(daqui30)
  await supabase.from("crm_leads").update({
    ...(etapa ? { etapa_id: etapa.id, etapa_desde: new Date().toISOString() } : {}),
    proxima_acao_em: proxima,
  }).eq("id", leadId)
  await registrar(supabase, leadId, "etapa",
    `Enviado ao funil "${destino.nome}"${etapa ? ` (${etapa.nome})` : ""} para nutrição. Próxima ação em 30 dias.`)
  return destino.nome
}

// =====================================================================
// HISTÓRICO, TAREFAS, ORÇAMENTOS E CLIENTE
// =====================================================================

export async function adicionarAtividade(leadId: string, tipo: string, descricao: string, direcao?: "entrada" | "saida" | null): Promise<Resultado<CrmAtividade>> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  if (!descricao.trim()) return { ok: false, erro: "Escreva a anotação." }
  const linha: Record<string, unknown> = { lead_id: leadId, tipo, descricao: descricao.trim() }
  if (direcao === "entrada") linha.direcao = "entrada"
  let { data, error } = await supabase.from("crm_lead_atividades").insert(linha).select("*").single()
  // antes do SQL do rastreamento a coluna direcao não existe: grava sem ela
  if (error && /direcao/.test(error.message)) {
    delete linha.direcao
    ;({ data, error } = await supabase.from("crm_lead_atividades").insert(linha).select("*").single())
  }
  if (error) return { ok: false, erro: error.message }
  await supabase.from("crm_leads").update({ atualizado_em: new Date().toISOString() }).eq("id", leadId)
  revalidar(leadId)
  return { ok: true, dados: data as CrmAtividade }
}

export async function excluirAtividade(id: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { atividadeId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  const { error } = await supabase.from("crm_lead_atividades").delete().eq("id", id)
  if (error) return { ok: false, erro: error.message }
  return { ok: true }
}

export async function criarTarefa(leadId: string, titulo: string, venceEm: string | null): Promise<Resultado<CrmTarefa>> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  if (!titulo.trim()) return { ok: false, erro: "Escreva a tarefa." }
  const erroData = validarDataOpcional(venceEm)
  if (erroData) return { ok: false, erro: erroData }
  const dataLimpa = venceEm?.trim() || null
  const { data, error } = await supabase
    .from("crm_lead_tarefas")
    .insert({ lead_id: leadId, titulo: titulo.trim(), vence_em: dataLimpa })
    .select("*")
    .single()
  if (error) return { ok: false, erro: error.message }
  revalidar(leadId)
  return { ok: true, dados: data as CrmTarefa }
}

export async function alternarTarefa(id: string, concluida: boolean): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { tarefaId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  const { data, error } = await supabase
    .from("crm_lead_tarefas")
    .update({ concluida, concluida_em: concluida ? new Date().toISOString() : null })
    .eq("id", id)
    .select("lead_id, titulo")
  if (error) return { ok: false, erro: error.message }
  if (concluida && data?.[0]) await registrar(supabase, data[0].lead_id, "sistema", `Tarefa concluída: ${data[0].titulo}`)
  revalidar(data?.[0]?.lead_id)
  return { ok: true }
}

export async function excluirTarefa(id: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { tarefaId: id })
  if (soOlhar) return { ok: false, erro: soOlhar }
  const { error } = await supabase.from("crm_lead_tarefas").delete().eq("id", id)
  if (error) return { ok: false, erro: error.message }
  revalidar()
  return { ok: true }
}

export async function vincularOrcamento(leadId: string, orcamentoId: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data, error } = await supabase.from("orcamentos").update({ lead_id: leadId }).eq("id", orcamentoId).select("valor_total, cliente_id")
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para esse orçamento." }

  // Se o lead ainda não tem cliente, usa o cliente do orçamento
  const { data: lead } = await supabase.from("crm_leads").select("cliente_id").eq("id", leadId).maybeSingle()
  if (lead && !lead.cliente_id && data[0].cliente_id) {
    await supabase.from("crm_leads").update({ cliente_id: data[0].cliente_id }).eq("id", leadId)
  }
  await registrar(supabase, leadId, "orcamento", "Orçamento existente ligado a este lead")
  await escolherSeNaoTem(supabase, leadId, orcamentoId)
  revalidar(leadId)
  return { ok: true }
}

export async function desvincularOrcamento(leadId: string, orcamentoId: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  const { error } = await supabase.from("orcamentos").update({ lead_id: null }).eq("id", orcamentoId).eq("lead_id", leadId)
  if (error) return { ok: false, erro: error.message }
  // era o orçamento do lead: fica sem escolha (antes do SQL v11 a coluna não existe e nada acontece)
  await supabase.from("crm_leads").update({ orcamento_principal_id: null }).eq("id", leadId).eq("orcamento_principal_id", orcamentoId)
  await registrar(supabase, leadId, "orcamento", "Orçamento desligado deste lead")
  revalidar(leadId)
  return { ok: true }
}

/**
 * Exclui de vez uma opção de orçamento do lead (itens e propostas juntos).
 * Pode: o administrador, ou o vendedor dono do orçamento. Orçamento de venda fechada (Aprovado) não sai.
 */
export async function excluirOrcamentoDoLead(leadId: string, orcamentoId: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  if (!user) return { ok: false, erro: "Não autenticado" }
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  const { data: orc } = await supabase.from("orcamentos").select("*").eq("id", orcamentoId).maybeSingle()
  if (!orc || orc.lead_id !== leadId) return { ok: false, erro: "Este orçamento não está ligado a este lead." }
  if (orc.status === "Aprovado") return { ok: false, erro: "Este orçamento é de venda fechada (Aprovado). Desmarque \"Cliente fechou\" antes de excluir." }
  const admin = user.user_metadata?.cargo === "Administrador"
  if (!admin && orc.vendedor_id !== user.id) return { ok: false, erro: "Só quem fez o orçamento ou o administrador pode excluir." }

  // o banco só deixa o administrador apagar: as regras acima já conferiram quem pode
  const adm = await createAdminClient()
  const passos = [
    () => adm.from("propostas").delete().eq("orcamento_id", orcamentoId),
    () => adm.from("orcamento_itens").delete().eq("orcamento_id", orcamentoId),
    () => adm.from("orcamentos").delete().eq("id", orcamentoId),
  ]
  for (const p of passos) {
    const { error } = await p()
    if (error) return { ok: false, erro: `Não consegui excluir: ${error.message}` }
  }

  // orçamento do lead: se sobrou uma opção só, ela passa a ser o orçamento do lead (e o valor do negócio)
  const { data: lead } = await supabase.from("crm_leads").select("status, orcamento_principal_id").eq("id", leadId).maybeSingle()
  const { data: restantes } = await supabase.from("orcamentos").select("*").eq("lead_id", leadId).neq("status", "Perdido")
  if (lead && (lead.orcamento_principal_id === orcamentoId || !lead.orcamento_principal_id)) {
    const unico = (restantes || []).length === 1 ? restantes![0] : null
    const campos: Record<string, unknown> = { orcamento_principal_id: unico?.id ?? null }
    if (unico && lead.status === "aberto") campos.valor_estimado = totalLiquidoOrcamento(unico)
    await supabase.from("crm_leads").update(campos).eq("id", leadId)
  }
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
  await registrar(supabase, leadId, "orcamento",
    `Orçamento ${orc.numero_pedido || "#" + String(orcamentoId).slice(0, 8).toUpperCase()} excluído — ${brl.format(Number(orc.valor_total) || 0)}`)
  revalidar(leadId)
  revalidatePath("/orcamentos")
  revalidatePath("/propostas")
  return { ok: true }
}

/** Liga um cliente já cadastrado ao lead */
export async function ligarClienteAoLead(leadId: string, clienteId: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data: cli } = await supabase.from("clientes").select("nome").eq("id", clienteId).maybeSingle()
  if (!cli) return { ok: false, erro: "Cliente não encontrado." }
  const { data, error } = await supabase.from("crm_leads").update({ cliente_id: clienteId }).eq("id", leadId).select("id")
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para editar este lead." }
  await registrar(supabase, leadId, "sistema", `Cliente ligado: ${cli.nome}`)
  revalidar(leadId)
  return { ok: true }
}

export async function desligarClienteDoLead(leadId: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  const { data, error } = await supabase.from("crm_leads").update({ cliente_id: null }).eq("id", leadId).select("id")
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para editar este lead." }
  await registrar(supabase, leadId, "sistema", "Cliente desligado do lead")
  revalidar(leadId)
  return { ok: true }
}

const CAMPOS_CLIENTE = [
  "nome", "tipo_documento", "documento", "telefone", "email", "cidade_uf", "endereco",
  "contato", "contato_telefone", "nome_fantasia",
] as const

/**
 * Cadastra um cliente para o lead (cadastro simples ou completo) e liga os dois.
 * Campos vazios ficam nulos; o cadastro pode ser completado depois.
 */
export async function cadastrarClienteParaLead(leadId: string, dados: Record<string, unknown>): Promise<Resultado<{ clienteId: string }>> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data: lead } = await supabase.from("crm_leads").select("id, vendedor_id, cliente_id").eq("id", leadId).maybeSingle()
  if (!lead) return { ok: false, erro: "Lead não encontrado." }

  const cli: Record<string, unknown> = {}
  for (const c of CAMPOS_CLIENTE) {
    let v = dados[c]
    if (typeof v === "string") v = v.trim()
    cli[c] = v === "" || v === undefined ? null : v
  }
  if (!cli.nome) return { ok: false, erro: "Informe o nome do cliente." }
  // O banco só deixa o vendedor criar cliente em nome dele (admin pode em nome de qualquer um)
  cli.vendedor_id = ehAdmin(user) ? lead.vendedor_id : user.id

  const { data: novo, error } = await supabase.from("clientes").insert(cli).select("id").single()
  if (error) return { ok: false, erro: error.message }

  await supabase.from("crm_leads").update({ cliente_id: novo.id }).eq("id", leadId)
  await registrar(supabase, leadId, "sistema", `Cliente cadastrado: ${cli.nome}`)
  revalidar(leadId)
  revalidatePath("/clientes")
  return { ok: true, dados: { clienteId: novo.id } }
}

/** Completa / corrige o cadastro do cliente ligado ao lead */
export async function atualizarClienteDoLead(leadId: string, clienteId: string, dados: Record<string, unknown>): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const cli: Record<string, unknown> = {}
  for (const c of CAMPOS_CLIENTE) {
    if (!(c in dados)) continue
    let v = dados[c]
    if (typeof v === "string") v = v.trim()
    cli[c] = v === "" ? null : v
  }
  if ("nome" in cli && !cli.nome) return { ok: false, erro: "Informe o nome do cliente." }
  const { data, error } = await supabase.from("clientes").update({ ...cli, atualizado_em: new Date().toISOString() }).eq("id", clienteId).select("id")
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para editar este cliente (ele pertence a outro vendedor)." }
  revalidar(leadId)
  revalidatePath("/clientes")
  return { ok: true }
}

/** Chamado pelo formulário de orçamento quando ele é salvo a partir de um lead */
export async function registrarOrcamentoNoLead(leadId: string, orcamentoId: string, valor: number): Promise<Resultado> {
  const { supabase } = await sessao()
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
  // tudo de uma vez: liga o orçamento (se ainda não estava), registra no histórico e lê o lead
  const [, , { data: lead }] = await Promise.all([
    supabase.from("orcamentos").update({ lead_id: leadId }).eq("id", orcamentoId).is("lead_id", null),
    registrar(supabase, leadId, "orcamento", `Novo orçamento criado — ${brl.format(valor || 0)}`),
    supabase.from("crm_leads").select("valor_estimado, status, orcamento_principal_id").eq("id", leadId).maybeSingle(),
  ])
  // Lead ainda sem valor: o valor do negócio passa a ser o do orçamento.
  // Se já tinha valor, a página do lead sugere atualizar (não troca sozinho).
  // Sem orçamento principal: este passa a ser o do lead.
  const campos: Record<string, unknown> = {}
  if (lead && lead.status === "aberto" && !Number(lead.valor_estimado) && valor > 0) campos.valor_estimado = Math.round(valor * 100) / 100
  if (lead && !lead.orcamento_principal_id) campos.orcamento_principal_id = orcamentoId
  if (Object.keys(campos).length) {
    const { error } = await supabase.from("crm_leads").update(campos).eq("id", leadId)
    // antes do SQL v11 a coluna orcamento_principal_id não existe
    if (error && "orcamento_principal_id" in campos && campos.valor_estimado) await supabase.from("crm_leads").update({ valor_estimado: campos.valor_estimado }).eq("id", leadId)
  }
  // sem revalidar aqui: a tela vai direto para o lead (página sempre atualizada) e
  // revalidar faria o servidor redesenhar a tela do orçamento antes de sair dela
  return { ok: true }
}

/** Valor de uma escolha da estufa em texto (Sim/Não, rótulo da opção, número com vírgula) */
function textoEscolha(v: unknown, tipo?: string, opcoes?: unknown): string {
  if (v === null || v === undefined || v === "") return "—"
  if (tipo === "booleano" || typeof v === "boolean" || v === "true" || v === "false") return v === true || v === "true" || v === "SIM" ? "Sim" : v === false || v === "false" || v === "NAO" ? "Não" : String(v)
  // seleção com opções {valor, rotulo}: mostra o rótulo
  if (Array.isArray(opcoes)) {
    const op = (opcoes as Record<string, unknown>[]).find(o => o && typeof o === "object" && String(o.valor ?? o.value) === String(v))
    if (op) return String(op.rotulo ?? op.label ?? v)
  }
  return typeof v === "number" ? v.toLocaleString("pt-BR") : String(v).replace(/^(\d+)\.(\d+)$/, "$1,$2")
}

type DefParametro = { nome_tecnico: string; rotulo: string; tipo: string; opcoes: unknown }
/** Nomes dos campos do formulário do orçamento (só leitura da tabela de parâmetros) */
async function lerDefsParametros(): Promise<DefParametro[]> {
  const admin = await createAdminClient()
  const { data } = await admin.from("parametros_estufa").select("nome_tecnico, rotulo, tipo, opcoes").order("criado_em", { ascending: true })
  return (data || []) as DefParametro[]
}

/**
 * Compara as opções de orçamento do lead: escolhas da estufa que mudam (com o nome que aparece no formulário)
 * e itens com quantidade ou valor diferente. `ids` na ordem em que aparecem na tela.
 */
export async function compararOrcamentos(leadId: string, ids: string[]): Promise<Resultado<ComparacaoOrcamentos>> {
  const { supabase, user } = await sessao()
  if (!user) return { ok: false, erro: "Não autenticado" }
  if (ids.length < 2) return { ok: false, erro: "Precisa de pelo menos 2 orçamentos para comparar." }
  const { data: orcs, error } = await supabase.from("orcamentos")
    .select("*").in("id", ids)
  if (error) return { ok: false, erro: error.message }
  const lista = ids.map(id => (orcs || []).find(o => o.id === id)).filter((o): o is NonNullable<typeof o> => !!o && o.lead_id === leadId)
  if (lista.length < 2) return { ok: false, erro: "Orçamentos não encontrados neste lead." }

  const [defs, { data: itens }] = await Promise.all([
    lerDefsParametros(),
    supabase.from("orcamento_itens").select("orcamento_id, produto_codigo, descricao_customizada, quantidade, unidade, valor_total, produtos(descricao)").in("orcamento_id", lista.map(o => o.id)),
  ])

  const parametros: ComparacaoOrcamentos["parametros"] = []
  for (const d of defs) {
    const valores = lista.map(o => textoEscolha((o.parametros_utilizados as Record<string, unknown> | null)?.[d.nome_tecnico], d.tipo, d.opcoes))
    if (valores.every(v => v === "—")) continue
    // medidas já aparecem nos cartões das opções
    if (["largura_modulo", "n_modulos", "n_vaos", "vao", "pe_direito", "comprimento_estufa", "largura_estufa", "vao_ultimo"].includes(d.nome_tecnico)) continue
    const conhecidos = valores.filter(v => !naoInformado(v)).map(v => v.toLowerCase())
    parametros.push({
      rotulo: d.rotulo || d.nome_tecnico, nome: nomeEscolha(d.rotulo || d.nome_tecnico), valores,
      difere: new Set(conhecidos).size > 1, incompleto: conhecidos.length < valores.length,
    })
  }

  // itens: soma por produto em cada opção
  type It = { orcamento_id: string; produto_codigo: string; descricao_customizada: string | null; quantidade: number; unidade: string; valor_total: number; produtos: { descricao: string } | { descricao: string }[] | null }
  const porProduto = new Map<string, { codigo: string; descricao: string; unidade: string; qtd: (number | null)[]; valor: (number | null)[]; parte: string }>()
  for (const it of (itens || []) as unknown as It[]) {
    const i = lista.findIndex(o => o.id === it.orcamento_id)
    if (i < 0) continue
    const prod = Array.isArray(it.produtos) ? it.produtos[0] : it.produtos
    // mesma unidade escrita diferente ("UN" do Sensio e "un" do sistema) é o mesmo item
    const un = String(it.unidade || "").trim().toLowerCase()
    const chave = `${String(it.produto_codigo || "").trim()}|${un}`
    const descricao = it.descricao_customizada || prod?.descricao || it.produto_codigo
    const linha = porProduto.get(chave) || { codigo: String(it.produto_codigo || "").trim(), descricao, unidade: un, qtd: lista.map(() => null), valor: lista.map(() => null), parte: parteDaEstufa(prod?.descricao || descricao) }
    linha.qtd[i] = (linha.qtd[i] || 0) + (Number(it.quantidade) || 0)
    linha.valor[i] = (linha.valor[i] || 0) + (Number(it.valor_total) || 0)
    porProduto.set(chave, linha)
  }
  const arred = (n: number | null) => n === null ? null : Math.round(n * 100) / 100
  // todos os itens (para comparar item a item e buscar); os que mudam primeiro
  const itensDif = [...porProduto.values()]
    .map(l => ({ ...l, qtd: l.qtd.map(arred), valor: l.valor.map(arred) }))
    .map(l => {
      const vs = l.valor.map(v => v || 0)
      const muda = new Set(l.qtd.map(String)).size > 1 || new Set(l.valor.map(String)).size > 1
      return { ...l, muda, diferenca: Math.round((Math.max(...vs) - Math.min(...vs)) * 100) / 100 }
    })
    .sort((a, b) => Number(b.muda) - Number(a.muda) || b.diferenca - a.diferenca || a.parte.localeCompare(b.parte) || a.descricao.localeCompare(b.descricao))

  // quanto cada parte da estufa custa em cada opção (todos os itens, não só os que mudam)
  const porParte = new Map<string, number[]>()
  for (const l of porProduto.values()) {
    const v = porParte.get(l.parte) || lista.map(() => 0)
    l.valor.forEach((x, i) => { v[i] += x || 0 })
    porParte.set(l.parte, v)
  }
  const partes = [...porParte.entries()]
    .map(([nome, valores]) => {
      const vs = valores.map(v => Math.round(v * 100) / 100)
      return { nome, valores: vs, diferenca: Math.round((Math.max(...vs) - Math.min(...vs)) * 100) / 100 }
    })
    .sort((a, b) => b.diferenca - a.diferenca || Math.max(...b.valores) - Math.max(...a.valores))

  const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",")
  return {
    ok: true,
    dados: {
      opcoes: lista.map(o => {
        const m = medidas(o.parametros_utilizados)
        return {
          id: o.id, nome: o.numero_pedido || "#" + String(o.id).slice(0, 8).toUpperCase(), valor: totalLiquidoOrcamento(o), frete: Number(o.frete) || 0,
          medida: m.largura && m.comprimento ? `${fmt(m.largura)} × ${fmt(m.comprimento)} m` : null,
          area: m.largura && m.comprimento ? Math.round(m.largura * m.comprimento) : null,
          pe_direito: num(o.parametros_utilizados?.pe_direito),
          valor_itens: Number(o.valor_total) || 0,
        }
      }),
      parametros,
      partes,
      itens: itensDif,
    },
  }
}

/**
 * Itens da negociação do orçamento do lead: forma de pagamento e frete combinado.
 * Grava nos mesmos campos dos detalhes comerciais do orçamento (vão para a proposta).
 */
export async function salvarNegociacao(leadId: string, orcamentoId: string, dados: {
  forma_pagamento: string; tipo_frete: string; frete: number | null
  /** desconto e outras despesas do fechamento (os mesmos do orçamento) */
  desconto?: number | null; outras_despesas?: number | null; desconto_frete?: number | null
  /** partes da condição de pagamento; undefined = não mexe, null = apaga */
  condicoes_pagamento?: unknown[] | null
  /** entrega: endereço, prazo do contrato em texto (vai para a proposta), data final (contrato) e data prevista */
  endereco_entrega?: string; prazo_texto?: string; prazo_final?: string | null; entrega_prevista?: string | null
  /** dados da proposta (os mesmos dos detalhes comerciais do orçamento) */
  descricao_proposta?: string; numero_pedido?: string; data_validade?: string | null; cultura?: string
  /** cidade para onde o frete foi calculado na calculadora */
  frete_destino?: { cidade: string | null; uf: string | null; ibge: number | null } | null
  /** medidas da estufa conferidas na negociação (pedido do Sensio / materiais); undefined = não mexe */
  medidas?: MedidasEstufa | null
}): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data: orc } = await supabase.from("orcamentos").select("*").eq("id", orcamentoId).maybeSingle()
  if (!orc || orc.lead_id !== leadId) return { ok: false, erro: "Este orçamento não está ligado a este lead." }
  const forma = (dados.forma_pagamento || "").trim().slice(0, 600)
  const tipo = (dados.tipo_frete || "").trim().slice(0, 600)
  const frete = dados.frete == null || !Number.isFinite(Number(dados.frete)) ? 0 : Math.max(0, Math.round(Number(dados.frete) * 100) / 100)
  const endereco = (dados.endereco_entrega ?? orc.endereco_entrega ?? "").trim().slice(0, 600)
  const prazoTexto = (dados.prazo_texto ?? orc.prazo_entrega ?? "").trim().slice(0, 200)
  const dataOk = (d: string | null | undefined) => !d || /^\d{4}-\d{2}-\d{2}$/.test(d)
  if (!dataOk(dados.prazo_final) || !dataOk(dados.entrega_prevista) || !dataOk(dados.data_validade)) return { ok: false, erro: "Data inválida." }
  // dados da proposta: só mexe no que veio
  const proposta: Record<string, unknown> = {}
  if (dados.descricao_proposta !== undefined) proposta.descricao_proposta = dados.descricao_proposta.trim().slice(0, 2000) || null
  if (dados.numero_pedido !== undefined) proposta.numero_pedido = dados.numero_pedido.trim().slice(0, 60) || null
  if (dados.data_validade !== undefined) proposta.data_validade = dados.data_validade || null
  if (dados.cultura !== undefined) proposta.cultura = dados.cultura.trim().slice(0, 200) || null

  // datas do lead: prazo final (contrato) e data prevista
  const { data: lead } = await supabase.from("crm_leads").select("*").eq("id", leadId).maybeSingle()
  if (!lead) return { ok: false, erro: "Lead não encontrado." }
  const camposLead: Record<string, unknown> = {}
  if (dados.prazo_final !== undefined && (dados.prazo_final || null) !== (lead.prazo_entrega || null)) {
    if (lead.status === "ganho") return { ok: false, erro: "Venda fechada: o prazo final do contrato só muda pelo \"Alterar prazo\" no cartão Prazo do contrato (administrador)." }
    camposLead.prazo_entrega = dados.prazo_final || null
  }
  if (dados.entrega_prevista !== undefined && (dados.entrega_prevista || null) !== (lead.entrega_prevista || null)) {
    if (!("entrega_prevista" in lead)) return { ok: false, erro: "Para guardar a data de entrega prevista, rode a migração 20261204000000_crm_v12_entrega_prevista.sql no Supabase." }
    camposLead.entrega_prevista = dados.entrega_prevista || null
  }

  const valorOk = (v: number | null | undefined) => v == null || !Number.isFinite(Number(v)) ? 0 : Math.max(0, Math.round(Number(v) * 100) / 100)
  const camposOrc: Record<string, unknown> = {
    ...(dados.desconto !== undefined ? { desconto: valorOk(dados.desconto) } : {}),
    ...(dados.outras_despesas !== undefined ? { outras_despesas: valorOk(dados.outras_despesas) } : {}),
    ...(dados.desconto_frete !== undefined ? { desconto_frete: valorOk(dados.desconto_frete) } : {}),
    ...(dados.condicoes_pagamento !== undefined ? { condicoes_pagamento: dados.condicoes_pagamento && dados.condicoes_pagamento.length ? dados.condicoes_pagamento.slice(0, 20) : null } : {}),
    forma_pagamento: forma || null, tipo_frete: tipo || null, frete,
    endereco_entrega: endereco || null, prazo_entrega: prazoTexto || null,
    ...proposta,
  }
  // medidas da estufa: entram nos parâmetros do orçamento (proposta, descrição, croqui) e na área do lead
  let medidasNovas: MedidasEstufa | null = null
  if (dados.medidas) {
    const m = dados.medidas
    const ok = (n: unknown, min: number, max: number) => Number.isFinite(Number(n)) && Number(n) >= min && Number(n) <= max
    if (!ok(m.n_modulos, 1, 60) || !ok(m.largura_modulo, 2, 20) || !ok(m.comprimento_estufa, 2, 1000) || !ok(m.vao, 2, 6) || (m.pe_direito != null && !ok(m.pe_direito, 1, 10)))
      return { ok: false, erro: "Medidas da estufa inválidas." }
    medidasNovas = completarMedidas({ n_modulos: Number(m.n_modulos), largura_modulo: Number(m.largura_modulo), comprimento_estufa: Number(m.comprimento_estufa), vao: Number(m.vao), pe_direito: m.pe_direito == null ? null : Number(m.pe_direito), tipo_arco: m.tipo_arco })
    const atual = (orc.parametros_utilizados || {}) as Record<string, unknown>
    const { medidas_origem: _o, ...resto } = atual
    // croqui gerado com as medidas antigas: a negociação avisa para refazer
    camposOrc.parametros_utilizados = { ...resto, ...parametrosDasMedidas(medidasNovas), medidas_conferidas: true }
    const areaAntiga = (() => { const a = medidasDosParametros(atual); return a ? Math.round(a.n_modulos * a.largura_modulo * a.comprimento_estufa) : 0 })()
    const area = Math.round(medidasNovas.n_modulos * medidasNovas.largura_modulo * medidasNovas.comprimento_estufa)
    if (!Number(lead.area_m2) || Number(lead.area_m2) === areaAntiga) camposLead.area_m2 = area
  }
  const destino = dados.frete_destino?.cidade
    ? { frete_cidade: dados.frete_destino.cidade, frete_uf: dados.frete_destino.uf, frete_cidade_ibge: dados.frete_destino.ibge }
    : {}
  let { data, error } = await supabase.from("orcamentos").update({ ...camposOrc, ...destino }).eq("id", orcamentoId).select("id")
  // antes do SQL v8 as colunas da cidade do frete não existem: salva o resto
  if (error && /frete_cidade|frete_uf/.test(error.message)) {
    ;({ data, error } = await supabase.from("orcamentos").update(camposOrc).eq("id", orcamentoId).select("id"))
  }
  // antes do SQL das condições de pagamento / do desconto no frete: grava o resto
  if (error && /condicoes_pagamento|desconto_frete/.test(error.message)) {
    const { condicoes_pagamento: _c, desconto_frete: _d, ...semNovos } = camposOrc
    if (/desconto_frete/.test(error.message) && _c !== undefined) (semNovos as Record<string, unknown>).condicoes_pagamento = _c
    ;({ data, error } = await supabase.from("orcamentos").update(semNovos).eq("id", orcamentoId).select("id"))
    if (error && /condicoes_pagamento/.test(error.message)) {
      delete (semNovos as Record<string, unknown>).condicoes_pagamento
      ;({ data, error } = await supabase.from("orcamentos").update(semNovos).eq("id", orcamentoId).select("id"))
    }
  }
  if (error) return { ok: false, erro: error.message }
  if (!data?.length) return { ok: false, erro: "Sem permissão para alterar este orçamento." }
  // valor do negócio acompanha o total para o cliente (no banco há um gatilho que faz o mesmo)
  {
    const { data: atual } = await supabase.from("orcamentos").select("*").eq("id", orcamentoId).maybeSingle()
    const totalOrc = atual ? totalLiquidoOrcamento(atual) : 0
    const principal = lead.orcamento_principal_id === orcamentoId
      || (!lead.orcamento_principal_id && (await supabase.from("orcamentos").select("id", { count: "exact", head: true }).eq("lead_id", leadId).neq("status", "Perdido")).count === 1)
    if (lead.status === "aberto" && principal && totalOrc > 0 && Number(lead.valor_estimado) !== totalOrc) camposLead.valor_estimado = totalOrc
    if (lead.status === "ganho" && atual?.status === "Aprovado") {
      const { data: aprov } = await supabase.from("orcamentos").select("*").eq("lead_id", leadId).eq("status", "Aprovado")
      const soma = Math.round((aprov || []).reduce((t, o) => t + totalLiquidoOrcamento(o), 0) * 100) / 100
      if (soma > 0 && Number(lead.valor_fechado) !== soma) camposLead.valor_fechado = soma
    }
  }
  if (Object.keys(camposLead).length) {
    const { error: eLead } = await supabase.from("crm_leads").update({ ...camposLead, atualizado_em: new Date().toISOString() }).eq("id", leadId)
    if (eLead) return { ok: false, erro: eLead.message }
  }
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
  const mudou: string[] = []
  if (medidasNovas) {
    const antes = medidasDosParametros(orc.parametros_utilizados)
    const fmtM = (m: MedidasEstufa) => `${m.n_modulos * m.largura_modulo} x ${m.comprimento_estufa} m`.replace(/\./g, ",")
    if (!antes || fmtM(antes) !== fmtM(medidasNovas) || antes.pe_direito !== medidasNovas.pe_direito) mudou.push(`medidas da estufa: ${fmtM(medidasNovas)}${medidasNovas.pe_direito ? ` x ${String(medidasNovas.pe_direito).replace(".", ",")} m` : ""}`)
  }
  if ((orc.forma_pagamento || "") !== forma) mudou.push(`pagamento: ${forma || "—"}`)
  if (dados.desconto !== undefined && (Number(orc.desconto) || 0) !== valorOk(dados.desconto)) mudou.push(`desconto: ${brl.format(valorOk(dados.desconto))}`)
  if (dados.desconto_frete !== undefined && (Number((orc as Record<string, unknown>).desconto_frete) || 0) !== valorOk(dados.desconto_frete)) mudou.push(`desconto no frete: ${brl.format(valorOk(dados.desconto_frete))}`)
  if (dados.outras_despesas !== undefined && (Number(orc.outras_despesas) || 0) !== valorOk(dados.outras_despesas)) mudou.push(`outras despesas: ${brl.format(valorOk(dados.outras_despesas))}`)
  if ((orc.tipo_frete || "") !== tipo || (Number(orc.frete) || 0) !== frete) mudou.push(`frete: ${tipo || "—"}${frete ? ` (${brl.format(frete)})` : ""}`)
  const br = (d: unknown) => d ? String(d).split("-").reverse().join("/") : "—"
  if ((orc.endereco_entrega || "") !== endereco) mudou.push(`endereço de entrega: ${endereco || "—"}`)
  if ((orc.prazo_entrega || "") !== prazoTexto) mudou.push(`prazo: ${prazoTexto || "—"}`)
  if ("prazo_entrega" in camposLead) mudou.push(`data final da entrega: ${br(camposLead.prazo_entrega)}`)
  if ("entrega_prevista" in camposLead) mudou.push(`entrega prevista: ${br(camposLead.entrega_prevista)}`)
  if ("cultura" in proposta && (orc.cultura || null) !== proposta.cultura) mudou.push(`cultura: ${proposta.cultura || "—"}`)
  if ("numero_pedido" in proposta && (orc.numero_pedido || null) !== proposta.numero_pedido) mudou.push(`nº do pedido: ${proposta.numero_pedido || "—"}`)
  if ("data_validade" in proposta && (orc.data_validade || null) !== proposta.data_validade) mudou.push(`validade da proposta: ${br(proposta.data_validade)}`)
  if ("descricao_proposta" in proposta && (orc.descricao_proposta || null) !== proposta.descricao_proposta) mudou.push("descrição da proposta")
  if (mudou.length) await registrar(supabase, leadId, "sistema", `Negociação combinada — ${mudou.join(" · ")}`)
  revalidar(leadId)
  return { ok: true }
}

/** Lead ainda sem orçamento escolhido: este passa a ser o orçamento do lead (antes do SQL v11, não faz nada) */
async function escolherSeNaoTem(supabase: Supa, leadId: string, orcamentoId: string) {
  const { data, error } = await supabase.from("crm_leads").select("orcamento_principal_id").eq("id", leadId).maybeSingle()
  if (error || !data || data.orcamento_principal_id) return
  await supabase.from("crm_leads").update({ orcamento_principal_id: orcamentoId }).eq("id", leadId)
}

/**
 * Escolhe qual das opções de orçamento é "o orçamento do lead": é o que segue para proposta
 * e contrato, e o valor dele vira o valor do negócio (lead em aberto).
 */
export async function definirOrcamentoPrincipal(leadId: string, orcamentoId: string): Promise<Resultado> {
  const { supabase, user } = await sessao()
  const soOlhar = await bloqueioFunil(supabase, user, { leadId })
  if (soOlhar) return { ok: false, erro: soOlhar }
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data: orc } = await supabase.from("orcamentos").select("*").eq("id", orcamentoId).maybeSingle()
  if (!orc || orc.lead_id !== leadId) return { ok: false, erro: "Este orçamento não está ligado a este lead." }
  const { data: lead } = await supabase.from("crm_leads").select("status").eq("id", leadId).maybeSingle()
  const campos: Record<string, unknown> = { orcamento_principal_id: orcamentoId, atualizado_em: new Date().toISOString() }
  if (lead?.status === "aberto" && totalLiquidoOrcamento(orc) > 0) campos.valor_estimado = totalLiquidoOrcamento(orc)
  const { data, error } = await supabase.from("crm_leads").update(campos).eq("id", leadId).select("id")
  if (error) {
    return { ok: false, erro: /orcamento_principal_id/.test(error.message)
      ? "Para escolher o orçamento do lead, rode a migração 20261203000000_crm_v11_orcamento_do_lead.sql no Supabase."
      : error.message }
  }
  if (!data?.length) return { ok: false, erro: "Sem permissão para editar este lead." }
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
  await registrar(supabase, leadId, "orcamento",
    `Orçamento ${orc.numero_pedido || "#" + String(orc.id).slice(0, 8).toUpperCase()} escolhido como orçamento do lead — ${brl.format(Number(orc.valor_total) || 0)}`)
  revalidar(leadId)
  return { ok: true }
}

// =====================================================================
// CONFIGURAÇÃO (somente admin — o banco também bloqueia)
// =====================================================================

async function exigirAdmin() {
  const s = await sessao()
  if (!s.user) return { ...s, erro: "Não autenticado" }
  if (!ehAdmin(s.user)) return { ...s, erro: "Somente administradores podem alterar o CRM." }
  return { ...s, erro: null as string | null }
}

export async function obterConfigCrm() {
  const { supabase } = await sessao()
  const [funis, acessos, etapas, motivos, origens, config, leads, campos, usuarios] = await Promise.all([
    supabase.from("crm_funis").select("*").order("ordem"),
    supabase.from("crm_funil_usuarios").select("funil_id, usuario_id"),
    supabase.from("crm_etapas").select("*").order("ordem"),
    supabase.from("crm_motivos_perda").select("*").order("ordem"),
    supabase.from("crm_origens").select("*").order("ordem"),
    supabase.from("crm_config").select("*").eq("id", 1).maybeSingle(),
    supabase.from("crm_leads").select("etapa_id"),
    supabase.from("crm_campos").select("*").order("ordem"),
    supabase.from("usuarios").select("id, nome").order("nome"),
  ])
  const usoEtapa: Record<string, number> = {}
  for (const l of leads.data || []) usoEtapa[l.etapa_id] = (usoEtapa[l.etapa_id] || 0) + 1
  const erro = funis.error?.message || acessos.error?.message || campos.error?.message || null
  return {
    erro: erro ? `${MSG_SEM_TABELAS} (${erro})` : null,
    funis: (funis.data || []).map(f => normalizarFunil(f, acessos.data || [])),
    etapas: (etapas.data || []) as CrmEtapa[],
    motivos: motivos.data || [],
    origens: origens.data || [],
    campos: (campos.data || []) as CrmCampo[],
    usuarios: (usuarios.data || []) as { id: string; nome: string }[],
    config: { ...CONFIG_PADRAO, ...(config.data || {}) } as CrmConfig,
    usoEtapa,
  }
}

export async function salvarConfigCrm(cfg: CrmConfig): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  const morno = Math.max(0, Math.round(Number(cfg.score_morno) || 0))
  const quente = Math.max(morno + 1, Math.round(Number(cfg.score_quente) || 0))
  const { error } = await supabase.from("crm_config").upsert({
    id: 1,
    motivo_perda_obrigatorio: !!cfg.motivo_perda_obrigatorio,
    dias_alerta_parado: Math.max(1, Math.round(Number(cfg.dias_alerta_parado) || 7)),
    score_morno: morno,
    score_quente: quente,
    atualizado_em: new Date().toISOString(),
  })
  if (error) return { ok: false, erro: error.message }
  revalidar()
  return { ok: true }
}

export async function salvarFunil(f: Partial<CrmFunil> & { nome: string }): Promise<Resultado<{ id: string }>> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  if (!f.nome?.trim()) return { ok: false, erro: "Informe o nome do funil." }

  const campos: Record<string, unknown> = { nome: f.nome.trim() }
  if (f.ordem !== undefined) campos.ordem = f.ordem
  if (f.ativo !== undefined) campos.ativo = f.ativo
  if (f.cor !== undefined) campos.cor = f.cor || "#d97021"
  if (f.descricao !== undefined) campos.descricao = f.descricao?.trim() || null
  if (f.proximo_funil_id !== undefined) campos.proximo_funil_id = f.proximo_funil_id && f.proximo_funil_id !== f.id ? f.proximo_funil_id : null
  if (f.membros_veem_todos !== undefined) campos.membros_veem_todos = !!f.membros_veem_todos
  if (f.membros_editam_todos !== undefined) campos.membros_editam_todos = !!f.membros_veem_todos && !!f.membros_editam_todos
  if (f.distribuicao_automatica !== undefined) campos.distribuicao_automatica = !!f.distribuicao_automatica
  if (f.permite_ganho !== undefined) campos.permite_ganho = !!f.permite_ganho

  let id = f.id
  if (id) {
    const { error } = await supabase.from("crm_funis").update(campos).eq("id", id)
    if (error) return { ok: false, erro: error.message }
    // virou funil de vendas e não tem etapa de Ganho: cria
    if (f.permite_ganho) {
      const { data: tem } = await supabase.from("crm_etapas").select("id").eq("funil_id", id).eq("tipo", "ganho").limit(1)
      if (!tem?.length) {
        await supabase.from("crm_etapas").insert({ funil_id: id, nome: "Ganho", cor: "#16a34a", ordem: 98, tipo: "ganho", probabilidade: 100 })
      }
    }
  } else {
    const { data, error } = await supabase.from("crm_funis").insert({ ordem: 99, ...campos }).select("id").single()
    if (error) return { ok: false, erro: error.message }
    id = data.id as string
    // Funil novo já nasce com as etapas mínimas (Ganho só se for funil de vendas)
    await supabase.from("crm_etapas").insert([
      { funil_id: id, nome: "Novo lead", cor: "#5d6664", ordem: 0, tipo: "aberta", probabilidade: 5 },
      ...(f.permite_ganho ? [{ funil_id: id, nome: "Ganho", cor: "#16a34a", ordem: 98, tipo: "ganho", probabilidade: 100 }] : []),
      { funil_id: id, nome: f.permite_ganho ? "Perdido" : "Descartado", cor: "#dc2626", ordem: 99, tipo: "perdido", probabilidade: 0 },
    ])
  }

  // Lista de usuários do funil (vazia = todos)
  if (f.usuarios) {
    const { error: eDel } = await supabase.from("crm_funil_usuarios").delete().eq("funil_id", id)
    if (eDel) return { ok: false, erro: eDel.message }
    if (f.usuarios.length) {
      const { error: eIns } = await supabase.from("crm_funil_usuarios").insert(f.usuarios.map(u => ({ funil_id: id, usuario_id: u })))
      if (eIns) return { ok: false, erro: eIns.message }
    }
  }

  revalidar()
  return { ok: true, dados: { id: id! } }
}

export async function excluirFunil(id: string): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  const { count } = await supabase.from("crm_leads").select("id", { count: "exact", head: true }).eq("funil_id", id)
  if (count) return { ok: false, erro: `Este funil tem ${count} lead(s). Desative o funil em vez de excluir, ou mova os leads antes.` }
  const { error } = await supabase.from("crm_funis").delete().eq("id", id)
  if (error) return { ok: false, erro: error.message }
  revalidar()
  return { ok: true }
}

export async function salvarEtapa(e: Partial<CrmEtapa> & { funil_id: string; nome: string }): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  if (!e.nome?.trim()) return { ok: false, erro: "Informe o nome da etapa." }
  if (e.tipo === "ganho") {
    const { data: fun } = await supabase.from("crm_funis").select("*").eq("id", e.funil_id).maybeSingle()
    if (fun && fun.permite_ganho === false) {
      return { ok: false, erro: "Etapa de Ganho só existe no funil de vendas. Marque o funil como \"Funil de vendas\" primeiro." }
    }
  }
  const campos = {
    funil_id: e.funil_id,
    nome: e.nome.trim(),
    cor: e.cor || "#5d6664",
    ordem: e.ordem ?? 0,
    tipo: e.tipo || "aberta",
    probabilidade: Math.min(100, Math.max(0, Math.round(Number(e.probabilidade) || 0))),
  }
  const { error } = e.id
    ? await supabase.from("crm_etapas").update(campos).eq("id", e.id)
    : await supabase.from("crm_etapas").insert(campos)
  if (error) return { ok: false, erro: error.message }
  revalidar()
  return { ok: true }
}

export async function reordenarEtapas(ids: string[]): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  for (let i = 0; i < ids.length; i++) {
    const { error } = await supabase.from("crm_etapas").update({ ordem: i }).eq("id", ids[i])
    if (error) return { ok: false, erro: error.message }
  }
  revalidar()
  return { ok: true }
}

export async function excluirEtapa(id: string, moverParaId?: string): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  const { count } = await supabase.from("crm_leads").select("id", { count: "exact", head: true }).eq("etapa_id", id)
  if (count) {
    if (!moverParaId) return { ok: false, erro: `Esta etapa tem ${count} lead(s). Escolha para qual etapa movê-los.` }
    const { error: eMov } = await supabase.from("crm_leads").update({ etapa_id: moverParaId }).eq("etapa_id", id)
    if (eMov) return { ok: false, erro: eMov.message }
  }
  const { error } = await supabase.from("crm_etapas").delete().eq("id", id)
  if (error) return { ok: false, erro: error.message }
  revalidar()
  return { ok: true }
}

export async function salvarItemLista(
  tabela: "crm_motivos_perda" | "crm_origens",
  item: { id?: string; nome: string; ordem?: number; ativo?: boolean }
): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  if (!item.nome?.trim()) return { ok: false, erro: "Informe o nome." }
  const campos = { nome: item.nome.trim(), ordem: item.ordem ?? 0, ativo: item.ativo ?? true }
  const { error } = item.id
    ? await supabase.from(tabela).update(campos).eq("id", item.id)
    : await supabase.from(tabela).insert(campos)
  if (error) return { ok: false, erro: error.message }
  revalidar()
  return { ok: true }
}

export async function excluirItemLista(tabela: "crm_motivos_perda" | "crm_origens", id: string): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  const { error } = await supabase.from(tabela).delete().eq("id", id)
  if (error) return { ok: false, erro: error.message }
  revalidar()
  return { ok: true }
}

// ---------------------------------------------------------------------
// Campos personalizados (qualificação + score)
// ---------------------------------------------------------------------

/** Recalcula o score de todos os leads (depois de mudar os pontos dos campos) */
async function recalcularScores(supabase: Supa) {
  const defs = await lerCampos(supabase)
  const { data: leads } = await supabase.from("crm_leads").select("id, campos, score")
  for (const l of leads || []) {
    const novo = calcularScore(defs, l.campos as Record<string, unknown>)
    if (novo !== l.score) await supabase.from("crm_leads").update({ score: novo }).eq("id", l.id)
  }
}

export async function salvarCampo(c: Partial<CrmCampo> & { nome: string }): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  if (!c.nome?.trim()) return { ok: false, erro: "Informe o nome do campo." }
  const tipo = c.tipo || "texto"
  let opcoes = (c.opcoes || []).map(o => ({ ...o, pontos: Math.round(Number(o.pontos) || 0) }))
  if (tipo === "selecao") {
    opcoes = opcoes.filter(o => o.rotulo?.trim()).map(o => ({
      id: o.id || Math.random().toString(36).slice(2, 10), rotulo: o.rotulo!.trim(), pontos: o.pontos,
    }))
    if (!opcoes.length) return { ok: false, erro: "Cadastre pelo menos uma opção." }
  } else if (tipo === "numero") {
    opcoes = opcoes.map(o => ({ min: Number(o.min) || 0, pontos: o.pontos })).sort((a, b) => a.min - b.min)
  } else {
    opcoes = []
  }
  const campos = {
    nome: c.nome.trim(),
    tipo,
    opcoes,
    pontos_sim: tipo === "sim_nao" ? Math.round(Number(c.pontos_sim) || 0) : 0,
    funis: c.funis || [],
    ajuda: c.ajuda?.trim() || null,
    ordem: c.ordem ?? 0,
    ativo: c.ativo ?? true,
  }
  const { error } = c.id
    ? await supabase.from("crm_campos").update(campos).eq("id", c.id)
    : await supabase.from("crm_campos").insert(campos)
  if (error) return { ok: false, erro: error.message }
  await recalcularScores(supabase)
  revalidar()
  return { ok: true }
}

export async function excluirCampo(id: string): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  const { error } = await supabase.from("crm_campos").delete().eq("id", id)
  if (error) return { ok: false, erro: error.message }
  await recalcularScores(supabase)
  revalidar()
  return { ok: true }
}

export async function reordenarCampos(ids: string[]): Promise<Resultado> {
  const { supabase, erro } = await exigirAdmin()
  if (erro) return { ok: false, erro }
  for (let i = 0; i < ids.length; i++) {
    const { error } = await supabase.from("crm_campos").update({ ordem: i }).eq("id", ids[i])
    if (error) return { ok: false, erro: error.message }
  }
  revalidar()
  return { ok: true }
}


/* ------------------------------------------------------------------ */
/* Proposta como evento: gerada e enviada ao cliente                    */
/* ------------------------------------------------------------------ */

const brlProp = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

/** Soma dias úteis (pula sábado e domingo) a partir de hoje (horário de Brasília) */
function diasUteisDepois(dias: number) {
  const d = new Date(hojeISO() + "T12:00:00")
  let faltam = dias
  while (faltam > 0) {
    d.setDate(d.getDate() + 1)
    if (d.getDay() !== 0 && d.getDay() !== 6) faltam--
  }
  return d.toISOString().slice(0, 10)
}

/** Registra no histórico do lead que a proposta foi gerada (chamado depois de criar a proposta) */
export async function registrarPropostaGerada(propostaId: string): Promise<Resultado<{ leadId: string | null }>> {
  const { supabase, user } = await sessao()
  if (!user) return { ok: false, erro: "Não autenticado" }
  const { data: prop } = await supabase.from("propostas").select("id, valor_total, orcamento_id").eq("id", propostaId).maybeSingle()
  if (!prop?.orcamento_id) return { ok: true, dados: { leadId: null } }
  const { data: orc } = await supabase.from("orcamentos").select("lead_id, numero_pedido, id").eq("id", prop.orcamento_id).maybeSingle()
  if (!orc?.lead_id) return { ok: true, dados: { leadId: null } }
  const num = orc.numero_pedido || String(orc.id).slice(0, 8).toUpperCase()
  await registrar(supabase, orc.lead_id, "orcamento", `Proposta gerada (pedido ${num}) — ${brlProp.format(Number(prop.valor_total) || 0)}`)
  return { ok: true, dados: { leadId: orc.lead_id } }
}

/**
 * O vendedor enviou a proposta ao cliente:
 * - proposta fica "Enviada" (com a data) e o orçamento sai de Rascunho para "Enviado";
 * - o lead aberto anda para a etapa de proposta/orçamento enviado (só para frente);
 * - fica no histórico e cria a tarefa "Retornar ao cliente sobre a proposta" em 2 dias úteis.
 * Devolve o telefone e o texto para abrir o WhatsApp.
 */
export async function registrarEnvioProposta(propostaId: string): Promise<Resultado<{ leadId: string | null; telefone: string; mensagem: string; etapa: string | null; retornoEm: string | null }>> {
  const { supabase, user } = await sessao()
  if (!user) return { ok: false, erro: "Não autenticado" }

  const { data: prop, error: eProp } = await supabase.from("propostas").select("id, valor_total, orcamento_id, cliente_nome, status").eq("id", propostaId).maybeSingle()
  if (eProp || !prop) return { ok: false, erro: "Proposta não encontrada." }

  // proposta enviada (a coluna enviada_em só existe depois do SQL propostas-envio)
  const agora = new Date().toISOString()
  let { error: eUp } = await supabase.from("propostas").update({ status: "Enviada", enviada_em: agora }).eq("id", propostaId)
  if (eUp && /enviada_em/.test(eUp.message)) ({ error: eUp } = await supabase.from("propostas").update({ status: "Enviada" }).eq("id", propostaId))
  if (eUp) return { ok: false, erro: eUp.message }

  let leadId: string | null = null
  let telefone = ""
  let nome = String(prop.cliente_nome || "")
  let etapaNova: string | null = null
  let retornoEm: string | null = null
  let validade = ""

  if (prop.orcamento_id) {
    const { data: orc } = await supabase.from("orcamentos")
      .select("id, status, lead_id, numero_pedido, data_validade, clientes(nome, contato, telefone)")
      .eq("id", prop.orcamento_id).maybeSingle()
    if (orc) {
      if (orc.status === "Rascunho") await supabase.from("orcamentos").update({ status: "Enviado" }).eq("id", orc.id)
      const cli = (orc as Record<string, any>).clientes || {}
      telefone = String(cli.telefone || "")
      nome = String(cli.contato || cli.nome || nome)
      if (orc.data_validade) validade = String(orc.data_validade).slice(0, 10).split("-").reverse().join("/")
      leadId = orc.lead_id || null
    }
  }

  if (leadId) {
    const { data: lead } = await supabase.from("crm_leads")
      .select("id, status, etapa_id, funil_id, telefone, contato_nome, titulo, crm_etapas(nome, ordem)")
      .eq("id", leadId).maybeSingle()
    if (lead) {
      const l = lead as Record<string, any>
      if (!telefone) telefone = String(l.telefone || "")
      if (!nome) nome = String(l.contato_nome || l.titulo || "")
      await registrar(supabase, leadId, "whatsapp", `Proposta enviada ao cliente — ${brlProp.format(Number(prop.valor_total) || 0)}`)

      if (l.status === "aberto") {
        // etapa de proposta enviada: "Proposta...", senão "Orçamento enviado", senão qualquer "...enviad..."
        const { data: etapas } = await supabase.from("crm_etapas").select("id, nome, ordem, tipo").eq("funil_id", l.funil_id).eq("tipo", "aberta").order("ordem")
        const lista = (etapas || []) as { id: string; nome: string; ordem: number }[]
        const alvo = lista.find(e => /proposta/i.test(e.nome)) || lista.find(e => /or[çc]amento enviado/i.test(e.nome)) || lista.find(e => /enviad/i.test(e.nome))
        const ordemAtual = Number(l.crm_etapas?.ordem ?? -1)
        if (alvo && alvo.id !== l.etapa_id && alvo.ordem > ordemAtual) {
          const { data: mov } = await supabase.from("crm_leads")
            .update({ etapa_id: alvo.id, etapa_desde: agora, atualizado_em: agora }).eq("id", leadId).select("id")
          if (mov?.length) {
            etapaNova = alvo.nome
            await registrar(supabase, leadId, "etapa", `Etapa: ${l.crm_etapas?.nome || "?"} → ${alvo.nome} (proposta enviada)`)
          }
        }
        // tarefa de retorno (não duplica se já tem uma aberta)
        const titulo = "Retornar ao cliente sobre a proposta"
        const { data: jaTem } = await supabase.from("crm_lead_tarefas").select("id").eq("lead_id", leadId).eq("titulo", titulo).eq("concluida", false).limit(1)
        if (!jaTem?.length) {
          retornoEm = diasUteisDepois(2)
          await supabase.from("crm_lead_tarefas").insert({ lead_id: leadId, titulo, vence_em: retornoEm })
        }
      }
      await supabase.from("crm_leads").update({ atualizado_em: agora }).eq("id", leadId)
    }
  }

  const primeiro = nome.trim().split(/\s+/)[0] || ""
  const mensagem = [
    `Olá${primeiro ? ` ${primeiro}` : ""}! Segue a proposta da sua estufa ArcoForte.`,
    `Valor total: ${brlProp.format(Number(prop.valor_total) || 0)}.`,
    validade ? `Proposta válida até ${validade}.` : "",
    "Qualquer dúvida, estou à disposição.",
  ].filter(Boolean).join("\n")

  // a tela da proposta chama router.refresh(); o quadro e o lead são páginas sempre atualizadas
  return { ok: true, dados: { leadId, telefone, mensagem, etapa: etapaNova, retornoEm } }
}
