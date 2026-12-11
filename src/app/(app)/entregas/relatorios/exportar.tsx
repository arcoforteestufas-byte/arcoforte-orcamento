"use client"

import { Download, Printer } from "lucide-react"

/** Baixa a tabela em CSV (abre no Excel) */
export function ExportarCsv({ nome, linhas }: { nome: string; linhas: (string | number | null)[][] }) {
  const baixar = () => {
    const esc = (v: string | number | null) => {
      const t = v == null ? "" : String(v)
      return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
    }
    const csv = "﻿" + linhas.map(l => l.map(esc).join(";")).join("\r\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url; a.download = `${nome}.csv`; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <button type="button" onClick={baixar} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 print:hidden">
      <Download className="h-3.5 w-3.5" /> Baixar planilha
    </button>
  )
}

export function Imprimir() {
  return (
    <button type="button" onClick={() => window.print()} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 print:hidden">
      <Printer className="h-4 w-4" /> Imprimir
    </button>
  )
}
