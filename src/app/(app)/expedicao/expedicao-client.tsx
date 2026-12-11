"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, ClipboardCheck, Layers, PackageCheck, RefreshCw, Truck } from "lucide-react"
import { NOMES_UF, STATUS_SEPARACAO, agruparPorLocal, chavesDosItens, type EntregaExpedicao, type StatusSeparacao } from "@/lib/entregas-types"

function dataBr(iso: string | null | undefined) {
  if (!iso) return ""
  const [a, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}/${a}`
}

function statusSep(e: EntregaExpedicao): StatusSeparacao {
  return e.separacao?.status || "pendente"
}

/** quantos produtos já foram marcados na etapa atual */
function progresso(e: EntregaExpedicao) {
  const chaves = chavesDosItens(e.itens)
  const s = e.separacao
  if (!s) return { feitos: 0, total: chaves.length }
  const por = new Map(s.itens.map(i => [i.chave, i]))
  const feitos = chaves.filter(k => {
    const i = por.get(k)
    return s.status === "conferindo" || s.status === "conferida" ? i?.conferida != null : i?.separada != null
  }).length
  return { feitos, total: chaves.length }
}

type Filtro = StatusSeparacao | "todas"
const ABAS: { id: Filtro; rotulo: string }[] = [
  { id: "pendente", rotulo: "A separar" },
  { id: "separando", rotulo: "Separando" },
  { id: "separada", rotulo: "A conferir" },
  { id: "conferindo", rotulo: "Conferindo" },
  { id: "conferida", rotulo: "Conferidas" },
  { id: "todas", rotulo: "Todas" },
]

export function ExpedicaoClient({ entregas, erro, relatorios = false }: { entregas: EntregaExpedicao[]; erro: string | null; relatorios?: boolean }) {
  const router = useRouter()
  const contagem = useMemo(() => {
    const c: Record<string, number> = { todas: entregas.length }
    for (const e of entregas) c[statusSep(e)] = (c[statusSep(e)] || 0) + 1
    return c
  }, [entregas])
  // abre na primeira aba que tem trabalho
  const [filtro, setFiltro] = useState<Filtro>(() => (["separando", "conferindo", "separada", "pendente"] as Filtro[]).find(f => contagem[f]) || "todas")
  const lista = filtro === "todas" ? entregas : entregas.filter(e => statusSep(e) === filtro)
  const [amanha] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 10))
  // separação em lote: só entregas que ainda não terminaram a separação
  const [selecionadas, setSelecionadas] = useState<string[]>([])
  const [agrupar, setAgrupar] = useState(true)
  const podeLote = (e: EntregaExpedicao) => statusSep(e) === "pendente" || statusSep(e) === "separando"
  const selValidas = selecionadas.filter(id => entregas.some(e => e.id === id && podeLote(e)))
  const alternar = (id: string) => setSelecionadas(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  const selecionaveisNaLista = lista.filter(podeLote)

  // atualiza sozinho a cada minuto (outra pessoa pode ter mexido)
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 60000)
    return () => clearInterval(t)
  }, [router])

  const cartao = (e: EntregaExpedicao) => {
    const st = statusSep(e)
    const p = progresso(e)
    const saida = e.viagem?.saida_prevista
    const urgente = st !== "conferida" && !!saida && saida.slice(0, 10) <= amanha
    return (
      <li key={e.id} className="flex items-stretch gap-2">
        {podeLote(e) ? (
          <label className={`flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border ${selValidas.includes(e.id) ? "border-[#d97021] bg-orange-50" : "border-slate-200 bg-white"}`}
            title="Separar junto com outras">
            <input type="checkbox" className="h-5 w-5 accent-[#d97021]" checked={selValidas.includes(e.id)} onChange={() => alternar(e.id)} />
          </label>
        ) : selecionaveisNaLista.length > 0 && <span className="w-11 shrink-0" />}
        <Link href={`/expedicao/${e.id}`} className="block min-w-0 flex-1 rounded-lg border border-slate-200 bg-white p-4 transition-[border-color,box-shadow] hover:border-slate-300 hover:shadow-[0_2px_8px_rgb(31_39_37/0.08)]">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[15px] font-semibold text-slate-950">{e.destinatario}</div>
              <div className="text-[13px] text-slate-600">
                {[e.cidade && `${e.cidade}${e.uf ? ` - ${e.uf}` : ""}`, e.pedido_erp && `Pedido ${e.pedido_erp}`, `${e.itens.length} produto(s)`].filter(Boolean).join(" · ")}
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-800">
              <span aria-hidden className={`h-2 w-2 rounded-full ${st === "conferida" ? "bg-emerald-600" : st === "pendente" ? "bg-slate-300" : "bg-[#d97021]"}`} />
              {STATUS_SEPARACAO[st].rotulo}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-slate-600">
            <span className={urgente ? "font-semibold text-red-700" : ""}>
              {saida ? `${urgente ? "Sai logo: " : "Caminhão sai "}${dataBr(saida)}${e.viagem?.titulo ? ` · ${e.viagem.titulo}` : ""}` : "Sem viagem marcada"}
              {e.status === "em_rota" && " · já saiu sem conferir"}
            </span>
            {(st === "separando" || st === "conferindo") && <span>{p.feitos} de {p.total} marcados</span>}
            {e.separacao?.separado_por_nome && <span>Separou: {e.separacao.separado_por_nome}</span>}
            {e.separacao?.conferido_por_nome && <span>Conferiu: {e.separacao.conferido_por_nome}</span>}
            {e.separacao?.divergencia && <span className="font-semibold text-amber-700">Separada com falta de produto</span>}
          </div>
          {(st === "separando" || st === "conferindo") && (
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-[#d97021]" style={{ width: `${p.total ? (p.feitos / p.total) * 100 : 0}%` }} />
            </div>
          )}
        </Link>
      </li>
    )
  }

  // marca/desmarca todas as que podem ir para o lote dentro de um grupo
  const marcarGrupo = (grupo: EntregaExpedicao[]) => {
    const ids = grupo.filter(podeLote).map(e => e.id)
    const todas = ids.every(id => selValidas.includes(id))
    setSelecionadas(todas ? selValidas.filter(id => !ids.includes(id)) : Array.from(new Set([...selValidas, ...ids])))
  }

  const cabecalho = (nivel: 1 | 2 | 3, titulo: string, itens: EntregaExpedicao[]) => {
    const ids = itens.filter(podeLote).map(e => e.id)
    const marcadas = ids.filter(id => selValidas.includes(id)).length
    const produtos = itens.reduce((s, e) => s + e.itens.length, 0)
    const peso = itens.reduce((s, e) => s + (Number(e.peso_kg) || 0), 0)
    return (
      <div className={`flex items-center gap-2 ${nivel === 1 ? "border-b border-slate-200 pb-2 pt-1" : "px-1"}`}>
        {ids.length > 0 && (
          <input type="checkbox" className="h-4 w-4 accent-[#d97021]" title="Marcar todas deste grupo para separar juntas"
            checked={marcadas === ids.length} ref={el => { if (el) el.indeterminate = marcadas > 0 && marcadas < ids.length }}
            onChange={() => marcarGrupo(itens)} />
        )}
        <span className={nivel === 1 ? "text-base font-semibold text-slate-950" : nivel === 2 ? "text-sm font-semibold text-slate-900" : "text-sm font-medium text-slate-800"}>{titulo}</span>
        <span className="text-xs text-slate-500">
          {itens.length} entrega(s) · {produtos} produto(s){peso > 0 ? ` · ${peso.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} kg` : ""}
        </span>
      </div>
    )
  }


  return (
    <div className="w-full space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-[1.75rem] font-semibold tracking-tight text-slate-950">Expedição</h1>
          <p className="text-sm text-slate-500">Separação e conferência da carga. Uma pessoa separa, outra confere.</p>
        </div>
        <div className="flex shrink-0 gap-2">
          {relatorios && (
            <a href="/entregas/relatorios?aba=itens&falta=1" className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium hover:bg-slate-50">O que falta separar</a>
          )}
          <button onClick={() => router.refresh()} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium hover:bg-slate-50">
            <RefreshCw className="h-4 w-4" /> Atualizar
          </button>
        </div>
      </div>

      {erro ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{erro}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-6" role="tablist" aria-label="Etapas da expedição">
            {ABAS.map((a, i) => (
              <button key={a.id} role="tab" aria-selected={filtro === a.id} onClick={() => setFiltro(a.id)}
                className={`relative flex flex-col bg-white px-3 py-3 text-left transition-colors hover:bg-slate-50 ${filtro === a.id ? "bg-slate-50" : ""}`}>
                {filtro === a.id && <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-slate-950" />}
                <span className="text-xs text-slate-500">{a.id === "todas" ? "Total" : `${i + 1}. ${a.rotulo}`}</span>
                <span className={`mt-1 text-xl font-semibold leading-none tabular-nums ${contagem[a.id] ? "text-slate-950" : "text-slate-400"}`}>{contagem[a.id] || 0}</span>
              </button>
            ))}
          </div>

          {!lista.length ? (
            <div className="rounded-xl border bg-background p-10 text-center text-sm text-muted-foreground">
              <PackageCheck className="mx-auto mb-2 h-8 w-8 opacity-40" />
              {entregas.length ? "Nada nesta etapa." : "Nenhuma entrega com produtos para separar. Os produtos entram ao importar o pedido do Sensio na entrega."}
            </div>
          ) : (
            <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" className="accent-[#d97021]" checked={agrupar} onChange={x => setAgrupar(x.target.checked)} /> Agrupar por região, estado e cidade
              </label>
              {selecionaveisNaLista.length > 1 && (
                <span>
                  Marque para separar juntas ·{" "}
                  <button className="font-medium text-[#d97021] hover:underline" onClick={() => marcarGrupo(selecionaveisNaLista)}>
                    {selecionaveisNaLista.every(e => selValidas.includes(e.id)) ? "desmarcar todas" : "marcar todas"}
                  </button>
                </span>
              )}
            </div>
            {!agrupar ? (
              <ul className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">{lista.map(cartao)}</ul>
            ) : (
              <div className="space-y-4">
                {agruparPorLocal(lista, e => ({ uf: e.uf, cidade: e.cidade })).map(r => (
                  <section key={r.regiao} className="space-y-2">
                    {cabecalho(1, r.regiao, r.itens)}
                    {r.estados.map(es => (
                      <div key={es.uf} className="space-y-2 pl-1">
                        {r.estados.length > 1 || es.cidades.length > 1 ? cabecalho(2, es.uf === "—" ? "Sem estado" : `${NOMES_UF[es.uf] || es.uf} (${es.uf})`, es.itens) : null}
                        {es.cidades.map(c => (
                          <div key={c.cidade} className="space-y-2">
                            {cabecalho(3, `${c.cidade}${es.uf !== "—" ? ` - ${es.uf}` : ""}`, c.itens)}
                            <ul className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">{c.itens.map(cartao)}</ul>
                          </div>
                        ))}
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            )}
            </>
          )}
        </>
      )}

      {selValidas.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur md:left-72">
          <div className="mx-auto flex max-w-3xl items-center gap-2">
            <button className="text-sm text-muted-foreground hover:text-foreground" onClick={() => setSelecionadas([])}>Limpar</button>
            <Link href={`/expedicao/lote?ids=${selValidas.join(",")}`}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-md bg-[#d97021] text-base font-semibold text-white hover:bg-[#c3631b]">
              <Layers className="h-5 w-5" />
              {selValidas.length === 1 ? "Separar 1 entrega" : `Separar ${selValidas.length} entregas juntas`}
              <span className="text-sm font-normal opacity-90">· {entregas.filter(e => selValidas.includes(e.id)).reduce((s, e) => s + e.itens.length, 0)} itens</span>
            </Link>
          </div>
        </div>
      )}
      {selValidas.length > 0 && <div className="h-20" />}
    </div>
  )
}
