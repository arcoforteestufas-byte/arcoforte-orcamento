export type TipoOrcamento = "estufa" | "insumos"

/** O orçamento é de insumos? (coluna tipo; parametros_utilizados.tipo_orcamento vale se o SQL ainda não foi rodado) */
export function ehOrcamentoInsumos(orc: { tipo?: string | null; parametros_utilizados?: { tipo_orcamento?: string } | null } | null | undefined) {
  return orc?.tipo === "insumos" || orc?.parametros_utilizados?.tipo_orcamento === "insumos"
}

export const ROTULO_TIPO_ORCAMENTO: Record<TipoOrcamento, string> = {
  estufa: "Estufa",
  insumos: "Insumos",
}
