"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Contrast, RotateCcw, Type, X } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  ACESSIBILIDADE_PADRAO, TAMANHOS, aplicarAcessibilidade, lerAcessibilidadeLocal, normalizarAcessibilidade, type Acessibilidade,
} from "@/lib/acessibilidade"

/**
 * Botão "Aa" do topo: tamanho do texto e alto contraste.
 * Fica guardado neste navegador e na conta do usuário (vale em outro computador também).
 */
export function MenuAcessibilidade({ preferenciaConta }: { preferenciaConta?: unknown }) {
  const [aberto, setAberto] = useState(false)
  const [pref, setPref] = useState<Acessibilidade>(ACESSIBILIDADE_PADRAO)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let local: string | null = null
    try { local = localStorage.getItem("acessibilidade") } catch {}
    // computador novo: usa o que o usuário escolheu na conta
    const inicial = !local && preferenciaConta ? normalizarAcessibilidade(preferenciaConta) : lerAcessibilidadeLocal()
    setPref(inicial)
    if (!local && preferenciaConta) aplicarAcessibilidade(inicial)
  }, [preferenciaConta])

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false) }
    document.addEventListener("mousedown", fora)
    document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc) }
  }, [aberto])

  const mudar = (nova: Acessibilidade) => {
    setPref(nova)
    aplicarAcessibilidade(nova)
    // guarda na conta sem travar a tela
    import("@/utils/supabase/client").then(({ createClient }) =>
      createClient().auth.updateUser({ data: { acessibilidade: nova } })
    ).catch(() => {})
  }

  const ativo = pref.texto !== "normal" || pref.contraste === "alto"

  return (
    <div className="relative" ref={caixa}>
      <button
        type="button"
        onClick={() => setAberto(a => !a)}
        aria-expanded={aberto}
        aria-haspopup="dialog"
        title="Tamanho do texto e contraste"
        className={cn(
          "flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-bold transition-colors",
          ativo ? "border-primary bg-primary/10 text-slate-950" : "border-border bg-white text-slate-800 hover:bg-slate-100"
        )}
      >
        <Type className="h-4 w-4" />
        <span>Aa</span>
        <span className="sr-only">Acessibilidade: tamanho do texto e contraste</span>
      </button>

      {aberto && (
        <div role="dialog" aria-label="Acessibilidade"
          className="absolute right-0 top-11 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-slate-300 bg-white p-4 text-slate-900 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold">Ver melhor</h2>
            <button type="button" onClick={() => setAberto(false)} className="rounded-md p-1 text-slate-600 hover:bg-slate-100" aria-label="Fechar">
              <X className="h-5 w-5" />
            </button>
          </div>

          <p className="mb-2 text-sm font-semibold">Tamanho do texto</p>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Tamanho do texto">
            {TAMANHOS.map(t => {
              const sel = pref.texto === t.valor
              return (
                <button key={t.valor} type="button" role="radio" aria-checked={sel}
                  onClick={() => mudar({ ...pref, texto: t.valor })}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 rounded-lg border-2 px-1 py-2 font-bold transition-colors",
                    sel ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-800 hover:border-slate-500"
                  )}>
                  <span style={{ fontSize: `${16 * t.escala}px`, lineHeight: 1 }}>A</span>
                  <span className="text-xs font-semibold">{t.rotulo}</span>
                </button>
              )
            })}
          </div>

          <button type="button" role="switch" aria-checked={pref.contraste === "alto"}
            onClick={() => mudar({ ...pref, contraste: pref.contraste === "alto" ? "normal" : "alto" })}
            className={cn(
              "mt-4 flex w-full items-center gap-3 rounded-lg border-2 px-3 py-2.5 text-left transition-colors",
              pref.contraste === "alto" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 hover:border-slate-500"
            )}>
            <Contrast className="h-5 w-5 shrink-0" />
            <span className="flex-1">
              <span className="block text-sm font-bold">Alto contraste</span>
              <span className={cn("block text-xs", pref.contraste === "alto" ? "text-white" : "text-slate-700")}>Letras e ícones mais escuros, bordas mais fortes</span>
            </span>
            {pref.contraste === "alto" && <Check className="h-5 w-5 shrink-0" />}
          </button>

          <div className="mt-4 rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
            <b>Dica:</b> em vez do zoom do navegador, use o tamanho do texto aqui. As letras crescem e a tela continua organizada.
            Se o zoom estiver ligado, aperte <kbd className="rounded border border-amber-300 bg-white px-1 font-mono">Ctrl</kbd> + <kbd className="rounded border border-amber-300 bg-white px-1 font-mono">0</kbd> para voltar ao normal.
          </div>

          {ativo && (
            <button type="button" onClick={() => mudar(ACESSIBILIDADE_PADRAO)}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 underline-offset-2 hover:underline">
              <RotateCcw className="h-4 w-4" /> Voltar ao padrão
            </button>
          )}
        </div>
      )}
    </div>
  )
}
