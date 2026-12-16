"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import type { CrmOrcamentoResumo } from "@/lib/crm-types"
import { ItensNegociacao, chaveNegociacao } from "@/app/(app)/crm/lead/[id]/lead-pagina"
import { formatarData } from "@/app/(app)/crm/crm-utils"

type Viagem = { saida_prevista: string; cidades: string[] }

/**
 * A mesma negociação do lead, aqui na tela do orçamento: o vendedor completa tudo
 * (medidas, desconto, pagamento, frete, entrega, cultura, croqui) e gera a proposta sem sair daqui.
 * Grava no mesmo lugar que a do lead, então o que for feito aqui aparece lá e vice-versa.
 */
export function NegociacaoNoOrcamento({ leadId, leadTitulo, o, podeEditar, lead, enderecoCliente, cidadeLead, ufLead, viagens, ehDoLead }: {
  leadId: string; leadTitulo: string; o: CrmOrcamentoResumo; podeEditar: boolean
  lead: { status: string; prazo_entrega: string | null; entrega_prevista: string | null }
  enderecoCliente: string; cidadeLead: string | null; ufLead: string | null
  viagens: Viagem[]
  /** é o orçamento escolhido do lead (o que dá o valor do negócio) */
  ehDoLead: boolean
}) {
  const router = useRouter()
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        Lead <Link href={`/crm/lead/${leadId}`} className="font-medium text-[#d97021] hover:underline">{leadTitulo}</Link>.
        {" "}O que for combinado aqui fica igual na negociação do lead.
        {!ehDoLead && <span className="text-amber-800"> Este orçamento é uma das opções, não o escolhido do lead: o valor do negócio continua o do escolhido.</span>}
      </p>
      <ItensNegociacao key={chaveNegociacao(o, lead)}
        leadId={leadId} o={o} podeEditar={podeEditar} onSalvo={() => router.refresh()}
        lead={lead} enderecoCliente={enderecoCliente} cidadeLead={cidadeLead} ufLead={ufLead}
        viagemDisponivel={viagens.length ? viagens.map(f => `saída ${formatarData(f.saida_prevista)} → ${f.cidades.slice(0, 3).join(", ")}`).join(" · ") : null}
        ondeCliente="no botão Completar Cadastro, no cartão do cliente acima" />
    </div>
  )
}
