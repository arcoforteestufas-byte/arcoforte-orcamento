/** Tela que abre depois do login (e para onde volta quem abre uma tela que não pode). */
export function paginaInicial(cargo: unknown): string {
  switch (String(cargo || "")) {
    case "Vendedor": return "/" // painel do vendedor
    case "SDR": return "/crm" // abre no funil de SDR
    case "Logística": return "/entregas?aba=vendas"
    case "Expedição": return "/expedicao"
    default: return "/orcamentos"
  }
}
