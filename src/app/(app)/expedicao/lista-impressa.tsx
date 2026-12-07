"use client"

// Lista de separação para IMPRIMIR (Expedição). Na tela fica escondida (hidden print:block);
// ao imprimir, a tela normal some e só esta lista sai no papel, em A4, com cabeçalho da empresa,
// dados da entrega, tabela de produtos com caixas para marcar e assinaturas.

import { useSettings } from "@/contexts/SettingsContext"
import { STATUS_SEPARACAO, chavesDosItens, type EntregaExpedicao, type SepItem } from "@/lib/entregas-types"

const num = (n: number | null | undefined, casas = 3) =>
  n == null ? "" : (Math.round(n * 10 ** casas) / 10 ** casas).toLocaleString("pt-BR", { maximumFractionDigits: casas })
function dataBr(iso: string | null | undefined) {
  if (!iso) return ""
  const [a, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}/${a}`
}
const agora = () => new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })

function Caixa({ valor }: { valor?: string }) {
  return valor
    ? <span className="font-semibold">{valor}</span>
    : <span className="inline-block h-3.5 w-3.5 border border-black align-middle" />
}

function Cabecalho({ titulo, subtitulo }: { titulo: string; subtitulo?: string }) {
  const { settings } = useSettings()
  return (
    <div className="flex items-end justify-between gap-4 border-b-2 border-black pb-2">
      <div className="flex items-center gap-3">
        {settings.logo_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={settings.logo_url} alt="" className="h-10 w-auto object-contain" />
          : null}
        <div className="text-[15px] font-bold uppercase leading-tight">{settings.nome_empresa}</div>
      </div>
      <div className="text-right">
        <div className="text-[17px] font-bold uppercase tracking-wide">{titulo}</div>
        {subtitulo && <div className="text-[11px]">{subtitulo}</div>}
        <div className="text-[10px] text-neutral-600">Impresso em {agora()}</div>
      </div>
    </div>
  )
}

function Assinaturas({ campos }: { campos: string[] }) {
  return (
    <div className="mt-8 grid gap-6" style={{ gridTemplateColumns: `repeat(${campos.length}, minmax(0, 1fr))`, breakInside: "avoid" }}>
      {campos.map(c => (
        <div key={c} className="text-[11px]">
          <div className="h-8 border-b border-black" />
          <div className="mt-1 flex justify-between"><span className="font-semibold">{c}</span><span>Data: ____/____/______</span></div>
        </div>
      ))}
    </div>
  )
}

/** Uma entrega: dados + tabela de produtos (mostra o que já foi marcado na separação/conferência) */
function FolhaEntrega({ e, marcas }: { e: EntregaExpedicao; marcas: SepItem[] }) {
  const chaves = chavesDosItens(e.itens)
  const porChave = new Map(marcas.map(m => [m.chave, m]))
  const status = e.separacao?.status || "pendente"
  const pesoTotal = e.itens.reduce((s, it) => s + (it.peso_unit_kg != null ? it.peso_unit_kg * (Number(it.quantidade) || 0) : 0), 0)
  const semPeso = e.itens.some(it => it.peso_unit_kg == null)
  const info: [string, string][] = [
    ["Cliente", e.destinatario],
    ["Cidade", [e.cidade, e.uf].filter(Boolean).join(" - ") || "—"],
    ["Pedido", e.pedido_erp || "—"],
    ["Viagem", e.viagem ? `Saída ${dataBr(e.viagem.saida_prevista)}${e.viagem.titulo ? ` · ${e.viagem.titulo}` : ""}` : "Sem viagem marcada"],
    ["Produtos", String(e.itens.length)],
    ["Peso", e.peso_kg ? `${num(e.peso_kg, 2)} kg` : pesoTotal ? `${num(pesoTotal, 2)} kg${semPeso ? " (parcial)" : ""}` : "—"],
    ["Situação", STATUS_SEPARACAO[status].rotulo],
  ]

  return (
    <section className="folha-impressa">
      <Cabecalho titulo="Lista de separação" subtitulo={e.pedido_erp ? `Pedido ${e.pedido_erp}` : undefined} />

      <div className="mt-3 grid grid-cols-4 gap-x-4 gap-y-1.5 rounded border border-black p-2.5 text-[11px]">
        {info.map(([r, v]) => (
          <div key={r} className={r === "Cliente" || r === "Viagem" ? "col-span-2" : ""}>
            <div className="text-[9px] font-semibold uppercase tracking-wide text-neutral-600">{r}</div>
            <div className="font-medium leading-snug">{v}</div>
          </div>
        ))}
      </div>

      {e.observacoes && (
        <div className="mt-2 rounded border border-neutral-400 p-2 text-[11px] leading-snug">
          <span className="font-semibold">Observações: </span>{e.observacoes}
        </div>
      )}

      <table className="mt-3 w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-y-2 border-black text-left text-[10px] uppercase tracking-wide">
            <th className="w-7 py-1.5 pr-1 text-right">#</th>
            <th className="w-16 py-1.5 px-1.5">Código</th>
            <th className="py-1.5 px-1.5">Descrição</th>
            <th className="w-10 py-1.5 px-1.5 text-center">Un</th>
            <th className="w-16 py-1.5 px-1.5 text-right">Qtd</th>
            <th className="w-16 py-1.5 px-1.5 text-right">Peso kg</th>
            <th className="w-[70px] py-1.5 px-1.5 text-center">Separado</th>
            <th className="w-[70px] py-1.5 pl-1.5 text-center">Conferido</th>
          </tr>
        </thead>
        <tbody>
          {e.itens.map((it, i) => {
            const m = porChave.get(chaves[i])
            const peso = it.peso_unit_kg != null ? it.peso_unit_kg * (Number(it.quantidade) || 0) : null
            return (
              <tr key={chaves[i]} className="border-b border-neutral-300 align-top" style={{ breakInside: "avoid" }}>
                <td className="py-1.5 pr-1 text-right text-neutral-600">{i + 1}</td>
                <td className="py-1.5 px-1.5 font-mono">{it.codigo || "—"}</td>
                <td className="py-1.5 px-1.5">
                  {it.descricao}
                  {it.obs && <div className="text-[10px] italic text-neutral-600">{it.obs}</div>}
                  {m?.motivo && <div className="text-[10px] font-semibold">Faltou: {m.motivo}</div>}
                </td>
                <td className="py-1.5 px-1.5 text-center">{it.unidade || ""}</td>
                <td className="py-1.5 px-1.5 text-right text-[12px] font-bold tabular-nums">{num(Number(it.quantidade))}</td>
                <td className="py-1.5 px-1.5 text-right tabular-nums">{peso != null ? num(peso, 2) : ""}</td>
                <td className="py-1.5 px-1.5 text-center"><Caixa valor={m?.separada != null ? num(m.separada) : undefined} /></td>
                <td className="py-1.5 pl-1.5 text-center"><Caixa valor={m?.conferida != null ? num(m.conferida) : undefined} /></td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-black font-semibold">
            <td colSpan={4} className="py-1.5 px-1.5">Total: {e.itens.length} produto(s)</td>
            <td />
            <td className="py-1.5 px-1.5 text-right tabular-nums">{pesoTotal ? num(pesoTotal, 2) : ""}</td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>

      {(e.separacao?.separado_por_nome || e.separacao?.conferido_por_nome || e.separacao?.obs) && (
        <div className="mt-2 text-[10px] text-neutral-700">
          {e.separacao?.separado_por_nome && <div>Separação no sistema: {e.separacao.separado_por_nome}</div>}
          {e.separacao?.conferido_por_nome && <div>Conferência no sistema: {e.separacao.conferido_por_nome}</div>}
          {e.separacao?.obs && <div>Obs. da separação: {e.separacao.obs}</div>}
        </div>
      )}

      <Assinaturas campos={["Separado por", "Conferido por", "Motorista"]} />
    </section>
  )
}

/** Lista impressa de uma entrega */
export function ListaImpressaEntrega({ entrega, marcas }: { entrega: EntregaExpedicao; marcas: SepItem[] }) {
  return (
    <div className="hidden print:block text-black">
      <FolhaEntrega e={entrega} marcas={marcas} />
    </div>
  )
}

/** Lote: primeiro o resumo com os produtos somados, depois uma folha por entrega */
export function ListaImpressaLote({ entregas, marcas }: { entregas: EntregaExpedicao[]; marcas: Record<string, SepItem[]> }) {
  type G = { codigo: string | null; descricao: string; unidade: string | null; total: number; partes: { cliente: string; qtd: number }[] }
  const m = new Map<string, G>()
  for (const e of entregas) {
    for (const it of e.itens) {
      const id = `${it.codigo || it.descricao.toLowerCase()}|${(it.unidade || "").toUpperCase()}`
      const g = m.get(id) || { codigo: it.codigo, descricao: it.descricao, unidade: it.unidade, total: 0, partes: [] }
      g.total += Number(it.quantidade) || 0
      g.partes.push({ cliente: e.destinatario, qtd: Number(it.quantidade) || 0 })
      m.set(id, g)
    }
  }
  const grupos = Array.from(m.values()).sort((a, b) => (a.codigo || a.descricao).localeCompare(b.codigo || b.descricao, "pt-BR", { numeric: true }))

  return (
    <div className="hidden print:block text-black">
      <section className="folha-impressa">
        <Cabecalho titulo="Separação em lote" subtitulo={`${entregas.length} entrega(s) · ${grupos.length} produto(s) diferentes`} />
        <div className="mt-3 rounded border border-black p-2.5 text-[11px]">
          <div className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-neutral-600">Entregas do lote</div>
          {entregas.map(e => (
            <div key={e.id}>
              <b>{e.destinatario}</b>
              {[e.cidade && ` · ${e.cidade}${e.uf ? ` - ${e.uf}` : ""}`, e.pedido_erp && ` · Pedido ${e.pedido_erp}`, e.viagem && ` · saída ${dataBr(e.viagem.saida_prevista)}`].filter(Boolean).join("")}
            </div>
          ))}
        </div>
        <table className="mt-3 w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-y-2 border-black text-left text-[10px] uppercase tracking-wide">
              <th className="w-7 py-1.5 pr-1 text-right">#</th>
              <th className="w-16 py-1.5 px-1.5">Código</th>
              <th className="py-1.5 px-1.5">Descrição</th>
              <th className="w-10 py-1.5 px-1.5 text-center">Un</th>
              <th className="w-16 py-1.5 px-1.5 text-right">Total</th>
              <th className="py-1.5 px-1.5">Para cada entrega</th>
              <th className="w-[70px] py-1.5 pl-1.5 text-center">Separado</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g, i) => (
              <tr key={i} className="border-b border-neutral-300 align-top" style={{ breakInside: "avoid" }}>
                <td className="py-1.5 pr-1 text-right text-neutral-600">{i + 1}</td>
                <td className="py-1.5 px-1.5 font-mono">{g.codigo || "—"}</td>
                <td className="py-1.5 px-1.5">{g.descricao}</td>
                <td className="py-1.5 px-1.5 text-center">{g.unidade || ""}</td>
                <td className="py-1.5 px-1.5 text-right text-[12px] font-bold tabular-nums">{num(g.total)}</td>
                <td className="py-1.5 px-1.5 text-[10px] leading-snug">{g.partes.length > 1 ? g.partes.map(p => `${p.cliente}: ${num(p.qtd)}`).join(" · ") : g.partes[0]?.cliente}</td>
                <td className="py-1.5 pl-1.5 text-center"><Caixa /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Assinaturas campos={["Separado por", "Conferido por"]} />
      </section>
      {entregas.map(e => <FolhaEntrega key={e.id} e={e} marcas={marcas[e.id] || []} />)}
    </div>
  )
}
