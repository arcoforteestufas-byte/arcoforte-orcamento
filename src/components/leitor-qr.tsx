"use client"

// Leitor de QR code pela câmera do celular (tela cheia). Lê sem parar: a cada etiqueta lida chama
// onLer(texto) e mostra o resultado em cima da imagem (verde = ok, amarelo = repetida, vermelho = alerta).

import { useEffect, useRef, useState } from "react"
import jsQR from "jsqr"
import { X } from "lucide-react"

export type ResultadoLeitura = { tipo: "ok" | "repetida" | "alerta" | "erro"; titulo: string; detalhe?: string }

type Detector = { detect: (fonte: CanvasImageSource) => Promise<{ rawValue: string }[]> }

function bip(tipo: ResultadoLeitura["tipo"]) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    const tocar = (freq: number, inicio: number, dur: number) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.frequency.value = freq; o.connect(g); g.connect(ctx.destination)
      g.gain.setValueAtTime(0.25, ctx.currentTime + inicio)
      o.start(ctx.currentTime + inicio); o.stop(ctx.currentTime + inicio + dur)
    }
    if (tipo === "ok") tocar(1200, 0, 0.12)
    else if (tipo === "repetida") tocar(700, 0, 0.12)
    else { tocar(300, 0, 0.25); tocar(300, 0.35, 0.25) }
    setTimeout(() => ctx.close(), 1000)
  } catch { /* sem som */ }
  try { navigator.vibrate?.(tipo === "ok" ? 80 : tipo === "repetida" ? 40 : [250, 120, 250]) } catch { /* sem vibração */ }
}

export function LeitorQr({ titulo, subtitulo, rodape, onLer, onFechar }: {
  titulo: string
  subtitulo?: string
  rodape?: React.ReactNode
  onLer: (texto: string) => Promise<ResultadoLeitura>
  onFechar: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [erro, setErro] = useState("")
  const [resultado, setResultado] = useState<ResultadoLeitura | null>(null)
  const ultimo = useRef({ texto: "", em: 0 })
  const ocupado = useRef(false)
  const onLerRef = useRef(onLer)
  onLerRef.current = onLer

  useEffect(() => {
    let parar = false
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    const W = window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }
    const detector: Detector | null = W.BarcodeDetector ? new W.BarcodeDetector({ formats: ["qr_code"] }) : null

    const tratar = async (texto: string) => {
      const agora = Date.now()
      if (texto === ultimo.current.texto && agora - ultimo.current.em < 2500) return
      ultimo.current = { texto, em: agora }
      ocupado.current = true
      try {
        const r = await onLerRef.current(texto)
        setResultado(r)
        bip(r.tipo)
      } finally {
        ocupado.current = false
      }
    }

    const quadro = async () => {
      if (parar) return
      const v = videoRef.current, c = canvasRef.current
      if (v && c && v.readyState >= 2 && !ocupado.current) {
        try {
          let texto: string | null = null
          if (detector) {
            const achados = await detector.detect(v)
            texto = achados[0]?.rawValue || null
          } else {
            const w = v.videoWidth, h = v.videoHeight
            const escala = Math.min(1, 720 / Math.max(w, h))
            c.width = Math.round(w * escala); c.height = Math.round(h * escala)
            const g = c.getContext("2d", { willReadFrequently: true })
            if (g) {
              g.drawImage(v, 0, 0, c.width, c.height)
              const img = g.getImageData(0, 0, c.width, c.height)
              texto = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data || null
            }
          }
          if (texto) await tratar(texto)
        } catch { /* quadro ruim: tenta o próximo */ }
      }
      timer = setTimeout(quadro, 200)
    }

    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false })
        if (parar) { stream.getTracks().forEach(t => t.stop()); return }
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
        }
        quadro()
      } catch {
        setErro("Não consegui abrir a câmera. Libere a câmera para este site nas configurações do navegador e tente de novo.")
      }
    })()

    return () => {
      parar = true
      if (timer) clearTimeout(timer)
      stream?.getTracks().forEach(t => t.stop())
    }
  }, [])

  const cor = resultado?.tipo === "ok" ? "bg-emerald-600" : resultado?.tipo === "repetida" ? "bg-amber-500" : "bg-red-600"

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black text-white">
      <div className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <div className="text-lg font-bold leading-tight">{titulo}</div>
          {subtitulo && <div className="text-sm text-white/75">{subtitulo}</div>}
        </div>
        <button onClick={onFechar} className="rounded-full bg-white/15 p-2" aria-label="Fechar leitor"><X className="h-6 w-6" /></button>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
        <canvas ref={canvasRef} className="hidden" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-56 w-56 rounded-2xl border-4 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
        </div>
        {erro && <div className="absolute inset-x-4 top-4 rounded-xl bg-red-600 p-4 text-sm">{erro}</div>}
        {resultado && (
          <div className={`absolute inset-x-4 bottom-4 rounded-xl p-4 shadow-lg ${cor}`} role="status" aria-live="assertive">
            <div className="text-lg font-bold leading-tight">{resultado.titulo}</div>
            {resultado.detalhe && <div className="mt-1 text-sm text-white/90">{resultado.detalhe}</div>}
          </div>
        )}
      </div>

      <div className="space-y-2 p-4">
        {rodape}
        <button onClick={onFechar} className="w-full rounded-lg bg-white py-3 text-base font-semibold text-black">Terminar leitura</button>
      </div>
    </div>
  )
}
