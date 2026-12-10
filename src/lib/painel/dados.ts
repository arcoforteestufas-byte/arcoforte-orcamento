import { cache } from "react"
// Dados do painel inicial. Lido com o cliente do usuário (RLS): cada um vê o que já pode ver no CRM.
import type { SupabaseClient } from "@supabase/supabase-js"

export type LeadPainel = {
  id: string; titulo: string; status: "aberto" | "ganho" | "perdido"
  valor: number; vendedor_id: string; funil_id: string; etapa_id: string
  origem_id: string | null; motivo_perda_id: string | null
  ganho_em: string | null; perdido_em: string | null; criado_em: string; etapa_desde: string
  proxima_acao_em: string | null; cidade: string | null; uf: string | null; cliente: string | null
}
export type EtapaPainel = { id: string; nome: string; cor: string; ordem: number; tipo: string; probabilidade: number; funil_id: string }
export type FunilPainel = { id: string; nome: string; cor: string; ordem: number; permite_ganho: boolean; funil_pai_id: string | null; ativo: boolean }
export type TarefaPainel = { id: string; titulo: string; vence_em: string | null; lead_id: string; lead: string; responsavel_id: string | null }
export type OrcamentoPainel = { id: string; valor: number; criado_em: string; vendedor_id: string | null; status: string; lead_id: string | null; cliente: string | null; insumos: boolean }

export const HOJE = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
/** "2026-12" do mês de uma data ISO, no fuso de Brasília */
export const mesDe = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date(iso))
export const diasEntre = (a: string, b: string) => Math.round((new Date(b + "T12:00:00").getTime() - new Date(a + "T12:00:00").getTime()) / 86400000)
export const dataLocal = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso))

async function todas<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>, max = 10000) {
  const out: T[] = []
  for (let de = 0; de < max; de += 1000) {
    const { data, error } = await consulta(de, de + 999)
    if (error || !data) break
    out.push(...data)
    if (data.length < 1000) break
  }
  return out
}

/** Carrega o CRM uma vez por requisição (o painel e as abas usam o mesmo resultado) */
export const carregarCrm = cache(async (supabase: SupabaseClient) => {
  const [leadsBrutos, etapasR, funisR, origensR, motivosR, usuariosR, configR, perdasR] = await Promise.all([
    todas<Record<string, any>>((de, ate) => supabase.from("crm_leads")
      .select("id, titulo, status, valor_estimado, valor_fechado, vendedor_id, funil_id, etapa_id, origem_id, motivo_perda_id, ganho_em, perdido_em, criado_em, etapa_desde, proxima_acao_em, cidade, uf, clientes(nome)")
      .order("criado_em", { ascending: false }).range(de, ate)),
    supabase.from("crm_etapas").select("id, nome, cor, ordem, tipo, probabilidade, funil_id").order("ordem"),
    supabase.from("crm_funis").select("*").order("ordem"),
    supabase.from("crm_origens").select("id, nome"),
    supabase.from("crm_motivos_perda").select("id, nome"),
    supabase.from("usuarios").select("id, nome"),
    supabase.from("crm_config").select("*").eq("id", 1).maybeSingle(),
    supabase.from("crm_lead_perdas").select("lead_id, perdido_em, funil_id, etapa_id, vendedor_id, motivo_perda_id, titulo, valor, origem_id, cidade, uf, lead_criado_em")
      .order("perdido_em", { ascending: false }).limit(10000),
  ])
  const leads: LeadPainel[] = leadsBrutos.map(l => ({
    id: l.id, titulo: l.titulo, status: l.status,
    valor: Number(l.status === "ganho" ? (l.valor_fechado ?? l.valor_estimado) : l.valor_estimado) || 0,
    vendedor_id: l.vendedor_id, funil_id: l.funil_id, etapa_id: l.etapa_id, origem_id: l.origem_id, motivo_perda_id: l.motivo_perda_id,
    ganho_em: l.ganho_em, perdido_em: l.perdido_em, criado_em: l.criado_em, etapa_desde: l.etapa_desde,
    proxima_acao_em: l.proxima_acao_em, cidade: l.cidade, uf: l.uf, cliente: l.clientes?.nome ?? null,
  }))
  // Cada perda é um registro (o lead "no perfil" perdido vai para a nutrição e volta a ficar aberto).
  // Sem a tabela (SQL ainda não rodado), vale o status atual do lead.
  const porId = new Map(leads.map(l => [l.id, l]))
  const perdas: LeadPainel[] = perdasR.error
    ? leads.filter(l => l.status === "perdido")
    : (perdasR.data || []).map((p: Record<string, any>) => {
      const l = porId.get(p.lead_id)
      return {
        id: p.lead_id, titulo: l?.titulo ?? p.titulo ?? "", status: "perdido" as const,
        valor: Number(p.valor ?? l?.valor) || 0, vendedor_id: p.vendedor_id ?? l?.vendedor_id ?? "",
        funil_id: p.funil_id ?? l?.funil_id ?? "", etapa_id: p.etapa_id ?? l?.etapa_id ?? "",
        origem_id: p.origem_id ?? l?.origem_id ?? null, motivo_perda_id: p.motivo_perda_id ?? null,
        ganho_em: null, perdido_em: p.perdido_em, criado_em: p.lead_criado_em ?? l?.criado_em ?? p.perdido_em,
        etapa_desde: p.perdido_em, proxima_acao_em: null,
        cidade: p.cidade ?? l?.cidade ?? null, uf: p.uf ?? l?.uf ?? null, cliente: l?.cliente ?? null,
      }
    })
  const funis: FunilPainel[] = (funisR.data || []).map((f: Record<string, any>) => ({
    id: f.id, nome: f.nome, cor: f.cor || "#d97021", ordem: f.ordem || 0, permite_ganho: !!f.permite_ganho, funil_pai_id: f.funil_pai_id || null, ativo: f.ativo !== false,
  }))
  return {
    leads,
    perdas,
    etapas: (etapasR.data || []) as EtapaPainel[],
    funis,
    origens: new Map((origensR.data || []).map((o: { id: string; nome: string }) => [o.id, o.nome])),
    motivos: new Map((motivosR.data || []).map((o: { id: string; nome: string }) => [o.id, o.nome])),
    usuarios: new Map((usuariosR.data || []).map((o: { id: string; nome: string }) => [o.id, o.nome])),
    diasParado: Number((configR.data as Record<string, any> | null)?.dias_alerta_parado) || 7,
  }
})

export async function carregarTarefas(supabase: SupabaseClient, ateDia: string, responsavel?: string) {
  let q = supabase.from("crm_lead_tarefas").select("id, titulo, vence_em, lead_id, responsavel_id, crm_leads(titulo)")
    .eq("concluida", false).lte("vence_em", ateDia).order("vence_em").limit(200)
  if (responsavel) q = q.eq("responsavel_id", responsavel)
  const { data } = await q
  return (data || []).map((t: Record<string, any>) => ({
    id: t.id, titulo: t.titulo, vence_em: t.vence_em, lead_id: t.lead_id, lead: t.crm_leads?.titulo || "", responsavel_id: t.responsavel_id,
  })) as TarefaPainel[]
}

export async function carregarOrcamentos(supabase: SupabaseClient, desdeISO: string, vendedor?: string) {
  const linhas = await todas<Record<string, any>>((de, ate) => {
    let q = supabase.from("orcamentos")
      .select("id, valor_total, criado_em, vendedor_id, status, lead_id, clientes(nome), tipo_orcamento:parametros_utilizados->>tipo_orcamento")
      .gte("criado_em", desdeISO)
    if (vendedor) q = q.eq("vendedor_id", vendedor)
    return q.order("criado_em", { ascending: false }).range(de, ate)
  }, 5000)
  return linhas.map(o => ({
    id: o.id, valor: Number(o.valor_total) || 0, criado_em: o.criado_em, vendedor_id: o.vendedor_id, status: o.status,
    lead_id: o.lead_id, cliente: o.clientes?.nome ?? null, insumos: o.tipo_orcamento === "insumos",
  })) as OrcamentoPainel[]
}

export async function carregarEntregas(supabase: SupabaseClient) {
  const hoje = HOJE()
  const [entregasR, viagensR] = await Promise.all([
    supabase.from("ent_entregas").select("id, status, destinatario, cidade, uf, entregue_em, viagem_id, chegada_prevista").limit(3000),
    supabase.from("ent_viagens").select("id, titulo, saida_prevista, retorno_previsto, status").in("status", ["planejada", "em_rota"]).order("saida_prevista").limit(50),
  ])
  if (entregasR.error) return null
  const entregas = (entregasR.data || []) as { id: string; status: string; destinatario: string; cidade: string | null; uf: string | null; entregue_em: string | null; viagem_id: string | null; chegada_prevista: string | null }[]
  const mes = hoje.slice(0, 7)
  const viagens = (viagensR.data || []) as { id: string; titulo: string | null; saida_prevista: string; retorno_previsto: string | null; status: string }[]
  return {
    aProgramar: entregas.filter(e => e.status === "a_programar"),
    programadas: entregas.filter(e => e.status === "programada").length,
    emRota: entregas.filter(e => e.status === "em_rota").length,
    entreguesMes: entregas.filter(e => e.status === "entregue" && e.entregue_em && dataLocal(e.entregue_em).slice(0, 7) === mes).length,
    viagens: viagens.map(v => ({ ...v, paradas: entregas.filter(e => e.viagem_id === v.id && e.status !== "cancelada").length })),
  }
}

// ---------------------------------------------------------------- contas

/** `perdas` = registros de perda (carregarCrm().perdas, já filtrados como os leads) */
export function resumoPeriodo(leads: LeadPainel[], mes: string, perdas: LeadPainel[] = leads.filter(l => l.status === "perdido")) {
  const ganhos = leads.filter(l => l.status === "ganho" && l.ganho_em && mesDe(l.ganho_em) === mes)
  const perdidos = perdas.filter(l => l.perdido_em && mesDe(l.perdido_em) === mes)
  const novos = leads.filter(l => mesDe(l.criado_em) === mes)
  const vendido = ganhos.reduce((s, l) => s + l.valor, 0)
  return { ganhos, perdidos, novos, vendido, ticket: ganhos.length ? vendido / ganhos.length : 0 }
}

/** Taxa de conversão dos leads fechados nos últimos N dias (ganhos / (ganhos + perdidos)) */
export function conversao(leads: LeadPainel[], dias = 90, perdas: LeadPainel[] = leads.filter(l => l.status === "perdido")) {
  const desde = new Date(Date.now() - dias * 86400000).toISOString()
  const g = leads.filter(l => l.status === "ganho" && l.ganho_em && l.ganho_em >= desde).length
  const p = perdas.filter(l => l.perdido_em && l.perdido_em >= desde).length
  return { taxa: g + p ? g / (g + p) : null, ganhos: g, perdidos: p }
}

export function mesesAtras(n: number) {
  const [y, m] = HOJE().split("-").map(Number)
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1))
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
  })
}
export const nomeMes = (ym: string, curto = true) => {
  const [y, m] = ym.split("-").map(Number)
  return new Intl.DateTimeFormat("pt-BR", { month: curto ? "short" : "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15))).replace(".", "")
}

/** Leads ganhos, perdidos e novos num intervalo de datas locais (inclusive) */
export function resumoIntervalo(leads: LeadPainel[], de: string, ate: string, perdas: LeadPainel[] = leads.filter(l => l.status === "perdido")) {
  const dentro = (iso: string | null) => { if (!iso) return false; const d = dataLocal(iso); return d >= de && d <= ate }
  const ganhos = leads.filter(l => l.status === "ganho" && dentro(l.ganho_em))
  const perdidos = perdas.filter(l => dentro(l.perdido_em))
  const novos = leads.filter(l => dentro(l.criado_em))
  const vendido = ganhos.reduce((s, l) => s + l.valor, 0)
  return { ganhos, perdidos, novos, vendido, ticket: ganhos.length ? vendido / ganhos.length : 0 }
}

/** Busca em lotes (para .in() com muitos ids) */
export async function emLotes<T>(ids: string[], buscar: (lote: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>, tamanho = 150) {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += tamanho) {
    const { data } = await buscar(ids.slice(i, i + tamanho))
    out.push(...(data || []))
  }
  return out
}
