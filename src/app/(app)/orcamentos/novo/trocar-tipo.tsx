"use client"

import { useRouter } from "next/navigation"
import { Package, Warehouse } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Chave "Estufa | Insumos" no topo do novo orçamento.
 * Se o formulário tiver dados ainda não salvos (document.body.dataset.orcamentoAlterado), pergunta antes de trocar.
 */
export function TrocarTipoOrcamento({ atual, query }: { atual: "estufa" | "insumos"; query: Record<string, string> }) {
  const router = useRouter()
  const ir = (tipo: "estufa" | "insumos") => {
    if (tipo === atual) return
    if (document.body.dataset.orcamentoAlterado === "1"
      && !window.confirm("Trocar o tipo de orçamento? O que você preencheu aqui e não salvou será perdido.")) return
    const q = { ...query, tipo }
    delete (q as Record<string, string>).croqui_url
    delete (q as Record<string, string>).croqui_id
    router.push(`/orcamentos/novo?${new URLSearchParams(q).toString()}`)
  }
  const opcoes = [
    { tipo: "estufa" as const, rotulo: "Estufa", icone: Warehouse },
    { tipo: "insumos" as const, rotulo: "Insumos", icone: Package },
  ]
  return (
    <div role="radiogroup" aria-label="Tipo de orçamento" className="inline-flex rounded-xl border-2 border-slate-300 bg-white p-1 shadow-sm">
      {opcoes.map(o => {
        const sel = o.tipo === atual
        return (
          <button key={o.tipo} type="button" role="radio" aria-checked={sel} onClick={() => ir(o.tipo)}
            className={cn("flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
              sel ? "bg-[#d97021] text-white shadow-sm" : "text-slate-700 hover:bg-slate-100 hover:text-slate-950")}>
            <o.icone className="h-5 w-5" aria-hidden /> {o.rotulo}
          </button>
        )
      })}
    </div>
  )
}
