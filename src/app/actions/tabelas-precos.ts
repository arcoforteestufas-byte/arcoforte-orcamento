"use server"

import { revalidatePath } from "next/cache"
import { createAdminClient, createClient, obterUsuario } from "@/utils/supabase/server"
import { lerPlanilhaTabela } from "@/lib/planilha-sensio"

/** Tabela de preços: preço = preço de venda do produto × (1 + margem/100) */
export type TabelaPreco = {
  id: string
  nome: string
  margem: number
  padrao: boolean
  ativa: boolean
  ordem: number
  atualizado_em: string | null
}

async function exigirAdmin() {
  const user = await obterUsuario()
  if (!user) throw new Error("Usuário não autenticado")
  if (user.user_metadata?.cargo !== "Administrador") throw new Error("Só administradores podem mexer nas tabelas de preços.")
  return user
}

function traduzirErro(msg: string) {
  if (/tabelas_precos|tabela_preco/.test(msg) && /does not exist|schema cache|Could not find/i.test(msg))
    return "As tabelas de preços ainda não existem neste banco. Rode o arquivo tabelas-precos.sql no Supabase e tente de novo."
  if (/duplicate|unique/i.test(msg)) return "Já existe uma tabela com esse nome."
  return msg
}

function revalidar() {
  revalidatePath("/produtos")
  revalidatePath("/produtos/tabelas-precos")
  revalidatePath("/orcamentos/novo")
}

const resultadoErro = (e: unknown) => ({ success: false as const, error: traduzirErro(e instanceof Error ? e.message : String(e)) })

/** Lista de tabelas. Vazia se o SQL ainda não foi rodado. */
export async function listarTabelasPrecos(somenteAtivas = false): Promise<TabelaPreco[]> {
  const supabase = await createClient()
  let q = supabase.from("tabelas_precos").select("id, nome, margem, padrao, ativa, ordem, atualizado_em")
    .order("padrao", { ascending: false }).order("ordem").order("nome")
  if (somenteAtivas) q = q.eq("ativa", true)
  const { data, error } = await q
  if (error) return []
  return (data || []).map(t => ({ ...t, margem: Number(t.margem) || 0 })) as TabelaPreco[]
}

export async function criarTabelaPreco(nome: string, margem: number) {
  try {
    await exigirAdmin()
    const n = nome.trim()
    if (!n) throw new Error("Informe o nome da tabela.")
    if (!isFinite(margem)) throw new Error("Margem inválida.")
    const admin = await createAdminClient()
    const { count } = await admin.from("tabelas_precos").select("id", { count: "exact", head: true })
    const { error } = await admin.from("tabelas_precos").insert({ nome: n, margem, ordem: count || 0, padrao: !count })
    if (error) throw new Error(error.message)
    revalidar()
    return { success: true as const }
  } catch (e) { return resultadoErro(e) }
}

export async function atualizarTabelaPreco(id: string, dados: { nome?: string; margem?: number; ativa?: boolean; ordem?: number }) {
  try {
    await exigirAdmin()
    const patch: Record<string, unknown> = { atualizado_em: new Date().toISOString() }
    if (dados.nome !== undefined) {
      if (!dados.nome.trim()) throw new Error("O nome não pode ficar vazio.")
      patch.nome = dados.nome.trim()
    }
    if (dados.margem !== undefined) {
      if (!isFinite(dados.margem) || dados.margem <= -100) throw new Error("Margem inválida.")
      patch.margem = dados.margem
    }
    if (dados.ativa !== undefined) patch.ativa = dados.ativa
    if (dados.ordem !== undefined) patch.ordem = dados.ordem
    const admin = await createAdminClient()
    const { error } = await admin.from("tabelas_precos").update(patch).eq("id", id)
    if (error) throw new Error(error.message)
    revalidar()
    return { success: true as const }
  } catch (e) { return resultadoErro(e) }
}

export async function definirTabelaPadrao(id: string) {
  try {
    await exigirAdmin()
    const admin = await createAdminClient()
    const { error: e1 } = await admin.from("tabelas_precos").update({ padrao: false }).eq("padrao", true)
    if (e1) throw new Error(e1.message)
    const { error: e2 } = await admin.from("tabelas_precos").update({ padrao: true, ativa: true }).eq("id", id)
    if (e2) throw new Error(e2.message)
    revalidar()
    return { success: true as const }
  } catch (e) { return resultadoErro(e) }
}

export async function excluirTabelaPreco(id: string) {
  try {
    await exigirAdmin()
    const admin = await createAdminClient()
    const { error } = await admin.from("tabelas_precos").delete().eq("id", id)
    if (error) throw new Error(error.message)
    revalidar()
    return { success: true as const }
  } catch (e) { return resultadoErro(e) }
}

/**
 * Importa o XLSX de uma tabela exportada do Sensio:
 * - acha a margem da tabela (coluna Margem %, ou calculada entre Preço da Tabela e Preço de Venda);
 * - se tiver a coluna Preço de Venda, atualiza o preço de venda dos produtos (a base de todas as tabelas)
 *   e cria os produtos que ainda não existem.
 * Cria a tabela se não existir uma com o mesmo nome; se existir, só atualiza a margem.
 */
export async function importarTabelaPreco(formData: FormData) {
  try {
    await exigirAdmin()
    const file = formData.get("file") as File | null
    if (!file) throw new Error("Nenhum arquivo enviado")
    const atualizarVenda = formData.get("atualizar_venda") !== "false"

    const planilha = lerPlanilhaTabela(Buffer.from(await file.arrayBuffer()))
    const nome = (String(formData.get("nome") || "").trim() || planilha.titulo || file.name.replace(/\.xlsx?$/i, "")).slice(0, 120)
    if (!nome) throw new Error("Informe o nome da tabela.")
    const admin = await createAdminClient()

    // 1) tabela + margem
    const { data: todas, error: errT } = await admin.from("tabelas_precos").select("id, nome, margem")
    if (errT) throw new Error(errT.message)
    const existente = (todas || []).find(t => t.nome.trim().toUpperCase() === nome.toUpperCase())
    const margem = planilha.margem ?? (existente ? Number(existente.margem) : 0)
    if (existente) {
      const { error } = await admin.from("tabelas_precos").update({ margem, atualizado_em: new Date().toISOString() }).eq("id", existente.id)
      if (error) throw new Error(error.message)
    } else {
      const { error } = await admin.from("tabelas_precos").insert({ nome, margem, ordem: (todas || []).length, padrao: !(todas || []).length })
      if (error) throw new Error(error.message)
    }

    // 2) preço de venda dos produtos (base de todas as tabelas)
    let atualizados = 0, criados = 0
    const comVenda = planilha.linhas.filter(l => l.venda !== null)
    if (atualizarVenda && comVenda.length) {
      const existentes = new Map<string, { descricao: string; unidade: string }>()
      for (let de = 0; ; de += 1000) {
        const { data, error } = await admin.from("produtos").select("codigo, descricao, unidade").order("codigo").range(de, de + 999)
        if (error) throw new Error(error.message)
        for (const p of data || []) existentes.set(String(p.codigo).trim(), { descricao: p.descricao, unidade: p.unidade })
        if (!data || data.length < 1000) break
      }
      const lote: { codigo: string; descricao: string; unidade: string; preco_unitario: number }[] = []
      for (const l of comVenda) {
        const p = existentes.get(l.codigo)
        if (p) { lote.push({ codigo: l.codigo, descricao: p.descricao, unidade: p.unidade, preco_unitario: l.venda! }); atualizados++ }
        else if (l.descricao) { lote.push({ codigo: l.codigo, descricao: l.descricao, unidade: l.unidade || "un", preco_unitario: l.venda! }); criados++ }
      }
      for (let i = 0; i < lote.length; i += 1000) {
        const { error } = await admin.from("produtos").upsert(lote.slice(i, i + 1000), { onConflict: "codigo" })
        if (error) throw new Error(`Erro ao gravar os preços de venda: ${error.message}`)
      }
    }

    revalidar()
    const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })
    const partes = [`"${nome}": margem ${fmt(margem)}%${planilha.margem === null ? " (não achei a margem na planilha; ajuste na tabela abaixo)" : ""}`]
    if (comVenda.length && atualizarVenda) partes.push(`preço de venda atualizado em ${atualizados} produto(s)`)
    if (criados) partes.push(`${criados} produto(s) novo(s) criado(s)`)
    if (!comVenda.length) partes.push("a planilha não tem a coluna Preço de Venda, então os preços dos produtos não mudaram")
    return { success: true as const, message: partes.join(" · ") }
  } catch (e) { return resultadoErro(e) }
}
