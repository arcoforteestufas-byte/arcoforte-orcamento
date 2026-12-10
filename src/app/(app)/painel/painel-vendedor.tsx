import Link from "next/link"
import { CalendarClock, FilePlus, FileText, Hourglass, Kanban, ListTodo, Package, Phone, Target, Trophy, UserPlus, Wallet, XCircle } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import type { SupabaseClient } from "@supabase/supabase-js"
import {
  HOJE, carregarCrm, carregarOrcamentos, carregarTarefas, conversao, dataLocal, mesDe, mesesAtras, nomeMes, resumoPeriodo,
} from "@/lib/painel/dados"
import { Barras, ColunasMes, Funil, Kpi, Lista, Saudacao, Secao, Vazio, brl, brlCurto, dataCurta, pct, variacao } from "./ui"
import { contatosDoDia, etapasDoFunil, funilPrincipal, leadsParados } from "./comum"

/** Painel do vendedor e do SDR: o dia de trabalho, o funil dele e os resultados */
export async function PainelVendedor({ supabase, userId, nome, sdr }: { supabase: SupabaseClient; userId: string; nome: string; sdr: boolean }) {
  const hoje = HOJE()
  const semana = new Date(new Date(hoje + "T12:00:00").getTime() + 7 * 86400000).toISOString().slice(0, 10)
  const meses = mesesAtras(6)
  const mesAtual = meses[5], mesAnterior = meses[4]
  const [crm, tarefas, orcs] = await Promise.all([
    carregarCrm(supabase),
    carregarTarefas(supabase, semana, userId),
    sdr ? Promise.resolve([]) : carregarOrcamentos(supabase, new Date(Date.now() - 200 * 86400000).toISOString(), userId),
  ])
  const meus = crm.leads.filter(l => l.vendedor_id === userId)
  const minhasPerdas = crm.perdas.filter(l => l.vendedor_id === userId)
  const atual = resumoPeriodo(meus, mesAtual, minhasPerdas)
  const anterior = resumoPeriodo(meus, mesAnterior, minhasPerdas)
  const abertos = meus.filter(l => l.status === "aberto")
  const valorAberto = abertos.reduce((s, l) => s + l.valor, 0)
  const conv = conversao(meus, 90, minhasPerdas)
  const contatos = contatosDoDia(meus)
  const tarefasHoje = tarefas.filter(t => (t.vence_em || "") <= hoje)
  const tarefasSemana = tarefas.filter(t => (t.vence_em || "") > hoje)
  const parados = leadsParados(meus, crm.diasParado)
  const pendencias = contatos.length + tarefasHoje.length

  // funil: o de vendas para o vendedor; para o SDR, o funil onde estão os leads dele
  const funilVendas = funilPrincipal(crm.funis)
  const contagemFunil = new Map<string, number>()
  for (const l of abertos) contagemFunil.set(l.funil_id, (contagemFunil.get(l.funil_id) || 0) + 1)
  const funilSdr = crm.funis.find(f => f.id === [...contagemFunil.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]) || funilVendas
  const funil = sdr ? funilSdr : funilVendas
  const etapasFunil = funil ? etapasDoFunil(funil.id, crm.etapas, meus) : []

  const porMes = meses.map(m => {
    const r = resumoPeriodo(meus, m, minhasPerdas)
    return sdr
      ? { rotulo: nomeMes(m), valor: r.novos.length, destaque: m === mesAtual }
      : { rotulo: nomeMes(m), valor: r.vendido, extra: r.ganhos.length ? `${r.ganhos.length} venda${r.ganhos.length > 1 ? "s" : ""}` : undefined, destaque: m === mesAtual }
  })
  const origemMes = (() => {
    const m = new Map<string, number>()
    for (const l of atual.novos) { const n = l.origem_id ? crm.origens.get(l.origem_id) || "Sem origem" : "Sem origem"; m.set(n, (m.get(n) || 0) + 1) }
    return Array.from(m, ([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor).slice(0, 6)
  })()

  const agenda = [
    ...contatos.map(l => {
      const atraso = l.proxima_acao_em! < hoje
      return { id: `c-${l.id}`, titulo: l.titulo, href: `/crm/lead/${l.id}`, icone: Phone, tom: atraso ? "ruim" as const : "alerta" as const,
        sub: `Próximo contato${l.cliente && l.cliente !== l.titulo ? ` · ${l.cliente}` : ""}${l.cidade ? ` · ${l.cidade}${l.uf ? "/" + l.uf : ""}` : ""}`,
        direita: atraso ? `atrasado ${dataCurta(l.proxima_acao_em)}` : "hoje", ordem: l.proxima_acao_em || "" }
    }),
    ...tarefasHoje.map(t => {
      const atraso = (t.vence_em || "") < hoje
      return { id: `t-${t.id}`, titulo: t.titulo, href: `/crm/lead/${t.lead_id}`, icone: ListTodo, tom: atraso ? "ruim" as const : "alerta" as const,
        sub: `Tarefa · ${t.lead}`, direita: atraso ? `venceu ${dataCurta(t.vence_em)}` : "hoje", ordem: t.vence_em || "" }
    }),
  ].sort((a, b) => a.ordem.localeCompare(b.ordem))

  return (
    <div className="flex flex-col gap-6">
      <Saudacao nome={nome}
        subtitulo={pendencias ? `Você tem ${pendencias} ${pendencias === 1 ? "coisa" : "coisas"} para hoje.` : "Nada atrasado. Bom momento para prospectar!"}
        acoes={<>
          <Link href="/crm" className={buttonVariants({ className: "gap-2 bg-[#d97021] text-white hover:bg-[#c3631b]" })}><Kanban className="h-4 w-4" /> Meu funil</Link>
          {!sdr && <Link href="/propostas/nova" className={buttonVariants({ variant: "outline", className: "gap-2" })}><FilePlus className="h-4 w-4" /> Proposta avulsa</Link>}
        </>} />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {sdr ? (<>
          <Kpi titulo={`Leads novos em ${nomeMes(mesAtual, false)}`} valor={String(atual.novos.length)} icone={UserPlus} tom="bom"
            tendencia={variacao(atual.novos.length, anterior.novos.length)} sub={`mês passado ${anterior.novos.length}`} />
          <Kpi titulo="Em atendimento" valor={String(abertos.length)} icone={Wallet} href="/crm" sub="leads abertos com você" />
          <Kpi titulo="Para hoje" valor={String(pendencias)} icone={CalendarClock} tom={pendencias ? "alerta" : "bom"}
            sub={`${contatos.length} contato(s) e ${tarefasHoje.length} tarefa(s)`} />
          <Kpi titulo="Perdidos no mês" valor={String(atual.perdidos.length)} icone={XCircle} tom={atual.perdidos.length ? "ruim" : "neutro"}
            sub={`mês passado ${anterior.perdidos.length}`} />
        </>) : (<>
          <Kpi titulo={`Vendido em ${nomeMes(mesAtual, false)}`} valor={brlCurto(atual.vendido)} icone={Trophy} tom="bom"
            tendencia={variacao(atual.vendido, anterior.vendido)} sub={`${atual.ganhos.length} venda${atual.ganhos.length === 1 ? "" : "s"} · mês passado ${brlCurto(anterior.vendido)}`} />
          <Kpi titulo="Em negociação" valor={brlCurto(valorAberto)} icone={Wallet} href="/crm" sub={`${abertos.length} leads abertos`} />
          <Kpi titulo="Para hoje" valor={String(pendencias)} icone={CalendarClock} tom={pendencias ? "alerta" : "bom"}
            sub={`${contatos.length} contato(s) e ${tarefasHoje.length} tarefa(s)`} />
          <Kpi titulo="Sua conversão (90 dias)" valor={pct(conv.taxa)} icone={Target} sub={`${conv.ganhos} ganhos e ${conv.perdidos} perdidos`} />
        </>)}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Secao titulo="Seu dia" descricao="Contatos e tarefas de hoje e atrasados" className="xl:col-span-2" acao={{ rotulo: "CRM", href: "/crm" }}>
          <Lista vazio="Nenhum contato ou tarefa para hoje." itens={agenda.slice(0, 10)} />
          {tarefasSemana.length > 0 && (
            <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-700">
              Nos próximos 7 dias: <b>{tarefasSemana.length}</b> tarefa(s).
            </p>
          )}
        </Secao>
        <Secao titulo={funil ? `Seu funil: ${funil.nome}` : "Seu funil"} descricao="Seus leads abertos por etapa" acao={{ rotulo: "Abrir", href: "/crm" }}>
          {etapasFunil.some(e => e.qtd) ? <Funil etapas={etapasFunil} /> : <Vazio texto="Nenhum lead aberto com você." />}
        </Secao>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Secao titulo={sdr ? "Leads novos por mês" : "Suas vendas por mês"} descricao="Últimos 6 meses" className="xl:col-span-1">
          <ColunasMes dados={porMes} formato={sdr ? (n => String(n)) : brlCurto} />
        </Secao>
        <Secao titulo="Leads parados" descricao={`Sem mudar de etapa há ${crm.diasParado} dias ou mais`}>
          <Lista vazio="Nenhum lead parado." itens={parados.slice(0, 6).map(({ l, dias }) => ({
            id: l.id, titulo: l.titulo, href: `/crm/lead/${l.id}`, icone: Hourglass, tom: dias >= crm.diasParado * 2 ? "ruim" as const : "alerta" as const,
            sub: l.valor ? brl(l.valor) : l.cliente || undefined, direita: `${dias} dias`,
          }))} />
        </Secao>
        {sdr ? (
          <Secao titulo="Origem dos seus leads" descricao={`Novos em ${nomeMes(mesAtual, false)}`}>
            {origemMes.length ? <Barras itens={origemMes} cor="#0f766e" /> : <Vazio texto="Nenhum lead novo neste mês." />}
          </Secao>
        ) : (
          <Secao titulo="Seus últimos orçamentos" acao={{ rotulo: "CRM", href: "/crm" }}>
            <Lista vazio="Nenhum orçamento ainda." itens={orcs.slice(0, 6).map(o => ({
              id: o.id, titulo: o.cliente || "Sem cliente", href: o.lead_id ? `/crm/lead/${o.lead_id}` : `/orcamentos/${o.id}`,
              icone: o.insumos ? Package : FileText, sub: `${o.insumos ? "Insumos" : "Estufa"} · ${dataCurta(dataLocal(o.criado_em))}`, direita: brl(o.valor),
            }))} />
          </Secao>
        )}
      </div>
    </div>
  )
}
