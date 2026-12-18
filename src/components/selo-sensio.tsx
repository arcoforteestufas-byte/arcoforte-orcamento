import { cn } from "@/lib/utils"

/** Dados do pedido do Sensio guardados no orçamento importado (null = não veio do Sensio) */
export function pedidoSensio(p: Record<string, unknown> | null | undefined): { numero: string | null; tipo: "estufa" | "insumos" | null } | null {
  if (!p || (p.origem !== "sensio" && !p.pedido_sensio)) return null
  const t = p.pedido_tipo
  return { numero: p.pedido_sensio ? String(p.pedido_sensio) : null, tipo: t === "estufa" || t === "insumos" ? t : null }
}

/** Selo "Sensio · pedido 9331": mostra que o orçamento foi importado de um pedido do Sensio */
export function SeloSensio({ parametros, className }: { parametros: Record<string, unknown> | null | undefined; className?: string }) {
  const s = pedidoSensio(parametros)
  if (!s) return null
  return (
    <span title="Orçamento importado de um pedido do Sensio"
      className={cn("inline-flex items-center whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-inset ring-violet-200", className)}>
      Sensio{s.numero ? ` · pedido ${s.numero}` : ""}
    </span>
  )
}
