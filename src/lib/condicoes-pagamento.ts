// Condições de pagamento do orçamento: uma ou mais partes (ex.: 50% no PIX + restante em 6x no cartão).

export type FormaPagamento = "dinheiro" | "pix" | "debito" | "credito" | "boleto" | "permuta"

export type PartePagamento = {
  id: string
  forma: FormaPagamento
  /** valor em R$; null = fica com o que falta para fechar o total (versão antiga) */
  valor: number | null
  /** quando foi informado em %: o valor acompanha o total se ele mudar (desconto, frete) */
  percentual?: number | null
  /** cartão de crédito e boleto */
  parcelas?: number
  /** boleto: dias até o 1º vencimento e entre as parcelas */
  primeiroVencimentoDias?: number
  intervaloDias?: number
  /** permuta: o que entra (carro, terreno, lote...) */
  descricao?: string
}

export const FORMAS_PAGAMENTO: { valor: FormaPagamento; rotulo: string; parcela: boolean }[] = [
  { valor: "pix", rotulo: "PIX", parcela: false },
  { valor: "dinheiro", rotulo: "Dinheiro", parcela: false },
  { valor: "debito", rotulo: "Cartão de débito", parcela: false },
  { valor: "credito", rotulo: "Cartão de crédito", parcela: true },
  { valor: "boleto", rotulo: "Boleto", parcela: true },
  { valor: "permuta", rotulo: "Permuta", parcela: false },
]
export const rotuloForma = (f: FormaPagamento) => FORMAS_PAGAMENTO.find(x => x.valor === f)?.rotulo || f
export const formaParcela = (f: FormaPagamento) => !!FORMAS_PAGAMENTO.find(x => x.valor === f)?.parcela

const centavos = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export function novoIdParte() {
  return Math.random().toString(36).slice(2, 10)
}

export function novaParte(forma: FormaPagamento = "pix"): PartePagamento {
  return { id: novoIdParte(), forma, valor: null, parcelas: formaParcela(forma) ? 1 : undefined, primeiroVencimentoDias: 30, intervaloDias: 30 }
}

/** Valor efetivo de cada parte (a parte "restante" fica com o que falta) */
export function valoresDasPartes(partes: PartePagamento[], total: number): number[] {
  const fixo = (p: PartePagamento) => (p.percentual != null ? centavos((total * p.percentual) / 100) : centavos(p.valor ?? 0))
  const fixas = centavos(partes.reduce((s, p) => s + (p.valor === null && p.percentual == null ? 0 : fixo(p)), 0))
  const iRestante = partes.findIndex(p => p.valor === null && p.percentual == null)
  return partes.map((p, i) => (i === iRestante ? Math.max(0, centavos(total - fixas)) : p.valor === null && p.percentual == null ? 0 : fixo(p)))
}

/** Quanto ainda falta definir (0 quando as formas fecham o total) */
export function restanteCondicoes(partes: PartePagamento[], total: number) {
  return Math.max(0, centavos(total - valoresDasPartes(partes, total).reduce((s, v) => s + v, 0)))
}

/** Diferença entre a soma das partes e o total (0 = fecha certinho; >0 passou; <0 falta) */
export function diferencaCondicoes(partes: PartePagamento[], total: number) {
  const soma = valoresDasPartes(partes, total).reduce((s, v) => s + v, 0)
  return centavos(soma - total)
}

function textoParcelas(p: PartePagamento, valor: number) {
  const n = Math.max(1, Math.round(p.parcelas || 1))
  if (p.forma === "credito") return n > 1 ? `no cartão de crédito em ${n}x de ${brl(centavos(valor / n))}` : "no cartão de crédito (à vista)"
  if (p.forma === "boleto") {
    const d1 = Math.max(0, Math.round(p.primeiroVencimentoDias ?? 30))
    const iv = Math.max(1, Math.round(p.intervaloDias ?? 30))
    if (n === 1) return `no boleto${d1 ? ` para ${d1} dias` : " à vista"}`
    const dias = Array.from({ length: Math.min(n, 12) }, (_, k) => d1 + k * iv)
    return `no boleto em ${n}x de ${brl(centavos(valor / n))} (${dias.join("/")}${n > 12 ? "..." : ""} dias)`
  }
  return ""
}

/** Texto pronto da condição (vai para a proposta, o PDF e o CRM) */
export function resumoCondicoes(partes: PartePagamento[], total: number): string {
  if (!partes.length) return ""
  const valores = valoresDasPartes(partes, total)
  const unica = partes.length === 1
  return partes.map((p, i) => {
    const v = valores[i]
    const pct = total > 0 ? Math.round((v / total) * 1000) / 10 : 0
    const quanto = unica ? brl(v) : `${pct.toLocaleString("pt-BR")}% (${brl(v)})`
    switch (p.forma) {
      case "pix": return unica ? `À vista no PIX — ${quanto}` : `${quanto} no PIX`
      case "dinheiro": return unica ? `À vista em dinheiro — ${quanto}` : `${quanto} em dinheiro`
      case "debito": return unica ? `À vista no cartão de débito — ${quanto}` : `${quanto} no cartão de débito`
      case "credito":
      case "boleto": return `${quanto} ${textoParcelas(p, v)}`
      case "permuta": return `${quanto} em permuta${p.descricao?.trim() ? ` (${p.descricao.trim()})` : ""}`
    }
  }).join(" + ")
}

/** Lê o que veio do banco (jsonb) com segurança */
export function lerCondicoes(v: unknown): PartePagamento[] {
  if (!Array.isArray(v)) return []
  const formas = FORMAS_PAGAMENTO.map(f => f.valor)
  return v.filter(p => p && typeof p === "object" && formas.includes((p as PartePagamento).forma)).map(p => {
    const x = p as PartePagamento
    return {
      id: String(x.id || novoIdParte()), forma: x.forma,
      valor: x.valor === null || x.valor === undefined ? null : Number(x.valor) || 0,
      percentual: x.percentual == null ? null : Number(x.percentual) || 0,
      parcelas: x.parcelas ? Math.max(1, Math.round(Number(x.parcelas))) : undefined,
      primeiroVencimentoDias: x.primeiroVencimentoDias ?? 30, intervaloDias: x.intervaloDias ?? 30,
      descricao: x.descricao ? String(x.descricao) : undefined,
    }
  })
}
