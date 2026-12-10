type Valores = { valor_total?: number | null; desconto?: number | string | null; frete?: number | string | null; desconto_frete?: number | string | null; outras_despesas?: number | string | null }
const n = (v: unknown) => Number(v) || 0

/** Frete que o cliente paga: frete − desconto no frete (nunca negativo) */
export function freteLiquidoOrcamento(o: Valores) {
  return Math.max(0, Math.round((n(o.frete) - n(o.desconto_frete)) * 100) / 100)
}

/**
 * Total para o cliente: itens − desconto nos produtos + frete − desconto no frete + outras despesas.
 * É a mesma conta no fechamento do orçamento, na negociação do CRM, na proposta e no PDF.
 */
export function totalLiquidoOrcamento(o: Valores) {
  return Math.round((n(o.valor_total) - n(o.desconto) + freteLiquidoOrcamento(o) + n(o.outras_despesas)) * 100) / 100
}
