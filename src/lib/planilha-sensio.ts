import * as XLSX from "xlsx"

/** Texto sem acento, minúsculo e sem espaços extras */
export function normalizarTexto(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()
}

/** Número em formato brasileiro ou americano: "1.234,56", "R$ 0,85", 12.5 */
export function numeroBR(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null
  if (typeof v === "number") return isFinite(v) ? v : null
  let s = String(v).replace(/[R$\s]/g, "")
  if (!s) return null
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".")
  const n = parseFloat(s)
  return isNaN(n) ? null : n
}

export type LinhaPreco = { codigo: string; descricao: string; unidade: string; preco: number }

export type PlanilhaPrecos = {
  linhas: LinhaPreco[]
  /** Texto que aparece acima do cabeçalho (o Sensio às vezes põe o nome da tabela ali) */
  titulo: string | null
  colunas: { codigo: string; descricao?: string; unidade?: string; preco: string }
}

const ehCodigo = (n: string) =>
  n === "codigo sku" || n === "codigo" || /^(cod\.?|sku|codigo do produto|cod\.? produto|codigo produto|referencia|ref\.?)$/.test(n)
const ehDescricao = (n: string) => n === "descricao" || n === "nome" || n === "item" || n === "produto" || n.startsWith("descricao") || n === "nome do produto"
const ehUnidade = (n: string) => n === "unidade" || n === "un." || n === "un" || n === "und" || n === "unid." || n === "unid"
const ehPreco = (n: string) => (n.includes("preco") || n.includes("valor")) && !n.includes("custo") && !n.includes("total")

/**
 * Lê a tabela de preços exportada do Sensio (ou outra planilha com código + preço).
 * Acha a linha de cabeçalho sozinha, mesmo que tenha título ou linhas em branco acima dela.
 */
export function lerPlanilhaPrecos(buffer: Buffer | ArrayBuffer): PlanilhaPrecos {
  const wb = XLSX.read(buffer, { type: buffer instanceof ArrayBuffer ? "array" : "buffer" })
  let ultimoErro = "A planilha está vazia."
  for (const nomeAba of wb.SheetNames) {
    const matriz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nomeAba], { header: 1, defval: "", raw: true })
    if (!matriz.length) continue

    // cabeçalho = primeira linha (das 30 primeiras) que tem coluna de código e de preço
    let iCab = -1
    for (let i = 0; i < Math.min(30, matriz.length); i++) {
      const cel = (matriz[i] || []).map(c => normalizarTexto(String(c ?? "")))
      if (cel.some(ehCodigo) && cel.some(ehPreco)) { iCab = i; break }
    }
    if (iCab < 0) {
      const primeira = (matriz.find(l => (l || []).some(c => String(c ?? "").trim())) || []).map(c => String(c ?? "").trim()).filter(Boolean)
      ultimoErro = `Não achei as colunas de código e preço. Primeira linha da planilha: ${primeira.join(", ")}`
      continue
    }

    const cab = (matriz[iCab] || []).map(c => String(c ?? "").trim())
    const norm = cab.map(normalizarTexto)
    const idx = (teste: (n: string) => boolean) => norm.findIndex(teste)
    const iCod = idx(n => n === "codigo sku" || n === "codigo") >= 0 ? idx(n => n === "codigo sku" || n === "codigo") : idx(ehCodigo)
    const iDesc = idx(ehDescricao)
    const iUn = idx(ehUnidade)
    // várias colunas de preço: prefere a de venda / unitário
    const precos = norm.map((n, i) => ({ n, i })).filter(c => ehPreco(c.n))
    const iPreco = (precos.find(c => c.n.includes("venda")) || precos.find(c => c.n.includes("unit")) || precos[0]).i

    const titulo = matriz.slice(0, iCab).flat().map(c => String(c ?? "").trim()).filter(Boolean).join(" ").slice(0, 120) || null

    const linhas: LinhaPreco[] = []
    for (const l of matriz.slice(iCab + 1)) {
      const codigo = String(l?.[iCod] ?? "").trim()
      if (!codigo) continue
      const preco = numeroBR(l?.[iPreco])
      if (preco === null) continue
      if (preco >= 99999999) throw new Error(`O produto ${codigo} tem um preço grande demais (${l?.[iPreco]}). Verifique a planilha.`)
      linhas.push({
        codigo,
        descricao: iDesc >= 0 ? String(l?.[iDesc] ?? "").trim() : "",
        unidade: iUn >= 0 ? String(l?.[iUn] ?? "").trim() : "",
        preco: Math.round(preco * 100) / 100,
      })
    }
    if (!linhas.length) { ultimoErro = `Achei o cabeçalho, mas nenhuma linha com código e preço (coluna de preço: "${cab[iPreco]}").`; continue }

    // código repetido: fica a última linha
    const porCodigo = new Map(linhas.map(l => [l.codigo, l]))
    return {
      linhas: Array.from(porCodigo.values()),
      titulo,
      colunas: { codigo: cab[iCod], descricao: iDesc >= 0 ? cab[iDesc] : undefined, unidade: iUn >= 0 ? cab[iUn] : undefined, preco: cab[iPreco] },
    }
  }
  throw new Error(ultimoErro)
}
