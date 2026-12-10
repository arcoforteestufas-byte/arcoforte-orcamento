/**
 * Total para o cliente: itens − desconto + frete + outras despesas.
 * É a mesma conta no fechamento do orçamento, na negociação do CRM, na proposta e no PDF.
 */
export function totalLiquidoOrcamento(o: { valor_total?: number | null; desconto?: number | string | null; frete?: number | string | null; outras_despesas?: number | string | null }) {
  const n = (v: unknown) => Number(v) || 0
  return Math.round((n(o.valor_total) - n(o.desconto) + n(o.frete) + n(o.outras_despesas)) * 100) / 100
}
