"use server"

import { revalidatePath } from "next/cache"
import { createAdminClient, createClient, obterUsuario } from "@/utils/supabase/server"
import { lerPlanilhaPrecos } from "@/lib/planilha-sensio"

export type TabelaPreco = {
  id: string
  nome: string
  padrao: boolean
  ativa: boolean
  ordem: number
  qtd_itens: number
  arquivo: string | null
  importada_em: string | null
}

async function exigirAdmin() {
  const user = await obterUsuario()
  if (!user) throw new Error("Usuário não autenticado")
  if (user.user_metadata?.cargo !== "Administrador") throw new Error("Só administradores podem mexer nas tabelas de preços.")
  return user
}

function erroTabelaFaltando(msg: string) {
  return /tabelas_precos|tabela_precos_itens|tabela_preco_id/.test(msg) && /does not exist|schema cache|Could not find/i.test(msg)
    ? "As tabelas de preços ainda não existem neste banco. Rode o arquivo tabelas-precos.sql no Supabase e tente de novo."
    : msg
}

function revalidar() {
  revalidatePath("/produtos")
  revalidatePath("/produtos/tabelas-precos")
  revalidatePath("/orcamentos/novo")
}

/** Lista de tabelas (para a tela de tabelas e para o orçamento). Vazia se o SQL ainda não foi rodado. */
export async function listarTabelasPrecos(somenteAtivas = false): Promise<TabelaPreco[]> {
  const supabase = await createClient()
  let q = supabase.from("tabelas_precos").select("id, nome, padrao, ativa, ordem, qtd_itens, arquivo, importada_em")
    .order("padrao", { ascending: false }).order("ordem").order("nome")
  if (somenteAtivas) q = q.eq("ativa", true)
  const { data, error } = await q
  if (error) return []
  return (data || []) as TabelaPreco[]
}

/** Preço de cada produto (código → preço) numa tabela */
export async function precosDaTabela(tabelaId: string): Promise<Record<string, number>> {
  const user = await obterUsuario()
  if (!user) throw new Error("Usuário não autenticado")
  const supabase = await createClient()
  const mapa: Record<string, number> = {}
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from("tabela_precos_itens").select("produto_codigo, preco")
      .eq("tabela_id", tabelaId).order("produto_codigo").range(de, de + 999)
    if (error) throw new Error(erroTabelaFaltando(error.message))
    for (const r of data || []) mapa[String(r.produto_codigo)] = Number(r.preco) || 0
    if (!data || data.length < 1000) break
  }
  return mapa
}

/** Grava os preços da tabela padrão em produtos.preco_unitario (o que o resto do sistema usa) */
async function copiarParaProdutos(admin: Awaited<ReturnType<typeof createAdminClient>>, precos: Map<string, number>) {
  const existentes: { codigo: string; descricao: string; unidade: string }[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await admin.from("produtos").select("codigo, descricao, unidade").order("codigo").range(de, de + 999)
    if (error) throw new Error(error.message)
    existentes.push(...((data || []) as typeof existentes))
    if (!data || data.length < 1000) break
  }
  const lote = existentes.filter(p => precos.has(String(p.codigo)))
    .map(p => ({ codigo: p.codigo, descricao: p.descricao, unidade: p.unidade, preco_unitario: precos.get(String(p.codigo))! }))
  for (let i = 0; i < lote.length; i += 1000) {
    const { error } = await admin.from("produtos").upsert(lote.slice(i, i + 1000), { onConflict: "codigo" })
    if (error) throw new Error(error.message)
  }
  return lote.length
}

/**
 * Importa um XLSX exportado do Sensio como uma tabela de preços.
 * Se já existe tabela com o mesmo nome, troca os preços dela.
 * Produtos que ainda não existem no cadastro são criados.
 */
export async function importarTabelaPreco(formData: FormData) {
  try {
    await exigirAdmin()
    const file = formData.get("file") as File | null
    if (!file) throw new Error("Nenhum arquivo enviado")
    const padrao = formData.get("padrao") === "true"

    const planilha = lerPlanilhaPrecos(Buffer.from(await file.arrayBuffer()))
    const nome = (String(formData.get("nome") || "").trim() || planilha.titulo || file.name.replace(/\.xlsx?$/i, "")).slice(0, 120)
    if (!nome) throw new Error("Informe o nome da tabela.")

    const admin = await createAdminClient()

    // 1) tabela (acha pelo nome, sem diferenciar maiúscula)
    const { data: todas, error: errT } = await admin.from("tabelas_precos").select("id, nome")
    if (errT) throw new Error(erroTabelaFaltando(errT.message))
    let tabelaId = (todas || []).find(t => t.nome.trim().toUpperCase() === nome.toUpperCase())?.id as string | undefined
    if (padrao) {
      const { error } = await admin.from("tabelas_precos").update({ padrao: false }).eq("padrao", true)
      if (error) throw new Error(error.message)
    }
    const dadosTabela = { nome, arquivo: file.name, importada_em: new Date().toISOString(), qtd_itens: planilha.linhas.length, ...(padrao ? { padrao: true } : {}) }
    if (tabelaId) {
      const { error } = await admin.from("tabelas_precos").update(dadosTabela).eq("id", tabelaId)
      if (error) throw new Error(error.message)
    } else {
      const { data, error } = await admin.from("tabelas_precos").insert({ ...dadosTabela, ordem: (todas || []).length }).select("id").single()
      if (error) throw new Error(error.message)
      tabelaId = data.id as string
    }

    // 2) produtos que ainda não existem no cadastro
    const codigosExistentes = new Set<string>()
    for (let de = 0; ; de += 1000) {
      const { data, error } = await admin.from("produtos").select("codigo").order("codigo").range(de, de + 999)
      if (error) throw new Error(error.message)
      for (const p of data || []) codigosExistentes.add(String(p.codigo).trim())
      if (!data || data.length < 1000) break
    }
    const novos = planilha.linhas.filter(l => !codigosExistentes.has(l.codigo) && l.descricao)
      .map(l => ({ codigo: l.codigo, descricao: l.descricao, unidade: l.unidade || "un", preco_unitario: l.preco }))
    for (let i = 0; i < novos.length; i += 1000) {
      const { error } = await admin.from("produtos").insert(novos.slice(i, i + 1000))
      if (error) throw new Error(`Erro ao criar produtos novos: ${error.message}`)
    }
    const semCadastro = planilha.linhas.filter(l => !codigosExistentes.has(l.codigo) && !l.descricao).length

    // 3) preços da tabela (troca todos)
    const { error: errDel } = await admin.from("tabela_precos_itens").delete().eq("tabela_id", tabelaId)
    if (errDel) throw new Error(errDel.message)
    const itens = planilha.linhas.map(l => ({ tabela_id: tabelaId, produto_codigo: l.codigo, preco: l.preco }))
    for (let i = 0; i < itens.length; i += 1000) {
      const { error } = await admin.from("tabela_precos_itens").insert(itens.slice(i, i + 1000))
      if (error) throw new Error(`Erro ao gravar os preços: ${error.message}`)
    }

    // 4) tabela padrão: o preço do cadastro de produtos acompanha
    let atualizadosProduto = 0
    if (padrao) atualizadosProduto = await copiarParaProdutos(admin, new Map(planilha.linhas.map(l => [l.codigo, l.preco])))

    revalidar()
    const partes = [`"${nome}": ${planilha.linhas.length} preços importados`]
    if (novos.length) partes.push(`${novos.length} produto(s) novo(s) criado(s)`)
    if (padrao) partes.push(`preço do cadastro atualizado em ${atualizadosProduto} produto(s)`)
    if (semCadastro) partes.push(`${semCadastro} código(s) sem descrição e sem cadastro (preço guardado, mas não aparecem no orçamento)`)
    return { success: true as const, message: partes.join(" · "), coluna: planilha.colunas.preco }
  } catch (e: unknown) {
    return { success: false as const, error: e instanceof Error ? e.message : String(e) }
  }
}

export async function atualizarTabelaPreco(id: string, dados: { nome?: string; ativa?: boolean; ordem?: number }) {
  try {
    await exigirAdmin()
    const admin = await createAdminClient()
    const patch: Record<string, unknown> = {}
    if (dados.nome !== undefined) {
      const nome = dados.nome.trim()
      if (!nome) throw new Error("O nome não pode ficar vazio.")
      patch.nome = nome
    }
    if (dados.ativa !== undefined) patch.ativa = dados.ativa
    if (dados.ordem !== undefined) patch.ordem = dados.ordem
    const { error } = await admin.from("tabelas_precos").update(patch).eq("id", id)
    if (error) throw new Error(/duplicate|unique/i.test(error.message) ? "Já existe uma tabela com esse nome." : error.message)
    revalidar()
    return { success: true as const }
  } catch (e: unknown) {
    return { success: false as const, error: e instanceof Error ? e.message : String(e) }
  }
}

/** Marca a tabela como padrão e copia os preços dela para o cadastro de produtos */
export async function definirTabelaPadrao(id: string) {
  try {
    await exigirAdmin()
    const admin = await createAdminClient()
    const { error: e1 } = await admin.from("tabelas_precos").update({ padrao: false }).eq("padrao", true)
    if (e1) throw new Error(e1.message)
    const { error: e2 } = await admin.from("tabelas_precos").update({ padrao: true, ativa: true }).eq("id", id)
    if (e2) throw new Error(e2.message)
    const mapa = await precosDaTabela(id)
    const n = await copiarParaProdutos(admin, new Map(Object.entries(mapa)))
    revalidar()
    return { success: true as const, message: `Tabela padrão trocada. Preço do cadastro atualizado em ${n} produto(s).` }
  } catch (e: unknown) {
    return { success: false as const, error: e instanceof Error ? e.message : String(e) }
  }
}

export async function excluirTabelaPreco(id: string) {
  try {
    await exigirAdmin()
    const admin = await createAdminClient()
    const { error } = await admin.from("tabelas_precos").delete().eq("id", id)
    if (error) throw new Error(error.message)
    revalidar()
    return { success: true as const }
  } catch (e: unknown) {
    return { success: false as const, error: e instanceof Error ? e.message : String(e) }
  }
}
