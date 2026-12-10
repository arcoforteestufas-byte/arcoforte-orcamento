"use client"

import { useState } from "react"
import { AlertTriangle, Banknote, CheckCircle2, CreditCard, FileText, Plus, QrCode, Repeat, Trash2, Wallet } from "lucide-react"
import { cn } from "@/lib/utils"
import { numeroBR } from "@/lib/tabela-preco"
import {
  FORMAS_PAGAMENTO, diferencaCondicoes, formaParcela, novaParte, resumoCondicoes, valoresDasPartes,
  type FormaPagamento, type PartePagamento,
} from "@/lib/condicoes-pagamento"

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const ICONES: Record<FormaPagamento, typeof Wallet> = { pix: QrCode, dinheiro: Banknote, debito: CreditCard, credito: CreditCard, boleto: FileText, permuta: Repeat }
const PERMUTAS = ["Carro", "Caminhão", "Trator", "Terreno", "Lote", "Imóvel"]
const campo = "h-9 rounded-md border border-input bg-background px-2 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[#d97021]/40 disabled:opacity-60"

/**
 * Editor das condições de pagamento: uma ou mais formas (PIX, dinheiro, débito, crédito parcelado,
 * boleto parcelado, permuta). Uma parte pode ficar com o "restante" do total.
 */
export function CondicoesPagamentoEditor({ partes, onChange, total, disabled = false, textoAntigo }: {
  partes: PartePagamento[]
  onChange: (p: PartePagamento[]) => void
  total: number
  disabled?: boolean
  /** forma de pagamento gravada antes (só texto), mostrada enquanto não houver partes */
  textoAntigo?: string | null
}) {
  const [textos, setTextos] = useState<Record<string, string>>({})
  const valores = valoresDasPartes(partes, total)
  const dif = diferencaCondicoes(partes, total)

  const mudar = (id: string, patch: Partial<PartePagamento>) => onChange(partes.map(p => (p.id === id ? { ...p, ...patch } : p)))
  const adicionar = () => {
    // a parte que era "restante" fica com o valor que tinha; a nova passa a ser o restante
    const fixadas = partes.map((p, i) => (p.valor === null ? { ...p, valor: valores[i] } : p))
    onChange([...fixadas, novaParte(partes.length ? "credito" : "pix")])
  }
  const remover = (id: string) => {
    const resto = partes.filter(p => p.id !== id)
    if (resto.length && !resto.some(p => p.valor === null)) resto[resto.length - 1] = { ...resto[resto.length - 1], valor: null }
    onChange(resto)
  }
  const trocarForma = (p: PartePagamento, forma: FormaPagamento) =>
    mudar(p.id, { forma, parcelas: formaParcela(forma) ? (p.parcelas || 1) : undefined })
  const definirValor = (p: PartePagamento, v: number | null) => {
    setTextos(t => { const n = { ...t }; delete n[p.id]; return n })
    // se esta deixa de ser o restante, outra parte (a última) passa a ser
    let novas = partes.map(x => (x.id === p.id ? { ...x, valor: v } : x))
    if (v !== null && !novas.some(x => x.valor === null) && novas.length > 1) {
      const iUlt = novas.length - 1 - [...novas].reverse().findIndex(x => x.id !== p.id)
      novas = novas.map((x, i) => (i === iUlt ? { ...x, valor: null } : x))
    }
    if (v === null) novas = novas.map(x => (x.id !== p.id && x.valor === null ? { ...x, valor: valores[partes.indexOf(x)] } : x))
    onChange(novas)
  }

  return (
    <div className="flex flex-col gap-3">
      {partes.length === 0 && (
        <div className="rounded-lg border-2 border-dashed border-slate-300 p-4 text-center text-sm text-slate-700">
          {textoAntigo ? <>Condição gravada: <b>{textoAntigo}</b><br /><span className="text-xs text-slate-600">Adicione as formas abaixo para trocar por uma condição detalhada.</span></> : "Nenhuma forma de pagamento ainda."}
        </div>
      )}

      {partes.map((p, i) => {
        const v = valores[i]
        const pct = total > 0 ? Math.round((v / total) * 1000) / 10 : 0
        const n = Math.max(1, p.parcelas || 1)
        return (
          <div key={p.id} className="rounded-xl border border-slate-300 bg-white p-3 shadow-xs">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">{partes.length > 1 ? `${i + 1}ª forma` : "Forma de pagamento"}</span>
              {!disabled && partes.length > 0 && (
                <button type="button" onClick={() => remover(p.id)} aria-label={`Remover ${i + 1}ª forma`}
                  className="rounded-md p-1.5 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
              )}
            </div>

            <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Forma">
              {FORMAS_PAGAMENTO.map(f => {
                const Icone = ICONES[f.valor]
                const sel = p.forma === f.valor
                return (
                  <button key={f.valor} type="button" role="radio" aria-checked={sel} disabled={disabled} onClick={() => trocarForma(p, f.valor)}
                    className={cn("inline-flex items-center gap-1.5 rounded-lg border-2 px-2.5 py-1.5 text-sm font-semibold transition-colors",
                      sel ? "border-[#d97021] bg-orange-50 text-[#9a4a12]" : "border-slate-200 text-slate-700 hover:border-slate-400")}>
                    <Icone className="h-4 w-4" aria-hidden /> {f.rotulo}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
              <div className="grid gap-1">
                <span className="text-xs font-medium text-slate-700">Valor</span>
                {p.valor === null ? (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-9 items-center rounded-md bg-slate-100 px-3 text-sm font-bold tabular-nums text-slate-900">{brl(v)}</span>
                    <span className="text-xs font-medium text-emerald-700">restante</span>
                    {!disabled && partes.length > 1 && (
                      <button type="button" className="text-xs font-semibold text-slate-700 underline-offset-2 hover:underline" onClick={() => definirValor(p, v)}>digitar valor</button>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm text-slate-600">R$</span>
                    <input className={cn(campo, "w-32 text-right")} inputMode="decimal" disabled={disabled}
                      value={textos[p.id] ?? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      onChange={e => setTextos(t => ({ ...t, [p.id]: e.target.value }))}
                      onBlur={e => definirValor(p, Math.max(0, numeroBR(e.target.value) ?? 0))}
                      onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur() }}
                      aria-label={`Valor da ${i + 1}ª forma`} />
                  </div>
                )}
              </div>
              <div className="grid gap-1">
                <span className="text-xs font-medium text-slate-700">{pct.toLocaleString("pt-BR")}% do total</span>
                <div className="flex flex-wrap gap-1">
                  {[30, 50].map(x => (
                    <button key={x} type="button" disabled={disabled} onClick={() => definirValor(p, Math.round(total * x) / 100)}
                      className="h-9 rounded-md border border-slate-300 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">{x}%</button>
                  ))}
                  {p.valor !== null && (
                    <button type="button" disabled={disabled} onClick={() => definirValor(p, null)}
                      className="h-9 rounded-md border border-slate-300 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">Restante</button>
                  )}
                </div>
              </div>

              {formaParcela(p.forma) && (
                <div className="grid gap-1">
                  <span className="text-xs font-medium text-slate-700">Parcelas</span>
                  <div className="flex items-center gap-2">
                    <select className={cn(campo, "w-20")} value={n} disabled={disabled} onChange={e => mudar(p.id, { parcelas: Number(e.target.value) })} aria-label="Parcelas">
                      {Array.from({ length: p.forma === "credito" ? 18 : 24 }, (_, k) => k + 1).map(k => <option key={k} value={k}>{k}x</option>)}
                    </select>
                    <span className="text-sm font-semibold tabular-nums text-slate-900">{n > 1 ? `de ${brl(Math.round((v / n) * 100) / 100)}` : "à vista"}</span>
                  </div>
                </div>
              )}

              {p.forma === "boleto" && (
                <div className="grid gap-1">
                  <span className="text-xs font-medium text-slate-700">Vencimentos</span>
                  <div className="flex flex-wrap items-center gap-1.5 text-sm text-slate-700">
                    1º em <input className={cn(campo, "w-14 text-center")} inputMode="numeric" disabled={disabled} value={p.primeiroVencimentoDias ?? 30}
                      onChange={e => mudar(p.id, { primeiroVencimentoDias: Math.max(0, Math.round(Number(e.target.value) || 0)) })} aria-label="Dias até o 1º vencimento" /> dias
                    {n > 1 && <>, depois a cada <input className={cn(campo, "w-14 text-center")} inputMode="numeric" disabled={disabled} value={p.intervaloDias ?? 30}
                      onChange={e => mudar(p.id, { intervaloDias: Math.max(1, Math.round(Number(e.target.value) || 30)) })} aria-label="Dias entre as parcelas" /> dias</>}
                  </div>
                </div>
              )}

              {p.forma === "permuta" && (
                <div className="grid min-w-[14rem] flex-1 gap-1">
                  <span className="text-xs font-medium text-slate-700">O que entra na permuta</span>
                  <input className={cn(campo, "w-full")} disabled={disabled} value={p.descricao || ""} placeholder="Ex.: Carro Gol 2018, lote no bairro..."
                    onChange={e => mudar(p.id, { descricao: e.target.value })} aria-label="Descrição da permuta" />
                  <div className="flex flex-wrap gap-1">
                    {PERMUTAS.map(x => (
                      <button key={x} type="button" disabled={disabled} onClick={() => mudar(p.id, { descricao: p.descricao?.trim() ? `${p.descricao.trim()}, ${x}` : x })}
                        className="rounded-full border border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-100">+ {x}</button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      })}

      {!disabled && (
        <button type="button" onClick={adicionar}
          className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-800 hover:border-[#d97021] hover:bg-orange-50">
          <Plus className="h-4 w-4" /> {partes.length ? "Adicionar outra forma (ex.: restante no cartão)" : "Adicionar forma de pagamento"}
        </button>
      )}

      {partes.length > 0 && (
        <>
          <div className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-sm font-medium",
            Math.abs(dif) < 0.01 ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950")} role="status">
            {Math.abs(dif) < 0.01
              ? <><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> As formas somam o total de {brl(total)}.</>
              : <><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {dif < 0 ? `Falta ${brl(-dif)} para fechar o total de ${brl(total)}.` : `As formas passam ${brl(dif)} do total de ${brl(total)}.`}</>}
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Vai na proposta: </span>
            {resumoCondicoes(partes, total)}
          </div>
        </>
      )}
    </div>
  )
}
