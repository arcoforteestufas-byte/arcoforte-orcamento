import Link from "next/link"
import { Activity, AlertTriangle, CalendarClock, FileText, Gauge, HandCoins, Hourglass, Kanban, Plus, Target, Trophy, Truck, Wallet } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import type { SupabaseClient } from "@supabase/supabase-js"
import {
  HOJE, carregarCrm, carregarEntregas, carregarOrcamentos, conversao, mesDe, mesesAtras, nomeMes, resumoPeriodo,
} from "@/lib/painel/dados"
import { resumoPrazos } from "@/app/actions/entregas"
import { Barras, ColunasMes, Funil, Kpi, Lista, Saudacao, Secao, Vazio, brl, brlCurto, dataCurta, pct, variacao } from "./ui"
import { contatosDoDia, etapasDoFunil, funilPrincipal, leadsParados, pipelinePonderado } from "./comum"
import { filtrarLeads, intervalo, noIntervalo, temFiltro, type FiltrosPainel } from "@/lib/painel/filtros"
import { resumoIntervalo } from "@/lib/painel/dados"
import { BarraFiltrosPainel } from "./filtros-painel"
import { AbaVendas } from "./aba-vendas"
import { AbaProspeccao } from "./aba-prospeccao"

export async function PainelAdmin({ supabase, nome, filtros }: { supabase: SupabaseClient; nome: string; filtros: FiltrosPainel }) {
  const crm = await carregarCrm(supabase)
  const vendedoresOpc = Array.from(new Set(crm.leads.map(l => l.vendedor_id).filter(Boolean)))
    .map(id => ({ id, nome: crm.usuarios.get(id) || "Sem nome" })).sort((a, b) => a.nome.localeCompare(b.nome))
  const origensOpc = Array.from(crm.origens, ([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome))
  const ufsOpc = Array.from(new Set(crm.leads.map(l => (l.uf || "").toUpperCase()).filter(Boolean))).sort()
  const subtitulo = filtros.aba === "vendas" ? "O que foi vendido e como foi vendido."
    : filtros.aba === "prospeccao" ? "Quantos leads, orçamentos e propostas entraram e quanto valem."
    : "Como está a empresa hoje: vendas, funil, equipe e entregas."
  return (
    <div className="flex flex-col gap-6">
      <Saudacao nome={nome} subtitulo={subtitulo}
        acoes={<>
          <Link href="/crm" className={buttonVariants({ variant: "outline", className: "gap-2" })}><Kanban className="h-4 w-4" /> Abrir CRM</Link>
          <Link href="/crm/rastreamento" className={buttonVariants({ variant: "outline", className: "gap-2" })}><Activity className="h-4 w-4" /> Rastreamento</Link>
          <Link href="/orcamentos/novo" className={buttonVariants({ className: "gap-2 bg-[#d97021] text-white hover:bg-[#c3631b]" })}><Plus className="h-4 w-4" /> Novo orçamento</Link>
        </>} />
      <BarraFiltrosPainel vendedores={vendedoresOpc} origens={origensOpc} ufs={ufsOpc} />
      {filtros.aba === "vendas" ? <AbaVendas supabase={supabase} filtros={filtros} />
        : filtros.aba === "prospeccao" ? <AbaProspeccao supabase={supabase} filtros={filtros} />
        : <VisaoGeral supabase={supabase} filtros={filtros} />}
    </div>
  )
}

async function VisaoGeral({ supabase, filtros }: { supabase: SupabaseClient; filtros: FiltrosPainel }) {
  const meses = mesesAtras(6)
  const mesAtual = meses[5]
  const iv = intervalo(filtros)
  const desde = new Date(Math.min(Date.now() - 200 * 86400000, new Date(iv.antDe + "T00:00:00-03:00").getTime())).toISOString()
  const [crm, orcsTodos, entregas, prazos] = await Promise.all([
    carregarCrm(supabase),
    carregarOrcamentos(supabase, desde, filtros.vendedor || undefined),
    carregarEntregas(supabase),
    resumoPrazos().catch(() => null),
  ])
  const { etapas, funis, origens, motivos, usuarios, diasParado } = crm
  const leads = filtrarLeads(crm.leads, filtros)
  const perdas = filtrarLeads(crm.perdas, filtros)
  const idsLeads = new Set(leads.map(l => l.id))
  const orcs = orcsTodos.filter(o => (!filtros.tipo || (filtros.tipo === "insumos") === o.insumos) && (!(filtros.origem || filtros.uf) || (!!o.lead_id && idsLeads.has(o.lead_id))))
  const atual = resumoIntervalo(leads, iv.de, iv.ate, perdas)
  const anterior = resumoIntervalo(leads, iv.antDe, iv.antAte, perdas)
  const conv = conversao(leads, 90, perdas)
  const abertos = leads.filter(l => l.status === "aberto")
  const valorAberto = abertos.reduce((s, l) => s + l.valor, 0)
  const ponderado = pipelinePonderado(leads, etapas)
  const orcMes = orcs.filter(o => noIntervalo(o.criado_em, iv.de, iv.ate))
  const orcAnt = orcs.filter(o => noIntervalo(o.criado_em, iv.antDe, iv.antAte))

  const porMes = meses.map(m => {
    const r = resumoPeriodo(leads, m, perdas)
    return { rotulo: nomeMes(m), valor: r.vendido, extra: r.ganhos.length ? `${r.ganhos.length} venda${r.ganhos.length > 1 ? "s" : ""}` : undefined, destaque: m === mesAtual }
  })

  // ranking de vendedores no mês (vendido; empate pelo que tem em negociação)
  const funisVenda = new Set(funis.filter(f => f.permite_ganho || (f.funil_pai_id && funis.find(p => p.id === f.funil_pai_id)?.permite_ganho)).map(f => f.id))
  const deVenda = (l: { funil_id: string }) => !funisVenda.size || funisVenda.has(l.funil_id)
  const vendedores = Array.from(new Set(leads.filter(deVenda).map(l => l.vendedor_id)))
  const ranking = vendedores.map(id => {
    const g = atual.ganhos.filter(l => l.vendedor_id === id)
    const ab = abertos.filter(l => l.vendedor_id === id && deVenda(l))
    return { id, nome: usuarios.get(id) || "Sem nome", vendido: g.reduce((s, l) => s + l.valor, 0), vendas: g.length, abertos: ab.length, valorAberto: ab.reduce((s, l) => s + l.valor, 0) }
  }).filter(r => r.vendido || r.abertos).sort((a, b) => b.vendido - a.vendido || b.valorAberto - a.valorAberto).slice(0, 8)

  const funil = funilPrincipal(funis)
  const etapasFunil = funil ? etapasDoFunil(funil.id, etapas, leads) : []

  const contar = (lista: { chave: string | null }[], nomes: Map<string, string>, semNome: string) => {
    const m = new Map<string, number>()
    for (const x of lista) m.set(x.chave ? nomes.get(x.chave) || semNome : semNome, (m.get(x.chave ? nomes.get(x.chave) || semNome : semNome) || 0) + 1)
    return Array.from(m, ([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor).slice(0, 6)
  }
  const origemMes = contar(atual.novos.map(l => ({ chave: l.origem_id })), origens, "Sem origem")
  const desde90 = new Date(Date.now() - 90 * 86400000).toISOString()
  const motivos90 = contar(perdas.filter(l => l.perdido_em && l.perdido_em >= desde90).map(l => ({ chave: l.motivo_perda_id })), motivos, "Sem motivo")
  const parados = leadsParados(leads, diasParado)
  const atrasados = contatosDoDia(leads).filter(l => (l.proxima_acao_em || "") < HOJE())
  const prazosRuins = prazos ? prazos.atrasada + prazos.depois_prazo : 0

  return (
    <div className="flex flex-col gap-6">

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5">
        <Kpi titulo={`Vendido (${iv.rotulo})`} valor={brlCurto(atual.vendido)} icone={Trophy} tom="bom" href="/entregas?aba=vendas"
          tendencia={variacao(atual.vendido, anterior.vendido)} sub={`${atual.ganhos.length} venda${atual.ganhos.length === 1 ? "" : "s"} · antes ${brlCurto(anterior.vendido)}`} />
        <Kpi titulo="Em negociação" valor={brlCurto(valorAberto)} icone={Wallet} href="/crm"
          sub={`${abertos.length} leads abertos · ${brlCurto(ponderado)} pela chance de cada etapa`} />
        <Kpi titulo={`Orçamentos (${iv.rotulo})`} valor={String(orcMes.length)} icone={FileText} href="/orcamentos"
          tendencia={variacao(orcMes.length, orcAnt.length)} sub={`${brlCurto(orcMes.reduce((s, o) => s + o.valor, 0))} orçados`} />
        <Kpi titulo="Conversão (90 dias)" valor={pct(conv.taxa)} icone={Target}
          sub={`${conv.ganhos} ganhos e ${conv.perdidos} perdidos`} />
        <Kpi titulo="Ticket médio" valor={atual.ganhos.length ? brlCurto(atual.ticket) : "—"} icone={HandCoins}
          tendencia={atual.ganhos.length && anterior.ganhos.length ? variacao(atual.ticket, anterior.ticket) : undefined}
          sub={anterior.ganhos.length ? `antes ${brlCurto(anterior.ticket)}` : undefined} />
      </div>

      {(prazosRuins > 0 || atrasados.length > 0 || parados.length > 0) && (
        <div className="flex flex-wrap gap-2" role="status">
          {prazosRuins > 0 && <Link href="/entregas?aba=vendas" className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-900 hover:bg-red-100"><AlertTriangle className="h-4 w-4" /> {prazosRuins} venda(s) com prazo de entrega estourado</Link>}
          {atrasados.length > 0 && <Link href="/crm" className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100"><CalendarClock className="h-4 w-4" /> {atrasados.length} lead(s) com contato atrasado</Link>}
          {parados.length > 0 && <Link href="/crm" className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100"><Hourglass className="h-4 w-4" /> {parados.length} lead(s) parados há {diasParado}+ dias</Link>}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Secao titulo="Vendas por mês" descricao="Valor dos leads ganhos nos últimos 6 meses" className="xl:col-span-2">
          <ColunasMes dados={porMes} />
        </Secao>
        <Secao titulo="Equipe" descricao={`Vendido (${iv.rotulo}) · em negociação`} acao={{ rotulo: "CRM", href: "/crm" }}>
          {ranking.length ? (
            <Barras formato={brlCurto} itens={ranking.map((r, i) => ({
              rotulo: `${i + 1}. ${r.nome}`, valor: r.vendido,
              detalhe: `${r.vendas} venda${r.vendas === 1 ? "" : "s"} · ${r.abertos} em aberto (${brlCurto(r.valorAberto)})`,
              cor: i === 0 && r.vendido ? "#d97021" : "#5d6664",
            }))} />
          ) : <Vazio texto="Nenhum lead da equipe ainda." />}
        </Secao>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Secao titulo={funil ? `Funil: ${funil.nome}` : "Funil de vendas"} descricao="Leads abertos em cada etapa" acao={{ rotulo: "Abrir", href: "/crm" }}>
          {etapasFunil.length ? <Funil etapas={etapasFunil} /> : <Vazio texto="Nenhum funil de vendas configurado." />}
        </Secao>
        <Secao titulo="De onde vêm os leads" descricao={`Leads novos (${iv.rotulo}): ${atual.novos.length}`}>
          {origemMes.length ? <Barras itens={origemMes} cor="#0b3930" /> : <Vazio texto="Nenhum lead novo neste mês." />}
        </Secao>
        <Secao titulo="Por que perdemos" descricao="Motivos de perda nos últimos 90 dias">
          {motivos90.length ? <Barras itens={motivos90} cor="#5d6664" /> : <Vazio texto="Nenhuma perda nos últimos 90 dias." />}
        </Secao>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Secao titulo="Leads parados" descricao={`Sem mudar de etapa há ${diasParado} dias ou mais`} acao={{ rotulo: "CRM", href: "/crm" }}>
          <Lista vazio="Nenhum lead parado. Bom sinal!" itens={parados.slice(0, 7).map(({ l, dias }) => ({
            id: l.id, titulo: l.titulo, href: `/crm/lead/${l.id}`, icone: Hourglass, tom: dias >= diasParado * 2 ? "ruim" as const : "alerta" as const,
            sub: `${usuarios.get(l.vendedor_id) || "—"}${l.valor ? ` · ${brl(l.valor)}` : ""}`, direita: `${dias} dias`,
          }))} />
        </Secao>
        <Secao titulo="Entregas" descricao="Vendas fechadas e logística" acao={{ rotulo: "Entregas", href: "/entregas" }}>
          {entregas ? (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { r: "A programar", v: entregas.aProgramar.length, tom: entregas.aProgramar.length ? "text-amber-800" : "text-slate-900" },
                  { r: "Programadas", v: entregas.programadas, tom: "text-slate-900" },
                  { r: "Em rota", v: entregas.emRota, tom: "text-sky-800" },
                  { r: "Entregues no mês", v: entregas.entreguesMes, tom: "text-emerald-800" },
                ].map(x => (
                  <div key={x.r} className="rounded-xl bg-slate-50 p-3 text-center">
                    <div className={`text-2xl font-extrabold tabular-nums ${x.tom}`}>{x.v}</div>
                    <div className="text-xs font-medium text-slate-700">{x.r}</div>
                  </div>
                ))}
              </div>
              <Lista vazio="Nenhuma venda com prazo em risco." itens={(prazos?.urgentes || []).slice(0, 4).map(u => ({
                id: u.id, titulo: u.titulo, href: `/crm/lead/${u.id}`, icone: Truck,
                tom: u.risco === "atrasada" || u.risco === "depois_prazo" ? "ruim" as const : "alerta" as const,
                sub: [u.cliente, [u.cidade, u.uf].filter(Boolean).join("/")].filter(Boolean).join(" · "),
                direita: u.risco === "sem_prazo" ? "sem prazo" : u.prazo ? `prazo ${dataCurta(u.prazo)}` : "",
              }))} />
            </div>
          ) : <Vazio texto="Entregas ainda não configuradas." />}
        </Secao>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-slate-600"><Gauge className="h-3.5 w-3.5" /> {temFiltro(filtros) ? "Filtros aplicados. " : ""}Valores dos leads ganhos usam o valor fechado; os abertos, o valor estimado do negócio.</p>
    </div>
  )
}
