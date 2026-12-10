"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { BarChart3, Filter, LayoutDashboard, Target, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { PERIODOS } from "@/lib/painel/filtros"

const campo = "h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-[#d97021]/40"

/** Abas e filtros do painel do administrador (ficam na URL: dá para salvar e compartilhar) */
export function BarraFiltrosPainel({ vendedores, origens, ufs }: {
  vendedores: { id: string; nome: string }[]
  origens: { id: string; nome: string }[]
  ufs: string[]
}) {
  const router = useRouter()
  const sp = useSearchParams()
  const v = (k: string) => sp.get(k) || ""
  const aba = v("aba") || "geral"
  const mudar = (patch: Record<string, string>) => {
    const q = new URLSearchParams(sp.toString())
    for (const [k, val] of Object.entries(patch)) val ? q.set(k, val) : q.delete(k)
    router.push(`/?${q.toString()}`, { scroll: false })
  }
  const linkAba = (a: string) => { const q = new URLSearchParams(sp.toString()); a === "geral" ? q.delete("aba") : q.set("aba", a); return `/?${q.toString()}` }
  const filtrando = !!(v("vendedor") || v("origem") || v("uf") || v("tipo"))
  const periodo = v("periodo") || "mes"

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Painel">
        {([["geral", "Visão geral", LayoutDashboard], ["vendas", "Vendas", BarChart3], ["prospeccao", "Prospecção", Target]] as const).map(([k, rotulo, Icone]) => (
          <Link key={k} href={linkAba(k)} scroll={false} role="tab" aria-selected={aba === k}
            className={cn("flex shrink-0 items-center gap-2 border-b-[3px] px-4 pb-2.5 pt-1 text-sm font-semibold transition-colors",
              aba === k ? "border-[#d97021] text-slate-950" : "border-transparent text-slate-600 hover:text-slate-900")}>
            <Icone className="h-4 w-4" aria-hidden /> {rotulo}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
        <span className="mr-1 hidden items-center gap-1.5 self-center text-sm font-semibold text-slate-700 sm:flex"><Filter className="h-4 w-4" /> Filtros</span>
        <label className="grid gap-1 text-xs font-medium text-slate-700">
          Período
          <select className={campo} value={periodo} onChange={e => mudar({ periodo: e.target.value === "mes" ? "" : e.target.value, ...(e.target.value !== "personalizado" ? { de: "", ate: "" } : {}) })}>
            {PERIODOS.map(p => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
          </select>
        </label>
        {periodo === "personalizado" && (<>
          <label className="grid gap-1 text-xs font-medium text-slate-700">De
            <input type="date" className={campo} value={v("de")} onChange={e => mudar({ de: e.target.value })} />
          </label>
          <label className="grid gap-1 text-xs font-medium text-slate-700">Até
            <input type="date" className={campo} value={v("ate")} onChange={e => mudar({ ate: e.target.value })} />
          </label>
        </>)}
        <label className="grid gap-1 text-xs font-medium text-slate-700">
          Vendedor
          <select className={campo} value={v("vendedor")} onChange={e => mudar({ vendedor: e.target.value })}>
            <option value="">Todos</option>
            {vendedores.map(u => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-slate-700">
          Origem do lead
          <select className={campo} value={v("origem")} onChange={e => mudar({ origem: e.target.value })}>
            <option value="">Todas</option>
            {origens.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
            <option value="_sem">Sem origem</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-slate-700">
          Estado
          <select className={campo} value={v("uf")} onChange={e => mudar({ uf: e.target.value })}>
            <option value="">Todos</option>
            {ufs.map(u => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-slate-700">
          Tipo
          <select className={campo} value={v("tipo")} onChange={e => mudar({ tipo: e.target.value })}>
            <option value="">Estufa e insumos</option>
            <option value="estufa">Só estufa</option>
            <option value="insumos">Só insumos</option>
          </select>
        </label>
        {(filtrando || periodo !== "mes") && (
          <button type="button" onClick={() => mudar({ periodo: "", de: "", ate: "", vendedor: "", origem: "", uf: "", tipo: "" })}
            className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            <X className="h-4 w-4" /> Limpar
          </button>
        )}
      </div>
    </div>
  )
}
