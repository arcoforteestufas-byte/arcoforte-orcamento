import Link from "next/link"
import { AlertTriangle, CalendarRange, CheckCircle2, ClipboardCheck, PackageOpen, Route, Truck } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import type { SupabaseClient } from "@supabase/supabase-js"
import { HOJE, carregarEntregas, diasEntre } from "@/lib/painel/dados"
import { resumoPrazos } from "@/app/actions/entregas"
import { Kpi, Lista, Saudacao, Secao, Vazio, dataCurta } from "./ui"

/** Painel da logística: entregas, viagens e prazos dos contratos */
export async function PainelLogistica({ supabase, nome }: { supabase: SupabaseClient; nome: string }) {
  const [entregas, prazos] = await Promise.all([carregarEntregas(supabase), resumoPrazos().catch(() => null)])
  const hoje = HOJE()
  if (!entregas) return <Vazio texto="Entregas ainda não configuradas." />
  const ruins = prazos ? prazos.atrasada + prazos.depois_prazo : 0
  return (
    <div className="flex flex-col gap-6">
      <Saudacao nome={nome} subtitulo={ruins ? `${ruins} venda(s) com o prazo de entrega estourado. Veja abaixo.` : "Entregas em dia."}
        acoes={<>
          <Link href="/entregas" className={buttonVariants({ className: "gap-2 bg-[#d97021] text-white hover:bg-[#c3631b]" })}><Truck className="h-4 w-4" /> Entregas</Link>
          <Link href="/expedicao" className={buttonVariants({ variant: "outline", className: "gap-2" })}><ClipboardCheck className="h-4 w-4" /> Expedição</Link>
        </>} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi titulo="A programar" valor={String(entregas.aProgramar.length)} icone={PackageOpen} tom={entregas.aProgramar.length ? "alerta" : "bom"} href="/entregas" sub="vendas sem viagem" />
        <Kpi titulo="Programadas" valor={String(entregas.programadas)} icone={CalendarRange} href="/entregas" sub="já numa viagem" />
        <Kpi titulo="Em rota" valor={String(entregas.emRota)} icone={Route} href="/entregas" sub="saíram para entrega" />
        <Kpi titulo="Entregues no mês" valor={String(entregas.entreguesMes)} icone={CheckCircle2} tom="bom" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Secao titulo="Prazos dos contratos" descricao="Vendas atrasadas, depois do prazo ou em risco" acao={{ rotulo: "Vendas", href: "/entregas?aba=vendas" }}>
          <Lista vazio="Nenhuma venda com prazo em risco." itens={(prazos?.urgentes || []).slice(0, 8).map(u => ({
            id: u.id, titulo: u.titulo, href: `/crm/lead/${u.id}`, icone: AlertTriangle,
            tom: u.risco === "atrasada" || u.risco === "depois_prazo" ? "ruim" as const : "alerta" as const,
            sub: [u.cliente, [u.cidade, u.uf].filter(Boolean).join("/")].filter(Boolean).join(" · "),
            direita: u.risco === "sem_prazo" ? "sem prazo" : u.risco === "atrasada" ? `venceu ${dataCurta(u.prazo)}` : `prazo ${dataCurta(u.prazo)}`,
          }))} />
        </Secao>
        <Secao titulo="Próximas viagens" descricao="Planejadas e em rota" acao={{ rotulo: "Entregas", href: "/entregas" }}>
          <Lista vazio="Nenhuma viagem planejada." itens={entregas.viagens.slice(0, 8).map(v => {
            const d = diasEntre(hoje, v.saida_prevista)
            return {
              id: v.id, titulo: v.titulo || "Viagem", href: `/entregas/viagem/${v.id}`, icone: Truck,
              tom: v.status === "em_rota" ? "neutro" as const : d < 0 ? "ruim" as const : "neutro" as const,
              sub: `${v.paradas} parada(s) · saída ${dataCurta(v.saida_prevista)}`,
              direita: v.status === "em_rota" ? "em rota" : d === 0 ? "sai hoje" : d > 0 ? `em ${d} dia(s)` : "saída atrasada",
            }
          })} />
        </Secao>
      </div>
      <Secao titulo="Entregas a programar" descricao="Vendas fechadas esperando viagem" acao={{ rotulo: "Programar", href: "/entregas" }}>
        <Lista vazio="Nada a programar." itens={entregas.aProgramar.slice(0, 10).map(e => ({
          id: e.id, titulo: e.destinatario, icone: PackageOpen, href: "/entregas",
          sub: [e.cidade, e.uf].filter(Boolean).join("/") || undefined,
          direita: e.chegada_prevista ? `prevista ${dataCurta(e.chegada_prevista)}` : undefined,
        }))} />
      </Secao>
    </div>
  )
}
