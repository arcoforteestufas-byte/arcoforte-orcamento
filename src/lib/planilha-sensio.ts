import * as XLSX from "xlsx"

/** Texto sem acento, minúsculo e sem espaços extras */
export function normalizarTexto(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()
}

import { numeroBR } from "./tabela-preco"
export { numeroBR, precoComMargem } from "./tabela-preco"

export type LinhaTabela = { codigo: string; descricao: string; unidade: string; venda: number | null; tabela: number | null; margem: number | null }

export type PlanilhaTabela = {
  linhas: LinhaTabela[]
  /** Margem da tabela: a que mais aparece nas linhas (ou a calculada entre preço da tabela e preço de venda) */
  margem: number | null
  titulo: string | null
  colunas: Record<string, string>
}

const ehCodigo = (n: string) =>
  n === "codigo sku" || n === "codigo" || /^(cod\.?|sku|codigo do produto|cod\.? produto|codigo produto|referencia|ref\.?)$/.test(n)
const ehDescricao = (n: string) => n === "descricao" || n === "nome" || n === "item" || n === "produto" || n.startsWith("descricao") || n === "nome do produto"
const ehUnidade = (n: string) => n === "unidade" || n === "un." || n === "un" || n === "und" || n === "unid." || n === "unid"
const ehValor = (n: string) => (n.includes("preco") || n.includes("valor")) && !n.includes("custo") && !n.includes("total")
const ehVenda = (n: string) => ehValor(n) && n.includes("venda") && !n.includes("tabela")
const ehPrecoTabela = (n: string) => ehValor(n) && !ehVenda(n)
const ehMargem = (n: string) => n.includes("margem")

function maisFrequente(valores: number[]) {
  const cont = new Map<number, number>()
  for (const v of valores) cont.set(v, (cont.get(v) || 0) + 1)
  let melhor: number | null = null, n = 0
  for (const [v, c] of cont) if (c > n) { melhor = v; n = c }
  return melhor
}

/**
 * Lê uma tabela de preços exportada do Sensio.
 * Aceita código numa coluna própria ou dentro do item ("3000 - ARCO CALANDRADO ...").
 * Colunas reconhecidas: Preço de Venda (Atual), Margem %, Preço da Tabela.
 */
export function lerPlanilhaTabela(buffer: Buffer | ArrayBuffer): PlanilhaTabela {
  const wb = XLSX.read(buffer, { type: buffer instanceof ArrayBuffer ? "array" : "buffer" })
  let ultimoErro = "A planilha está vazia."
  for (const nomeAba of wb.SheetNames) {
    const matriz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nomeAba], { header: 1, defval: "", raw: true })
    if (!matriz.length) continue

    let iCab = -1
    for (let i = 0; i < Math.min(30, matriz.length); i++) {
      const cel = (matriz[i] || []).map(c => normalizarTexto(String(c ?? "")))
      if ((cel.some(ehCodigo) || cel.some(ehDescricao)) && (cel.some(ehValor) || cel.some(ehMargem))) { iCab = i; break }
    }
    if (iCab < 0) {
      const primeira = (matriz.find(l => (l || []).some(c => String(c ?? "").trim())) || []).map(c => String(c ?? "").trim()).filter(Boolean)
      ultimoErro = `Não achei as colunas de produto e preço. Primeira linha da planilha: ${primeira.join(", ")}`
      continue
    }

    const cab = (matriz[iCab] || []).map(c => String(c ?? "").trim())
    const norm = cab.map(normalizarTexto)
    const idx = (t: (n: string) => boolean) => norm.findIndex(t)
    const iCod = idx(n => n === "codigo sku" || n === "codigo") >= 0 ? idx(n => n === "codigo sku" || n === "codigo") : idx(ehCodigo)
    const iDesc = idx(ehDescricao)
    const iUn = idx(ehUnidade)
    const iVenda = idx(ehVenda)
    const iTab = idx(n => ehPrecoTabela(n) && n.includes("tabela")) >= 0 ? idx(n => ehPrecoTabela(n) && n.includes("tabela")) : idx(ehPrecoTabela)
    const iMarg = idx(ehMargem)
    if (iCod < 0 && iDesc < 0) { ultimoErro = "Não achei a coluna de código nem a de item."; continue }

    const linhas: LinhaTabela[] = []
    for (const l of matriz.slice(iCab + 1)) {
      let codigo = iCod >= 0 ? String(l?.[iCod] ?? "").trim() : ""
      let descricao = iDesc >= 0 ? String(l?.[iDesc] ?? "").trim() : ""
      // "3000 - ARCO CALANDRADO 3 MTS" → código 3000
      if (!codigo && descricao) {
        const m = descricao.match(/^\s*([A-Za-z0-9.\-_/]+)\s+-\s+(.+)$/)
        if (m) { codigo = m[1]; descricao = m[2].trim() }
      }
      if (!codigo) continue
      const venda = iVenda >= 0 ? numeroBR(l?.[iVenda]) : null
      const tabela = iTab >= 0 ? numeroBR(l?.[iTab]) : null
      const margem = iMarg >= 0 ? numeroBR(l?.[iMarg]) : null
      if (venda === null && tabela === null && margem === null) continue
      for (const v of [venda, tabela]) if (v !== null && v >= 99999999) throw new Error(`O produto ${codigo} tem um preço grande demais (${v}). Verifique a planilha.`)
      linhas.push({ codigo, descricao, unidade: iUn >= 0 ? String(l?.[iUn] ?? "").trim() : "", venda, tabela, margem })
    }
    if (!linhas.length) { ultimoErro = "Achei o cabeçalho, mas nenhuma linha com código e preço."; continue }
    const porCodigo = Array.from(new Map(linhas.map(l => [l.codigo, l])).values())

    let margem = maisFrequente(porCodigo.filter(l => l.margem !== null).map(l => Math.round(l.margem! * 1000) / 1000))
    if (margem === null) {
      margem = maisFrequente(porCodigo.filter(l => l.venda && l.tabela).map(l => Math.round((l.tabela! / l.venda! - 1) * 10000) / 100))
    }

    const colunas: Record<string, string> = {}
    for (const [k, i] of Object.entries({ codigo: iCod, item: iDesc, unidade: iUn, venda: iVenda, tabela: iTab, margem: iMarg })) if (i >= 0) colunas[k] = cab[i]
    const titulo = matriz.slice(0, iCab).flat().map(c => String(c ?? "").trim()).filter(Boolean).join(" ").slice(0, 120) || null
    return { linhas: porCodigo, margem, titulo, colunas }
  }
  throw new Error(ultimoErro)
}
