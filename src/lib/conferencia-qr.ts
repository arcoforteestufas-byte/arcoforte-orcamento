// Conferência da carga e da entrega pelo QR code das etiquetas da Expedição.
// O QR é curto (só letras maiúsculas, números e ":") para caber legível numa etiqueta de 33 x 22 mm:
//   AF1:<id da entrega sem traços>:<posição do produto na lista>:<nº da etiqueta>:<total de etiquetas do produto>

export type EtapaConferencia = "carga" | "entrega"
export type Leitura = { etapa: EtapaConferencia; item: number; etiqueta: number; total: number }

export function textoQrEtiqueta(entregaId: string, item: number, etiqueta: number, total: number) {
  return `AF1:${entregaId.replace(/-/g, "").toUpperCase()}:${item}:${etiqueta}:${total}`
}

export type EtiquetaLida = { entrega: string; item: number; etiqueta: number; total: number }

/** Lê o texto do QR. Devolve null se não for uma etiqueta da ArcoForte nesse formato. */
export function lerTextoQr(texto: string): EtiquetaLida | null {
  const m = texto.trim().toUpperCase().match(/^AF1:([0-9A-F]{32}):(\d+):(\d+):(\d+)$/)
  if (!m) return null
  const h = m[1].toLowerCase()
  const entrega = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  return { entrega, item: Number(m[2]), etiqueta: Number(m[3]), total: Number(m[4]) }
}

export type ProgressoItem = { lidas: number; total: number | null }
export type Progresso = { produtos: number; completos: number; parciais: number; semLeitura: number; etiquetasLidas: number; porItem: ProgressoItem[] }

/** Quanto de uma entrega já foi conferido numa etapa (produto completo = todas as etiquetas dele lidas). */
export function progressoConferencia(qtdItens: number, leituras: Leitura[] | null | undefined, etapa: EtapaConferencia): Progresso {
  const porItem: ProgressoItem[] = Array.from({ length: qtdItens }, () => ({ lidas: 0, total: null }))
  const vistas = new Set<string>()
  for (const l of leituras || []) {
    if (l.etapa !== etapa || l.item < 0 || l.item >= qtdItens) continue
    const chave = `${l.item}:${l.etiqueta}`
    if (vistas.has(chave)) continue
    vistas.add(chave)
    porItem[l.item].lidas++
    porItem[l.item].total = Math.max(porItem[l.item].total || 0, l.total)
  }
  let completos = 0, parciais = 0, semLeitura = 0, etiquetasLidas = 0
  for (const p of porItem) {
    etiquetasLidas += p.lidas
    if (!p.lidas) semLeitura++
    else if (p.total != null && p.lidas >= p.total) completos++
    else parciais++
  }
  return { produtos: qtdItens, completos, parciais, semLeitura, etiquetasLidas, porItem }
}
