"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { dadosRetirada, registrarRetirada } from "@/app/actions/entregas"
import type { EntregaParaRetirada } from "@/lib/entregas-types"

const campo = "h-10 w-full rounded-md border border-input bg-white px-3 text-sm outline-none focus-visible:border-[#d97021] focus-visible:ring-2 focus-visible:ring-[#d97021]/20"
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })
/** "AAAA-MM-DDTHH:MM" no horário de Brasília (para o campo de data e hora) */
const agoraLocal = () => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date())
  const g = (t: string) => p.find(x => x.type === t)?.value || ""
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`
}

/** Cliente veio buscar na empresa: registra a retirada de tudo ou de parte do material */
export function RetiradaDialog({ alvo, onFechar }: {
  alvo: { entregaId?: string; leadId?: string; titulo: string } | null
  onFechar: () => void
}) {
  const router = useRouter()
  const [carregando, setCarregando] = useState(false)
  const [entregas, setEntregas] = useState<EntregaParaRetirada[]>([])
  const [entregaId, setEntregaId] = useState<string>("")
  const [modo, setModo] = useState<"tudo" | "parte">("tudo")
  const [qtd, setQtd] = useState<Record<number, string>>({})
  const [quem, setQuem] = useState("")
  const [documento, setDocumento] = useState("")
  const [quando, setQuando] = useState(agoraLocal())
  const [obs, setObs] = useState("")
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!alvo) return
    setCarregando(true); setEntregas([]); setQtd({}); setModo("tudo"); setQuem(""); setDocumento(""); setObs(""); setQuando(agoraLocal())
    dadosRetirada({ entregaId: alvo.entregaId, leadId: alvo.leadId }).then(r => {
      if (!r.ok) { toast.error(r.erro); return }
      const lista = r.dados!.entregas
      setEntregas(lista)
      setEntregaId((lista.find(e => e.status !== "entregue") || lista[0])?.id || "")
    }).finally(() => setCarregando(false))
  }, [alvo])

  const entrega = entregas.find(e => e.id === entregaId) || null
  const pendente = !entrega || entrega.status !== "entregue"
  const itens = entrega?.itens || []
  const temItens = itens.length > 0
  const somaParte = useMemo(() => Object.values(qtd).reduce((s, v) => s + (Number(String(v).replace(",", ".")) || 0), 0), [qtd])

  const salvar = async () => {
    if (!quem.trim()) return toast.error("Informe quem retirou.")
    const lista = modo === "parte" ? itens.map((_, i) => ({ indice: i, quantidade: Number(String(qtd[i] || "").replace(",", ".")) || 0 })) : []
    if (modo === "parte") {
      const errado = lista.find(x => x.quantidade > Number(itens[x.indice].quantidade) + 0.0001)
      if (errado) return toast.error(`"${itens[errado.indice].descricao}": mais do que falta entregar.`)
      if (!lista.some(x => x.quantidade > 0)) return toast.error("Informe a quantidade de pelo menos um produto.")
    }
    setSalvando(true)
    const r = await registrarRetirada({
      entregaId: entrega?.id, leadId: entrega ? undefined : alvo?.leadId,
      tudo: modo === "tudo", itens: lista, quem, documento, quando, obs,
    })
    setSalvando(false)
    if (!r.ok) return toast.error(r.erro)
    toast.success(r.dados!.concluiu ? "Retirada registrada. A entrega foi concluída." : `Retirada registrada. Ainda faltam ${r.dados!.falta} produto(s) para entregar.`)
    router.refresh()
    onFechar()
  }

  return (
    <Dialog open={!!alvo} onOpenChange={a => { if (!a) onFechar() }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Cliente retirou na empresa</DialogTitle>
          <DialogDescription>{alvo?.titulo}</DialogDescription>
        </DialogHeader>

        {carregando ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" /> Carregando a entrega...</div>
        ) : (
          <div className="grid gap-5">
            {entregas.length > 1 && (
              <label className="grid gap-1.5 text-sm font-medium text-slate-800">
                Entrega
                <select className={campo} value={entregaId} onChange={e => { setEntregaId(e.target.value); setQtd({}) }}>
                  {entregas.map(e => (
                    <option key={e.id} value={e.id}>{e.destinatario}{e.pedido_erp ? ` · pedido ${e.pedido_erp}` : ""}{e.status === "entregue" ? " (concluída)" : ""}</option>
                  ))}
                </select>
              </label>
            )}
            {!entregas.length && (
              <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700">Esta venda ainda não tem entrega cadastrada. Ao registrar, o sistema cria a entrega e já marca como retirada.</p>
            )}

            {pendente ? (<>
              <div className="grid gap-2">
                <span className="text-sm font-medium text-slate-800">O que o cliente levou?</span>
                <div className="grid grid-cols-2 gap-2">
                  {([["tudo", "Levou tudo", "A entrega fica concluída"], ["parte", "Levou parte", temItens ? "Informe produto e quantidade" : "Sem lista de produtos nesta entrega"]] as const).map(([v, r, d]) => (
                    <button key={v} type="button" disabled={v === "parte" && !temItens} onClick={() => setModo(v)}
                      className={cn("rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                        modo === v ? "border-[#d97021] bg-orange-50/60" : "border-slate-200 bg-white hover:border-slate-300")}>
                      <div className="text-sm font-semibold text-slate-950">{r}</div>
                      <div className="text-xs text-slate-600">{d}</div>
                    </button>
                  ))}
                </div>
              </div>

              {modo === "parte" && (
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs text-slate-600">
                      <tr><th className="px-3 py-2 font-medium">Produto</th><th className="px-3 py-2 text-right font-medium">Falta entregar</th><th className="w-36 px-3 py-2 text-right font-medium">Levou agora</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {itens.map((it, i) => {
                        const v = Number(String(qtd[i] || "").replace(",", ".")) || 0
                        const demais = v > Number(it.quantidade) + 0.0001
                        return (
                          <tr key={i}>
                            <td className="px-3 py-2">
                              <div className="font-medium text-slate-900">{it.descricao}</div>
                              {it.codigo && <div className="text-xs text-slate-500">Cód. {it.codigo}{it.pedido ? ` · pedido ${it.pedido}` : ""}</div>}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-700">{num(Number(it.quantidade))} {it.unidade || ""}</td>
                            <td className="px-3 py-2">
                              <div className="flex items-center justify-end gap-1.5">
                                <button type="button" className="text-xs font-medium text-[#b4561a] hover:underline" onClick={() => setQtd(q => ({ ...q, [i]: String(it.quantidade) }))}>tudo</button>
                                <input inputMode="decimal" aria-label={`Quantidade levada de ${it.descricao}`} value={qtd[i] ?? ""} placeholder="0"
                                  onChange={e => setQtd(q => ({ ...q, [i]: e.target.value }))}
                                  className={cn(campo, "h-9 w-20 text-right tabular-nums", demais && "border-red-500")} />
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  {somaParte > 0 && <div className="border-t border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600">O que não foi levado continua na entrega para programar ou retirar depois.</div>}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-medium text-slate-800">
                  Quem retirou *
                  <input className={campo} value={quem} onChange={e => setQuem(e.target.value)} placeholder="Nome de quem levou" />
                </label>
                <label className="grid gap-1.5 text-sm font-medium text-slate-800">
                  Documento ou placa
                  <input className={campo} value={documento} onChange={e => setDocumento(e.target.value)} placeholder="Opcional" />
                </label>
                <label className="grid gap-1.5 text-sm font-medium text-slate-800">
                  Data e hora
                  <input type="datetime-local" className={campo} value={quando} onChange={e => setQuando(e.target.value)} />
                </label>
                <label className="grid gap-1.5 text-sm font-medium text-slate-800">
                  Observação
                  <input className={campo} value={obs} onChange={e => setObs(e.target.value)} placeholder="Opcional" />
                </label>
              </div>
            </>) : (
              <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                Esta entrega já foi concluída{entrega?.retirada ? " com retirada na empresa" : ""}{entrega?.entregue_em ? ` em ${dataHora(entrega.entregue_em)}` : ""}.
              </p>
            )}

            {!!entrega?.retiradas.length && (
              <div className="grid gap-2">
                <span className="text-sm font-medium text-slate-800">Retiradas já registradas</span>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                  {entrega.retiradas.map(r => (
                    <li key={r.id} className="px-3 py-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-medium text-slate-900">{r.quem_retirou}{r.documento ? ` · ${r.documento}` : ""}</span>
                        <span className="text-xs text-slate-500">{dataHora(r.retirado_em)}{r.registrado_por_nome ? ` · registrado por ${r.registrado_por_nome}` : ""}</span>
                      </div>
                      <div className="text-xs text-slate-600">
                        {r.tudo ? "Levou tudo" : r.itens.map(i => `${num(Number(i.quantidade))} ${i.unidade || ""} ${i.descricao}`).join(" · ")}
                        {r.obs ? ` — ${r.obs}` : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onFechar}>Fechar</Button>
          {pendente && !carregando && (
            <Button onClick={salvar} disabled={salvando} className="bg-[#d97021] text-white hover:bg-[#c3631b]">
              {salvando && <Loader2 className="h-4 w-4 animate-spin" />} Registrar retirada
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
