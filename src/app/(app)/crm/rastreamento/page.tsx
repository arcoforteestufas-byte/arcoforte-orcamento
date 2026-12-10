import Link from "next/link"
import { AlarmClock, ArrowLeft, Hourglass, PhoneOff } from "lucide-react"
import { createClient, obterUsuario } from "@/utils/supabase/server"
import { calcularRastreamento, formatarDuracao, type AtividadeRastreio, type HistoricoRastreio, type Rastreamento } from "@/lib/crm-rastreamento"
import { Lista, Secao, Vazio } from "../../painel/ui"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

const mediana = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const pctTxt = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`)

export default async function RastreamentoPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const sp = await searchParams
  const dias = [30, 90, 180].includes(Number(sp.dias)) ? Number(sp.dias) : 30
  const supabase = await createClient()
  const user = await obterUsuario()
  if (!user) return null
  const admin = user.user_metadata?.cargo === "Administrador"
  const desde = new Date(Date.now() - dias * 86400000).toISOString()

  // leads que entraram no período + os abertos (para ver quem está esperando agora)
  const leads: Record<string, any>[] = []
  for (let de = 0; de < 10000; de += 1000) {
    const { data } = await supabase.from("crm_leads").select("id, titulo, status, criado_em, ganho_em, perdido_em, vendedor_id, cidade, uf, clientes(nome)")
      .or(`criado_em.gte.${desde},status.eq.aberto`).order("criado_em", { ascending: false }).range(de, de + 999)
    leads.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  const ids = leads.map(l => l.id)
  const atividades: (AtividadeRastreio & { lead_id: string })[] = []
  const historico: (HistoricoRastreio & { lead_id: string })[] = []
  let semHistorico = false
  for (let i = 0; i < ids.length; i += 200) {
    const lote = ids.slice(i, i + 200)
    const [a, h] = await Promise.all([
      supabase.from("crm_lead_atividades").select("*").in("lead_id", lote).in("tipo", ["ligacao", "whatsapp", "visita", "email"]),
      supabase.from("crm_lead_historico").select("lead_id, tipo, para_id, funil_id, criado_em").in("lead_id", lote),
    ])
    atividades.push(...((a.data || []) as (AtividadeRastreio & { lead_id: string })[]))
    if (h.error) semHistorico = true
    else historico.push(...((h.data || []) as (HistoricoRastreio & { lead_id: string })[]))
  }
  const { data: usuariosR } = await supabase.from("usuarios").select("id, nome")
  // perdas registradas (o lead perdido "no perfil" vai para a nutrição e volta a ficar aberto)
  const perdasR = await supabase.from("crm_lead_perdas").select("lead_id, vendedor_id, lead_criado_em").gte("lead_criado_em", desde).limit(10000)
  const nome = (id: string | null) => (usuariosR || []).find(u => u.id === id)?.nome || "—"

  const porLead = new Map<string, Rastreamento>()
  for (const l of leads) {
    porLead.set(l.id, calcularRastreamento(l as any, atividades.filter(a => a.lead_id === l.id), historico.filter(h => h.lead_id === l.id)))
  }

  // por usuário: períodos em que foi responsável e começaram no período
  type Linha = { id: string; recebidos: number; primeiras: number[]; ate1h: number; ate24h: number; semContato: number; contatos: number; respostas: number; esperando: number; parados: number; ganhos: number; perdidos: number }
  const linhas = new Map<string, Linha>()
  const linha = (id: string) => {
    if (!linhas.has(id)) linhas.set(id, { id, recebidos: 0, primeiras: [], ate1h: 0, ate24h: 0, semContato: 0, contatos: 0, respostas: 0, esperando: 0, parados: 0, ganhos: 0, perdidos: 0 })
    return linhas.get(id)!
  }
  for (const l of leads) {
    const r = porLead.get(l.id)!
    for (const p of r.responsaveis) {
      if (!p.usuario_id || p.inicio < desde) continue
      const x = linha(p.usuario_id)
      x.recebidos++
      x.contatos += p.contatos
      if (p.primeiraRespostaMin != null) {
        x.primeiras.push(p.primeiraRespostaMin)
        if (p.primeiraRespostaMin <= 60) x.ate1h++
        if (p.primeiraRespostaMin <= 1440) x.ate24h++
      } else if (p.minutos > 1440) x.semContato++
    }
    const atual = linha(l.vendedor_id)
    if (l.status === "aberto") {
      if (r.clienteEsperandoMin != null) atual.esperando++
      if ((r.semContatoMin ?? 0) > 3 * 1440) atual.parados++
    }
    if (l.criado_em >= desde) {
      atual.respostas += r.respostasCliente
      if (l.status === "ganho") atual.ganhos++
      if (perdasR.error && l.status === "perdido") atual.perdidos++
    }
  }
  if (!perdasR.error) {
    for (const p of perdasR.data || []) if (p.vendedor_id) linha(p.vendedor_id).perdidos++
  }
  const tabela = [...linhas.values()].filter(x => admin || x.id === user.id).filter(x => x.recebidos || x.esperando || x.parados)
    .sort((a, b) => (mediana(a.primeiras) ?? Infinity) - (mediana(b.primeiras) ?? Infinity))

  const visiveis = leads.filter(l => admin || l.vendedor_id === user.id)
  const esperando = visiveis.filter(l => porLead.get(l.id)!.clienteEsperandoMin != null)
    .sort((a, b) => porLead.get(b.id)!.clienteEsperandoMin! - porLead.get(a.id)!.clienteEsperandoMin!)
  const nuncaContatados = visiveis.filter(l => l.status === "aberto" && porLead.get(l.id)!.contatosEmpresa === 0)
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em))
  const tom = (m: number | null) => m == null ? "text-slate-700" : m <= 60 ? "text-emerald-800" : m <= 1440 ? "text-amber-800" : "text-red-700"

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/crm" className="mb-1 inline-flex items-center gap-1 text-sm text-slate-700 hover:text-slate-950"><ArrowLeft className="h-4 w-4" /> CRM</Link>
          <h2 className="text-3xl font-extrabold tracking-tight">Rastreamento dos leads</h2>
          <p className="text-slate-700">Quanto tempo cada um leva para responder, quem está esperando e como os clientes interagem.</p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5" role="group" aria-label="Período">
          {[30, 90, 180].map(d => (
            <Link key={d} href={`/crm/rastreamento?dias=${d}`} aria-current={d === dias ? "page" : undefined}
              className={cn("rounded-md px-3 py-1.5 text-sm font-semibold", d === dias ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100")}>{d} dias</Link>
          ))}
        </div>
      </div>

      {semHistorico && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          O histórico de responsáveis ainda não existe neste banco: rode o arquivo <b>crm-rastreamento.sql</b> no Supabase. Até lá, cada lead conta como se estivesse com o responsável atual desde que entrou.
        </div>
      )}

      <Secao titulo={admin ? "Equipe" : "Você"} descricao={`Leads recebidos nos últimos ${dias} dias. Tempos em horas corridas.`}>
        {tabela.length ? (
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="text-left text-xs text-slate-700">
                <tr className="border-b">
                  <th className="py-2 pr-3 font-semibold">Usuário</th>
                  <th className="px-2 py-2 text-right font-semibold">Recebidos</th>
                  <th className="px-2 py-2 text-right font-semibold" title="Mediana do tempo até o 1º contato depois de receber o lead">1ª resposta (mediana)</th>
                  <th className="px-2 py-2 text-right font-semibold">Em até 1 h</th>
                  <th className="px-2 py-2 text-right font-semibold">Em até 24 h</th>
                  <th className="px-2 py-2 text-right font-semibold" title="Ficaram mais de 24 h com ele sem nenhum contato">Sem contato</th>
                  <th className="px-2 py-2 text-right font-semibold">Contatos por lead</th>
                  <th className="px-2 py-2 text-right font-semibold" title="Respostas dos clientes ÷ contatos feitos">Resposta dos clientes</th>
                  <th className="px-2 py-2 text-right font-semibold" title="Abertos agora: cliente esperando resposta">Esperando agora</th>
                  <th className="px-2 py-2 text-right font-semibold" title="Abertos agora sem contato há mais de 3 dias">Parados +3 dias</th>
                  <th className="py-2 pl-2 text-right font-semibold">Ganhos / perdidos</th>
                </tr>
              </thead>
              <tbody>
                {tabela.map(x => {
                  const med = mediana(x.primeiras)
                  const base = x.primeiras.length + x.semContato
                  return (
                    <tr key={x.id} className="border-b last:border-0">
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">{nome(x.id)}</td>
                      <td className="px-2 text-right tabular-nums">{x.recebidos}</td>
                      <td className={cn("px-2 text-right font-bold tabular-nums", tom(med))}>{formatarDuracao(med)}</td>
                      <td className="px-2 text-right tabular-nums">{pctTxt(base ? x.ate1h / base : null)}</td>
                      <td className="px-2 text-right tabular-nums">{pctTxt(base ? x.ate24h / base : null)}</td>
                      <td className={cn("px-2 text-right tabular-nums", x.semContato ? "font-bold text-red-700" : "")}>{x.semContato}</td>
                      <td className="px-2 text-right tabular-nums">{x.recebidos ? (x.contatos / x.recebidos).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"}</td>
                      <td className="px-2 text-right tabular-nums">{pctTxt(x.contatos ? Math.min(1, x.respostas / x.contatos) : null)}</td>
                      <td className={cn("px-2 text-right tabular-nums", x.esperando ? "font-bold text-red-700" : "")}>{x.esperando}</td>
                      <td className={cn("px-2 text-right tabular-nums", x.parados ? "font-bold text-amber-800" : "")}>{x.parados}</td>
                      <td className="py-2.5 pl-2 text-right tabular-nums">{x.ganhos} / {x.perdidos}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : <Vazio texto="Nenhum lead no período." />}
      </Secao>

      <div className="grid gap-6 lg:grid-cols-2">
        <Secao titulo="Clientes esperando resposta" descricao="O cliente falou por último e ninguém retornou">
          <Lista vazio="Ninguém esperando. Ótimo!" itens={esperando.slice(0, 12).map(l => ({
            id: l.id, titulo: l.titulo, href: `/crm/lead/${l.id}`, icone: AlarmClock, tom: "ruim" as const,
            sub: `${nome(l.vendedor_id)}${l.clientes?.nome && l.clientes.nome !== l.titulo ? ` · ${l.clientes.nome}` : ""}`,
            direita: formatarDuracao(porLead.get(l.id)!.clienteEsperandoMin),
          }))} />
        </Secao>
        <Secao titulo="Leads sem nenhum contato" descricao="Abertos e ainda sem ligação, WhatsApp, visita ou e-mail">
          <Lista vazio="Todos os leads abertos já tiveram contato." itens={nuncaContatados.slice(0, 12).map(l => {
            const m = porLead.get(l.id)!.semContatoMin
            return {
              id: l.id, titulo: l.titulo, href: `/crm/lead/${l.id}`, icone: m != null && m > 1440 ? PhoneOff : Hourglass,
              tom: m != null && m > 1440 ? "ruim" as const : "alerta" as const,
              sub: nome(l.vendedor_id), direita: `entrou há ${formatarDuracao(m)}`,
            }
          })} />
        </Secao>
      </div>
      <p className="text-xs text-slate-600">
        Contam como contato: ligação, WhatsApp, visita e e-mail registrados no histórico do lead. A resposta do cliente conta quando o contato é registrado como “O cliente respondeu / chamou”.
      </p>
    </div>
  )
}
