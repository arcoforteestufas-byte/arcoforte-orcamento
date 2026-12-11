import Link from "next/link"
import { ArrowRight, Package, Warehouse } from "lucide-react"

/** Primeira tela do "Novo orçamento": o vendedor escolhe estufa ou insumos */
export function EscolherTipoOrcamento({ query }: { query: Record<string, string> }) {
  const link = (tipo: string) => `/orcamentos/novo?${new URLSearchParams({ ...query, tipo }).toString()}`
  const opcoes = [
    {
      tipo: "estufa", titulo: "Orçamento de estufa", icone: Warehouse,
      texto: "Informe as medidas e os acessórios da estufa. O sistema monta a lista de materiais sozinho.",
      exemplos: "Estrutura completa, com arcos, postes, calhas, filme e tela",
    },
    {
      tipo: "insumos", titulo: "Orçamento de insumos", icone: Package,
      texto: "Venda de itens avulsos. Escolha os produtos e digite as quantidades.",
      exemplos: "Só plástico filme, só tela, os dois ou qualquer outro item",
    },
  ]
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Novo orçamento</h2>
        <p className="text-muted-foreground">Qual orçamento você vai fazer?</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {opcoes.map(o => (
          <Link key={o.tipo} href={link(o.tipo)}
            className="group flex flex-col gap-4 rounded-2xl border-2 border-slate-300 bg-white p-6 shadow-sm transition-[transform,box-shadow,border-color] duration-200 ease-[var(--ease-out)] [@media(hover:hover)]:hover:-translate-y-0.5 active:scale-[0.99] hover:border-[#d97021] hover:shadow-md focus-visible:border-[#d97021]">
            <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-orange-50 text-[#b4561a] ring-1 ring-orange-200">
              <o.icone className="h-8 w-8" aria-hidden />
            </span>
            <span>
              <span className="block text-xl font-bold text-slate-900">{o.titulo}</span>
              <span className="mt-1 block text-base text-slate-700">{o.texto}</span>
              <span className="mt-2 block text-sm text-slate-600">{o.exemplos}</span>
            </span>
            <span className="mt-auto inline-flex items-center gap-2 font-semibold text-[#b4561a]">
              Começar <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
