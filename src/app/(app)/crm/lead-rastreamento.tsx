"use client"

import { useMemo } from "react"
import { Activity, AlarmClock, ArrowDownLeft, ArrowUpRight, Clock, Hourglass, MessageSquareReply, Timer, UserRound } from "lucide-react"
import { cn } from "@/lib/utils"
import { calcularRastreamento, formatarDuracao, tomTempo } from "@/lib/crm-rastreamento"
import type { CrmAtividade, CrmHistoricoLead, CrmLead } from "@/lib/crm-types"

const ROTULO_CANAL: Record<string, string> = { ligacao: "Ligação", whatsapp: "WhatsApp", visita: "Visita", email: "E-mail" }
const COR_TOM = { bom: "text-emerald-800 bg-emerald-50 ring-emerald-200", alerta: "text-amber-900 bg-amber-50 ring-amber-200", ruim: "text-red-800 bg-red-50 ring-red-200", neutro: "text-slate-800 bg-slate-50 ring-slate-200" }
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })

function Numero({ titulo, valor, ajuda, tom = "neutro", icone: Icone }: { titulo: string; valor: string; ajuda: string; tom?: keyof typeof COR_TOM; icone: typeof Clock }) {
  return (
    <div className={cn("rounded-xl p-3 ring-1", COR_TOM[tom])}>
      <div className="flex items-center gap-1.5 text-xs font-semibold"><Icone className="h-4 w-4" aria-hidden /> {titulo}</div>
      <div className="mt-1 text-xl font-extrabold tabular-nums">{valor}</div>
      <div className="text-xs opacity-90">{ajuda}</div>
    </div>
  )
}

/** Aba Rastreamento do lead: tempos de resposta, tempo com cada usuário, etapas e interação */
export function LeadRastreamento({ lead, atividades, historico, etapasNomes, nomeUsuario }: {
  lead: CrmLead
  atividades: CrmAtividade[]
  historico: CrmHistoricoLead[]
  etapasNomes: { id: string; nome: string; cor: string; funil_id: string }[]
  nomeUsuario: (id: string | null) => string
}) {
  const r = useMemo(() => calcularRastreamento(
    { id: lead.id, criado_em: lead.criado_em, status: lead.status, ganho_em: lead.ganho_em ?? null, perdido_em: lead.perdido_em ?? null, vendedor_id: lead.vendedor_id },
    atividades, historico), [lead, atividades, historico])
  const etapa = (id: string | null) => etapasNomes.find(e => e.id === id)
  const maxEtapa = Math.max(1, ...r.etapas.map(e => e.minutos))
  const engaj = { alto: ["Alto", "bom"], medio: ["Médio", "alerta"], baixo: ["Baixo", "ruim"], sem_dados: ["Sem contatos ainda", "neutro"] }[r.engajamento] as [string, keyof typeof COR_TOM]

  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-background p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">Tempo de resposta</h3>
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold ring-1", COR_TOM[engaj[1]])}>Engajamento do cliente: {engaj[0]}</span>
        </div>
        {r.clienteEsperandoMin != null && (
          <div role="alert" className="mb-3 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-900 ring-1 ring-red-200">
            <AlarmClock className="h-4 w-4 shrink-0" /> O cliente falou e ninguém respondeu: esperando há {formatarDuracao(r.clienteEsperandoMin)}.
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Numero icone={Timer} titulo="1ª resposta" valor={formatarDuracao(r.primeiraRespostaMin)} tom={r.primeiraRespostaMin == null ? (lead.status === "aberto" ? "ruim" : "neutro") : tomTempo(r.primeiraRespostaMin)}
            ajuda={r.primeiraRespostaMin == null ? "ainda sem contato" : "da entrada até o 1º contato"} />
          <Numero icone={Hourglass} titulo="Sem contato" valor={r.semContatoMin == null ? "—" : formatarDuracao(r.semContatoMin)}
            tom={r.semContatoMin == null ? "neutro" : r.semContatoMin <= 1440 * 2 ? "bom" : r.semContatoMin <= 1440 * 5 ? "alerta" : "ruim"}
            ajuda={lead.status === "aberto" ? "desde o último contato" : "lead fechado"} />
          <Numero icone={Clock} titulo="Maior espera" valor={formatarDuracao(r.maiorIntervaloMin)} tom={r.maiorIntervaloMin == null ? "neutro" : r.maiorIntervaloMin <= 1440 * 3 ? "neutro" : "alerta"}
            ajuda="maior tempo sem contato" />
          <Numero icone={MessageSquareReply} titulo="Resposta ao cliente" valor={formatarDuracao(r.respostaMediaMin)} tom={tomTempo(r.respostaMediaMin)}
            ajuda={r.respostaMediaMin == null ? "registre quando o cliente responde" : "média depois que ele fala"} />
        </div>
      </div>

      <div className="rounded-xl border bg-background p-4 shadow-xs">
        <h3 className="mb-3 text-sm font-bold">Interação</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Numero icone={ArrowUpRight} titulo="Contatos da empresa" valor={String(r.contatosEmpresa)} ajuda={`em ${Math.max(1, Math.round(r.diasAberto))} dia(s)`} />
          <Numero icone={ArrowDownLeft} titulo="Respostas do cliente" valor={String(r.respostasCliente)} ajuda="marcadas no histórico" />
          <Numero icone={Activity} titulo="Taxa de resposta" valor={r.taxaRespostaCliente == null ? "—" : `${Math.round(r.taxaRespostaCliente * 100)}%`}
            tom={r.taxaRespostaCliente == null ? "neutro" : r.taxaRespostaCliente >= 0.6 ? "bom" : r.taxaRespostaCliente >= 0.3 ? "alerta" : "ruim"} ajuda="respostas ÷ contatos" />
          <Numero icone={Clock} titulo="Contatos por semana" valor={r.contatosPorSemana == null ? "—" : r.contatosPorSemana.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ajuda="ritmo de follow-up" />
        </div>
        {r.canais.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
            {r.canais.map(c => <span key={c.tipo} className="rounded-full bg-muted px-2.5 py-1 font-semibold text-slate-800">{ROTULO_CANAL[c.tipo] || c.tipo}: {c.qtd}</span>)}
          </div>
        )}
      </div>

      <div className="rounded-xl border bg-background p-4 shadow-xs">
        <h3 className="mb-3 text-sm font-bold">Com quem o lead ficou</h3>
        <ol className="space-y-2">
          {r.responsaveis.map((p, i) => (
            <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-muted/40 px-3 py-2 text-sm">
              <span className="flex min-w-[10rem] flex-1 items-center gap-2 font-semibold"><UserRound className="h-4 w-4 text-slate-600" /> {nomeUsuario(p.usuario_id)}</span>
              <span className="text-xs text-slate-700">{dataHora(p.inicio)} → {p.fim ? dataHora(p.fim) : "agora"}</span>
              <span className="font-bold tabular-nums">{formatarDuracao(p.minutos)}</span>
              <span className="text-xs text-slate-700">{p.contatos} contato(s)</span>
              <span className={cn("rounded px-1.5 py-0.5 text-xs font-semibold ring-1", COR_TOM[p.primeiraRespostaMin == null ? (p.fim ? "neutro" : "ruim") : tomTempo(p.primeiraRespostaMin)])}>
                1º contato: {p.primeiraRespostaMin == null ? "não fez" : `em ${formatarDuracao(p.primeiraRespostaMin)}`}
              </span>
            </li>
          ))}
        </ol>
        {historico.length === 0 && <p className="mt-2 text-xs text-muted-foreground">O histórico de responsáveis começa a ser gravado depois que o SQL do rastreamento for rodado.</p>}
      </div>

      {r.etapas.length > 0 && (
        <div className="rounded-xl border bg-background p-4 shadow-xs">
          <h3 className="mb-3 text-sm font-bold">Tempo em cada etapa</h3>
          <ol className="space-y-2">
            {r.etapas.map((e, i) => {
              const et = etapa(e.etapa_id)
              return (
                <li key={i} className="grid grid-cols-[minmax(7rem,11rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate font-semibold" title={et?.nome}>{et?.nome || "Etapa removida"}</span>
                  <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(2, (e.minutos / maxEtapa) * 100)}%`, backgroundColor: et?.cor || "#64748b" }} />
                  </div>
                  <span className="text-xs font-bold tabular-nums">{formatarDuracao(e.minutos)}</span>
                </li>
              )
            })}
          </ol>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Os tempos contam horas corridas. Para medir a resposta ao cliente, ao registrar uma ligação, WhatsApp ou e-mail marque “O cliente respondeu / chamou” quando foi ele que falou.
      </p>
    </div>
  )
}
