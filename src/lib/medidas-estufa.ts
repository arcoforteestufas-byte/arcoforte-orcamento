/**
 * Medidas da estufa (as mesmas chaves de parametros_utilizados do orçamento rápido).
 *
 * O pedido importado do Sensio só tem a lista de produtos, sem as medidas. Para a proposta,
 * a descrição, o croqui e o CRM (área do lead) as medidas são estimadas pelos produtos
 * (arcos, postes, calha, dorsal, laterais) e o vendedor confere na negociação.
 */
export type MedidasEstufa = {
  n_modulos: number
  largura_modulo: number
  n_vaos: number
  vao: number
  comprimento_estufa: number
  /** último vão de outro tamanho (0 = igual aos outros) */
  vao_ultimo?: number
  pe_direito: number | null
  tipo_arco?: string
}

export type ItemParaMedidas = { descricao: string; quantidade: number }

const num = (v: unknown) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0
  const n = Number(String(v ?? "").replace(",", "."))
  return Number.isFinite(n) ? n : 0
}
const limpar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/``|"/g, " ").replace(/\s+/g, " ").trim()
/** "ARCO CALANDRADO 8MTS 2X1,25MM" → 8 ; "DORSAL 2 C/ EMENDA 6MTS" → 6 */
const metrosNaDescricao = (d: string) => {
  const m = d.match(/(\d+(?:[.,]\d+)?)\s*(?:MTS|MT|M)\b/)
  return m ? num(m[1]) : 0
}

/** As medidas que já estão no orçamento (null se faltar o básico) */
export function medidasDosParametros(p: Record<string, unknown> | null | undefined): MedidasEstufa | null {
  if (!p) return null
  const nM = num(p.n_modulos), lM = num(p.largura_modulo), nV = num(p.n_vaos), vao = num(p.vao)
  if (!nM || !lM || !nV || !vao) return null
  const comp = num(p.comprimento_estufa) || nV * vao
  const pd = num(p.pe_direito)
  return {
    n_modulos: nM, largura_modulo: lM, n_vaos: nV, vao, comprimento_estufa: comp,
    vao_ultimo: num(p.vao_ultimo) || undefined, pe_direito: pd || null,
    tipo_arco: p.tipo_arco ? String(p.tipo_arco) : undefined,
  }
}

/** Monta n_vaos / vao_ultimo a partir do comprimento e do vão (último vão até 4 m) */
export function completarMedidas(m: { n_modulos: number; largura_modulo: number; comprimento_estufa: number; vao: number; pe_direito: number | null; tipo_arco?: string }): MedidasEstufa {
  const vao = m.vao >= 3.5 ? 4 : 3
  const comp = Math.round(m.comprimento_estufa * 100) / 100
  let nV = Math.max(1, Math.floor(comp / vao + 1e-9))
  let resto = Math.round((comp - nV * vao) * 100) / 100
  // sobra pequena: junta no último vão (até 4 m); senão vira um vão a mais, menor
  let ultimo = 0
  if (resto > 0.001) {
    if (vao + resto <= 4 + 1e-9) ultimo = Math.round((vao + resto) * 100) / 100
    else { nV += 1; ultimo = resto }
  }
  if (ultimo && Math.abs(ultimo - vao) < 0.001) ultimo = 0
  return {
    n_modulos: Math.max(1, Math.round(m.n_modulos)), largura_modulo: m.largura_modulo,
    n_vaos: nV, vao, comprimento_estufa: comp, vao_ultimo: ultimo || undefined,
    pe_direito: m.pe_direito, tipo_arco: m.tipo_arco,
  }
}

/** A lista de produtos parece ser de uma estufa (tem arco ou poste)? */
export function ehListaDeEstufa(itens: ItemParaMedidas[]) {
  return itens.some(i => /^(ARCO|POSTE)\b/.test(limpar(i.descricao)))
}

/**
 * Estima as medidas pela lista de produtos (pedido do Sensio).
 * Regras do catálogo: cada módulo leva arcos em todas as linhas (n_vaos + 1, contando frontais e divisas),
 * 2 arcos frontais por módulo (frente e fundo), dorsal no alto de cada módulo, calha entre módulos,
 * tubo lateral nas duas laterais e poste com 60 cm enterrados.
 */
export function medidasDosItens(itens: ItemParaMedidas[]): MedidasEstufa | null {
  const lista = itens.map(i => ({ d: limpar(i.descricao), q: num(i.quantidade) })).filter(i => i.d && i.q > 0)
  const soma = (f: (d: string) => boolean) => lista.filter(i => f(i.d)).reduce((s, i) => s + i.q, 0)
  const metros = (f: (d: string) => boolean) => lista.filter(i => f(i.d)).reduce((s, i) => s + i.q * metrosNaDescricao(i.d), 0)

  const ehArco = (d: string) => /^ARCO\b/.test(d)
  const arcoComum = (d: string) => ehArco(d) && !/FRONTAL|DIVISA/.test(d)
  const arcoFrontal = (d: string) => ehArco(d) && /FRONTAL/.test(d)
  const arcoDivisa = (d: string) => ehArco(d) && /DIVISA/.test(d)
  const poste = (d: string) => /^POSTE\b/.test(d) && !/CENTRAL/.test(d)
  if (!lista.some(i => ehArco(i.d) || poste(i.d))) return null

  // largura do módulo: o tamanho do arco comum (ou do frontal)
  const comum = lista.find(i => arcoComum(i.d)) || lista.find(i => ehArco(i.d))
  const largura = comum ? metrosNaDescricao(comum.d) : 0
  const tipo_arco = comum ? (/LANTERNIM/.test(comum.d) ? "lanternim" : /DUPLO/.test(comum.d) ? "duplo" : "simples") : undefined

  // módulos: 2 frontais por módulo
  const frontais = soma(arcoFrontal)
  let nM = frontais >= 2 ? Math.round(frontais / 2) : 1

  // vãos: arcos por módulo = n_vaos + 1
  const totalArcos = soma(ehArco)
  let nV = totalArcos && nM ? Math.round(totalArcos / nM) - 1 : 0
  // sem arcos: pelos postes (4 cantos + encontros na frente/fundo + linhas internas + laterais)
  const postes = soma(poste)
  if (nV < 1 && postes > 4) nV = Math.round((postes - 4 - 2 * (nM - 1)) / (nM + 1)) + 1
  if (!frontais && nV >= 1 && postes > 4) {
    // confere o nº de módulos pelos postes, se os frontais não vieram no pedido
    for (let m = 1; m <= 12; m++) if (4 + 2 * (m - 1) + (nV - 1) * (m - 1) + 2 * (nV - 1) === postes) { nM = m; break }
  }

  // comprimento: calha (entre módulos) / dorsal (uma linha por módulo) / tubo lateral (duas laterais)
  const calha = metros(d => /^CALHA\b/.test(d))
  const dorsal = metros(d => /^DORSAL\b/.test(d))
  const lateral = metros(d => /^LATERAL\b/.test(d))
  const compMaterial = nM > 1 && calha ? calha / (nM - 1) : dorsal ? dorsal / nM : lateral ? lateral / 2 : 0

  let vao = 3
  if (nV >= 1 && compMaterial) vao = compMaterial / nV >= 3.5 ? 4 : 3
  if (nV < 1 && compMaterial) nV = Math.max(1, Math.round(compMaterial / vao))
  if (nV < 1 || !largura) return null

  // pé-direito: poste comum menos 60 cm enterrados (3,60 → 3,00)
  const p = lista.find(i => poste(i.d))
  const tamPoste = p ? num(p.d.match(/^POSTE\s+(\d+(?:[.,]\d+)?)/)?.[1]) : 0
  const pd = tamPoste > 1 ? Math.round((tamPoste - 0.6) * 2) / 2 : null

  return { n_modulos: nM, largura_modulo: largura, n_vaos: nV, vao, comprimento_estufa: nV * vao, pe_direito: pd, tipo_arco }
}

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",")

/** "16 × 51 m · 816 m² · pé-direito 3 m" */
export function resumoMedidas(m: MedidasEstufa) {
  const larg = m.n_modulos * m.largura_modulo
  return `${fmt(larg)} × ${fmt(m.comprimento_estufa)} m · ${fmt(Math.round(larg * m.comprimento_estufa))} m²${m.pe_direito ? ` · pé-direito ${fmt(m.pe_direito)} m` : ""}`
}

/** "2 módulos de 8 m · 16 vãos de 3 m + 1 de 4 m" */
export function detalheMedidas(m: MedidasEstufa) {
  const ult = m.vao_ultimo && Math.abs(m.vao_ultimo - m.vao) > 0.001 ? m.vao_ultimo : 0
  return `${m.n_modulos} ${m.n_modulos === 1 ? "módulo" : "módulos"} de ${fmt(m.largura_modulo)} m · ${ult ? `${m.n_vaos - 1} vãos de ${fmt(m.vao)} m + 1 de ${fmt(ult)} m` : `${m.n_vaos} vãos de ${fmt(m.vao)} m`}`
}

/** Campos para gravar em parametros_utilizados */
export function parametrosDasMedidas(m: MedidasEstufa): Record<string, unknown> {
  return {
    n_modulos: m.n_modulos, largura_modulo: m.largura_modulo, n_vaos: m.n_vaos, vao: m.vao,
    comprimento_estufa: m.comprimento_estufa, vao_ultimo: m.vao_ultimo || 0,
    ...(m.pe_direito ? { pe_direito: m.pe_direito } : {}),
    ...(m.tipo_arco ? { tipo_arco: m.tipo_arco } : {}),
  }
}
