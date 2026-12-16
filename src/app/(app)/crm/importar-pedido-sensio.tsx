"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { AlertTriangle, FileSpreadsheet, Loader2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { importarPedidoSensio, lerArquivoPedidoSensio, type PreviaPedidoSensio } from "@/app/actions/pedido-sensio"
import { detalheMedidas, resumoMedidas } from "@/lib/medidas-estufa"

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })
const mesmoNome = (a: string, b: string) => a.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()
  === b.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()

/** Botão + janela: importa um pedido exportado do Sensio (Planilha de Venda) como orçamento deste lead */
export function ImportarPedidoSensio({ leadId, temOrcamentoDoLead = false, onImportado }: {
  leadId: string
  /** o lead já tem um orçamento escolhido: pergunta se o pedido passa a ser o orçamento do lead */
  temOrcamentoDoLead?: boolean
  onImportado?: () => void
}) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [aberto, setAberto] = useState(false)
  const [lendo, setLendo] = useState(false)
  const [importando, setImportando] = useState(false)
  const [previa, setPrevia] = useState<PreviaPedidoSensio | null>(null)
  const [escolhido, setEscolhido] = useState(0)
  const [arquivo, setArquivo] = useState("")
  // o vendedor diz o que é o pedido: estufa (medidas, cultura, proposta) ou insumos (só materiais)
  const [tipo, setTipo] = useState<"estufa" | "insumos" | null>(null)
  const [virarDoLead, setVirarDoLead] = useState(true)

  const fechar = () => { setAberto(false); setPrevia(null); setArquivo(""); setEscolhido(0); setTipo(null); setVirarDoLead(true) }

  const ler = async (f: File | undefined) => {
    if (!f) return
    if (!/\.xlsx?$/i.test(f.name)) return toast.error("Envie o arquivo .xlsx exportado do Sensio.")
    setLendo(true); setArquivo(f.name)
    const fd = new FormData(); fd.append("file", f)
    const r = await lerArquivoPedidoSensio(leadId, fd)
    setLendo(false)
    if (input.current) input.current.value = ""
    if (!r.ok) { setPrevia(null); return toast.error(r.erro) }
    setPrevia(r.dados); setEscolhido(0)
  }

  const pedido = previa?.pedidos[escolhido]

  const importar = async () => {
    if (!pedido || !tipo) return
    setImportando(true)
    const { jaImportado: _j, codigosNovos: _c, medidas: _m, ...dados } = pedido
    const r = await importarPedidoSensio(leadId, dados, { tipo, orcamentoDoLead: !temOrcamentoDoLead || virarDoLead })
    setImportando(false)
    if (!r.ok) return toast.error(r.erro)
    toast.success(`Pedido ${pedido.codigo || ""} importado. ${tipo === "estufa" ? "Confira as medidas e complete a negociação." : "Complete a negociação (pagamento e frete)."}`, {
      action: { label: "Ver o orçamento", onClick: () => router.push(`/orcamentos/${r.dados.orcamentoId}`) },
    })
    setTimeout(() => document.getElementById("negociacao")?.scrollIntoView({ behavior: "smooth", block: "start" }), 600)
    fechar()
    onImportado?.()
  }

  return (
    <>
      <Button size="sm" variant="outline" className="gap-1" onClick={() => setAberto(true)} title="Importar um pedido exportado do Sensio como orçamento deste lead">
        <FileSpreadsheet className="h-4 w-4" /> Importar pedido do Sensio
      </Button>

      <Dialog open={aberto} onOpenChange={o => { if (!o) fechar() }}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Importar pedido do Sensio</DialogTitle>
            <DialogDescription>
              No Sensio, abra o pedido e exporte a <b>Planilha de Venda</b> (.xlsx). Os itens, as quantidades e os preços entram como um orçamento deste lead.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-900">1. O pedido é de quê?</p>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo do pedido">
              {([
                ["estufa", "Estufa", "Tem medidas, cultura, croqui e proposta em PDF."],
                ["insumos", "Insumos", "Só materiais (filme, tela, peças). A proposta em PDF é opcional."],
              ] as const).map(([v, titulo, texto]) => (
                <button key={v} type="button" role="radio" aria-checked={tipo === v} onClick={() => setTipo(v)}
                  className={cn("rounded-lg border-2 px-3 py-2.5 text-left transition-colors",
                    tipo === v ? "border-[#d97021] bg-orange-50" : "border-slate-200 [@media(hover:hover)]:hover:border-slate-400")}>
                  <span className="block text-sm font-semibold text-slate-900">{titulo}</span>
                  <span className="block text-xs text-slate-600">{texto}</span>
                </button>
              ))}
            </div>
          </div>

          {tipo && <p className="text-sm font-medium text-slate-900">2. Arquivo do pedido</p>}
          {tipo && (
          <label
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); ler(e.dataTransfer.files?.[0]) }}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center text-sm text-slate-700 hover:border-[#d97021] hover:bg-orange-50/40">
            {lendo ? <Loader2 className="h-7 w-7 animate-spin text-[#d97021]" /> : <Upload className="h-7 w-7 text-[#d97021]" />}
            <span>{arquivo && !lendo ? <>Arquivo: <b>{arquivo}</b> · clique para trocar</> : <><b>Clique para escolher</b> ou arraste o arquivo aqui</>}</span>
            <input ref={input} type="file" accept=".xlsx,.xls" className="hidden" onChange={e => ler(e.target.files?.[0])} />
          </label>
          )}

          {previa && previa.pedidos.length > 1 && (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Pedido">
              {previa.pedidos.map((p, i) => (
                <button key={i} type="button" role="radio" aria-checked={i === escolhido} onClick={() => setEscolhido(i)}
                  className={cn("rounded-lg border-2 px-3 py-1.5 text-sm font-semibold",
                    i === escolhido ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-800 hover:border-slate-500")}>
                  Pedido {p.codigo || i + 1} · {brl.format(p.total)}
                </button>
              ))}
            </div>
          )}

          {pedido && tipo && (
            <div className="flex flex-col gap-3">
              <div className="grid gap-x-6 gap-y-1 rounded-lg border bg-white p-3 text-sm sm:grid-cols-2">
                <div><span className="text-slate-600">Pedido:</span> <b>{pedido.codigo || "—"}</b>{pedido.status && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">{pedido.status}</span>}</div>
                <div><span className="text-slate-600">Data:</span> <b>{pedido.data || "—"}</b></div>
                <div className="sm:col-span-2"><span className="text-slate-600">Cliente:</span> <b>{pedido.cliente || "—"}</b>{pedido.endereco && <span className="text-slate-600"> · {pedido.endereco}</span>}</div>
                <div className="sm:col-span-2"><span className="text-slate-600">Vendedor no Sensio:</span> {pedido.vendedor || "—"}</div>
              </div>

              {pedido.jaImportado && (
                <Aviso>Este pedido já foi importado para este lead. Se importar de novo, fica um segundo orçamento igual.</Aviso>
              )}
              {previa?.clienteDoLead && pedido.cliente && !mesmoNome(previa.clienteDoLead, pedido.cliente) && (
                <Aviso>O cliente do pedido (<b>{pedido.cliente}</b>) é diferente do cliente do lead (<b>{previa.clienteDoLead}</b>). O orçamento fica com o cliente do lead.</Aviso>
              )}
              {!previa?.clienteDoLead && (
                <Aviso tom="info">O lead ainda não tem cliente: <b>{pedido.cliente || "o cliente do pedido"}</b> será cadastrado e ligado ao lead.</Aviso>
              )}
              {pedido.codigosNovos.length > 0 && (
                <Aviso tom="info">{pedido.codigosNovos.length} produto(s) do pedido não estão no cadastro ({pedido.codigosNovos.slice(0, 6).join(", ")}{pedido.codigosNovos.length > 6 ? "…" : ""}). Eles serão cadastrados com o nome e o preço do pedido.</Aviso>
              )}

              <div className="max-h-[18rem] overflow-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-100 text-left text-xs text-slate-700">
                    <tr>
                      <th className="px-2 py-2 font-semibold">Cód.</th>
                      <th className="px-2 py-2 font-semibold">Item</th>
                      <th className="px-2 py-2 text-right font-semibold">Qtd.</th>
                      <th className="px-2 py-2 text-right font-semibold">Unitário</th>
                      <th className="px-2 py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pedido.itens.map((i, k) => (
                      <tr key={k} className="border-t">
                        <td className="px-2 py-1.5 font-mono text-xs text-slate-700">{i.codigo}</td>
                        <td className="px-2 py-1.5">
                          {i.descricao}
                          {pedido.codigosNovos.includes(i.codigo) && <span className="ml-1.5 rounded bg-sky-50 px-1 text-[11px] font-semibold text-sky-800">novo</span>}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{qtd(i.quantidade)} {i.unidade}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{brl.format(i.preco)}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right font-semibold tabular-nums">{brl.format(i.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {tipo === "estufa" && (
              <div className="rounded-lg border bg-white px-3 py-2 text-sm">
                {pedido.medidas ? (
                  <><span className="text-slate-600">Estufa (pelos produtos):</span> <b>{resumoMedidas(pedido.medidas)}</b>
                    <span className="text-slate-600"> · {detalheMedidas(pedido.medidas)}</span>
                    <p className="mt-0.5 text-xs text-slate-600">O pedido do Sensio não traz as medidas: elas foram estimadas pelos arcos, postes e calhas. Confira na negociação.</p></>
                ) : (
                  <span className="text-slate-600">Não deu para estimar as medidas pelos produtos: informe na negociação.</span>
                )}
              </div>
              )}
              {temOrcamentoDoLead && (
                <label className="flex items-center gap-2 text-sm text-slate-800">
                  <input type="checkbox" className="h-4 w-4 accent-[#d97021]" checked={virarDoLead} onChange={e => setVirarDoLead(e.target.checked)} />
                  Usar este pedido como o orçamento do lead (o que vai para a negociação e a proposta)
                </label>
              )}
              <div className="flex items-center justify-between rounded-lg bg-zinc-900 px-4 py-2.5 text-white">
                <span className="text-sm text-zinc-300">
                  {pedido.itens.length} itens{pedido.desconto > 0 ? <> · {brl.format(pedido.bruto)} com desconto de {brl.format(pedido.desconto)}</> : null}
                </span>
                <span className="text-xl font-bold text-[#f08a3c] tabular-nums">{brl.format(pedido.total)}</span>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={fechar}>Cancelar</Button>
            <Button onClick={importar} disabled={!pedido || !tipo || importando} className="gap-2 bg-[#d97021] text-white hover:bg-[#c3631b]">
              {importando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {importando ? "Importando…" : "Importar para este lead"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function Aviso({ children, tom = "alerta" }: { children: React.ReactNode; tom?: "alerta" | "info" }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
      tom === "alerta" ? "border-amber-300 bg-amber-50 text-amber-950" : "border-sky-200 bg-sky-50 text-sky-950")}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{children}</span>
    </div>
  )
}
