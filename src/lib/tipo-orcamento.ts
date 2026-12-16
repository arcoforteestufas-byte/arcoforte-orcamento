export type TipoOrcamento = "estufa" | "insumos"

/** O orçamento é de insumos? (coluna tipo; parametros_utilizados.tipo_orcamento vale se o SQL ainda não foi rodado) */
export function ehOrcamentoInsumos(orc: { tipo?: string | null; parametros_utilizados?: { tipo_orcamento?: string } | null } | null | undefined) {
  return orc?.tipo === "insumos" || orc?.parametros_utilizados?.tipo_orcamento === "insumos"
}

/** Frete "Cliente retira na fábrica": não tem endereço nem data de entrega */
export function ehRetirada(tipoFrete: string | null | undefined) {
  return /retira/i.test(String(tipoFrete || ""))
}

export const ROTULO_TIPO_ORCAMENTO: Record<TipoOrcamento, string> = {
  estufa: "Estufa",
  insumos: "Insumos",
}
