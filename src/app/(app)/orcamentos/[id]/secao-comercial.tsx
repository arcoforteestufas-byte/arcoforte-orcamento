import { Badge } from "@/components/ui/badge"
import type { ItemOrcamento } from "@/utils/engine"
import { PdfButtons } from "./pdf-buttons"
import { OrcamentoComercial } from "./orcamento-comercial-client"
import { CompletarClienteDialog } from "./completar-cliente-dialog"

/**
 * Parte comercial do orçamento (cliente, PDFs, proposta, detalhes comerciais, fechamento e formas de pagamento).
 * Fica dentro da tela do orçamento, logo abaixo da lista de materiais / itens.
 */
export function SecaoComercial({ orcamento, itens, somenteLeitura = false }: { orcamento: any; itens: ItemOrcamento[]; somenteLeitura?: boolean }) {
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
  const dataCriacao = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(orcamento.criado_em))
  const cliente = orcamento.clientes || {}
  return (
    <section id="comercial" className="scroll-mt-20 flex flex-col gap-6 border-t-2 border-dashed border-slate-300 pt-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Proposta e fechamento</h2>
        <p className="text-muted-foreground">Dados comerciais, frete, formas de pagamento, PDFs e a proposta deste orçamento.</p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-2 flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-lg font-bold">{cliente.nome || "Sem cliente"}</div>
              <div className="text-sm text-slate-700">
                {cliente.documento ? `Documento: ${cliente.documento}` : "Sem documento registrado"}
                {" · "}
                {cliente.cidade_uf ? cliente.cidade_uf : "Local não informado"}
              </div>
              <div className="mt-1 text-xs text-slate-600">Gerado em {dataCriacao} · #{String(orcamento.id).split("-")[0].toUpperCase()}</div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <Badge variant="outline" className="border-orange-200 bg-orange-50 uppercase tracking-wider text-orange-700">{orcamento.status}</Badge>
              {!somenteLeitura && <CompletarClienteDialog clienteId={orcamento.cliente_id} cliente={orcamento.clientes} />}
            </div>
          </div>
        </div>
        <div className="rounded-xl bg-zinc-900 p-5 text-white shadow-md">
          <div className="text-sm text-zinc-300">Valor dos itens (salvo)</div>
          <div className="mb-4 text-3xl font-bold text-[#f08a3c]">{brl.format(orcamento.valor_total || 0)}</div>
          <PdfButtons itens={itens} orcamento={orcamento} />
        </div>
      </div>

      <OrcamentoComercial orcamento={orcamento} somenteLeitura={somenteLeitura} />
    </section>
  )
}
