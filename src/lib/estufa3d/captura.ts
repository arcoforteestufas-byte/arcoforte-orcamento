"use client"
// Conversa com o simulador 3D (iframe /api/estufa3d) e grava o croqui no orçamento.
import { createClient } from "@/utils/supabase/client"
import { uploadArquivoParaAssets } from "@/utils/upload-asset"

export type VistaCroqui = "3d" | "planta" | "lateral" | "frente"

export const NOMES_VISTA: Record<VistaCroqui, string> = {
  "3d": "3D",
  planta: "Planta baixa",
  lateral: "Vista lateral",
  frente: "Vista frontal",
}

/** Manda uma mensagem ao 3D e espera a resposta do mesmo tipo (afe) */
export function pedirAoMotor(win: Window, msg: Record<string, unknown>, timeout = 10000): Promise<Record<string, any>> {
  return new Promise((resolve, reject) => {
    const id = Math.random().toString(36).slice(2)
    const fim = setTimeout(() => { window.removeEventListener("message", ouvir); reject(new Error("O 3D não respondeu. Espere carregar e tente de novo.")) }, timeout)
    function ouvir(ev: MessageEvent) {
      const d = ev.data
      if (ev.source !== win || !d || d.afe !== msg.afe || d.id !== id) return
      clearTimeout(fim)
      window.removeEventListener("message", ouvir)
      resolve(d)
    }
    window.addEventListener("message", ouvir)
    win.postMessage({ ...msg, id }, window.location.origin)
  })
}

/** Espera o 3D ficar pronto (responde ao "cfg") */
export async function esperarMotor(win: Window, limite = 20000) {
  const ate = Date.now() + limite
  while (Date.now() < ate) {
    try { await pedirAoMotor(win, { afe: "cfg", cfg: {}, fit: true }, 800); return } catch { /* ainda carregando */ }
  }
  throw new Error("O 3D não carregou.")
}

/** Imagem da vista: 3D (câmera atual, com a faixa da marca) ou um desenho 2D */
export async function imagemDaVista(win: Window, vista: VistaCroqui, ajustar = false): Promise<{ url: string; cfg: Record<string, unknown> }> {
  if (vista === "3d") {
    const d = await pedirAoMotor(win, { afe: "img", w: 2000, q: 0.9, ...(ajustar ? { fit: true, wide: true } : {}) })
    if (!d.url) throw new Error("Não foi possível gerar a imagem.")
    return { url: d.url, cfg: d.cfg || {} }
  }
  const d = await pedirAoMotor(win, { afe: "v2d", vista }, 15000)
  if (!d.url) throw new Error("Não foi possível desenhar esta vista.")
  return { url: d.url, cfg: {} }
}

/** Sobe a imagem e grava como croqui do orçamento (é o que sai na proposta) */
export async function salvarCroqui(orcamentoId: string, dataUrl: string, vista: VistaCroqui, cfg: Record<string, unknown>) {
  const blob = await (await fetch(dataUrl)).blob()
  const url = await uploadArquivoParaAssets(blob, `croquis-3d/${orcamentoId}-${vista}-${Date.now()}.jpg`)
  const supabase = createClient()
  const { data: atual, error: erroLer } = await supabase.from("orcamentos").select("parametros_utilizados").eq("id", orcamentoId).single()
  if (erroLer) throw erroLer
  const antes = (atual?.parametros_utilizados || {}) as Record<string, unknown>
  const { error } = await supabase.from("orcamentos").update({
    parametros_utilizados: {
      ...antes,
      croqui_url: url,
      croqui_id: "",
      croqui_vista: vista,
      ...(vista === "3d" && Object.keys(cfg).length ? { croqui_3d: cfg } : {}),
    },
  }).eq("id", orcamentoId)
  if (error) throw error
  return url
}

/**
 * Croqui sem abrir nada: carrega o 3D escondido, tira a foto com a câmera padrão e grava.
 * Usado quando o vendedor gera a proposta e o orçamento ainda não tem croqui.
 */
export async function gerarCroquiAutomatico(orcamentoId: string, hash: string): Promise<string> {
  const frame = document.createElement("iframe")
  // fica na tela (atrás de tudo e transparente): escondido de verdade o navegador não desenha o 3D
  frame.style.cssText = "position:fixed;left:0;top:0;width:1200px;height:750px;opacity:0;pointer-events:none;z-index:-1;border:0"
  frame.setAttribute("aria-hidden", "true")
  frame.src = "/api/estufa3d" + hash
  document.body.appendChild(frame)
  try {
    await new Promise<void>((ok, erro) => { frame.onload = () => ok(); setTimeout(() => erro(new Error("O 3D não carregou.")), 25000) })
    const win = frame.contentWindow
    if (!win) throw new Error("O 3D não carregou.")
    await esperarMotor(win)
    await new Promise(r => setTimeout(r, 600))
    const { url, cfg } = await imagemDaVista(win, "3d", true)
    return await salvarCroqui(orcamentoId, url, "3d", cfg)
  } finally {
    frame.remove()
  }
}
