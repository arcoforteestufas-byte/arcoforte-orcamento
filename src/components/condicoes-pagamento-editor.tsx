"use client"

import { useState } from "react"
import { Banknote, CheckCircle2, CreditCard, FileText, Plus, QrCode, Repeat, Trash2, Wallet } from "lucide-react"
import { cn } from "@/lib/utils"
import { numeroBR } from "@/lib/tabela-preco"
import {
  FORMAS_PAGAMENTO, formaParcela, novoIdParte, resumoCondicoes, restanteCondicoes, rotuloForma, valoresDasPartes,
  type FormaPagamento, type PartePagamento,
} from "@/lib/condicoes-pagamento"

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const pctTexto = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
const ICONES: Record<FormaPagamento, typeof Wallet> = { pix: QrCode, dinheiro: Banknote, debito: CreditCard, credito: CreditCard, boleto: FileText, permuta: Repeat }
const PERMUTAS = ["Carro", "Caminhão", "Trator", "Terreno", "Lote", "Imóvel"]
const campo = "h-10 rounded-md border border-input bg-background px-2.5 text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[#d97021]/40"

/** Detalhe de uma forma já adicionada (parcelas, vencimentos, o que entra na permuta) */
function detalhe(p: PartePagamento, valor: number) {
  const n = Math.max(1, p.parcelas || 1)
  if (p.forma === "credito") return n > 1 ? `${n}x de ${brl(Math.round((valor / n) * 100) / 100)}` : "à vista"
  if (p.forma === "boleto") {
    const d1 = p.primeiroVencimentoDias ?? 30, iv = p.intervaloDias ?? 30
    return n > 1 ? `${n}x de ${brl(Math.round((valor / n) * 100) / 100)} · ${Array.from({ length: Math.min(n, 6) }, (_, k) => d1 + k * iv).join("/")}${n > 6 ? "…" : ""} dias` : `vence em ${d1} dias`
  }
  if (p.forma === "permuta") return p.descricao?.trim() || "permuta"
  return "à vista"
}

/**
 * Condições de pagamento passo a passo: escolhe a forma, informa quanto (em % ou R$) e adiciona.
 * Enquanto sobrar valor, dá para adicionar mais formas.
 */
export function CondicoesPagamentoEditor({ partes, onChange, total, disabled = false, textoAntigo }: {
  partes: PartePagamento[]
  onChange: (p: PartePagamento[]) => void
  total: number
  disabled?: boolean
  /** forma de pagamento gravada antes (só texto), mostrada enquanto não houver formas */
  textoAntigo?: string | null
}) {
  const valores = valoresDasPartes(partes, total)
  const restante = restanteCondicoes(partes, total)
  const fechado = partes.length > 0 && restante < 0.01

  // ---- nova forma (painel de adicionar)
  const [forma, setForma] = useState<FormaPagamento>("pix")
  const [modo, setModo] = useState<"pct" | "valor">("pct")
  const [quanto, setQuanto] = useState("")
  const [parcelas, setParcelas] = useState(1)
  const [primeiro, setPrimeiro] = useState("30")
  const [intervalo, setIntervalo] = useState("30")
  const [descricao, setDescricao] = useState("")

  const numero = numeroBR(quanto)
  const valorNovo = numero == null ? 0 : modo === "pct" ? Math.round(total * numero) / 100 : Math.round(numero * 100) / 100
  const passou = valorNovo - restante > 0.009
  const podeAdicionar = valorNovo > 0 && !passou

  const usarRestante = () => {
    if (modo === "pct") setQuanto(pctTexto(total > 0 ? (restante / total) * 100 : 0))
    else setQuanto(restante.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
  }
  const trocarModo = (m: "pct" | "valor") => {
    if (m === modo) return
    // converte o que já foi digitado
    if (numero != null && total > 0) {
      setQuanto(m === "pct" ? pctTexto((valorNovo / total) * 100) : valorNovo.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
    }
    setModo(m)
  }

  const adicionar = () => {
    if (!podeAdicionar) return
    // a forma que fecha o que falta fica com "o restante": acompanha o total se mudar o desconto ou o frete
    const fechaTudo = Math.abs(valorNovo - restante) < 0.01
    const parte: PartePagamento = {
      id: novoIdParte(), forma,
      valor: fechaTudo ? null : modo === "valor" ? valorNovo : null,
      percentual: !fechaTudo && modo === "pct" ? numero : null,
      parcelas: formaParcela(forma) ? parcelas : undefined,
      primeiroVencimentoDias: Math.max(0, Math.round(Number(primeiro) || 0)),
      intervaloDias: Math.max(1, Math.round(Number(intervalo) || 30)),
      descricao: forma === "permuta" ? descricao.trim() : undefined,
    }
    // forma da versão anterior que ficava com o "restante": passa a ter valor fixo
    const fixadas = partes.map((p, i) => (p.valor === null && p.percentual == null ? { ...p, valor: valores[i] } : p))
    onChange([...fixadas, parte])
    setQuanto(""); setDescricao(""); setParcelas(1)
  }
  const remover = (id: string) => onChange(partes.filter(p => p.id !== id))

  return (
    <div className="flex flex-col gap-3">
      {/* formas já adicionadas */}
      {partes.length === 0 ? (
        textoAntigo ? (
          <div className="rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-800">
            Condição gravada: <b>{textoAntigo}</b>
            <span className="mt-0.5 block text-xs text-slate-600">Adicione as formas abaixo para trocar por uma condição detalhada.</span>
          </div>
        ) : null
      ) : (
        <ul className="divide-y rounded-xl border border-slate-300 bg-white">
          {partes.map((p, i) => {
            const Icone = ICONES[p.forma]
            const v = valores[i]
            const pct = total > 0 ? (v / total) * 100 : 0
            return (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-[#9a4a12] ring-1 ring-orange-200">
                  <Icone className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900">{rotuloForma(p.forma)}</div>
                  <div className="truncate text-xs text-slate-700">{detalhe(p, v)}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold tabular-nums text-slate-900">{brl(v)}</div>
                  <div className="text-xs tabular-nums text-slate-700">{pctTexto(pct)}%</div>
                </div>
                {!disabled && (
                  <button type="button" onClick={() => remover(p.id)} aria-label={`Remover ${rotuloForma(p.forma)}`}
                    className="rounded-md p-2 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {/* quanto falta */}
      <div className={cn("flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm",
        fechado ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950")} role="status">
        {fechado ? (
          <span className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" /> Pagamento completo: {brl(total)}</span>
        ) : (
          <>
            <span className="font-semibold">{partes.length ? "Falta definir" : "Total a pagar"}</span>
            <span className="text-base font-bold tabular-nums">{brl(restante)}{partes.length > 0 && total > 0 && <span className="ml-1.5 text-xs font-semibold">({pctTexto((restante / total) * 100)}%)</span>}</span>
          </>
        )}
      </div>

      {/* adicionar forma (enquanto sobrar valor) */}
      {!disabled && !fechado && total > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-3">
          <div className="text-sm font-bold text-slate-900">{partes.length ? "Adicionar outra forma" : "Adicionar forma de pagamento"}</div>

          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Forma de pagamento">
            {FORMAS_PAGAMENTO.map(f => {
              const Icone = ICONES[f.valor]
              const sel = forma === f.valor
              return (
                <button key={f.valor} type="button" role="radio" aria-checked={sel} onClick={() => { setForma(f.valor); setParcelas(1) }}
                  className={cn("inline-flex items-center gap-1.5 rounded-lg border-2 px-2.5 py-1.5 text-sm font-semibold transition-colors",
                    sel ? "border-[#d97021] bg-white text-[#9a4a12]" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400")}>
                  <Icone className="h-4 w-4" aria-hidden /> {f.rotulo}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <div className="grid gap-1">
              <span className="text-xs font-semibold text-slate-700">Quanto vai nesta forma</span>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5" role="radiogroup" aria-label="Informar em">
                  {(["pct", "valor"] as const).map(m => (
                    <button key={m} type="button" role="radio" aria-checked={modo === m} onClick={() => trocarModo(m)}
                      className={cn("h-8 rounded px-3 text-sm font-bold", modo === m ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100")}>
                      {m === "pct" ? "%" : "R$"}
                    </button>
                  ))}
                </div>
                <input className={cn(campo, "w-32 text-right", passou && "border-red-500")} inputMode="decimal" value={quanto}
                  onChange={e => setQuanto(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); adicionar() } }}
                  placeholder={modo === "pct" ? pctTexto(total > 0 ? (restante / total) * 100 : 0) : restante.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  aria-label={modo === "pct" ? "Porcentagem do total" : "Valor em reais"} />
                <button type="button" onClick={usarRestante} className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-100">
                  Tudo o que falta
                </button>
              </div>
              <span className={cn("text-xs", passou ? "font-semibold text-red-700" : "text-slate-700")}>
                {passou ? `Passa do que falta (${brl(restante)}).` : numero != null && valorNovo > 0
                  ? (modo === "pct" ? `= ${brl(valorNovo)}` : `= ${pctTexto(total > 0 ? (valorNovo / total) * 100 : 0)}% do total`)
                  : " "}
              </span>
            </div>

            {formaParcela(forma) && (
              <div className="grid gap-1">
                <span className="text-xs font-semibold text-slate-700">Parcelas</span>
                <div className="flex items-center gap-2">
                  <select className={cn(campo, "w-20")} value={parcelas} onChange={e => setParcelas(Number(e.target.value))} aria-label="Parcelas">
                    {Array.from({ length: forma === "credito" ? 18 : 24 }, (_, k) => k + 1).map(k => <option key={k} value={k}>{k}x</option>)}
                  </select>
                  {valorNovo > 0 && parcelas > 1 && <span className="text-sm font-semibold tabular-nums text-slate-900">de {brl(Math.round((valorNovo / parcelas) * 100) / 100)}</span>}
                </div>
                <span className="text-xs"> </span>
              </div>
            )}

            {forma === "boleto" && (
              <div className="grid gap-1">
                <span className="text-xs font-semibold text-slate-700">Vencimentos</span>
                <div className="flex flex-wrap items-center gap-1.5 text-sm text-slate-800">
                  1º em <input className={cn(campo, "w-14 text-center")} inputMode="numeric" value={primeiro} onChange={e => setPrimeiro(e.target.value)} aria-label="Dias até o 1º vencimento" /> dias
                  {parcelas > 1 && <>, depois a cada <input className={cn(campo, "w-14 text-center")} inputMode="numeric" value={intervalo} onChange={e => setIntervalo(e.target.value)} aria-label="Dias entre as parcelas" /> dias</>}
                </div>
                <span className="text-xs"> </span>
              </div>
            )}

            {forma === "permuta" && (
              <div className="grid min-w-[14rem] flex-1 gap-1">
                <span className="text-xs font-semibold text-slate-700">O que entra na permuta</span>
                <input className={cn(campo, "w-full")} value={descricao} placeholder="Ex.: Carro Gol 2018, lote no bairro..." onChange={e => setDescricao(e.target.value)} aria-label="Descrição da permuta" />
                <div className="flex flex-wrap gap-1">
                  {PERMUTAS.map(x => (
                    <button key={x} type="button" onClick={() => setDescricao(d => (d.trim() ? `${d.trim()}, ${x}` : x))}
                      className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-100">+ {x}</button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button type="button" onClick={adicionar} disabled={!podeAdicionar}
            className="inline-flex items-center justify-center gap-2 self-start rounded-lg bg-[#d97021] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#c3631b] disabled:cursor-not-allowed disabled:opacity-50">
            <Plus className="h-4 w-4" /> Adicionar {rotuloForma(forma)}{valorNovo > 0 && !passou ? ` · ${brl(valorNovo)}` : ""}
          </button>
        </div>
      )}

      {partes.length > 0 && (
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Vai na proposta: </span>
          {resumoCondicoes(partes, total)}
        </div>
      )}
    </div>
  )
}
