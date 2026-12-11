import type { SupabaseClient } from "@supabase/supabase-js"
import Link from "next/link"
import { BadgePercent, CalendarClock, HandCoins, Ruler, Trophy, Truck } from "lucide-react"
import { carregarCrm, dataLocal, emLotes, resumoIntervalo } from "@/lib/painel/dados"
import { filtrarLeads, intervalo, type FiltrosPainel } from "@/lib/painel/filtros"
import { freteLiquidoOrcamento, totalLiquidoOrcamento } from "@/lib/orcamento-totais"
import { lerCondicoes, rotuloForma, valoresDasPartes } from "@/lib/condicoes-pagamento"
import { ehOrcamentoInsumos } from "@/lib/tipo-orcamento"
import { Barras, Kpi, Secao, Vazio, brl, brlCurto, dataCurta, variacao } from "./ui"

type Orc = Record<string, any>

/** Aba Vendas do painel: o que foi vendido e como foi vendido */
export async function AbaVendas({ supabase, filtros }: { supabase: SupabaseClient; filtros: FiltrosPainel }) {
  const iv = intervalo(filtros)
  const crm = await carregarCrm(supabase)
  const leads = filtrarLeads(crm.leads, filtros)
  const perdas = filtrarLeads(crm.perdas, filtros)
  const atual = resumoIntervalo(leads, iv.de, iv.ate, perdas)
  const anterior = resumoIntervalo(leads, iv.antDe, iv.antAte, perdas)

  // orçamentos fechados das vendas (atual e anterior)
  const idsGanhos = [...atual.ganhos, ...anterior.ganhos].map(l => l.id)
  const aprovados = await emLotes<Orc>(idsGanhos, lote => supabase.from("orcamentos").select("*").in("lead_id", lote).eq("status", "Aprovado"))
  const doTipo = (o: Orc) => !filtros.tipo || (filtros.tipo === "insumos") === ehOrcamentoInsumos(o)
  const montarVendas = (ganhos: typeof atual.ganhos) => ganhos.map(l => {
    const orcs = aprovados.filter(o => o.lead_id === l.id)
    const daqui = orcs.filter(doTipo)
    const valor = orcs.length ? daqui.reduce((s, o) => s + totalLiquidoOrcamento(o), 0) : (filtros.tipo ? 0 : l.valor)
    return { lead: l, orcs: daqui, valor, incluir: !filtros.tipo || daqui.length > 0 }
  }).filter(v => v.incluir)
  const vendas = montarVendas(atual.ganhos)
  const vendasAnt = montarVendas(anterior.ganhos)
  const total = vendas.reduce((s, v) => s + v.valor, 0)
  const totalAnt = vendasAnt.reduce((s, v) => s + v.valor, 0)
  const ticket = vendas.length ? total / vendas.length : 0
  const orcsAtual = vendas.flatMap(v => v.orcs)

  // descontos e frete
  const itensBrutos = orcsAtual.reduce((s, o) => s + (Number(o.valor_total) || 0), 0)
  const descProd = orcsAtual.reduce((s, o) => s + (Number(o.desconto) || 0), 0)
  const descFrete = orcsAtual.reduce((s, o) => s + Math.min(Number(o.frete) || 0, Number(o.desconto_frete) || 0), 0)
  const frete = orcsAtual.reduce((s, o) => s + freteLiquidoOrcamento(o), 0)

  // tempo para fechar (entrada do lead até o ganho)
  const dias = vendas.map(v => (new Date(v.lead.ganho_em!).getTime() - new Date(v.lead.criado_em).getTime()) / 86400000).filter(d => d >= 0)
  const diasMedio = dias.length ? dias.reduce((s, d) => s + d, 0) / dias.length : null

  // formas de pagamento (pelo valor de cada parte)
  const porForma = new Map<string, number>()
  const parcelas: { forma: string; n: number }[] = []
  for (const o of orcsAtual) {
    const partes = lerCondicoes(o.condicoes_pagamento)
    const tot = totalLiquidoOrcamento(o)
    if (!partes.length) { porForma.set("Não detalhado", (porForma.get("Não detalhado") || 0) + tot); continue }
    const vals = valoresDasPartes(partes, tot)
    partes.forEach((p, i) => {
      const nome = rotuloForma(p.forma)
      porForma.set(nome, (porForma.get(nome) || 0) + vals[i])
      if ((p.forma === "credito" || p.forma === "boleto") && p.parcelas) parcelas.push({ forma: nome, n: p.parcelas })
    })
  }
  const formas = [...porForma].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor)
  const somaFormas = formas.reduce((s, f) => s + f.valor, 0)
  const aVista = formas.filter(f => ["PIX", "Dinheiro", "Cartão de débito"].includes(f.rotulo)).reduce((s, f) => s + f.valor, 0)
  const mediaParc = (nome: string) => { const xs = parcelas.filter(p => p.forma === nome); return xs.length ? xs.reduce((s, p) => s + p.n, 0) / xs.length : null }

  // o que foi vendido: tipo, estufas (m², arco, largura) e produtos
  const estufas = orcsAtual.filter(o => !ehOrcamentoInsumos(o))
  const insumos = orcsAtual.filter(o => ehOrcamentoInsumos(o))
  const area = (o: Orc) => { const p = o.parametros_utilizados || {}; return (Number(p.n_modulos) || 0) * (Number(p.largura_modulo) || 0) * (Number(p.comprimento_estufa) || (Number(p.n_vaos) || 0) * (Number(p.vao) || 0)) }
  const m2 = estufas.reduce((s, o) => s + area(o), 0)
  const contar = (lista: Orc[], chave: (o: Orc) => string) => {
    const m = new Map<string, { qtd: number; valor: number }>()
    for (const o of lista) { const k = chave(o); const x = m.get(k) || { qtd: 0, valor: 0 }; x.qtd++; x.valor += totalLiquidoOrcamento(o); m.set(k, x) }
    return [...m].map(([rotulo, x]) => ({ rotulo, valor: x.valor, detalhe: `${x.qtd} estufa(s)` })).sort((a, b) => b.valor - a.valor)
  }
  const porArco = contar(estufas, o => { const p = o.parametros_utilizados || {}; return p.arco_por_modulo ? "Arcos mistos" : `Arco ${String(p.tipo_arco || "—").toLowerCase()}` })
  const porLargura = contar(estufas, o => `Módulo de ${String(o.parametros_utilizados?.largura_modulo ?? "—").replace(".", ",")} m`)

  const itens = await emLotes<Record<string, any>>(orcsAtual.map(o => o.id), lote =>
    supabase.from("orcamento_itens").select("orcamento_id, produto_codigo, quantidade, unidade, valor_total, produtos(descricao)").in("orcamento_id", lote), 100)
  const porProduto = new Map<string, { rotulo: string; valor: number; qtd: number; un: string }>()
  for (const i of itens) {
    const k = String(i.produto_codigo)
    const x = porProduto.get(k) || { rotulo: `${k} · ${i.produtos?.descricao || ""}`, valor: 0, qtd: 0, un: i.unidade || "" }
    x.valor += Number(i.valor_total) || 0; x.qtd += Number(i.quantidade) || 0
    porProduto.set(k, x)
  }
  const topProdutos = [...porProduto.values()].sort((a, b) => b.valor - a.valor).slice(0, 10)
    .map(p => ({ rotulo: p.rotulo, valor: p.valor, detalhe: `${p.qtd.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${p.un}` }))

  // quem vendeu e de onde vieram
  const agrupar = (chave: (v: (typeof vendas)[number]) => string) => {
    const m = new Map<string, { valor: number; n: number }>()
    for (const v of vendas) { const k = chave(v); const x = m.get(k) || { valor: 0, n: 0 }; x.valor += v.valor; x.n++; m.set(k, x) }
    return [...m].map(([rotulo, x]) => ({ rotulo, valor: x.valor, detalhe: `${x.n} venda(s) · ticket ${brlCurto(x.valor / x.n)}` })).sort((a, b) => b.valor - a.valor)
  }
  const porVendedor = agrupar(v => crm.usuarios.get(v.lead.vendedor_id) || "—")
  const porOrigem = agrupar(v => (v.lead.origem_id && crm.origens.get(v.lead.origem_id)) || "Sem origem")
  const porUf = agrupar(v => v.lead.uf || "Sem estado")

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-6">
        <Kpi titulo={`Vendido (${iv.rotulo})`} valor={brlCurto(total)} icone={Trophy} tom="bom" tendencia={variacao(total, totalAnt)} sub={`antes: ${brlCurto(totalAnt)}`} />
        <Kpi titulo="Vendas" valor={String(vendas.length)} icone={HandCoins} tendencia={variacao(vendas.length, vendasAnt.length)} sub={`antes: ${vendasAnt.length}`} />
        <Kpi titulo="Ticket médio" valor={vendas.length ? brlCurto(ticket) : "—"} icone={HandCoins} />
        <Kpi titulo="Descontos dados" valor={brlCurto(descProd + descFrete)} icone={BadgePercent} tom={descProd + descFrete ? "alerta" : "neutro"}
          sub={itensBrutos ? `${((descProd / itensBrutos) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% nos produtos${descFrete ? ` · ${brlCurto(descFrete)} no frete` : ""}` : undefined} />
        <Kpi titulo="Frete cobrado" valor={brlCurto(frete)} icone={Truck} />
        <Kpi titulo="Tempo para fechar" valor={diasMedio == null ? "—" : `${Math.round(diasMedio)} dias`} icone={CalendarClock} sub="da entrada do lead ao ganho (média)" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Secao titulo="Como foi pago" descricao={somaFormas ? `${((aVista / somaFormas) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% à vista (PIX, dinheiro e débito)` : "Formas de pagamento das vendas"}>
          {formas.length ? (<>
            <Barras formato={brlCurto} itens={formas.map(f => ({ ...f, detalhe: `${((f.valor / somaFormas) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do vendido`, cor: f.rotulo === "Não detalhado" ? "#a7b0ad" : "#d97021" }))} />
            {(mediaParc("Cartão de crédito") || mediaParc("Boleto")) && (
              <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-700">
                Parcelas em média: {mediaParc("Cartão de crédito") ? <b>{mediaParc("Cartão de crédito")!.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}x no cartão</b> : null}
                {mediaParc("Cartão de crédito") && mediaParc("Boleto") ? " · " : ""}
                {mediaParc("Boleto") ? <b>{mediaParc("Boleto")!.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}x no boleto</b> : null}
              </p>
            )}
          </>) : <Vazio texto="Nenhuma venda no período." />}
        </Secao>
        <Secao titulo="O que foi vendido" descricao={`${estufas.length} orçamento(s) de estufa · ${insumos.length} de insumos`}>
          {orcsAtual.length ? (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-slate-50 p-3 text-center"><div className="text-xl font-extrabold tabular-nums">{brlCurto(estufas.reduce((s, o) => s + totalLiquidoOrcamento(o), 0))}</div><div className="text-xs font-medium text-slate-700">em estufas</div></div>
                <div className="rounded-xl bg-slate-50 p-3 text-center"><div className="text-xl font-extrabold tabular-nums">{brlCurto(insumos.reduce((s, o) => s + totalLiquidoOrcamento(o), 0))}</div><div className="text-xs font-medium text-slate-700">em insumos</div></div>
                <div className="rounded-xl bg-slate-50 p-3 text-center"><div className="flex items-center justify-center gap-1 text-xl font-extrabold tabular-nums"><Ruler className="h-4 w-4" />{Math.round(m2).toLocaleString("pt-BR")}</div><div className="text-xs font-medium text-slate-700">m² de estufa</div></div>
              </div>
              {porArco.length > 0 && <Barras formato={brlCurto} itens={porArco} cor="#0b3930" />}
              {porLargura.length > 1 && <Barras formato={brlCurto} itens={porLargura} cor="#5d6664" />}
            </div>
          ) : <Vazio texto="Nenhuma venda no período." />}
        </Secao>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Secao titulo="Quem vendeu"><>{porVendedor.length ? <Barras formato={brlCurto} itens={porVendedor} /> : <Vazio texto="Nenhuma venda." />}</></Secao>
        <Secao titulo="De onde veio o cliente"><>{porOrigem.length ? <Barras formato={brlCurto} itens={porOrigem} cor="#0b3930" /> : <Vazio texto="Nenhuma venda." />}</></Secao>
        <Secao titulo="Por estado"><>{porUf.length ? <Barras formato={brlCurto} itens={porUf.slice(0, 8)} cor="#5d6664" /> : <Vazio texto="Nenhuma venda." />}</></Secao>
      </div>

      <Secao titulo="Produtos mais vendidos" descricao="Pelo valor nos orçamentos fechados do período">
        {topProdutos.length ? <Barras formato={brlCurto} itens={topProdutos} cor="#0b3930" /> : <Vazio texto="Nenhum item vendido no período." />}
      </Secao>

      <Secao titulo={`Vendas (${vendas.length})`} descricao="Cada venda fechada no período">
        {vendas.length ? (
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[48rem] text-sm">
              <thead className="text-left text-xs text-slate-700">
                <tr className="border-b">
                  <th className="py-2 pr-3 font-semibold">Data</th><th className="px-2 py-2 font-semibold">Cliente</th><th className="px-2 py-2 font-semibold">Local</th>
                  <th className="px-2 py-2 font-semibold">Vendedor</th><th className="px-2 py-2 font-semibold">Tipo</th><th className="px-2 py-2 font-semibold">Pagamento</th>
                  <th className="py-2 pl-2 text-right font-semibold">Valor</th>
                </tr>
              </thead>
              <tbody>
                {[...vendas].sort((a, b) => (b.lead.ganho_em || "").localeCompare(a.lead.ganho_em || "")).map(v => {
                  const tipos = new Set(v.orcs.map(o => (ehOrcamentoInsumos(o) ? "Insumos" : "Estufa")))
                  const pag = v.orcs.map(o => o.forma_pagamento).filter(Boolean).join(" | ")
                  return (
                    <tr key={v.lead.id} className="border-b last:border-0 align-top">
                      <td className="whitespace-nowrap py-2.5 pr-3 tabular-nums">{dataCurta(dataLocal(v.lead.ganho_em!))}</td>
                      <td className="px-2 py-2.5"><Link href={`/crm/lead/${v.lead.id}`} className="font-semibold text-slate-900 hover:underline">{v.lead.cliente || v.lead.titulo}</Link></td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-slate-700">{[v.lead.cidade, v.lead.uf].filter(Boolean).join("/") || "—"}</td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-slate-700">{crm.usuarios.get(v.lead.vendedor_id) || "—"}</td>
                      <td className="px-2 py-2.5 text-slate-700">{[...tipos].join(" + ") || "—"}</td>
                      <td className="max-w-[22rem] px-2 py-2.5 text-xs text-slate-700">{pag || "—"}</td>
                      <td className="whitespace-nowrap py-2.5 pl-2 text-right font-bold tabular-nums">{brl(v.valor)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <Vazio texto="Nenhuma venda no período." />}
      </Secao>
    </div>
  )
}
