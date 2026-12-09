/** Número em formato brasileiro ou americano: "1.234,56", "R$ 0,85", "3,00%", 12.5 */
export function numeroBR(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null
  if (typeof v === "number") return isFinite(v) ? v : null
  let s = String(v).replace(/[R$\s%]/g, "")
  if (!s) return null
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".")
  const n = parseFloat(s)
  return isNaN(n) ? null : n
}

/** Preço na tabela = preço de venda × (1 + margem/100), arredondado no centavo (igual ao Sensio) */
export function precoComMargem(precoVenda: number, margem: number) {
  return Math.round((precoVenda * (1 + (margem || 0) / 100) + Number.EPSILON) * 100) / 100
}
