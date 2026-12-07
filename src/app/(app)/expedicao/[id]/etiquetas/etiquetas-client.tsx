"use client"

// Etiquetas da Expedição para impressora de etiqueta (rolo térmico): uma etiqueta por página,
// no tamanho escolhido. Cada etiqueta tem cliente, cidade, viagem, pedido, produto, quantidade,
// QR code (abre a separação desta entrega no celular) e caixinha de "Conferido".

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import qrcode from "qrcode-generator"
import { ArrowLeft, Printer, Tag } from "lucide-react"
import { Button } from "@/components/ui/button"
import { chavesDosItens, type EntregaExpedicao } from "@/lib/entregas-types"

const TAMANHOS = {
  "100x50": { w: 100, h: 50, qr: 20, esc: 1, rotulo: "100 x 50 mm" },
  "100x75": { w: 100, h: 75, qr: 28, esc: 1.25, rotulo: "100 x 75 mm" },
  "100x150": { w: 100, h: 150, qr: 45, esc: 1.9, rotulo: "100 x 150 mm (etiqueta de envio)" },
  "60x40": { w: 60, h: 40, qr: 14, esc: 0.72, rotulo: "60 x 40 mm" },
} as const
type Tamanho = keyof typeof TAMANHOS

const num = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 })
function dataCurta(iso: string | null | undefined) {
  if (!iso) return ""
  const [, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}`
}

function Qr({ texto, mm }: { texto: string; mm: number }) {
  const { n, d } = useMemo(() => {
    const qr = qrcode(0, "M")
    qr.addData(texto)
    qr.make()
    const n = qr.getModuleCount()
    let d = ""
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
    return { n, d }
  }, [texto])
  return (
    <svg viewBox={`-1 -1 ${n + 2} ${n + 2}`} style={{ width: `${mm}mm`, height: `${mm}mm` }} shapeRendering="crispEdges" aria-label="QR code">
      <rect x={-1} y={-1} width={n + 2} height={n + 2} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  )
}

type Etiqueta = { chave: string; codigo: string | null; descricao: string; unidade: string | null; quantidade: number; i: number; n: number }

export function EtiquetasClient({ entrega: e }: { entrega: EntregaExpedicao }) {
  const [tamanho, setTamanho] = useState<Tamanho>("100x50")
  const chaves = useMemo(() => chavesDosItens(e.itens), [e.itens])
  const [qtds, setQtds] = useState<number[]>(() => e.itens.map(() => 1))
  const [origem, setOrigem] = useState("")
  useEffect(() => { setOrigem(window.location.origin) }, [])

  // tamanho do papel só desta página (o resto do sistema imprime em A4)
  const t = TAMANHOS[tamanho]
  const estiloPagina = `@media print { @page { size: ${t.w}mm ${t.h}mm; margin: 0; } }`

  const etiquetas: Etiqueta[] = e.itens.flatMap((it, k) => {
    const n = Math.max(0, Math.min(500, Math.floor(qtds[k] || 0)))
    return Array.from({ length: n }, (_, i) => ({
      chave: chaves[k], codigo: it.codigo, descricao: it.descricao, unidade: it.unidade, quantidade: Number(it.quantidade) || 0, i: i + 1, n,
    }))
  })

  const local = [e.cidade, e.uf].filter(Boolean).join(" - ")
  const linhaInfo = [local, e.viagem ? `Saída ${dataCurta(e.viagem.saida_prevista)}` : null, e.pedido_erp ? `Ped. ${e.pedido_erp}` : null].filter(Boolean).join(" · ")
  const linkQr = `${origem}/expedicao/${e.id}`
  const f = (mm: number) => `${(mm * t.esc).toFixed(2)}mm`

  const etiquetaJsx = (et: Etiqueta, idx: number) => (
    <div key={`${et.chave}-${et.i}-${idx}`} className="etiqueta bg-white text-black"
      style={{ width: `${t.w}mm`, height: `${t.h}mm`, padding: `${(2.5 * t.esc).toFixed(2)}mm`, boxSizing: "border-box", overflow: "hidden" }}>
      <div className="flex h-full" style={{ gap: f(2) }}>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="font-bold uppercase leading-tight line-clamp-2" style={{ fontSize: f(3.5) }}>{e.destinatario}</div>
          {linhaInfo && <div className="truncate leading-tight" style={{ fontSize: f(2.5), marginTop: f(0.5) }}>{linhaInfo}</div>}
          <div className="border-t border-black leading-tight" style={{ marginTop: f(1), paddingTop: f(1), fontSize: f(2.8) }}>
            {et.codigo && <b>{et.codigo} · </b>}
            <span className="line-clamp-3">{et.descricao}</span>
          </div>
          <div className="mt-auto flex items-end justify-between" style={{ gap: f(1) }}>
            <div className="leading-none">
              <span className="font-bold" style={{ fontSize: f(6) }}>{num(et.quantidade)}</span>
              <span style={{ fontSize: f(2.8), marginLeft: f(0.8) }}>{et.unidade || ""}</span>
            </div>
            {et.n > 1 && <div className="whitespace-nowrap font-semibold" style={{ fontSize: f(2.6) }}>Etiqueta {et.i}/{et.n}</div>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center justify-between">
          {origem ? <Qr texto={linkQr} mm={t.qr} /> : <div style={{ width: `${t.qr}mm`, height: `${t.qr}mm` }} />}
          <div className="flex items-center whitespace-nowrap font-semibold" style={{ fontSize: f(2.6), gap: f(1) }}>
            <span className="inline-block border-black" style={{ width: f(3.6), height: f(3.6), borderWidth: "0.35mm" }} /> Conferido
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <>
      <style>{estiloPagina}</style>

      {/* ---------------- Tela: escolher quantas etiquetas e o tamanho ---------------- */}
      <div className="mx-auto w-full max-w-3xl space-y-4 pb-16 print:hidden">
        <div className="flex items-center justify-between gap-2">
          <Link href={`/expedicao/${e.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Voltar à separação</Link>
        </div>

        <header className="rounded-xl border bg-background p-4 shadow-sm">
          <h1 className="flex items-center gap-2 text-xl font-bold"><Tag className="h-5 w-5 text-[#d97021]" /> Etiquetas · {e.destinatario}</h1>
          <p className="text-sm text-muted-foreground">{[linhaInfo, `${e.itens.length} produto(s)`].filter(Boolean).join(" · ")}</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Tamanho da etiqueta
              <select className="h-9 rounded-md border bg-background px-2 text-sm text-foreground" value={tamanho} onChange={x => setTamanho(x.target.value as Tamanho)}>
                {(Object.keys(TAMANHOS) as Tamanho[]).map(k => <option key={k} value={k}>{TAMANHOS[k].rotulo}</option>)}
              </select>
            </label>
            <Button variant="outline" size="sm" className="h-9" onClick={() => setQtds(e.itens.map(() => 1))}>1 por produto</Button>
            <Button variant="outline" size="sm" className="h-9" onClick={() => setQtds(e.itens.map(it => Math.max(1, Math.min(500, Math.ceil(Number(it.quantidade) || 1)))))}>1 por peça</Button>
            <Button className="ml-auto h-9 gap-1.5 bg-[#d97021] text-white hover:bg-[#c3631b]" disabled={!etiquetas.length} onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Imprimir {etiquetas.length} etiqueta(s)
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Na janela de impressão escolha a impressora de etiquetas, com <b>tamanho do papel {TAMANHOS[tamanho].rotulo}</b> e <b>margens: nenhuma</b>. O QR code abre esta separação no celular.
          </p>
        </header>

        <section className="rounded-xl border bg-background shadow-sm">
          <div className="grid grid-cols-[1fr_auto] gap-2 border-b px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Produto</span><span>Etiquetas</span>
          </div>
          <ul className="divide-y">
            {e.itens.map((it, k) => (
              <li key={chaves[k]} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-2">
                <div className="min-w-0 text-sm">
                  <div className="font-medium">{it.descricao}</div>
                  <div className="text-xs text-muted-foreground">{[it.codigo && `Cód. ${it.codigo}`, `${num(Number(it.quantidade) || 0)} ${it.unidade || ""}`].filter(Boolean).join(" · ")}</div>
                </div>
                <input type="number" min={0} max={500} inputMode="numeric" aria-label={`Etiquetas de ${it.descricao}`}
                  className="h-9 w-20 rounded-md border bg-background px-2 text-right text-sm"
                  value={qtds[k]}
                  onChange={x => { const v = Math.max(0, Math.min(500, Math.floor(Number(x.target.value) || 0))); setQtds(q => q.map((o, i) => (i === k ? v : o))) }} />
              </li>
            ))}
          </ul>
        </section>

        {etiquetas.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">Prévia</h2>
            <div className="flex flex-wrap gap-3">
              {etiquetas.slice(0, 2).map((et, idx) => (
                <div key={idx} className="rounded-sm shadow ring-1 ring-black/10">{etiquetaJsx(et, idx)}</div>
              ))}
            </div>
            {etiquetas.length > 2 && <p className="text-xs text-muted-foreground">Mostrando 2 de {etiquetas.length} etiquetas.</p>}
          </section>
        )}
      </div>

      {/* ---------------- Papel: uma etiqueta por página ---------------- */}
      <div className="hidden print:block">
        {etiquetas.map((et, idx) => (
          <div key={idx} style={{ breakAfter: idx < etiquetas.length - 1 ? "page" : "auto" }}>{etiquetaJsx(et, idx)}</div>
        ))}
      </div>
    </>
  )
}
