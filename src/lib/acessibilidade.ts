export type TamanhoTexto = "normal" | "grande" | "maior" | "maximo"
export type Acessibilidade = { texto: TamanhoTexto; contraste: "normal" | "alto" }

export const ACESSIBILIDADE_PADRAO: Acessibilidade = { texto: "normal", contraste: "normal" }
const CHAVE = "acessibilidade"

export const TAMANHOS: { valor: TamanhoTexto; rotulo: string; escala: number }[] = [
  { valor: "normal", rotulo: "Normal", escala: 1 },
  { valor: "grande", rotulo: "Grande", escala: 1.125 },
  { valor: "maior", rotulo: "Maior", escala: 1.25 },
  { valor: "maximo", rotulo: "Máximo", escala: 1.4 },
]

export function normalizarAcessibilidade(v: unknown): Acessibilidade {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Acessibilidade>
  return {
    texto: TAMANHOS.some(t => t.valor === o.texto) ? (o.texto as TamanhoTexto) : "normal",
    contraste: o.contraste === "alto" ? "alto" : "normal",
  }
}

export function lerAcessibilidadeLocal(): Acessibilidade {
  try { return normalizarAcessibilidade(JSON.parse(localStorage.getItem(CHAVE) || "{}")) } catch { return ACESSIBILIDADE_PADRAO }
}

/** Aplica na página (atributos no <html>) e guarda neste navegador */
export function aplicarAcessibilidade(a: Acessibilidade) {
  const html = document.documentElement
  if (a.texto === "normal") delete html.dataset.texto
  else html.dataset.texto = a.texto
  if (a.contraste === "alto") html.dataset.contraste = "alto"
  else delete html.dataset.contraste
  try { localStorage.setItem(CHAVE, JSON.stringify(a)) } catch {}
}
