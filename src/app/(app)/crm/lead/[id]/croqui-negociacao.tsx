"use client"

import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { NOMES_VISTA, esperarMotor, imagemDaVista, salvarCroqui, type VistaCroqui } from "@/lib/estufa3d/captura"

const VISTAS: VistaCroqui[] = ["3d", "planta", "lateral", "frente"]

/**
 * Croqui feito sem sair da negociação: abre o 3D numa janela por cima do lead.
 * O vendedor escolhe a vista (3D girando a câmera, ou um desenho 2D: planta, lateral, frente)
 * e grava como croqui da proposta. Ao fechar, tudo o que foi digitado na negociação continua lá.
 */
export function CroquiNaNegociacao({ aberto, onFechar, orcamentoId, hash, onSalvo }: {
  aberto: boolean; onFechar: () => void; orcamentoId: string
  /** "#e=..." com a estufa do orçamento */
  hash: string
  onSalvo: (url: string) => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [pronto, setPronto] = useState(false)
  const [vista, setVista] = useState<VistaCroqui>("3d")
  const [previas, setPrevias] = useState<Partial<Record<VistaCroqui, string>>>({})
  const [desenhando, setDesenhando] = useState(false)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => { if (!aberto) { setPronto(false); setVista("3d"); setPrevias({}) } }, [aberto])
  // mudou a estufa (medidas): os desenhos 2D antigos não valem mais
  useEffect(() => { setPrevias({}) }, [hash])

  const aoCarregar = async () => {
    const win = frame.current?.contentWindow
    if (!win) return
    try { await esperarMotor(win); setPronto(true) } catch (e) { toast.error((e as Error).message) }
  }

  const escolher = async (v: VistaCroqui) => {
    setVista(v)
    if (v === "3d" || previas[v]) return
    const win = frame.current?.contentWindow
    if (!win || !pronto) return
    setDesenhando(true)
    try {
      const { url } = await imagemDaVista(win, v)
      setPrevias(p => ({ ...p, [v]: url }))
    } catch (e) { toast.error((e as Error).message) } finally { setDesenhando(false) }
  }

  const usar = async () => {
    const win = frame.current?.contentWindow
    if (!win) return
    setSalvando(true)
    try {
      const { url, cfg } = vista === "3d" || !previas[vista] ? await imagemDaVista(win, vista) : { url: previas[vista]!, cfg: {} }
      const publico = await salvarCroqui(orcamentoId, url, vista, cfg)
      toast.success(`${NOMES_VISTA[vista]} gravada como croqui da proposta.`)
      onSalvo(publico)
      onFechar()
    } catch (e) {
      toast.error("Erro ao gravar o croqui: " + ((e as Error)?.message || e))
    } finally { setSalvando(false) }
  }

  return (
    <Dialog open={aberto} onOpenChange={o => { if (!o) onFechar() }}>
      <DialogContent className="flex h-[92vh] max-w-[min(96vw,1200px)] flex-col gap-3 sm:max-w-[min(96vw,1200px)]">
        <DialogHeader>
          <DialogTitle>Croqui da proposta</DialogTitle>
          <DialogDescription>
            Escolha a vista que vai na proposta. No 3D, gire e aproxime até a posição que quer mostrar. A negociação continua aberta atrás desta janela.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Vista do croqui">
          {VISTAS.map(v => (
            <button key={v} type="button" role="tab" aria-selected={vista === v} disabled={!pronto && v !== "3d"} onClick={() => escolher(v)}
              className={cn("rounded-full border px-3 py-1 text-sm font-medium transition-colors disabled:opacity-50",
                vista === v ? "border-[#0b3930] bg-[#0b3930] text-white" : "border-slate-300 text-slate-700 [@media(hover:hover)]:hover:border-slate-500")}>
              {NOMES_VISTA[v]}
            </button>
          ))}
          <Button className="ml-auto gap-2 bg-[#d97021] hover:bg-[#c3631b]" disabled={!pronto || salvando || desenhando} onClick={usar}>
            {salvando && <Loader2 className="h-4 w-4 animate-spin" />}
            {salvando ? "Gravando…" : `Usar ${vista === "3d" ? "esta vista 3D" : NOMES_VISTA[vista].toLowerCase()} na proposta`}
          </Button>
        </div>

        <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-white">
          {aberto && (
            <iframe ref={frame} key={hash} src={"/api/estufa3d" + hash} title="Estufa 3D" onLoad={aoCarregar} className="h-full w-full border-0" />
          )}
          {vista !== "3d" && (
            <div className="absolute inset-0 flex items-center justify-center bg-white p-3">
              {previas[vista]
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={previas[vista]} alt={NOMES_VISTA[vista]} className="max-h-full max-w-full object-contain" />
                : <span className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" /> Desenhando a {NOMES_VISTA[vista].toLowerCase()}…</span>}
            </div>
          )}
          {!pronto && vista === "3d" && (
            <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
              <span className="flex items-center gap-2 rounded-full bg-white/90 px-3 py-1 text-sm text-slate-700 shadow-sm"><Loader2 className="h-4 w-4 animate-spin" /> Carregando a estufa…</span>
            </div>
          )}
        </div>
        <p className="text-xs text-slate-600">Desenho ilustrativo. Medidas, perfis e materiais seguem o orçamento.</p>
      </DialogContent>
    </Dialog>
  )
}
