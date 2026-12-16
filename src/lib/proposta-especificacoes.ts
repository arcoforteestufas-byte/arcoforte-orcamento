/**
 * Especificações da proposta tiradas da lista de materiais do orçamento.
 * Antes a proposta usava textos fixos (filme 120 mic, tela Optinet, cabo de aço...)
 * mesmo quando o orçamento não tinha esses itens. Agora cada linha mostra o produto
 * que está no orçamento, ou diz que não tem.
 */
export type ItemParaProposta = { produto_descricao?: string; grupo_nome?: string; posicao_nome?: string }

const limpar = (s: string) => s.replace(/``/g, '"').replace(/\s+/g, " ").trim()

export function especificacoesDosItens(itens: ItemParaProposta[]) {
  const lista = itens.map(i => ({
    d: limpar(String(i.produto_descricao || "")).toUpperCase(),
    g: String(i.grupo_nome || "").toUpperCase(),
    p: String(i.posicao_nome || "").toUpperCase(),
  })).filter(i => i.d && i.d !== "PRODUTO NÃO ENCONTRADO")

  // descrições únicas que casam com o teste (no máximo 2, separadas por " / ")
  const achar = (teste: (i: { d: string; g: string; p: string }) => boolean, max = 2) => {
    const vistos: string[] = []
    for (const i of lista) if (teste(i) && !vistos.includes(i.d)) vistos.push(i.d)
    return vistos.slice(0, max).join(" / ")
  }
  const revestimento = (i: { d: string }) => /\b(FILME|TELA|SOMBRITE|PLASTICO|PLÁSTICO)\b/.test(i.d)

  // pedido importado do Sensio não tem grupo/posição: filme é a cobertura, tela/sombrite o fechamento
  const semGrupos = lista.length > 0 && lista.every(i => !i.g && !i.p)
  const cobertura = achar(i => revestimento(i) && /COBERTURA/.test(i.g + " " + i.p), 1)
    || (semGrupos ? achar(i => /\b(FILME|PLASTICO|PLÁSTICO)\b/.test(i.d), 1) : "")
  const lateral = achar(i => revestimento(i) && /FECHAMENTO|LATERAL|CORTINA/.test(i.g + " " + i.p) && !/FRENTE|FRONTAL|FUNDO|MEIA/.test(i.p), 1)
    || (semGrupos ? achar(i => /\b(TELA|SOMBRITE)\b/.test(i.d), 1) : "")
  const frontal = achar(i => revestimento(i) && /FRENTE|FRONTAL|FUNDO/.test(i.p), 1)
  const meiaLua = achar(i => revestimento(i) && /MEIA/.test(i.p), 1)
  const esticInterno = achar(i => /ESTICADOR/.test(i.d) && /INTERNO|M8\b/.test(i.d), 1)
  const esticExterno = achar(i => /ESTICADOR/.test(i.d) && /EXTERNO|M10\b/.test(i.d), 1)
  const cabo = achar(i => /CABO DE A[ÇC]O|\bCABO\b/.test(i.d), 1)

  return {
    arcoCalandrado: achar(i => /^ARCO\b/.test(i.d) && !/FRONTAL|DIVISA/.test(i.d)) || achar(i => /^ARCO\b/.test(i.d)) || "—",
    colunasExtremidades: achar(i => /^POSTE\b/.test(i.d) && !/CENTRAL/.test(i.d)) || "—",
    colunasCentral: achar(i => /^POSTE\b/.test(i.d) && /CENTRAL/.test(i.d)) || "NÃO SE APLICA",
    filmeCobertura: cobertura || "SEM COBERTURA",
    coberturaFilme: cobertura || "SEM COBERTURA",
    fechamentoLateral: lateral || "SEM FECHAMENTO",
    fechamentoFrontal: frontal || lateral || "SEM FECHAMENTO",
    fechamentoMeiaLua: meiaLua || frontal || "SEM FECHAMENTO",
    portaAcesso: achar(i => /PORTA/.test(i.d)) || "NÃO INCLUSA",
    lateralTubo: achar(i => /^LATERAL\b/.test(i.d), 1) || achar(i => /^CALHA\b/.test(i.d) && /LATERAL/.test(i.p), 1) || "—",
    centralCalha: achar(i => /^CALHA\b/.test(i.d), 1) || "NÃO SE APLICA",
    travasInternas: esticInterno ? (cabo ? `${esticInterno} + CABO` : esticInterno) : "NÃO INCLUSO",
    travasExternas: esticExterno || "NÃO INCLUSO",
    travamentoFrontal: achar(i => /^FRONTAL\b/.test(i.d), 1) || "TUBO RETANGULAR 50/30",
    molas: achar(i => /^MOLA\b/.test(i.d), 1) || "ZIG ZAG",
    temCabo: !!(cabo || esticInterno || esticExterno),
  }
}

/** Comprimento real (com o último vão menor) e o texto "12 VÃOS 4 MT + 1 VÃO 2 MT" */
export function comprimentoDaEstufa(param: Record<string, unknown>) {
  const nVaos = Number(param.n_vaos) || 0
  const vao = Number(param.vao) || 0
  const total = Number(param.comprimento_estufa) || (nVaos && vao ? nVaos * vao : 0)
  if (!total) return { total: 0, texto: "" }
  const ultimo = nVaos && vao ? Math.round((total - (nVaos - 1) * vao) * 100) / 100 : 0
  const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",")
  const texto = !nVaos || !vao ? ""
    : ultimo > 0 && Math.abs(ultimo - vao) > 0.001
      ? `${nVaos - 1} VÃOS ${fmt(vao)} MT + 1 VÃO ${fmt(ultimo)} MT`
      : `${nVaos} VÃOS ${fmt(vao)} MT`
  return { total: Math.round(total * 100) / 100, texto }
}

const sim = (v: unknown) => v === true || v === "true" || v === "SIM" || v === "sim" || v === 1 || v === "1"
const fmtN = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",")

/**
 * Descrição da proposta montada sozinha a partir do orçamento, ex.:
 * "14L x 50C x 4A, 2 módulos de 7 m, 12 vãos de 4 m + 1 de 2 m, arco simples, cobertura de filme, sem fechamento lateral, para tomate".
 * O vendedor pode editar; se apagar tudo, volta a usar esta.
 */
export function descricaoSugerida(param: Record<string, unknown> | null | undefined, cultura?: string | null) {
  const p = param || {}
  const nMod = Number(p.n_modulos) || 0
  const lMod = Number(p.largura_modulo) || 0
  const pd = Number(String(p.pe_direito ?? "").replace(",", ".")) || 0
  const { total: comp } = comprimentoDaEstufa(p)
  const nVaos = Number(p.n_vaos) || 0
  const vao = Number(p.vao) || 0
  const partes: string[] = []
  if (nMod && lMod && comp) partes.push(`${fmtN(nMod * lMod)}L x ${fmtN(comp)}C${pd ? ` x ${fmtN(pd)}A` : ""}`)
  if (nMod && lMod) partes.push(`${nMod} ${nMod === 1 ? "módulo" : "módulos"} de ${fmtN(lMod)} m`)
  if (nVaos && vao && comp) {
    const ultimo = Math.round((comp - (nVaos - 1) * vao) * 100) / 100
    partes.push(ultimo > 0 && Math.abs(ultimo - vao) > 0.001
      ? `${nVaos - 1} vãos de ${fmtN(vao)} m + 1 de ${fmtN(ultimo)} m`
      : `${nVaos} vãos de ${fmtN(vao)} m`)
  }
  if (p.tipo_arco) partes.push(`arco ${String(p.tipo_arco).toLowerCase()}`)
  if (sim(p.master_tipo_cobertura) && p.tipo_cobertura) partes.push(`cobertura de ${String(p.tipo_cobertura).toLowerCase()}`)
  if (sim(p.fechamento_lateral)) {
    const mat = String(p.tipo_fechamento_material || "").toLowerCase()
    partes.push(mat ? `fechamento lateral de ${mat}` : "com fechamento lateral")
  } else if (nMod) partes.push("sem fechamento lateral")
  if (sim(p.master_portas)) partes.push("com portas")
  if (cultura && String(cultura).trim()) partes.push(`para ${String(cultura).trim().toLowerCase()}`)
  return partes.join(", ")
}
