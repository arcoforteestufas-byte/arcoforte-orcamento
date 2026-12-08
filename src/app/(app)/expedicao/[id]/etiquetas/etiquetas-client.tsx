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
import { textoQrEtiqueta } from "@/lib/conferencia-qr"

const TAMANHOS = {
  "33x22x3": { w: 33, h: 22, qr: 14.5, esc: 0.6, colunas: 3, mini: true, faixa: false, rotulo: "33 x 22 mm · 3 colunas" },
  "100x30": { w: 100, h: 30, qr: 24, esc: 0.85, colunas: 1, mini: false, faixa: true, rotulo: "100 x 30 mm (rolo de 103 mm)" },
  "103x30": { w: 103, h: 30, qr: 24, esc: 0.85, colunas: 1, mini: false, faixa: true, rotulo: "103 x 30 mm" },
  "100x50": { w: 100, h: 50, qr: 20, esc: 1, colunas: 1, mini: false, faixa: false, rotulo: "100 x 50 mm" },
  "100x75": { w: 100, h: 75, qr: 28, esc: 1.25, colunas: 1, mini: false, faixa: false, rotulo: "100 x 75 mm" },
  "100x150": { w: 100, h: 150, qr: 45, esc: 1.9, colunas: 1, mini: false, faixa: false, rotulo: "100 x 150 mm (etiqueta de envio)" },
  "60x40": { w: 60, h: 40, qr: 14, esc: 0.72, colunas: 1, mini: false, faixa: false, rotulo: "60 x 40 mm" },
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
    // texto só com maiúsculas, números e ":" (modo alfanumérico) e correção L: QR menor, legível na etiqueta de 33 mm
    const qr = qrcode(0, "L")
    qr.addData(texto, "Alphanumeric")
    qr.make()
    const n = qr.getModuleCount()
    let d = ""
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
    return { n, d }
  }, [texto])
  // Cada quadradinho do QR com um número INTEIRO de pontos da impressora térmica (203 dpi = 0,125 mm por ponto):
  // quadradinhos de tamanhos desiguais deixam o QR ilegível. Margem branca de 2 quadradinhos em volta.
  const ponto = 0.125
  const margem = 2
  const modulo = Math.max(2 * ponto, Math.floor(mm / (n + 2 * margem) / ponto) * ponto)
  const lado = modulo * (n + 2 * margem)
  return (
    <svg viewBox={`${-margem} ${-margem} ${n + 2 * margem} ${n + 2 * margem}`} style={{ width: `${lado}mm`, height: `${lado}mm`, flex: "none" }}
      shapeRendering="crispEdges" aria-label="QR code">
      <rect x={-margem} y={-margem} width={n + 2 * margem} height={n + 2 * margem} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  )
}

type Etiqueta = { k: number; chave: string; codigo: string | null; descricao: string; unidade: string | null; quantidade: number; i: number; n: number }

export function EtiquetasClient({ entrega: e }: { entrega: EntregaExpedicao }) {
  const [tamanho, setTamanhoEstado] = useState<Tamanho>("33x22x3")
  // rolo de várias colunas: margem da esquerda e espaço entre as etiquetas (mm), para calibrar
  const [margem, setMargemEstado] = useState(2)
  const [espaco, setEspacoEstado] = useState(3)
  // giro da impressão (alguns drivers de impressora térmica giram a página): 0, 90, 180 ou 270 graus
  const [rotacao, setRotacaoEstado] = useState<0 | 90 | 180 | 270>(0)
  // lembra o tamanho e a calibração neste computador
  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem("etiquetas-expedicao") || "{}")
      if (g.tamanho && g.tamanho in TAMANHOS) setTamanhoEstado(g.tamanho)
      if (typeof g.margem === "number") setMargemEstado(g.margem)
      if (typeof g.espaco === "number") setEspacoEstado(g.espaco)
      if ([0, 90, 180, 270].includes(g.rotacao)) setRotacaoEstado(g.rotacao)
    } catch { /* sem armazenamento: usa o padrão */ }
  }, [])
  const guardar = (p: Record<string, unknown>) => {
    try { localStorage.setItem("etiquetas-expedicao", JSON.stringify({ tamanho, margem, espaco, rotacao, ...p })) } catch { /* ignora */ }
  }
  const setTamanho = (v: Tamanho) => { setTamanhoEstado(v); guardar({ tamanho: v }) }
  const setMargem = (v: number) => { setMargemEstado(v); guardar({ margem: v }) }
  const setEspaco = (v: number) => { setEspacoEstado(v); guardar({ espaco: v }) }
  const setRotacao = (v: 0 | 90 | 180 | 270) => { setRotacaoEstado(v); guardar({ rotacao: v }) }
  const chaves = useMemo(() => chavesDosItens(e.itens), [e.itens])
  const [qtds, setQtds] = useState<number[]>(() => e.itens.map(() => 1))

  // tamanho do papel só desta página (o resto do sistema imprime em A4)
  const t = TAMANHOS[tamanho]
  // largura do papel: uma fileira de etiquetas (no rolo de 3 colunas, as 3 lado a lado)
  const larguraPapel = t.colunas > 1 ? Math.round((margem * 2 + t.w * t.colunas + espaco * (t.colunas - 1)) * 10) / 10 : t.w
  // de lado (90/270): a página vai em pé e o conteúdo gira dentro dela
  const deLado = rotacao === 90 || rotacao === 270
  const paginaW = deLado ? t.h : larguraPapel
  const paginaH = deLado ? larguraPapel : t.h
  const giro = rotacao === 90 ? `translateX(${t.h}mm) rotate(90deg)`
    : rotacao === 270 ? `translateY(${larguraPapel}mm) rotate(-90deg)`
    : rotacao === 180 ? `translate(${larguraPapel}mm, ${t.h}mm) rotate(180deg)` : undefined
  const estiloPagina = `@media print { @page { size: ${paginaW}mm ${paginaH}mm !important; margin: 0 !important; } html, body { margin: 0 !important; padding: 0 !important; } }`
  // o tamanho do papel vai no FIM do <head>, depois do CSS geral do sistema (que imprime em A4 com margem)
  useEffect(() => {
    const el = document.createElement("style")
    el.id = "etiquetas-pagina"
    el.textContent = estiloPagina
    document.head.appendChild(el)
    return () => { el.remove() }
  }, [estiloPagina])

  const etiquetas: Etiqueta[] = e.itens.flatMap((it, k) => {
    const n = Math.max(0, Math.min(500, Math.floor(qtds[k] || 0)))
    return Array.from({ length: n }, (_, i) => ({
      k, chave: chaves[k], codigo: it.codigo, descricao: it.descricao, unidade: it.unidade, quantidade: Number(it.quantidade) || 0, i: i + 1, n,
    }))
  })

  // cada página do rolo é uma fileira (1 etiqueta, ou 3 no rolo de 3 colunas)
  const fileiras: { et: Etiqueta; idx: number }[][] = []
  etiquetas.forEach((et, idx) => {
    if (idx % t.colunas === 0) fileiras.push([])
    fileiras[fileiras.length - 1].push({ et, idx })
  })

  const local = [e.cidade, e.uf].filter(Boolean).join(" - ")
  const linhaInfo = [local, e.viagem ? `Saída ${dataCurta(e.viagem.saida_prevista)}` : null, e.pedido_erp ? `Ped. ${e.pedido_erp}` : null].filter(Boolean).join(" · ")
  const f = (mm: number) => `${(mm * t.esc).toFixed(2)}mm`

  const etiquetaMini = (et: Etiqueta, idx: number) => (
    <div key={`${et.chave}-${et.i}-${idx}`} className="etiqueta flex flex-col bg-white text-black"
      style={{ width: `${t.w}mm`, height: `${t.h}mm`, padding: "1mm", boxSizing: "border-box", overflow: "hidden", lineHeight: 1.1 }}>
      <div className="flex" style={{ gap: "0.8mm" }}>
        <Qr texto={textoQrEtiqueta(e.id, et.k, et.i, et.n)} mm={t.qr} />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="font-bold uppercase line-clamp-2" style={{ fontSize: "1.9mm" }}>{e.destinatario}</div>
          <div className="truncate" style={{ fontSize: "1.6mm", marginTop: "0.2mm" }}>{[e.pedido_erp ? `Ped. ${e.pedido_erp}` : null, e.viagem ? `Saída ${dataCurta(e.viagem.saida_prevista)}` : null].filter(Boolean).join(" · ") || e.cidade}</div>
          <div className="mt-auto whitespace-nowrap leading-none">
            <b style={{ fontSize: "3.2mm" }}>{num(et.quantidade)}</b>
            <span style={{ fontSize: "1.6mm", marginLeft: "0.4mm" }}>{et.unidade || ""}</span>
            {et.n > 1 && <span style={{ fontSize: "1.6mm", marginLeft: "0.8mm" }}>{et.i}/{et.n}</span>}
          </div>
          <div className="flex items-center whitespace-nowrap font-semibold" style={{ fontSize: "1.6mm", gap: "0.5mm", marginTop: "0.4mm" }}>
            <span className="inline-block border-black" style={{ width: "2.2mm", height: "2.2mm", borderWidth: "0.25mm" }} /> Conf.
          </div>
        </div>
      </div>
      <div className="line-clamp-2" style={{ fontSize: "1.6mm", marginTop: "0.4mm" }}>
        {et.codigo && <b>{et.codigo} </b>}{et.descricao}
      </div>
    </div>
  )

  // etiqueta baixa e comprida (103 x 30 mm): QR à esquerda e o texto em linhas ao lado
  const etiquetaFaixa = (et: Etiqueta, idx: number) => (
    <div key={`${et.chave}-${et.i}-${idx}`} className="etiqueta flex bg-white text-black"
      style={{ width: `${t.w}mm`, height: `${t.h}mm`, padding: "2mm", gap: "2.5mm", boxSizing: "border-box", overflow: "hidden", lineHeight: 1.15 }}>
      <Qr texto={textoQrEtiqueta(e.id, et.k, et.i, et.n)} mm={t.qr} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between" style={{ gap: "2mm" }}>
          <div className="truncate font-bold uppercase" style={{ fontSize: "3.4mm" }}>{e.destinatario}</div>
          {e.pedido_erp && <div className="whitespace-nowrap font-semibold" style={{ fontSize: "2.6mm" }}>Ped. {e.pedido_erp}</div>}
        </div>
        <div className="truncate" style={{ fontSize: "2.4mm" }}>
          {[[e.cidade, e.uf].filter(Boolean).join(" - "), e.viagem ? `Saída ${dataCurta(e.viagem.saida_prevista)}` : null].filter(Boolean).join(" · ")}
        </div>
        <div className="line-clamp-2 border-t border-black" style={{ fontSize: "2.7mm", marginTop: "0.8mm", paddingTop: "0.8mm" }}>
          {et.codigo && <b>{et.codigo} </b>}{et.descricao}
        </div>
        <div className="mt-auto flex items-end justify-between" style={{ gap: "2mm" }}>
          <div className="whitespace-nowrap leading-none">
            <b style={{ fontSize: "5mm" }}>{num(et.quantidade)}</b>
            <span style={{ fontSize: "2.6mm", marginLeft: "0.8mm" }}>{et.unidade || ""}</span>
            {et.n > 1 && <span className="font-semibold" style={{ fontSize: "2.5mm", marginLeft: "2.5mm" }}>Etiqueta {et.i}/{et.n}</span>}
          </div>
          <div className="flex items-center whitespace-nowrap font-semibold" style={{ fontSize: "2.5mm", gap: "1mm" }}>
            <span className="inline-block border-black" style={{ width: "3.4mm", height: "3.4mm", borderWidth: "0.3mm" }} /> Conferido
          </div>
        </div>
      </div>
    </div>
  )

  const etiquetaJsx = (et: Etiqueta, idx: number) => t.mini ? etiquetaMini(et, idx) : t.faixa ? etiquetaFaixa(et, idx) : (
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
          <Qr texto={textoQrEtiqueta(e.id, et.k, et.i, et.n)} mm={t.qr} />
          <div className="flex items-center whitespace-nowrap font-semibold" style={{ fontSize: f(2.6), gap: f(1) }}>
            <span className="inline-block border-black" style={{ width: f(3.6), height: f(3.6), borderWidth: "0.35mm" }} /> Conferido
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <>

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
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Direção da impressão
              <select className="h-9 rounded-md border bg-background px-2 text-sm text-foreground" value={rotacao} onChange={x => setRotacao(Number(x.target.value) as 0 | 90 | 180 | 270)}>
                <option value={0}>Normal</option>
                <option value={90}>Girar 90° (sentido horário)</option>
                <option value={270}>Girar 90° (sentido anti-horário)</option>
                <option value={180}>Virar de cabeça para baixo</option>
              </select>
            </label>
            <Button variant="outline" size="sm" className="h-9" onClick={() => setQtds(e.itens.map(() => 1))}>1 por produto</Button>
            <Button variant="outline" size="sm" className="h-9" onClick={() => setQtds(e.itens.map(it => Math.max(1, Math.min(500, Math.ceil(Number(it.quantidade) || 1)))))}>1 por peça</Button>
            <Button className="ml-auto h-9 gap-1.5 bg-[#d97021] text-white hover:bg-[#c3631b]" disabled={!etiquetas.length} onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Imprimir {etiquetas.length} etiqueta(s)
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Na janela de impressão escolha a impressora de etiquetas, com <b>tamanho do papel {paginaW} x {paginaH} mm</b>{t.colunas > 1 ? " (a fileira inteira)" : ""} e <b>margens: nenhuma</b>. O motorista lê o QR code de cada etiqueta na página dele para conferir a carga e a descarga. Se sair torta ou atravessada, troque a <b>Direção da impressão</b>.
          </p>
          {t.colunas > 1 && (
            <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg bg-muted/50 p-3">
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                Margem esquerda (mm)
                <input type="number" step={0.5} min={0} max={20} className="h-9 w-24 rounded-md border bg-background px-2 text-right text-sm text-foreground"
                  value={margem} onChange={x => setMargem(Math.max(0, Math.min(20, Number(x.target.value) || 0)))} />
              </label>
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                Espaço entre colunas (mm)
                <input type="number" step={0.5} min={0} max={20} className="h-9 w-24 rounded-md border bg-background px-2 text-right text-sm text-foreground"
                  value={espaco} onChange={x => setEspaco(Math.max(0, Math.min(20, Number(x.target.value) || 0)))} />
              </label>
              <p className="max-w-xs text-xs text-muted-foreground">Se a impressão sair deslocada da etiqueta, ajuste aqui (meça o rolo com uma régua). Fica guardado neste computador.</p>
            </div>
          )}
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
              {etiquetas.slice(0, Math.max(2, t.colunas)).map((et, idx) => (
                <div key={idx} className="rounded-sm shadow ring-1 ring-black/10">{etiquetaJsx(et, idx)}</div>
              ))}
            </div>
            {etiquetas.length > Math.max(2, t.colunas) && <p className="text-xs text-muted-foreground">Mostrando {Math.max(2, t.colunas)} de {etiquetas.length} etiquetas{t.colunas > 1 ? ` · ${fileiras.length} fileira(s) de ${t.colunas}` : ""}.</p>}
          </section>
        )}
      </div>

      {/* ---------------- Papel: uma etiqueta por página ---------------- */}
      <div className="hidden print:block">
        {fileiras.map((fila, r) => (
          <div key={r} style={{ width: `${paginaW}mm`, height: `${paginaH}mm`, overflow: "hidden", breakAfter: r < fileiras.length - 1 ? "page" : "auto" }}>
            <div className="flex" style={{ width: `${larguraPapel}mm`, height: `${t.h}mm`, paddingLeft: t.colunas > 1 ? `${margem}mm` : 0, gap: t.colunas > 1 ? `${espaco}mm` : 0, boxSizing: "border-box", overflow: "hidden", transform: giro, transformOrigin: "top left" }}>
              {fila.map(({ et, idx }) => etiquetaJsx(et, idx))}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
