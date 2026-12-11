import Link from "next/link"
import { createClient, obterUsuario } from "@/utils/supabase/server"
import { cn } from "@/lib/utils"
import { Indicadores, Kpi, Secao, Vazio } from "../../painel/ui"
import { ExportarCsv, Imprimir } from "./exportar"

export const dynamic = "force-dynamic"

type SP = Promise<Record<string, string | string[] | undefined>>
type Linha = Record<string, any>

const HOJE = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
const dataLocal = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso))
const br = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—")
const brHora = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }) : "—")
const kg = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 0 })
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })
const dias = (a: string, b: string) => Math.round((new Date(b + "T12:00:00Z").getTime() - new Date(a + "T12:00:00Z").getTime()) / 86400000)
const duracao = (min: number | null) => {
  if (min == null || !isFinite(min)) return "—"
  if (min < 60) return `${Math.round(min)} min`
  const h = min / 60
  return h < 24 ? `${h.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h` : `${(h / 24).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias`
}
/** início do dia em Brasília (UTC-3) */
const inicioDia = (d: string) => new Date(`${d}T00:00:00-03:00`).toISOString().replace(".000Z", "Z")
const fimDia = (d: string) => new Date(new Date(`${d}T00:00:00-03:00`).getTime() + 86400000).toISOString().replace(".000Z", "Z")

async function todas(consulta: (de: number, ate: number) => PromiseLike<{ data: Linha[] | null; error: unknown }>) {
  const out: Linha[] = []
  for (let i = 0; i < 20000; i += 1000) {
    const { data, error } = await consulta(i, i + 999)
    if (error || !data) break
    out.push(...data)
    if (data.length < 1000) break
  }
  return out
}

export default async function RelatoriosEntregasPage({ searchParams }: { searchParams: SP }) {
  const user = await obterUsuario()
  const cargo = String(user?.user_metadata?.cargo || "")
  if (!user || !["Administrador", "Logística"].includes(cargo)) {
    return <Vazio texto="Os relatórios de entregas e expedição são para Administrador e Logística." />
  }
  const sp = await searchParams
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "")
  const aba = s("aba") === "expedicao" ? "expedicao" : "entregas"
  const hoje = HOJE()
  const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)
  let de = ok(s("de")) ? s("de") : `${hoje.slice(0, 7)}-01`
  let ate = ok(s("ate")) ? s("ate") : hoje
  if (de > ate) [de, ate] = [ate, de]

  const supabase = await createClient()
  const link = (p: Record<string, string>) => `/entregas/relatorios?${new URLSearchParams({ aba, de, ate, ...p })}`
  const atalhos = [
    { r: "Este mês", de: `${hoje.slice(0, 7)}-01`, ate: hoje },
    { r: "Mês passado", de: (() => { const [y, m] = hoje.split("-").map(Number); const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 10) })(), ate: (() => { const [y, m] = hoje.split("-").map(Number); return new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10) })() },
    { r: "Últimos 90 dias", de: new Date(new Date(hoje + "T12:00:00Z").getTime() - 89 * 86400000).toISOString().slice(0, 10), ate: hoje },
    { r: "Este ano", de: `${hoje.slice(0, 4)}-01-01`, ate: hoje },
  ]

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/entregas" className="text-sm text-slate-500 hover:text-slate-900 print:hidden">Entregas</Link>
          <h2 className="text-[1.75rem] font-semibold tracking-tight text-slate-950">Relatórios</h2>
          <p className="text-sm text-slate-500">De {br(de)} a {br(ate)}</p>
        </div>
        <Imprimir />
      </div>

      <div className="flex flex-col gap-3 print:hidden">
        <div className="flex gap-6 border-b border-slate-200">
          {([["entregas", "Entregas"], ["expedicao", "Expedição"]] as const).map(([k, r]) => (
            <Link key={k} href={`/entregas/relatorios?${new URLSearchParams({ aba: k, de, ate })}`} aria-current={aba === k ? "page" : undefined}
              className={cn("-mb-px border-b-2 px-1 pb-2.5 pt-1 text-sm font-medium", aba === k ? "border-slate-950 text-slate-950" : "border-transparent text-slate-500 hover:text-slate-900")}>
              {r}
            </Link>
          ))}
        </div>
        <form className="flex flex-wrap items-end gap-2" action="/entregas/relatorios">
          <input type="hidden" name="aba" value={aba} />
          <label className="grid gap-1 text-xs text-slate-500">De
            <input type="date" name="de" defaultValue={de} className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-900" />
          </label>
          <label className="grid gap-1 text-xs text-slate-500">Até
            <input type="date" name="ate" defaultValue={ate} className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-900" />
          </label>
          <button className="h-9 rounded-md bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-800">Ver</button>
          <div className="ml-1 flex flex-wrap gap-1">
            {atalhos.map(a => (
              <Link key={a.r} href={link({ de: a.de, ate: a.ate })}
                className={cn("inline-flex h-9 items-center rounded-md px-2.5 text-sm", a.de === de && a.ate === ate ? "bg-slate-100 font-medium text-slate-950" : "text-slate-600 hover:bg-slate-50")}>
                {a.r}
              </Link>
            ))}
          </div>
        </form>
      </div>

      {aba === "entregas" ? await Entregas({ supabase, de, ate, hoje }) : await Expedicao({ supabase, de, ate })}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------- ENTREGAS
async function Entregas({ supabase, de, ate, hoje }: { supabase: Awaited<ReturnType<typeof createClient>>; de: string; ate: string; hoje: string }) {
  const [feitas, pendentes, retiradasR] = await Promise.all([
    todas((a, b) => supabase.from("ent_entregas").select("*").eq("status", "entregue").gte("entregue_em", inicioDia(de)).lt("entregue_em", fimDia(ate)).order("entregue_em").range(a, b)),
    todas((a, b) => supabase.from("ent_entregas").select("id, status, prazo_entrega").in("status", ["a_programar", "programada", "em_rota"]).range(a, b)),
    supabase.from("ent_retiradas").select("*, ent_entregas(destinatario, cidade, uf, pedido_erp)").gte("retirado_em", inicioDia(de)).lt("retirado_em", fimDia(ate)).order("retirado_em", { ascending: false }).limit(2000),
  ])
  const vIds = [...new Set(feitas.map(e => e.viagem_id).filter(Boolean))]
  const { data: viagens } = vIds.length ? await supabase.from("ent_viagens").select("id, titulo, veiculo_id, motorista_id, saida_prevista").in("id", vIds) : { data: [] as Linha[] }
  const veicIds = [...new Set((viagens || []).map(v => v.veiculo_id).filter(Boolean))]
  const motIds = [...new Set((viagens || []).map(v => v.motorista_id).filter(Boolean))]
  const [{ data: veics }, { data: mots }] = await Promise.all([
    veicIds.length ? supabase.from("ent_veiculos").select("id, placa, descricao").in("id", veicIds) : Promise.resolve({ data: [] as Linha[] }),
    motIds.length ? supabase.from("ent_motoristas").select("id, nome").in("id", motIds) : Promise.resolve({ data: [] as Linha[] }),
  ])
  const viagem = (id: string | null) => (viagens || []).find(v => v.id === id)
  const placa = (id: string | null) => (veics || []).find(v => v.id === id)?.placa || null
  const motorista = (id: string | null) => (mots || []).find(m => m.id === id)?.nome || null

  const linhas = feitas.map(e => {
    const dia = dataLocal(e.entregue_em)
    const atraso = e.prazo_entrega ? dias(String(e.prazo_entrega).slice(0, 10), dia) : null
    const vg = viagem(e.viagem_id)
    return {
      e, dia, atraso,
      situacao: e.prazo_entrega == null ? "Sem prazo" : atraso! > 0 ? `Atrasou ${atraso} dia${atraso === 1 ? "" : "s"}` : "No prazo",
      modo: e.retirada ? "Retirada na empresa" : "Entrega",
      viagem: vg?.titulo || null, placa: vg ? placa(vg.veiculo_id) : null, motorista: vg ? motorista(vg.motorista_id) : null,
    }
  })
  const comPrazo = linhas.filter(l => l.atraso != null)
  const atrasadas = comPrazo.filter(l => l.atraso! > 0)
  const noPrazo = comPrazo.length - atrasadas.length
  const mediaAtraso = atrasadas.length ? atrasadas.reduce((s, l) => s + l.atraso!, 0) / atrasadas.length : null
  const peso = feitas.reduce((s, e) => s + (Number(e.peso_kg) || 0), 0)
  const retiradas = linhas.filter(l => l.e.retirada).length
  const pendAtrasadas = pendentes.filter(e => e.prazo_entrega && String(e.prazo_entrega).slice(0, 10) < hoje).length

  const agrupar = (chave: (l: (typeof linhas)[number]) => string) => {
    const m = new Map<string, { n: number; peso: number; atrasos: number }>()
    for (const l of linhas) {
      const k = chave(l); const x = m.get(k) || { n: 0, peso: 0, atrasos: 0 }
      x.n++; x.peso += Number(l.e.peso_kg) || 0; if (l.atraso != null && l.atraso > 0) x.atrasos++
      m.set(k, x)
    }
    return [...m].map(([k, x]) => ({ k, ...x })).sort((a, b) => b.n - a.n)
  }
  const porUf = agrupar(l => l.e.uf || "Sem estado")
  const porVeiculo = agrupar(l => l.e.retirada ? "Retirada na empresa" : [l.placa, l.motorista].filter(Boolean).join(" · ") || "Sem viagem")
  const rets = (retiradasR.data || []) as Linha[]

  const csv: (string | number | null)[][] = [
    ["Entregue em", "Cliente", "Cidade", "UF", "Pedido", "Como", "Viagem", "Placa", "Motorista", "Prazo do contrato", "Situação", "Peso (kg)"],
    ...linhas.map(l => [br(l.dia), l.e.destinatario, l.e.cidade, l.e.uf, l.e.pedido_erp, l.modo, l.viagem, l.placa, l.motorista, br(l.e.prazo_entrega), l.situacao, Number(l.e.peso_kg) || null]),
  ]
  const csvRet: (string | number | null)[][] = [
    ["Data", "Cliente", "Cidade", "UF", "Pedido", "Quem retirou", "Documento", "Tudo?", "Produtos", "Registrado por", "Obs"],
    ...rets.map(r => [brHora(r.retirado_em), r.ent_entregas?.destinatario, r.ent_entregas?.cidade, r.ent_entregas?.uf, r.ent_entregas?.pedido_erp, r.quem_retirou, r.documento,
      r.tudo ? "Sim" : "Não", r.tudo ? "Tudo" : (r.itens || []).map((i: Linha) => `${num(Number(i.quantidade))} ${i.unidade || ""} ${i.descricao}`).join(" | "), r.registrado_por_nome, r.obs]),
  ]

  return (
    <>
      <Indicadores className="xl:grid-cols-6">
        <Kpi titulo="Entregas concluídas" valor={String(linhas.length)} sub={`${retiradas} retirada(s) na empresa`} />
        <Kpi titulo="No prazo" valor={comPrazo.length ? `${Math.round((noPrazo / comPrazo.length) * 100)}%` : "—"} sub={`${noPrazo} de ${comPrazo.length} com prazo`} tom={atrasadas.length ? "alerta" : "bom"} />
        <Kpi titulo="Entregues com atraso" valor={String(atrasadas.length)} sub={mediaAtraso != null ? `média de ${mediaAtraso.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias` : undefined} tom={atrasadas.length ? "ruim" : "neutro"} />
        <Kpi titulo="Peso entregue" valor={`${kg(peso)} kg`} />
        <Kpi titulo="Pendentes agora" valor={String(pendentes.length)} sub="a programar, programadas ou em rota" />
        <Kpi titulo="Pendentes já atrasadas" valor={String(pendAtrasadas)} sub="prazo do contrato já passou" tom={pendAtrasadas ? "ruim" : "neutro"} />
      </Indicadores>

      <div className="grid gap-6 lg:grid-cols-2">
        <Secao titulo="Por estado">
          {porUf.length ? <TabelaResumo linhas={porUf} titulo="Estado" /> : <Vazio texto="Nenhuma entrega concluída no período." />}
        </Secao>
        <Secao titulo="Por caminhão e motorista">
          {porVeiculo.length ? <TabelaResumo linhas={porVeiculo} titulo="Caminhão" /> : <Vazio texto="Nenhuma entrega concluída no período." />}
        </Secao>
      </div>

      <Secao titulo={`Entregas concluídas (${linhas.length})`} acao={undefined}>
        <div className="mb-3 flex justify-end"><ExportarCsv nome={`entregas-${de}-a-${ate}`} linhas={csv} /></div>
        {linhas.length ? (
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[60rem] text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="py-2 pr-3 font-medium">Entregue em</th><th className="px-2 py-2 font-medium">Cliente</th><th className="px-2 py-2 font-medium">Local</th>
                  <th className="px-2 py-2 font-medium">Como</th><th className="px-2 py-2 font-medium">Caminhão</th><th className="px-2 py-2 font-medium">Prazo</th>
                  <th className="px-2 py-2 font-medium">Situação</th><th className="py-2 pl-2 text-right font-medium">Peso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {linhas.map(l => (
                  <tr key={l.e.id}>
                    <td className="whitespace-nowrap py-2 pr-3 tabular-nums">{br(l.dia)}</td>
                    <td className="px-2 py-2">
                      {l.e.lead_id ? <Link href={`/crm/lead/${l.e.lead_id}`} className="font-medium text-slate-900 hover:underline">{l.e.destinatario}</Link> : <span className="font-medium text-slate-900">{l.e.destinatario}</span>}
                      {l.e.pedido_erp && <div className="text-xs text-slate-500">Pedido {l.e.pedido_erp}</div>}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-slate-700">{[l.e.cidade, l.e.uf].filter(Boolean).join(" - ") || "—"}</td>
                    <td className="px-2 py-2 text-slate-700">{l.modo}</td>
                    <td className="px-2 py-2 text-slate-700">{[l.placa, l.motorista].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="whitespace-nowrap px-2 py-2 tabular-nums text-slate-700">{br(l.e.prazo_entrega)}</td>
                    <td className={cn("whitespace-nowrap px-2 py-2", l.atraso != null && l.atraso > 0 ? "font-medium text-red-700" : l.atraso != null ? "text-emerald-700" : "text-slate-500")}>{l.situacao}</td>
                    <td className="whitespace-nowrap py-2 pl-2 text-right tabular-nums">{l.e.peso_kg ? `${kg(Number(l.e.peso_kg))} kg` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Vazio texto="Nenhuma entrega concluída no período." />}
      </Secao>

      <Secao titulo={`Retiradas na empresa (${rets.length})`} descricao="Material que o cliente veio buscar, inteiro ou em parte">
        <div className="mb-3 flex justify-end"><ExportarCsv nome={`retiradas-${de}-a-${ate}`} linhas={csvRet} /></div>
        {rets.length ? (
          <ul className="divide-y divide-slate-100">
            {rets.map(r => (
              <li key={r.id} className="py-2.5 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-slate-900">{r.ent_entregas?.destinatario || "—"}{r.ent_entregas?.pedido_erp ? <span className="font-normal text-slate-500"> · pedido {r.ent_entregas.pedido_erp}</span> : null}</span>
                  <span className="text-xs text-slate-500">{brHora(r.retirado_em)}</span>
                </div>
                <div className="text-slate-700">
                  {r.tudo ? "Levou tudo" : (r.itens || []).map((i: Linha) => `${num(Number(i.quantidade))} ${i.unidade || ""} ${i.descricao}`).join(" · ")}
                </div>
                <div className="text-xs text-slate-500">
                  Quem levou: {r.quem_retirou}{r.documento ? ` (${r.documento})` : ""}{r.registrado_por_nome ? ` · registrado por ${r.registrado_por_nome}` : ""}{r.concluiu ? " · entrega concluída" : " · ainda falta material"}{r.obs ? ` · ${r.obs}` : ""}
                </div>
              </li>
            ))}
          </ul>
        ) : <Vazio texto={retiradasR.error ? "Falta rodar o SQL da retirada na empresa." : "Nenhuma retirada no período."} />}
      </Secao>
    </>
  )
}

function TabelaResumo({ linhas, titulo }: { linhas: { k: string; n: number; peso: number; atrasos: number }[]; titulo: string }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-slate-500">
        <tr className="border-b border-slate-200"><th className="py-2 pr-2 font-medium">{titulo}</th><th className="px-2 py-2 text-right font-medium">Entregas</th><th className="px-2 py-2 text-right font-medium">Com atraso</th><th className="py-2 pl-2 text-right font-medium">Peso</th></tr>
      </thead>
      <tbody className="divide-y divide-slate-100 tabular-nums">
        {linhas.map(l => (
          <tr key={l.k}>
            <td className="py-2 pr-2 font-medium text-slate-900">{l.k}</td>
            <td className="px-2 py-2 text-right">{l.n}</td>
            <td className={cn("px-2 py-2 text-right", l.atrasos ? "text-red-700" : "text-slate-500")}>{l.atrasos}</td>
            <td className="py-2 pl-2 text-right">{l.peso ? `${kg(l.peso)} kg` : "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// ---------------------------------------------------------------------------------------------- EXPEDIÇÃO
async function Expedicao({ supabase, de, ate }: { supabase: Awaited<ReturnType<typeof createClient>>; de: string; ate: string }) {
  const [sepR, filaR] = await Promise.all([
    supabase.from("ent_separacoes").select("*, ent_entregas(destinatario, cidade, uf, pedido_erp, itens, lead_id)")
      .or(`and(separado_em.gte.${inicioDia(de)},separado_em.lt.${fimDia(ate)}),and(conferido_em.gte.${inicioDia(de)},conferido_em.lt.${fimDia(ate)})`)
      .order("separado_em", { ascending: false }).limit(3000),
    supabase.from("ent_separacoes").select("status").in("status", ["separando", "separada", "conferindo"]),
  ])
  if (sepR.error) return <Vazio texto="A expedição ainda não está configurada neste banco (falta o SQL da separação)." />
  const seps = (sepR.data || []) as Linha[]
  const noPeriodo = (iso: string | null) => !!iso && iso >= inicioDia(de) && iso < fimDia(ate)
  const separadas = seps.filter(x => noPeriodo(x.separado_em))
  const conferidas = seps.filter(x => noPeriodo(x.conferido_em))
  const minSep = (x: Linha) => (x.separado_em && x.separacao_inicio ? (new Date(x.separado_em).getTime() - new Date(x.separacao_inicio).getTime()) / 60000 : null)
  const minEspera = (x: Linha) => (x.conferido_em && x.separado_em ? (new Date(x.conferido_em).getTime() - new Date(x.separado_em).getTime()) / 60000 : null)
  const media = (xs: (number | null)[]) => { const v = xs.filter((n): n is number => n != null && n >= 0); return v.length ? v.reduce((s, n) => s + n, 0) / v.length : null }
  const divergencias = separadas.filter(x => x.divergencia).length
  const devolucoes = seps.reduce((s, x) => s + ((x.devolucoes || []) as unknown[]).length, 0)
  const fila = (filaR.data || []) as Linha[]

  const pessoas = new Map<string, { sep: number; conf: number; tempos: number[]; div: number }>()
  const p = (n: string) => { if (!pessoas.has(n)) pessoas.set(n, { sep: 0, conf: 0, tempos: [], div: 0 }); return pessoas.get(n)! }
  for (const x of separadas) { const q = p(x.separado_por_nome || "—"); q.sep++; const t = minSep(x); if (t != null) q.tempos.push(t); if (x.divergencia) q.div++ }
  for (const x of conferidas) p(x.conferido_por_nome || "—").conf++
  const equipe = [...pessoas].map(([nome, v]) => ({ nome, ...v, tempo: media(v.tempos) })).sort((a, b) => b.sep + b.conf - (a.sep + a.conf))

  const csv: (string | number | null)[][] = [
    ["Cliente", "Cidade", "UF", "Pedido", "Produtos", "Separado por", "Separado em", "Tempo de separação (min)", "Conferido por", "Conferido em", "Divergência", "Devoluções", "Situação"],
    ...seps.map(x => [x.ent_entregas?.destinatario, x.ent_entregas?.cidade, x.ent_entregas?.uf, x.ent_entregas?.pedido_erp, (x.ent_entregas?.itens || []).length,
      x.separado_por_nome, brHora(x.separado_em), minSep(x) != null ? Math.round(minSep(x)!) : null, x.conferido_por_nome, brHora(x.conferido_em),
      x.divergencia ? "Sim" : "Não", ((x.devolucoes || []) as unknown[]).length, x.status]),
  ]

  return (
    <>
      <Indicadores className="xl:grid-cols-6">
        <Kpi titulo="Separadas" valor={String(separadas.length)} />
        <Kpi titulo="Conferidas" valor={String(conferidas.length)} />
        <Kpi titulo="Tempo médio de separação" valor={duracao(media(separadas.map(minSep)))} />
        <Kpi titulo="Espera até conferir" valor={duracao(media(conferidas.map(minEspera)))} sub="da separação à conferência (média)" />
        <Kpi titulo="Com divergência" valor={String(divergencias)} sub={`${devolucoes} devolução(ões) para separar de novo`} tom={divergencias ? "alerta" : "neutro"} />
        <Kpi titulo="Na fila agora" valor={String(fila.length)} sub={`${fila.filter(x => x.status === "separada").length} aguardando conferência`} />
      </Indicadores>

      <Secao titulo="Por pessoa" descricao="Quem separou e quem conferiu no período">
        {equipe.length ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr className="border-b border-slate-200"><th className="py-2 pr-2 font-medium">Pessoa</th><th className="px-2 py-2 text-right font-medium">Separou</th><th className="px-2 py-2 text-right font-medium">Tempo médio</th><th className="px-2 py-2 text-right font-medium">Com divergência</th><th className="py-2 pl-2 text-right font-medium">Conferiu</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {equipe.map(x => (
                <tr key={x.nome}>
                  <td className="py-2 pr-2 font-medium text-slate-900">{x.nome}</td>
                  <td className="px-2 py-2 text-right">{x.sep}</td>
                  <td className="px-2 py-2 text-right">{duracao(x.tempo)}</td>
                  <td className={cn("px-2 py-2 text-right", x.div ? "text-amber-700" : "text-slate-500")}>{x.div}</td>
                  <td className="py-2 pl-2 text-right">{x.conf}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Vazio texto="Nenhuma separação no período." />}
      </Secao>

      <Secao titulo={`Separações (${seps.length})`}>
        <div className="mb-3 flex justify-end"><ExportarCsv nome={`expedicao-${de}-a-${ate}`} linhas={csv} /></div>
        {seps.length ? (
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr className="border-b border-slate-200">
                  <th className="py-2 pr-3 font-medium">Cliente</th><th className="px-2 py-2 font-medium">Separado por</th><th className="px-2 py-2 font-medium">Separado em</th>
                  <th className="px-2 py-2 text-right font-medium">Tempo</th><th className="px-2 py-2 font-medium">Conferido por</th><th className="px-2 py-2 font-medium">Conferido em</th><th className="py-2 pl-2 font-medium">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {seps.map(x => (
                  <tr key={x.entrega_id}>
                    <td className="py-2 pr-3">
                      <Link href={`/expedicao/${x.entrega_id}`} className="font-medium text-slate-900 hover:underline">{x.ent_entregas?.destinatario || "—"}</Link>
                      <div className="text-xs text-slate-500">{[x.ent_entregas?.cidade, x.ent_entregas?.uf].filter(Boolean).join(" - ")}{x.ent_entregas?.pedido_erp ? ` · pedido ${x.ent_entregas.pedido_erp}` : ""}</div>
                    </td>
                    <td className="px-2 py-2 text-slate-700">{x.separado_por_nome || "—"}</td>
                    <td className="whitespace-nowrap px-2 py-2 tabular-nums text-slate-700">{brHora(x.separado_em)}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{duracao(minSep(x))}</td>
                    <td className="px-2 py-2 text-slate-700">{x.conferido_por_nome || "—"}</td>
                    <td className="whitespace-nowrap px-2 py-2 tabular-nums text-slate-700">{brHora(x.conferido_em)}</td>
                    <td className="py-2 pl-2 text-xs">
                      {x.divergencia && <span className="font-medium text-amber-700">Divergência. </span>}
                      {((x.devolucoes || []) as unknown[]).length > 0 && <span className="text-slate-600">{((x.devolucoes || []) as unknown[]).length} devolução(ões). </span>}
                      <span className="text-slate-500">{x.obs || ""}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Vazio texto="Nenhuma separação no período." />}
      </Secao>
    </>
  )
}
