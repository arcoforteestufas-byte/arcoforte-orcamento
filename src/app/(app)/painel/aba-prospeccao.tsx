import type { SupabaseClient } from "@supabase/supabase-js"
import { FileSignature, FileText, Percent, Sparkles, UserPlus, Wallet } from "lucide-react"
import { carregarCrm, carregarOrcamentos, dataLocal, resumoIntervalo } from "@/lib/painel/dados"
import { filtrarLeads, intervalo, noIntervalo, type FiltrosPainel } from "@/lib/painel/filtros"
import { ehOrcamentoInsumos } from "@/lib/tipo-orcamento"
import { Barras, ColunasMes, Funil, Kpi, Secao, Vazio, brl, brlCurto, pct, variacao } from "./ui"
import { etapasDoFunil, funilPrincipal, pipelinePonderado } from "./comum"

/** Aba Prospecção do painel: quantos leads, orçamentos e propostas entraram, quanto valem e como andam */
export async function AbaProspeccao({ supabase, filtros }: { supabase: SupabaseClient; filtros: FiltrosPainel }) {
  const iv = intervalo(filtros)
  const desde = new Date(new Date(iv.antDe + "T00:00:00-03:00").getTime()).toISOString()
  const [crm, orcsTodos, propR] = await Promise.all([
    carregarCrm(supabase),
    carregarOrcamentos(supabase, desde, filtros.vendedor || undefined),
    supabase.from("propostas").select("id, valor_total, criado_em, orcamento_id, orcamentos(vendedor_id, lead_id, parametros_utilizados)")
      .gte("criado_em", desde).limit(5000),
  ])
  const leads = filtrarLeads(crm.leads, filtros)
  const perdas = filtrarLeads(crm.perdas, filtros)
  const idsLeads = new Set(leads.map(l => l.id))
  const filtraPorLead = !!(filtros.origem || filtros.uf)
  const atual = resumoIntervalo(leads, iv.de, iv.ate, perdas)
  const anterior = resumoIntervalo(leads, iv.antDe, iv.antAte, perdas)

  // orçamentos e propostas (respeitam vendedor, tipo e — se houver — origem/estado pelo lead)
  const orcOk = (o: { lead_id: string | null; insumos: boolean }) =>
    (!filtros.tipo || (filtros.tipo === "insumos") === o.insumos) && (!filtraPorLead || (!!o.lead_id && idsLeads.has(o.lead_id)))
  const orcs = orcsTodos.filter(orcOk)
  const orcAtual = orcs.filter(o => noIntervalo(o.criado_em, iv.de, iv.ate))
  const orcAnt = orcs.filter(o => noIntervalo(o.criado_em, iv.antDe, iv.antAte))
  type Prop = { id: string; valor_total: number | null; criado_em: string; orcamentos: { vendedor_id: string | null; lead_id: string | null; parametros_utilizados: any } | null }
  const props = ((propR.data || []) as unknown as Prop[]).filter(p => {
    const o = p.orcamentos
    if (filtros.vendedor && o?.vendedor_id !== filtros.vendedor) return false
    if (filtros.tipo && (!o || (filtros.tipo === "insumos") !== ehOrcamentoInsumos(o))) return false
    if (filtraPorLead && (!o?.lead_id || !idsLeads.has(o.lead_id))) return false
    return true
  })
  const propAtual = props.filter(p => noIntervalo(p.criado_em, iv.de, iv.ate))
  const propAnt = props.filter(p => noIntervalo(p.criado_em, iv.antDe, iv.antAte))
  const soma = (xs: { valor: number }[]) => xs.reduce((s, x) => s + x.valor, 0)
  const somaProp = (xs: Prop[]) => xs.reduce((s, p) => s + (Number(p.valor_total) || 0), 0)

  // o que aconteceu com os leads que entraram no período
  const novosGanhos = atual.novos.filter(l => l.status === "ganho")
  // perdido = teve uma perda registrada (mesmo que tenha ido para a nutrição e esteja aberto no Marketing)
  const idsPerdidos = new Set(perdas.map(p => p.id))
  const novosPerdidos = atual.novos.filter(l => l.status !== "ganho" && idsPerdidos.has(l.id))
  const novosAbertos = atual.novos.filter(l => l.status === "aberto" && !idsPerdidos.has(l.id))
  const taxaNovos = atual.novos.length ? novosGanhos.length / atual.novos.length : null
  const comOrc = new Set(orcs.map(o => o.lead_id).filter(Boolean))
  const novosComOrc = atual.novos.filter(l => comOrc.has(l.id)).length

  // funil aberto agora (com os filtros de vendedor/origem/estado)
  const funil = funilPrincipal(crm.funis)
  const etapasFunil = funil ? etapasDoFunil(funil.id, crm.etapas, leads) : []
  const abertos = leads.filter(l => l.status === "aberto")
  const valorAberto = abertos.reduce((s, l) => s + l.valor, 0)
  const ponderado = pipelinePonderado(leads, crm.etapas)

  // entrada de leads ao longo do período (por dia, semana ou mês)
  const passo = iv.dias <= 14 ? "dia" : iv.dias <= 100 ? "semana" : "mes"
  const chave = (dia: string) => {
    if (passo === "dia") return dia
    if (passo === "mes") return dia.slice(0, 7)
    const n = Math.floor((new Date(dia + "T12:00:00Z").getTime() - new Date(iv.de + "T12:00:00Z").getTime()) / (7 * 86400000))
    return String(n).padStart(3, "0")
  }
  const baldes = new Map<string, { leads: number; valor: number; orcs: number }>()
  for (let t = new Date(iv.de + "T12:00:00Z").getTime(); t <= new Date(iv.ate + "T12:00:00Z").getTime(); t += 86400000) {
    const k = chave(new Date(t).toISOString().slice(0, 10)); if (!baldes.has(k)) baldes.set(k, { leads: 0, valor: 0, orcs: 0 })
  }
  for (const l of atual.novos) { const b = baldes.get(chave(dataLocal(l.criado_em))); if (b) { b.leads++; b.valor += l.valor } }
  for (const o of orcAtual) { const b = baldes.get(chave(dataLocal(o.criado_em))); if (b) b.orcs++ }
  const nomesMes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
  const rotuloBalde = (k: string) => passo === "dia" ? k.slice(8) + "/" + k.slice(5, 7) : passo === "mes" ? nomesMes[Number(k.slice(5)) - 1] : `sem ${Number(k) + 1}`
  const serie = [...baldes].map(([k, b]) => ({ rotulo: rotuloBalde(k), valor: b.leads, extra: b.orcs ? `${b.orcs} orç.` : undefined }))

  // por origem: quantos entraram, quanto valem e quantos viraram venda
  const porOrigem = new Map<string, { n: number; valor: number; ganhos: number }>()
  for (const l of atual.novos) {
    const k = (l.origem_id && crm.origens.get(l.origem_id)) || "Sem origem"
    const x = porOrigem.get(k) || { n: 0, valor: 0, ganhos: 0 }
    x.n++; x.valor += l.valor; if (l.status === "ganho") x.ganhos++
    porOrigem.set(k, x)
  }
  const origens = [...porOrigem].map(([rotulo, x]) => ({ rotulo, valor: x.n, detalhe: `${brlCurto(x.valor)} · ${x.ganhos} venda(s) (${pct(x.n ? x.ganhos / x.n : null)})` })).sort((a, b) => b.valor - a.valor)
  const porUf = new Map<string, number>()
  for (const l of atual.novos) { const k = l.uf || "Sem estado"; porUf.set(k, (porUf.get(k) || 0) + 1) }
  const ufs = [...porUf].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor).slice(0, 8)
  const porMotivo = new Map<string, number>()
  for (const l of atual.perdidos) { const k = (l.motivo_perda_id && crm.motivos.get(l.motivo_perda_id)) || "Sem motivo"; porMotivo.set(k, (porMotivo.get(k) || 0) + 1) }
  const motivos = [...porMotivo].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor).slice(0, 6)

  // equipe
  const ids = new Set<string>([...atual.novos.map(l => l.vendedor_id), ...orcAtual.map(o => o.vendedor_id || ""), ...atual.ganhos.map(l => l.vendedor_id), ...abertos.map(l => l.vendedor_id)].filter(Boolean))
  const equipe = [...ids].map(id => {
    const novos = atual.novos.filter(l => l.vendedor_id === id)
    const o = orcAtual.filter(x => x.vendedor_id === id)
    const p = propAtual.filter(x => x.orcamentos?.vendedor_id === id)
    const g = atual.ganhos.filter(l => l.vendedor_id === id)
    const pd = atual.perdidos.filter(l => l.vendedor_id === id)
    const ab = abertos.filter(l => l.vendedor_id === id)
    return { id, nome: crm.usuarios.get(id) || "—", novos: novos.length, valorNovos: novos.reduce((s, l) => s + l.valor, 0), orcs: o.length, valorOrcs: soma(o), props: p.length,
      ganhos: g.length, vendido: g.reduce((s, l) => s + l.valor, 0), conv: g.length + pd.length ? g.length / (g.length + pd.length) : null, abertos: ab.length, valorAberto: ab.reduce((s, l) => s + l.valor, 0) }
  }).sort((a, b) => b.novos + b.orcs - (a.novos + a.orcs) || b.valorAberto - a.valorAberto)

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-6">
        <Kpi titulo={`Leads novos (${iv.rotulo})`} valor={String(atual.novos.length)} icone={UserPlus} tendencia={variacao(atual.novos.length, anterior.novos.length)} sub={`antes: ${anterior.novos.length}`} />
        <Kpi titulo="Valor prospectado" valor={brlCurto(soma(atual.novos))} icone={Sparkles} tendencia={variacao(soma(atual.novos), soma(anterior.novos))} sub="soma dos leads novos" />
        <Kpi titulo="Orçamentos feitos" valor={String(orcAtual.length)} icone={FileText} href="/orcamentos" tendencia={variacao(orcAtual.length, orcAnt.length)} sub={`${brlCurto(soma(orcAtual))} orçados`} />
        <Kpi titulo="Propostas geradas" valor={String(propAtual.length)} icone={FileSignature} href="/propostas" tendencia={variacao(propAtual.length, propAnt.length)} sub={`${brlCurto(somaProp(propAtual))} em propostas`} />
        <Kpi titulo="Em negociação agora" valor={brlCurto(valorAberto)} icone={Wallet} href="/crm" sub={`${abertos.length} leads · ${brlCurto(ponderado)} pela chance`} />
        <Kpi titulo="Conversão dos leads novos" valor={pct(taxaNovos)} icone={Percent} tom={taxaNovos ? "bom" : "neutro"} sub={`${novosGanhos.length} ganhos · ${novosPerdidos.length} perdidos · ${novosAbertos.length} abertos`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Secao titulo="Entrada de leads" descricao={`Leads novos por ${passo === "dia" ? "dia" : passo === "semana" ? "semana" : "mês"} · orçamentos feitos abaixo de cada coluna`} className="xl:col-span-2">
          {atual.novos.length || orcAtual.length ? <ColunasMes dados={serie} formato={n => String(n)} /> : <Vazio texto="Nenhum lead novo no período." />}
        </Secao>
        <Secao titulo="Caminho dos leads novos" descricao={`${atual.novos.length} leads que entraram no período`}>
          {atual.novos.length ? (
            <Barras itens={[
              { rotulo: "Entraram", valor: atual.novos.length, detalhe: brlCurto(soma(atual.novos)), cor: "#5d6664" },
              { rotulo: "Receberam orçamento", valor: novosComOrc, detalhe: pct(novosComOrc / atual.novos.length), cor: "#d97021" },
              { rotulo: "Viraram venda", valor: novosGanhos.length, detalhe: `${pct(taxaNovos)} · ${brlCurto(soma(novosGanhos))}`, cor: "#15803d" },
              { rotulo: "Perdidos", valor: novosPerdidos.length, detalhe: pct(novosPerdidos.length / atual.novos.length), cor: "#b91c1c" },
              { rotulo: "Ainda em aberto", valor: novosAbertos.length, detalhe: brlCurto(soma(novosAbertos)), cor: "#0369a1" },
            ]} />
          ) : <Vazio texto="Nenhum lead novo no período." />}
        </Secao>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Secao titulo={funil ? `Funil agora: ${funil.nome}` : "Funil agora"} descricao="Leads abertos em cada etapa (hoje)" acao={{ rotulo: "CRM", href: "/crm" }}>
          {etapasFunil.length ? <Funil etapas={etapasFunil} /> : <Vazio texto="Nenhum funil configurado." />}
        </Secao>
        <Secao titulo="De onde vêm os leads" descricao="Leads novos por origem e quantos viraram venda">
          {origens.length ? <Barras itens={origens} cor="#0b3930" /> : <Vazio texto="Nenhum lead novo no período." />}
        </Secao>
        <Secao titulo="Por que perdemos" descricao={`Leads perdidos no período (${atual.perdidos.length})`}>
          {motivos.length ? <Barras itens={motivos} cor="#5d6664" /> : <Vazio texto="Nenhuma perda no período." />}
        </Secao>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Secao titulo="Prospecção por vendedor" descricao="No período · em aberto = hoje" className="xl:col-span-2">
          {equipe.length ? (
            <div className="-mx-4 overflow-x-auto px-4">
              <table className="w-full min-w-[44rem] text-sm">
                <thead className="text-left text-xs text-slate-700">
                  <tr className="border-b">
                    <th className="py-2 pr-3 font-semibold">Vendedor</th>
                    <th className="px-2 py-2 text-right font-semibold">Leads novos</th>
                    <th className="px-2 py-2 text-right font-semibold">Orçamentos</th>
                    <th className="px-2 py-2 text-right font-semibold">Propostas</th>
                    <th className="px-2 py-2 text-right font-semibold">Vendas</th>
                    <th className="px-2 py-2 text-right font-semibold">Conversão</th>
                    <th className="py-2 pl-2 text-right font-semibold">Em aberto</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {equipe.map(e => (
                    <tr key={e.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">{e.nome}</td>
                      <td className="px-2 py-2.5 text-right">{e.novos}<div className="text-xs text-slate-600">{brlCurto(e.valorNovos)}</div></td>
                      <td className="px-2 py-2.5 text-right">{e.orcs}<div className="text-xs text-slate-600">{brlCurto(e.valorOrcs)}</div></td>
                      <td className="px-2 py-2.5 text-right">{e.props}</td>
                      <td className="px-2 py-2.5 text-right">{e.ganhos}<div className="text-xs text-slate-600">{brlCurto(e.vendido)}</div></td>
                      <td className="px-2 py-2.5 text-right">{pct(e.conv)}</td>
                      <td className="py-2.5 pl-2 text-right">{e.abertos}<div className="text-xs text-slate-600">{brl(e.valorAberto)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Vazio texto="Nenhuma atividade no período." />}
        </Secao>
        <Secao titulo="Leads novos por estado">
          {ufs.length ? <Barras itens={ufs} cor="#5d6664" /> : <Vazio texto="Nenhum lead novo no período." />}
        </Secao>
      </div>
      <p className="text-xs text-slate-600">Conversão do vendedor = vendas ÷ (vendas + perdas) fechadas no período. Valores dos leads abertos usam o valor estimado do negócio.</p>
    </div>
  )
}
