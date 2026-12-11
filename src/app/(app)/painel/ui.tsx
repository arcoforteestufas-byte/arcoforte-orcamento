import Link from "next/link"
import { ArrowDownRight, ArrowUpRight, ChevronRight, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })
export const brlCurto = (n: number) =>
  n >= 1_000_000 ? `R$ ${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`
    : n >= 10_000 ? `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`
      : brl(n)
export const pct = (n: number | null) => (n == null ? "—" : `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`)
export const dataCurta = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().slice(0, 2).join("/") : "—")

/** Variação entre dois valores (null quando não dá para comparar) */
export function variacao(atual: number, anterior: number) {
  if (!anterior) return atual ? null : 0
  return (atual - anterior) / anterior
}

export function Kpi({ titulo, valor, sub, icone: Icone, tendencia, tom = "neutro", href }: {
  titulo: string; valor: string; sub?: string; icone: LucideIcon
  /** variação vs período anterior (0,12 = +12%) */
  tendencia?: number | null
  tom?: "neutro" | "bom" | "alerta" | "ruim"
  href?: string
}) {
  const corIcone = { neutro: "text-slate-500", bom: "text-emerald-700", alerta: "text-amber-700", ruim: "text-red-700" }[tom]
  const faixa = { neutro: "", bom: "bg-emerald-600", alerta: "bg-amber-500", ruim: "bg-red-600" }[tom]
  const conteudo = (
    <div className={cn("relative flex h-full flex-col gap-2 overflow-hidden rounded-xl border border-border bg-white p-3 pl-4 sombra-superficie transition-colors sm:gap-2.5 sm:p-4 sm:pl-5",
      href && "hover:border-slate-300")}>
      {/* faixa de cor à esquerda: diz se o número está bom, em alerta ou ruim */}
      {faixa && <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", faixa)} />}
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] font-medium leading-tight text-slate-600 sm:text-sm">{titulo}</span>
        <Icone className={cn("hidden h-[18px] w-[18px] shrink-0 sm:block", corIcone)} aria-hidden />
      </div>
      <div className="text-xl font-bold leading-none tracking-tight text-slate-950 tabular-nums [font-stretch:112%] sm:text-[1.65rem]">{valor}</div>
      <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
        {tendencia !== undefined && tendencia !== null && (
          <span className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-bold",
            tendencia >= 0 ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>
            {tendencia >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {Math.abs(tendencia * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%
          </span>
        )}
        {sub && <span>{sub}</span>}
      </div>
    </div>
  )
  return href ? <Link href={href} className="block h-full rounded-xl">{conteudo}</Link> : conteudo
}

export function Secao({ titulo, descricao, acao, children, className }: {
  titulo: string; descricao?: string; acao?: { rotulo: string; href: string }; children: React.ReactNode; className?: string
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-xl border border-border bg-white sombra-superficie", className)}>
      <header className="flex items-start justify-between gap-3 px-4 pb-1 pt-4 sm:px-5">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-slate-900">{titulo}</h3>
          {descricao && <p className="mt-0.5 text-xs text-slate-600">{descricao}</p>}
        </div>
        {acao && (
          <Link href={acao.href} className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-2 py-1 text-sm font-semibold text-[#b4561a] hover:bg-orange-50">
            {acao.rotulo} <ChevronRight className="h-4 w-4" />
          </Link>
        )}
      </header>
      <div className="min-w-0 flex-1 px-4 pb-4 pt-3 sm:px-5 sm:pb-5">{children}</div>
    </section>
  )
}

export function Vazio({ texto }: { texto: string }) {
  return <p className="py-6 text-center text-sm text-slate-600">{texto}</p>
}

/** Colunas por mês (ex.: vendido nos últimos 6 meses) */
export function ColunasMes({ dados, formato = brlCurto }: { dados: { rotulo: string; valor: number; extra?: string; destaque?: boolean }[]; formato?: (n: number) => string }) {
  const max = Math.max(1, ...dados.map(d => d.valor))
  return (
    <div className="flex h-56 items-end gap-2 sm:gap-3" role="img" aria-label={dados.map(d => `${d.rotulo}: ${formato(d.valor)}`).join("; ")}>
      {dados.map(d => (
        <div key={d.rotulo} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
          <span className="text-[11px] font-bold tabular-nums text-slate-800">{d.valor ? formato(d.valor) : ""}</span>
          <div className={cn("w-full max-w-14 rounded-t-lg transition-all", d.destaque ? "bg-[#d97021]" : "bg-slate-300")}
            style={{ height: `${Math.max(d.valor ? 4 : 1, (d.valor / max) * 100)}%` }} />
          <span className={cn("text-xs capitalize", d.destaque ? "font-bold text-slate-900" : "text-slate-600")}>{d.rotulo}</span>
          {d.extra && <span className="-mt-1 text-[11px] text-slate-600">{d.extra}</span>}
        </div>
      ))}
    </div>
  )
}

/** Barras deitadas (ranking, origem, motivos) */
export function Barras({ itens, formato = (n: number) => String(n), cor = "#d97021" }: {
  itens: { rotulo: string; valor: number; detalhe?: string; href?: string; cor?: string }[]
  formato?: (n: number) => string; cor?: string
}) {
  const max = Math.max(1, ...itens.map(i => i.valor))
  return (
    <ul className="flex flex-col gap-3">
      {itens.map((i, k) => {
        const linha = (
          <>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-semibold text-slate-900">{i.rotulo}</span>
              <span className="shrink-0 font-bold tabular-nums text-slate-900">{formato(i.valor)}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full" style={{ width: `${Math.max(2, (i.valor / max) * 100)}%`, backgroundColor: i.cor || cor }} />
            </div>
            {i.detalhe && <div className="mt-0.5 text-xs text-slate-600">{i.detalhe}</div>}
          </>
        )
        return <li key={k}>{i.href ? <Link href={i.href} className="block rounded-md hover:bg-slate-50">{linha}</Link> : linha}</li>
      })}
    </ul>
  )
}

/** Funil: uma barra por etapa, larguras proporcionais à quantidade */
export function Funil({ etapas }: { etapas: { nome: string; cor: string; qtd: number; valor: number }[] }) {
  const max = Math.max(1, ...etapas.map(e => e.qtd))
  return (
    <ol className="flex flex-col gap-2">
      {etapas.map(e => (
        <li key={e.nome} className="grid grid-cols-[minmax(7rem,10rem)_1fr] items-center gap-3">
          <span className="truncate text-sm font-semibold text-slate-800" title={e.nome}>{e.nome}</span>
          <div className="flex items-center gap-2">
            <div className="flex h-8 items-center rounded-lg px-2 text-sm font-bold text-white shadow-xs"
              style={{ width: `${Math.max(12, (e.qtd / max) * 100)}%`, backgroundColor: e.cor }}>
              {e.qtd}
            </div>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-700">{e.valor ? brlCurto(e.valor) : ""}</span>
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Lista de itens com link (leads, tarefas, viagens) */
export function Lista({ itens, vazio }: {
  itens: { id: string; titulo: string; sub?: string; direita?: string; tom?: "ruim" | "alerta" | "neutro"; href?: string; icone?: LucideIcon }[]
  vazio: string
}) {
  if (!itens.length) return <Vazio texto={vazio} />
  return (
    <ul className="-my-2 divide-y divide-slate-100">
      {itens.map(i => {
        const Icone = i.icone
        const corpo = (
          <div className="flex items-center gap-3 py-2.5">
            {Icone && <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
              i.tom === "ruim" ? "bg-red-50 text-red-700" : i.tom === "alerta" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-700")}><Icone className="h-4 w-4" aria-hidden /></span>}
            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">{i.titulo}</div>
              {i.sub && <div className="line-clamp-2 text-xs text-slate-600 sm:truncate">{i.sub}</div>}
            </div>
            {i.direita && <span className={cn("max-w-[38%] shrink-0 text-right text-xs font-bold leading-tight tabular-nums",
              i.tom === "ruim" ? "text-red-700" : i.tom === "alerta" ? "text-amber-800" : "text-slate-700")}>{i.direita}</span>}
          </div>
        )
        return <li key={i.id}>{i.href ? <Link href={i.href} className="-mx-2 block rounded-lg px-2 hover:bg-slate-50">{corpo}</Link> : corpo}</li>
      })}
    </ul>
  )
}

export function Saudacao({ nome, subtitulo, acoes }: { nome: string; subtitulo: string; acoes?: React.ReactNode }) {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(new Date()))
  const ola = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"
  const dataBruta = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(new Date())
  const data = dataBruta.charAt(0).toUpperCase() + dataBruta.slice(1)
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-slate-600">{data}</p>
        <h2 className="text-[1.75rem] font-bold leading-tight text-slate-950 sm:text-3xl">{ola}, {nome.split(" ")[0]}</h2>
        <p className="text-slate-700">{subtitulo}</p>
      </div>
      {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
    </div>
  )
}
