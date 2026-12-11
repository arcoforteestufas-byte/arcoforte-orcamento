"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { BarChart3, Filter, LayoutDashboard, Target, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { PERIODOS } from "@/lib/painel/filtros"

const campo = "h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-900 outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-[#d97021]/30"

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
      <div className="flex gap-6 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Painel">
        {([["geral", "Visão geral"], ["vendas", "Vendas"], ["prospeccao", "Prospecção"]] as const).map(([k, rotulo]) => (
          <Link key={k} href={linkAba(k)} scroll={false} role="tab" aria-selected={aba === k}
            className={cn("-mb-px shrink-0 border-b-2 px-1 pb-2.5 pt-1 text-sm font-medium transition-colors",
              aba === k ? "border-slate-950 text-slate-950" : "border-transparent text-slate-500 hover:text-slate-900")}>
            {rotulo}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs text-slate-500">
          Período
          <select className={campo} value={periodo} onChange={e => mudar({ periodo: e.target.value === "mes" ? "" : e.target.value, ...(e.target.value !== "personalizado" ? { de: "", ate: "" } : {}) })}>
            {PERIODOS.map(p => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
          </select>
        </label>
        {periodo === "personalizado" && (<>
          <label className="grid gap-1 text-xs text-slate-500">De
            <input type="date" className={campo} value={v("de")} onChange={e => mudar({ de: e.target.value })} />
          </label>
          <label className="grid gap-1 text-xs text-slate-500">Até
            <input type="date" className={campo} value={v("ate")} onChange={e => mudar({ ate: e.target.value })} />
          </label>
        </>)}
        <label className="grid gap-1 text-xs text-slate-500">
          Vendedor
          <select className={campo} value={v("vendedor")} onChange={e => mudar({ vendedor: e.target.value })}>
            <option value="">Todos</option>
            {vendedores.map(u => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-slate-500">
          Origem do lead
          <select className={campo} value={v("origem")} onChange={e => mudar({ origem: e.target.value })}>
            <option value="">Todas</option>
            {origens.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
            <option value="_sem">Sem origem</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs text-slate-500">
          Estado
          <select className={campo} value={v("uf")} onChange={e => mudar({ uf: e.target.value })}>
            <option value="">Todos</option>
            {ufs.map(u => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-slate-500">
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
