import { Badge } from "@/components/ui/badge"
import type { ItemOrcamento } from "@/utils/engine"
import { PdfButtons } from "./pdf-buttons"
import { OrcamentoComercial } from "./orcamento-comercial-client"
import { CompletarClienteDialog } from "./completar-cliente-dialog"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { totalLiquidoOrcamento } from "@/lib/orcamento-totais"
import { descricaoSugerida } from "@/lib/proposta-especificacoes"
import { obterFichaLead } from "@/app/actions/crm"
import { proximasViagensPorUf } from "@/app/actions/entregas"
import { NegociacaoNoOrcamento } from "./negociacao-orcamento"
import { SeloSensio } from "@/components/selo-sensio"

/**
 * Parte comercial do orçamento (cliente, PDFs, proposta, detalhes comerciais, fechamento e formas de pagamento).
 * Fica dentro da tela do orçamento, logo abaixo da lista de materiais / itens.
 */
export async function SecaoComercial({ orcamento, itens, somenteLeitura = false }: { orcamento: any; itens: ItemOrcamento[]; somenteLeitura?: boolean }) {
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
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">Gerado em {dataCriacao} · #{String(orcamento.id).split("-")[0].toUpperCase()} <SeloSensio parametros={orcamento.parametros_utilizados} /></div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <Badge variant="outline" className="border-orange-200 bg-orange-50 text-orange-700">{orcamento.status}</Badge>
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

      {orcamento.lead_id ? (
        // orçamento de um lead: a mesma negociação do lead, completa e editável aqui
        // (grava no mesmo lugar; se não der para carregar o lead, mostra o resumo com o link)
        <NegociacaoDoLead orcamento={orcamento} brl={brl} somenteLeitura={somenteLeitura} />
      ) : (
        <OrcamentoComercial orcamento={orcamento} somenteLeitura={somenteLeitura} />
      )}
    </section>
  )
}

async function NegociacaoDoLead({ orcamento, brl, somenteLeitura }: { orcamento: any; brl: Intl.NumberFormat; somenteLeitura: boolean }) {
  const ficha = await obterFichaLead(orcamento.lead_id).catch(() => null)
  const f = ficha?.ok ? ficha.dados : null
  const o = f?.orcamentos.find(x => x.id === orcamento.id)
  if (!f || !o) return <NegociacaoNoLead orcamento={orcamento} brl={brl} />
  const viagens = await proximasViagensPorUf(f.lead.uf).catch(() => [])
  const cli = f.cliente as { endereco?: string | null; cidade_uf?: string | null } | null
  return (
    <section id="negociacao-orcamento" className="scroll-mt-20">
      <NegociacaoNoOrcamento
        leadId={f.lead.id} leadTitulo={f.lead.titulo} o={o} podeEditar={f.podeEditar && !somenteLeitura}
        lead={{ status: f.lead.status, prazo_entrega: f.lead.prazo_entrega, entrega_prevista: f.lead.entrega_prevista ?? null }}
        enderecoCliente={[cli?.endereco, cli?.cidade_uf].filter(Boolean).join(" — ")}
        cidadeLead={f.lead.cidade} ufLead={f.lead.uf}
        viagens={(viagens as { saida_prevista: string; cidades: string[] }[]).map(v => ({ saida_prevista: v.saida_prevista, cidades: v.cidades }))}
        ehDoLead={!f.lead.orcamento_principal_id || f.lead.orcamento_principal_id === orcamento.id} />
    </section>
  )
}

function NegociacaoNoLead({ orcamento, brl }: { orcamento: any; brl: Intl.NumberFormat }) {
  const linhas: [string, string][] = [
    ["Total para o cliente", brl.format(totalLiquidoOrcamento(orcamento))],
    ["Pagamento", orcamento.forma_pagamento || "Falta definir"],
    ["Frete", orcamento.tipo_frete ? `${orcamento.tipo_frete}${Number(orcamento.frete) ? ` · ${brl.format(Number(orcamento.frete))}` : ""}` : "Não combinado"],
    ["Entrega", orcamento.endereco_entrega || "Falta o endereço"],
    ["Cultura", orcamento.cultura || "Falta definir"],
    ["Descrição", (orcamento.descricao_proposta || "").trim() || descricaoSugerida(orcamento.parametros_utilizados, orcamento.cultura)],
  ]
  return (
    <div className="rounded-xl border bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Negociação</h3>
          <p className="text-sm text-muted-foreground">Desconto, pagamento, frete, entrega e dados da proposta são combinados no lead.</p>
        </div>
        <Link href={`/crm/lead/${orcamento.lead_id}#negociacao`}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#d97021] px-3 text-sm font-medium text-white transition-[background-color,transform] hover:bg-[#c3631b] active:scale-[0.97]">
          Abrir a negociação no lead <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {linhas.map(([k, v]) => (
          <div key={k} className="flex gap-3 border-t pt-2">
            <dt className="w-36 shrink-0 text-muted-foreground">{k}</dt>
            <dd className={/^Falta|Não combinado/.test(v) ? "text-amber-700" : "text-slate-800"}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
