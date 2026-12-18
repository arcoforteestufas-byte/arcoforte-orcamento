"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import {
  ArrowLeft, CalendarClock, Check, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Eye, FileSignature, FileText, Layers, Star,
  Link2, ListTodo, MapPin, MessageCircle, Phone, Plus, Save, Send, Trash2, Truck, Unlink, UserRound, X, XCircle,
} from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import {
  alternarFollowup,
  adicionarAtividade, alternarTarefa, assumirLead, atualizarLead, compararOrcamentos, criarTarefa, definirOrcamentoFechado, definirOrcamentoPrincipal, desvincularOrcamento, excluirAtividade, salvarNegociacao, excluirOrcamentoDoLead,
  excluirLead, excluirTarefa, listarOrcamentosSemLead, moverLead, vincularOrcamento,
} from "@/app/actions/crm"
import { TIPOS_ATIVIDADE, hojeISO, type ComparacaoOrcamentos, type CrmFichaLead, type CrmOrcamentoResumo, type CrmQuadro } from "@/lib/crm-types"
import { LeadCampos, leadParaValores, type LeadFormValores } from "../../lead-campos"
import { CulturaSelect } from "@/app/(app)/orcamentos/[id]/cultura-select"
import { CalculadoraFrete, type DestinoFrete } from "@/app/(app)/entregas/calculadora-frete"
import { CamposQualificacao, ScoreBadge } from "../../crm-score"
import { EnviarFunilDialog, GanhoDialog, PerdidoDialog, type AlvoEtapa } from "../../crm-dialogs"
import { ClienteDoLead, type ModoCliente } from "../../cliente-do-lead"
import { STATUS_ENTREGA, formatarKm, posicaoRecente, type EntregaDoLead, type EntregaNaRegiao, type PrazoAlteracao } from "@/lib/entregas-types"
import { buscarEntregasNaRegiao } from "@/lib/entregas-na-regiao-cliente"
import { PrazoContrato } from "../../prazo-contrato"
import { EntregasNaRegiao } from "../../entregas-na-regiao"
import { ImportarPedidoSensio } from "../../importar-pedido-sensio"
import { LeadRastreamento } from "../../lead-rastreamento"
import { CondicoesPagamentoEditor } from "@/components/condicoes-pagamento-editor"
import { totalLiquidoOrcamento } from "@/lib/orcamento-totais"
import { lerCondicoes, resumoCondicoes, type PartePagamento } from "@/lib/condicoes-pagamento"
import { descricaoSugerida } from "@/lib/proposta-especificacoes"
import { fraseEscolha, frasesDoResumo, naoInformado } from "@/lib/comparar-opcoes"
import { ehRetirada } from "@/lib/tipo-orcamento"
import { SeloSensio } from "@/components/selo-sensio"
import { completarMedidas, detalheMedidas, parametrosDasMedidas, resumoMedidas, type MedidasEstufa } from "@/lib/medidas-estufa"
import { configDoOrcamento, hashDaConfig } from "@/lib/estufa3d/config"
import { gerarCroquiAutomatico } from "@/lib/estufa3d/captura"
import { CroquiNaNegociacao } from "./croqui-negociacao"
import { brlCentavos, dataHora, diasDesde, formatarData, iniciais, inputClasse, linkWhatsApp, validarDataOpcional } from "../../crm-utils"

const ROTULO_ATIVIDADE: Record<string, string> = {
  nota: "Nota", ligacao: "Ligação", whatsapp: "WhatsApp", visita: "Visita", email: "E-mail",
  etapa: "Etapa", orcamento: "Orçamento", ganho: "Ganho", perdido: "Perdido", sistema: "Sistema",
}

const COR_STATUS_ORC: Record<string, string> = {
  Aprovado: "bg-emerald-600 text-white",
  Enviado: "bg-blue-500 text-white",
  Rascunho: "bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-200",
  Perdido: "bg-red-600 text-white",
}

function Cartao({ titulo, icone, acoes, children, className = "" }: {
  titulo: string
  icone?: React.ReactNode
  acoes?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-xl border bg-background shadow-sm ${className}`}>
      <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">{icone}{titulo}</h3>
        {acoes}
      </header>
      <div className="p-4">{children}</div>
    </section>
  )
}

type FreteProximo = { id: string; titulo: string | null; saida_prevista: string; cidades: string[] }

export function LeadPagina({ ficha, quadro, orcamentoSalvoId = null, fretes = [], entregas = [], historicoPrazos = [] }: {
  ficha: CrmFichaLead; quadro: CrmQuadro; orcamentoSalvoId?: string | null; fretes?: FreteProximo[]; entregas?: EntregaDoLead[]
  historicoPrazos?: PrazoAlteracao[]
}) {
  const router = useRouter()
  const { lead, cliente, orcamentos, atividades, tarefas, podeEditar } = ficha
  const funil = quadro.funis.find(f => f.id === lead.funil_id)
  const etapas = quadro.etapas.filter(e => e.funil_id === lead.funil_id)
  const etapa = etapas.find(e => e.id === lead.etapa_id)
  const etapasAbertas = etapas.filter(e => e.tipo === "aberta")
  // Ganho só no funil de vendas
  const etapaGanho = funil?.permite_ganho ? etapas.find(e => e.tipo === "ganho") : undefined
  const etapaPerdido = etapas.find(e => e.tipo === "perdido")
  // par Vendas / Follow-up
  const funilPai = funil?.funil_pai_id ? quadro.funis.find(f => f.id === funil.funil_pai_id) : funil
  const funilFollowup = funilPai ? quadro.funis.find(f => f.funil_pai_id === funilPai.id) : undefined
  const noFollowup = !!funil?.funil_pai_id
  const [movendoFollowup, setMovendoFollowup] = useState(false)
  const [aba, setAba] = useState<"qualificacao" | "orcamentos" | "negocio" | "entrega" | "dados" | "rastreamento">("negocio")
  const [escolhendo, setEscolhendo] = useState<string | null>(null)
  const nomeUsuario = (id: string | null) => quadro.usuarios.find(u => u.id === id)?.nome || "—"
  const whats = linkWhatsApp(lead.telefone)
  const equipe = funil?.usuarios || []
  const podeAssumir = (quadro.liberadoVerTodos || (!quadro.restrito && !!funil?.membros_veem_todos)) && lead.status === "aberto" && lead.vendedor_id !== quadro.userId
    && (equipe.includes(quadro.userId) || (!equipe.length && !quadro.isAdmin))

  // Formulários (voltam ao valor salvo quando o lead muda no servidor)
  const chaveSalva = JSON.stringify([lead.atualizado_em, lead.campos])
  const [valores, setValores] = useState<LeadFormValores>(() => leadParaValores(lead as unknown as Record<string, unknown>))
  const [campos, setCampos] = useState<Record<string, unknown>>(lead.campos || {})
  useEffect(() => {
    setValores(leadParaValores(lead as unknown as Record<string, unknown>))
    setCampos(lead.campos || {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveSalva])
  const dadosMudaram = JSON.stringify(valores) !== JSON.stringify(leadParaValores(lead as unknown as Record<string, unknown>))
  const camposMudaram = JSON.stringify(campos) !== JSON.stringify(lead.campos || {})

  const [salvando, setSalvando] = useState<"" | "dados" | "campos">("")
  const [ganho, setGanho] = useState<AlvoEtapa>(null)
  const [perdido, setPerdido] = useState<AlvoEtapa>(null)
  const [enviar, setEnviar] = useState(false)
  const [modoCliente, setModoCliente] = useState<ModoCliente>(null)
  // o que falta para a proposta, com o que está sendo digitado na negociação (ainda sem salvar)
  const [faltamVivo, setFaltamVivo] = useState<string[] | null>(null)
  const [precisaCliente, setPrecisaCliente] = useState(false)
  const [irParaOrcamento, setIrParaOrcamento] = useState(false)

  const atualizar = () => router.refresh()

  const salvar = async (qual: "dados" | "campos") => {
    setSalvando(qual)
    const r = await atualizarLead(lead.id, qual === "dados" ? valores : { campos })
    setSalvando("")
    if (!r.ok) return toast.error(r.erro)
    toast.success(qual === "dados" ? "Dados salvos" : "Qualificação salva")
    atualizar()
  }

  const moverPara = async (etapaId: string) => {
    if (!podeEditar || etapaId === lead.etapa_id) return
    const r = await moverLead(lead.id, etapaId, Date.now())
    if (!r.ok) return toast.error(r.erro)
    atualizar()
  }

  const abrirOrcamentoNovo = (clienteId: string) => {
    router.push(`/orcamentos/novo?lead=${lead.id}&cliente=${clienteId}`)
  }

  const novoOrcamento = () => {
    if (cliente) return abrirOrcamentoNovo(cliente.id)
    setIrParaOrcamento(true)
    setPrecisaCliente(true)
  }

  // orçamento do lead: o escolhido entre as opções; se só tem um, é ele
  const principal = orcamentos.find(o => o.id === lead.orcamento_principal_id) || (orcamentos.length === 1 ? orcamentos[0] : null)
  const escolherPrincipal = async (id: string) => {
    setEscolhendo(id)
    const r = await definirOrcamentoPrincipal(lead.id, id)
    setEscolhendo(null)
    if (!r.ok) return toast.error(r.erro)
    toast.success("Este é agora o orçamento do lead")
    atualizar()
  }
  const opcoesOrdenadas = [...orcamentos].sort((a, b) => (a.largura || 0) * (a.comprimento || 0) - (b.largura || 0) * (b.comprimento || 0) || a.valor_total - b.valor_total)
  // diferença de preço: em relação ao orçamento escolhido; sem escolha, à opção mais barata
  const referencia = principal || (orcamentos.length ? orcamentos.reduce((m, o) => o.valor_total < m.valor_total ? o : m) : null)
  // escolhas da estufa que não são iguais em todas as opções (ex.: fechamento lateral, portas)
  const escolhasQueMudam = orcamentos.length > 1
    ? Object.keys(orcamentos[0].escolhas || {}).filter(k => new Set(orcamentos.map(o => o.escolhas?.[k] ?? "—")).size > 1)
    : []
  const excluirOrcamento = async (o: CrmOrcamentoResumo) => {
    const nome = o.numero_pedido || `#${o.id.slice(0, 8).toUpperCase()}`
    const extra = o.proposta ? " A proposta gerada dele também será apagada." : ""
    if (!confirm(`Excluir de vez o orçamento ${nome} (${brlCentavos.format(o.valor_total)})?${extra}\n\nNão dá para desfazer. Se quiser só tirar do lead e guardar, use "Desligar do lead".`)) return
    const r = await excluirOrcamentoDoLead(lead.id, o.id)
    if (!r.ok) return toast.error(r.erro)
    toast.success(`Orçamento ${nome} excluído`)
    atualizar()
  }
  const desligarOrcamento = async (id: string) => {
    if (!confirm("Desligar este orçamento do lead? O orçamento não é apagado.")) return
    const r = await desvincularOrcamento(lead.id, id)
    if (!r.ok) return toast.error(r.erro)
    atualizar()
  }

  // venda fechada: o valor é sempre a soma dos orçamentos aprovados
  const aprovados = orcamentos.filter(o => o.status === "Aprovado")
  const valor = lead.status === "ganho"
    ? (aprovados.length ? aprovados.reduce((s, o) => s + totalLiquidoOrcamento(o), 0) : Number(lead.valor_fechado) || 0)
    : Number(lead.valor_estimado) || Math.max(0, ...orcamentos.map(o => totalLiquidoOrcamento(o)))

  // prazo de entrega contratual: quanto falta (ou se já foi entregue)
  const entregue = entregas.find(en => en.status === "entregue")
  const prazoInfo = (() => {
    if (!lead.prazo_entrega) return null
    const br = lead.prazo_entrega.split("-").reverse().join("/")
    if (entregue?.entregue_em) {
      const dia = entregue.entregue_em.slice(0, 10)
      const atraso = Math.round((new Date(dia + "T12:00:00").getTime() - new Date(lead.prazo_entrega + "T12:00:00").getTime()) / 86400000)
      return atraso > 0
        ? { texto: `Entregue com ${atraso} dia(s) de atraso (prazo ${br})`, classe: "bg-red-600 text-white" }
        : { texto: `Entregue no prazo (${br})`, classe: "bg-emerald-600 text-white" }
    }
    const falta = Math.round((new Date(lead.prazo_entrega + "T12:00:00").getTime() - new Date(hojeISO() + "T12:00:00").getTime()) / 86400000)
    if (lead.status !== "ganho") return { texto: `Prazo de entrega: ${br}`, classe: "bg-muted text-foreground" }
    if (falta < 0) return { texto: `Entrega ATRASADA ${-falta} dia(s) — prazo era ${br}`, classe: "bg-red-600 text-white" }
    if (falta === 0) return { texto: `Entrega vence HOJE (${br})`, classe: "bg-red-600 text-white" }
    if (falta <= 7) return { texto: `Entregar até ${br} · faltam ${falta} dia(s)`, classe: "bg-amber-500 text-white" }
    return { texto: `Entregar até ${br} · faltam ${falta} dias`, classe: "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200" }
  })()

  // Orçamento mais recente (fora os perdidos): sugere usar o valor dele no negócio
  const orcRecente = orcamentos.find(o => o.status !== "Perdido")
  const totalRecente = orcRecente ? totalLiquidoOrcamento(orcRecente) : 0
  const sugerirValor = podeEditar && lead.status === "aberto" && !!orcRecente && totalRecente > 0
    && Math.abs(totalRecente - Number(lead.valor_estimado || 0)) >= 0.01
  const [usandoValor, setUsandoValor] = useState(false)
  const usarValorDoOrcamento = async () => {
    if (!orcRecente) return
    setUsandoValor(true)
    const r = await atualizarLead(lead.id, { valor_estimado: totalRecente.toFixed(2).replace(".", ",") })
    setUsandoValor(false)
    if (!r.ok) return toast.error(r.erro)
    toast.success("Valor do negócio atualizado")
    atualizar()
  }

  // Faixa de confirmação depois de salvar um orçamento a partir do lead
  const orcSalvo = orcamentoSalvoId ? orcamentos.find(o => o.id === orcamentoSalvoId) : null
  const [mostrarSalvo, setMostrarSalvo] = useState(!!orcamentoSalvoId)
  const fecharSalvo = () => {
    setMostrarSalvo(false)
    router.replace(`/crm/lead/${lead.id}`, { scroll: false })
  }

  const soOlhar = !!quadro.somenteLeitura
  return (
    // funil que não é da função da pessoa: tudo desabilitado (só olhar); os links ficam sem clique, menos os marcados data-livre
    <fieldset disabled={soOlhar}
      className={cn("m-0 flex min-w-0 flex-col gap-5 border-0 p-0 pb-24 md:pb-12",
        soOlhar && "[&_a:not([data-livre])]:pointer-events-none [&_a:not([data-livre])]:opacity-60")}>
      {soOlhar && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 shadow-sm">
          <Eye className="h-5 w-5 shrink-0 text-slate-500" />
          <span className="flex-1">Este lead está no funil <b>{funil?.nome || "de outra equipe"}</b>, que não é da sua função. Você pode olhar, mas não editar.</span>
          <Link data-livre href={`/crm?funil=${lead.funil_id}`} className="text-xs font-semibold text-[#d97021] hover:underline">Voltar ao funil →</Link>
        </div>
      )}
      {lead.status === "aberto" && fretes.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 shadow-sm">
          <Truck className="h-5 w-5 shrink-0 text-blue-600" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold">Aproveite o frete: tem caminhão indo para {lead.uf}</div>
            <div className="text-xs text-blue-800">
              {fretes.map(f => `${formatarData(f.saida_prevista)} → ${f.cidades.slice(0, 3).join(", ")}${f.cidades.length > 3 ? "…" : ""}`).join(" · ")}
            </div>
          </div>
          <Link href="/entregas?aba=rotas" className="text-xs font-semibold text-blue-700 hover:underline">ver rotas</Link>
        </div>
      )}
      {mostrarSalvo && orcamentoSalvoId && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 shadow-sm">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <div className="flex-1 min-w-0">
            <div className="font-semibold">
              Orçamento salvo{orcSalvo ? ` — ${orcSalvo.numero_pedido || `#${orcSalvo.id.slice(0, 8).toUpperCase()}`} · ${brlCentavos.format(orcSalvo.valor_total)}` : ""}
            </div>
            <div className="text-xs text-emerald-800">
              Ele já está ligado a este lead.
              {orcSalvo && Number(lead.valor_estimado) === Math.round(orcSalvo.valor_total * 100) / 100 ? " O valor do negócio foi atualizado com o valor dele." : ""}
            </div>
          </div>
          <Link href={`/orcamentos/${orcamentoSalvoId}`} className={buttonVariants({ size: "sm", className: "bg-emerald-600 hover:bg-emerald-700 gap-1" })}>
            <FileText className="h-4 w-4" /> Abrir orçamento
          </Link>
          <button onClick={fecharSalvo} className="text-emerald-700 hover:text-emerald-900" title="Fechar"><X className="h-4 w-4" /></button>
        </div>
      )}
      {/* ------------------------------------------------ Cabeçalho */}
      <div className="rounded-xl border bg-background shadow-sm overflow-hidden">
        <div className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <Link data-livre href={quadro.ehLogistica ? "/entregas?aba=vendas" : `/crm?funil=${lead.funil_id}`} className={buttonVariants({ variant: "outline", size: "icon", className: "shrink-0 mt-1" })} title={quadro.ehLogistica ? "Voltar às entregas" : "Voltar ao funil"}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {funil && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: funil.cor }} />{funil.nome}
                  </span>
                )}
                {etapa && <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 font-medium">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: etapa.cor }} />{etapa.nome}
                </span>}
                <ScoreBadge score={lead.score} config={quadro.config} />
                {prazoInfo && <span className={`rounded-full px-2.5 py-0.5 font-medium ${prazoInfo.classe}`} title="Prazo de entrega contratual">{prazoInfo.texto}</span>}
                {lead.status === "ganho" && <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 font-medium text-white">Ganho</span>}
                {lead.status === "perdido" && <span className="rounded-full bg-red-600 px-2.5 py-0.5 font-medium text-white">Perdido</span>}
              </div>
              <h1 className="mt-1.5 text-2xl font-semibold tracking-tight break-words">{lead.titulo}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#d97021]/15 text-[11px] font-bold text-[#a8541a]">{iniciais(nomeUsuario(lead.vendedor_id))}</span>
                  {nomeUsuario(lead.vendedor_id)}
                </span>
                {(lead.cidade || lead.uf) && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{[lead.cidade, lead.uf].filter(Boolean).join(" - ")}</span>}
                {lead.telefone && <a href={`tel:${lead.telefone}`} className="inline-flex items-center gap-1 hover:text-foreground"><Phone className="h-4 w-4" />{lead.telefone}</a>}
                {whats && <a href={whats} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-700 hover:underline"><MessageCircle className="h-4 w-4" />WhatsApp</a>}
                <span>{diasDesde(lead.etapa_desde)}d nesta etapa</span>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-start lg:items-end gap-3 shrink-0">
            <div className="text-left lg:text-right">
              <div className="text-[13px] font-medium text-muted-foreground">{lead.status === "ganho" ? "Valor fechado" : "Valor do negócio"}</div>
              <div className={`text-2xl font-bold ${lead.status === "ganho" ? "text-emerald-700" : ""}`}>{valor ? brlCentavos.format(valor) : "—"}</div>
              {sugerirValor && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs lg:justify-end">
                  <span className="text-muted-foreground">Total do último orçamento: <b className="text-foreground">{brlCentavos.format(totalRecente)}</b></span>
                  <button disabled={usandoValor} onClick={usarValorDoOrcamento}
                    className="rounded-md bg-orange-50 px-2 py-0.5 font-medium text-[#a8541a] ring-1 ring-inset ring-orange-200 hover:bg-orange-100 disabled:opacity-50">
                    {usandoValor ? "Atualizando..." : "Usar este valor"}
                  </button>
                </div>
              )}
            </div>
            {lead.status === "ganho" && (
              <Link href={`/entregas?lead=${lead.id}`} className={buttonVariants({ className: "gap-1 bg-emerald-600 hover:bg-emerald-700" })}>
                <Truck className="h-4 w-4" /> Programar entrega
              </Link>
            )}
            {podeAssumir && (
              <Button className="gap-1 bg-[#d97021] hover:bg-[#c3631b]" onClick={async () => {
                const r = await assumirLead(lead.id)
                if (!r.ok) return toast.error(r.erro)
                toast.success("Agora o lead é seu")
                atualizar()
              }}>
                <UserRound className="h-4 w-4" /> Assumir lead
              </Button>
            )}
            {podeEditar && (
              <div className="flex flex-wrap gap-2">
                {lead.status === "aberto" && funilFollowup && (
                  <Button variant="outline" className="gap-1 border-sky-300 text-sky-700 hover:bg-sky-50" disabled={movendoFollowup}
                    title={noFollowup ? "Volta para o funil de vendas, em Negociação" : "Cliente não vai comprar agora: vai para o Follow-up"}
                    onClick={async () => {
                      setMovendoFollowup(true)
                      const r = await alternarFollowup(lead.id)
                      setMovendoFollowup(false)
                      if (!r.ok) return toast.error(r.erro)
                      toast.success(noFollowup ? `Lead voltou para ${funilPai?.nome || "Vendas"} (Negociação)` : "Lead movido para o Follow-up")
                      atualizar()
                    }}>
                    <CalendarClock className="h-4 w-4" /> {noFollowup ? "Voltar para negociação" : "Mover para Follow-up"}
                  </Button>
                )}
                {quadro.funis.length > 1 && (
                  <Button variant="outline" className="gap-1" onClick={() => setEnviar(true)}>
                    <Send className="h-4 w-4" /> Enviar para funil
                  </Button>
                )}
                {lead.status === "aberto" && !funil?.permite_ganho && (
                  <span className="self-center text-xs text-muted-foreground" title="Só o funil de vendas permite marcar Ganho">
                    Ganho só no funil de vendas
                  </span>
                )}
                {lead.status === "aberto" && etapaGanho && (
                  <Button className="gap-1 bg-emerald-600 hover:bg-emerald-700" onClick={() => setGanho({ leadId: lead.id, etapaId: etapaGanho.id })}>
                    <CheckCircle2 className="h-4 w-4" /> Ganho
                  </Button>
                )}
                {lead.status === "aberto" && etapaPerdido && (
                  <Button variant="outline" className="gap-1 text-red-600 border-red-200 hover:bg-red-50" onClick={() => setPerdido({ leadId: lead.id, etapaId: etapaPerdido.id })}>
                    <XCircle className="h-4 w-4" /> Perdido
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Etapas do funil */}
        {etapasAbertas.length > 0 && (
          <div className="border-t bg-muted/30 px-5 py-3 overflow-x-auto">
            <ol className="flex items-center gap-1 min-w-max">
              {etapasAbertas.map((e, i) => {
                const idxAtual = etapasAbertas.findIndex(x => x.id === lead.etapa_id)
                const feita = lead.status === "aberto" ? i < idxAtual : lead.status === "ganho"
                const atual = e.id === lead.etapa_id
                return (
                  <li key={e.id} className="flex items-center gap-1">
                    <button disabled={!podeEditar} onClick={() => moverPara(e.id)}
                      title={podeEditar ? `Mover para "${e.nome}"` : e.nome}
                      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${atual
                        ? "text-white shadow-sm"
                        : feita ? "bg-background text-foreground ring-1 ring-inset ring-border" : "text-muted-foreground hover:bg-background"}`}
                      style={atual ? { backgroundColor: e.cor } : undefined}>
                      {feita && !atual ? <Check className="h-3.5 w-3.5" style={{ color: e.cor }} /> : <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: atual ? "#fff" : e.cor }} />}
                      {e.nome}
                    </button>
                    {i < etapasAbertas.length - 1 && <ChevronRight className="h-4 w-4 text-muted-foreground/50" />}
                  </li>
                )
              })}
            </ol>
          </div>
        )}
        {lead.status === "perdido" && (
          <div className="border-t bg-red-50 px-5 py-2.5 text-sm text-red-800">
            Perdido em {formatarData(lead.perdido_em)} — {quadro.motivos.find(m => m.id === lead.motivo_perda_id)?.nome || "sem motivo"}
            {lead.motivo_perda_obs ? `: ${lead.motivo_perda_obs}` : ""}
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* ------------------------------------------------ Coluna principal */}
        <div className="lg:col-span-2 space-y-5">
          <div className="-mb-1 flex gap-1 overflow-x-auto border-b" role="tablist" aria-label="Seções do lead">
            {([
              ["qualificacao", "Qualificação", camposMudaram],
              ["orcamentos", "Orçamentos", false],
              ["negocio", "Negócio", false],
              ["entrega", "Entrega e frete", false],
              ["dados", "Dados do lead", dadosMudaram],
              ["rastreamento", "Rastreamento", false],
            ] as const).map(([k, rotulo, sujo]) => (
              <button key={k} role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
                className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2 pt-1 text-sm font-medium transition-colors ${aba === k ? "border-[#d97021] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                {rotulo}
                {k === "orcamentos" && orcamentos.length > 0 && <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{orcamentos.length}</span>}
                {k === "entrega" && entregas.length > 0 && <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{entregas.length}</span>}
                {sujo && <span className="h-1.5 w-1.5 rounded-full bg-[#d97021]" title="Alterações não salvas" />}
              </button>
            ))}
          </div>
          {aba === "negocio" && (<>
          <Cartao titulo="Negócio: orçamento → proposta → contrato" icone={<FileText className="h-4 w-4 text-muted-foreground" />}
            acoes={podeEditar && (
              <div className="flex flex-wrap justify-end gap-1.5">
                <LigarOrcamento leadId={lead.id} clienteId={lead.cliente_id} onLigado={atualizar} />
                <Button size="sm" className="gap-1 bg-[#d97021] hover:bg-[#c3631b]" onClick={novoOrcamento}>
                  <Plus className="h-4 w-4" /> Novo orçamento
                </Button>
              </div>
            )}>
            {orcamentos.length > 0 && !principal && lead.status !== "ganho" ? (
              <div className="rounded-lg border-2 border-dashed p-8 text-center">
                <Layers className="mx-auto h-8 w-8 text-muted-foreground/50" />
                <p className="mt-2 text-sm font-medium">Este lead tem {orcamentos.length} opções de orçamento</p>
                <p className="text-xs text-muted-foreground">Escolha qual delas é o orçamento do lead. É ela que segue para proposta e contrato.</p>
                <Button className="mt-3 gap-1 bg-[#d97021] hover:bg-[#c3631b]" onClick={() => setAba("orcamentos")}>
                  <Star className="h-4 w-4" /> Escolher o orçamento
                </Button>
              </div>
            ) : orcamentos.length === 0 ? (
              <div className="rounded-lg border-2 border-dashed p-8 text-center">
                <FileText className="mx-auto h-8 w-8 text-muted-foreground/50" />
                <p className="mt-2 text-sm font-medium">Nenhum orçamento ainda</p>
                <p className="text-xs text-muted-foreground">Crie o orçamento daqui: ele já fica ligado a este lead e ao cliente.</p>
                {podeEditar && (
                  <Button className="mt-3 gap-1 bg-[#d97021] hover:bg-[#c3631b]" onClick={novoOrcamento}>
                    <Plus className="h-4 w-4" /> Fazer orçamento
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {orcamentos.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                    <Layers className="h-4 w-4" />
                    <span className="flex-1">Mostrando o orçamento do lead{lead.status === "ganho" ? " e os que o cliente fechou" : ""}. Há {orcamentos.length} opções no total.</span>
                    <button className="font-semibold text-[#d97021] hover:underline" onClick={() => setAba("orcamentos")}>ver as opções</button>
                  </div>
                )}
                {orcamentos.filter(o => o.id === principal?.id || (lead.status === "ganho" && o.status === "Aprovado")).map(o => (
                  <OrcamentoFluxo key={o.id} o={o} podeEditar={podeEditar}
                    faltamAgora={o.id === principal?.id ? faltamVivo : null}
                    naPagina={o.id === principal?.id}
                    onCompletarCliente={podeEditar ? () => setModoCliente(cliente ? "editar" : "buscar") : undefined}
                    fechado={lead.status === "ganho" && o.status === "Aprovado"}
                    onFechado={lead.status === "ganho" && podeEditar ? async (sim) => {
                      const r = await definirOrcamentoFechado(lead.id, o.id, sim)
                      if (!r.ok) return toast.error(r.erro)
                      toast.success(sim ? "Orçamento marcado como fechado" : "Orçamento desmarcado")
                      atualizar()
                    } : undefined}
                    onDesligar={() => desligarOrcamento(o.id)} />
                ))}
              </div>
            )}
          </Cartao>
          {principal && <ItensNegociacao key={chaveNegociacao(principal, lead)}
            leadId={lead.id} o={principal} podeEditar={podeEditar} onSalvo={atualizar} onFaltam={setFaltamVivo}
            lead={{ status: lead.status, prazo_entrega: lead.prazo_entrega, entrega_prevista: lead.entrega_prevista ?? null }}
            enderecoCliente={[cliente?.endereco, cliente?.cidade_uf].filter(Boolean).join(" — ")}
            cidadeLead={lead.cidade} ufLead={lead.uf}
            viagemDisponivel={fretes.length ? fretes.map(f => `saída ${formatarData(f.saida_prevista)} → ${f.cidades.slice(0, 3).join(", ")}`).join(" · ") : null} />}
          </>)}
          {aba === "orcamentos" && (<>
          <Cartao titulo="Orçamentos: opções para o cliente" icone={<Layers className="h-4 w-4 text-muted-foreground" />}
            acoes={podeEditar && (
              <div className="flex flex-wrap justify-end gap-1.5">
                <LigarOrcamento leadId={lead.id} clienteId={lead.cliente_id} onLigado={atualizar} />
                {(quadro.cargo === "Vendedor" || quadro.isAdmin) && (
                  <ImportarPedidoSensio leadId={lead.id} temOrcamentoDoLead={!!principal} onImportado={atualizar} />
                )}
                <Button size="sm" className="gap-1 bg-[#d97021] hover:bg-[#c3631b]" onClick={novoOrcamento}>
                  <Plus className="h-4 w-4" /> Nova opção
                </Button>
              </div>
            )}>
            <p className="mb-3 text-xs text-muted-foreground">
              Faça quantas opções quiser (tamanhos diferentes) e escolha <b>uma</b> como o orçamento do lead:
              ela dá o valor do negócio e segue para proposta e contrato na aba Negócio.
            </p>
            {orcamentos.length === 0 ? (
              <div className="rounded-lg border-2 border-dashed p-8 text-center">
                <Layers className="mx-auto h-8 w-8 text-muted-foreground/50" />
                <p className="mt-2 text-sm font-medium">Nenhum orçamento ainda</p>
                {podeEditar && (
                  <Button className="mt-3 gap-1 bg-[#d97021] hover:bg-[#c3631b]" onClick={novoOrcamento}>
                    <Plus className="h-4 w-4" /> Fazer o primeiro orçamento
                  </Button>
                )}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {opcoesOrdenadas.map(o => {
                  const ehPrincipal = principal?.id === o.id
                  const area = o.largura && o.comprimento ? Math.round(o.largura * o.comprimento) : null
                  return (
                    <div key={o.id} className={`relative flex flex-col rounded-xl border p-3 transition-colors ${ehPrincipal ? "border-[#d97021] bg-orange-50/50 ring-1 ring-[#d97021]" : "hover:border-slate-300"}`}>
                      {ehPrincipal && (
                        <span className="absolute -top-2.5 left-3 inline-flex items-center gap-1 rounded-full bg-[#d97021] px-2 py-0.5 text-[11px] font-semibold text-white shadow">
                          <Star className="h-3.5 w-3.5 fill-white" /> Orçamento do lead
                        </span>
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-lg font-bold leading-tight">
                            {o.largura && o.comprimento ? `${String(o.largura).replace(".", ",")} × ${String(o.comprimento).replace(".", ",")} m` : "Sem medidas"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {area ? `${area.toLocaleString("pt-BR")} m²` : ""}{o.pe_direito ? ` · pé-direito ${String(o.pe_direito).replace(".", ",")} m` : ""}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COR_STATUS_ORC[o.status] || "bg-muted"}`}>{o.status}</span>
                          <SeloSensio parametros={o.parametros} />
                        </div>
                      </div>
                      <div className="mt-2 text-xl font-semibold tabular-nums text-[#d97021]">{brlCentavos.format(o.valor_total)}</div>
                      {orcamentos.length > 1 && referencia && referencia.id !== o.id && (() => {
                        const dif = o.valor_total - referencia.valor_total
                        const pct = referencia.valor_total ? Math.round((dif / referencia.valor_total) * 100) : 0
                        return (
                          <div className={`text-xs font-semibold ${dif > 0 ? "text-red-600" : dif < 0 ? "text-emerald-700" : "text-muted-foreground"}`}>
                            {dif === 0 ? "Mesmo valor" : `${dif > 0 ? "+" : "−"}${brlCentavos.format(Math.abs(dif))} (${dif > 0 ? "+" : "−"}${Math.abs(pct)}%)`}
                            <span className="font-normal text-muted-foreground"> {principal ? "que o orçamento do lead" : "que a mais barata"}</span>
                          </div>
                        )
                      })()}
                      {orcamentos.length > 1 && referencia?.id === o.id && (
                        <div className="text-xs text-muted-foreground">{principal ? "base da comparação" : "a mais barata"}</div>
                      )}
                      {/* só o que é diferente da referência, em frases curtas (escolha sem valor salvo não conta) */}
                      {referencia && referencia.id !== o.id && (() => {
                        const muda = escolhasQueMudam.filter(k => !naoInformado(o.escolhas?.[k]) && !naoInformado(referencia.escolhas?.[k]) && String(o.escolhas?.[k]).toLowerCase() !== String(referencia.escolhas?.[k]).toLowerCase())
                        if (!muda.length) return null
                        return (
                          <div className="mt-2 rounded-md bg-slate-50 px-2.5 py-2 text-xs">
                            <div className="mb-1 text-muted-foreground">Diferente de {principal ? "o orçamento do lead" : "a mais barata"}:</div>
                            <ul className="space-y-0.5 text-slate-800">
                              {muda.slice(0, 4).map(k => (
                                <li key={k}>
                                  {fraseEscolha(k, o.escolhas![k])}
                                  <span className="text-muted-foreground"> (lá: {fraseEscolha(k, referencia.escolhas![k]).replace(/^.*?: /, "").replace(/^(Com|Sem) .*/, m => m.startsWith("Com") ? "tem" : "não tem")})</span>
                                </li>
                              ))}
                              {muda.length > 4 && <li className="text-muted-foreground">e mais {muda.length - 4}: veja em Comparar as opções</li>}
                            </ul>
                          </div>
                        )
                      })()}
                      <div className="mt-1 text-xs text-muted-foreground">
                        {o.numero_pedido || `#${o.id.slice(0, 8).toUpperCase()}`} · {formatarData(o.criado_em)}
                        {area && o.valor_total ? ` · ${brlCentavos.format(o.valor_total / area)}/m²` : ""}
                        {o.proposta ? " · com proposta" : ""}
                      </div>
                      {/* proposta direto do cartão: gera se está tudo preenchido; senão leva para a negociação */}
                      {(() => {
                        // o mesmo que a negociação pede (medidas e cultura também no pedido do Sensio)
                        const doServidor = o.faltam_para_proposta || []
                        const faltam = [
                          ...(o.eh_estufa && !o.medidas ? ["Medidas da estufa"] : []),
                          ...(o.eh_estufa !== false && !(o.cultura || "").trim() && !doServidor.some(f => /cultura/i.test(f)) ? ["Cultura / uso da estufa"] : []),
                          ...doServidor,
                        ]
                        const irNegociacao = () => {
                          if (ehPrincipal) {
                            setAba("negocio")
                            setTimeout(() => document.getElementById("negociacao")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150)
                          } else router.push(`/orcamentos/${o.id}/editar?lead=${lead.id}#negociacao`)
                        }
                        // sem croqui: faz sozinho no 3D antes de abrir a proposta (igual ao botão da negociação)
                        const gerar = async () => {
                          if (!o.croqui_url && o.medidas) {
                            const aviso = toast.loading("Fazendo o croqui da estufa no 3D…")
                            try {
                              const p = (o.parametros || {}) as Record<string, unknown>
                              await gerarCroquiAutomatico(o.id, hashDaConfig(p.croqui_3d && typeof p.croqui_3d === "object" ? p.croqui_3d as Record<string, unknown> : configDoOrcamento(p as never)))
                              toast.success("Croqui feito.", { id: aviso })
                            } catch { toast.message("Não deu para fazer o croqui agora; a proposta sai sem ele.", { id: aviso }) }
                          }
                          router.push(`/orcamentos/${o.id}/proposta`)
                        }
                        return (
                          <div className="mt-3 flex flex-col gap-2 rounded-lg bg-white/70 p-2 ring-1 ring-inset ring-slate-200">
                            <div className="text-xs leading-snug">
                              {o.proposta
                                ? <span className="text-slate-700">Proposta {o.proposta.status.toLowerCase()} · {formatarData(o.proposta.criado_em)}</span>
                                : o.eh_estufa === false
                                  ? <span className="text-slate-700">Venda de materiais: proposta em PDF opcional</span>
                                  : faltam.length
                                  ? <span className="text-amber-800" title={faltam.join(", ")}>Para a proposta falta: {faltam.slice(0, 2).join(", ")}{faltam.length > 2 ? ` e mais ${faltam.length - 2}` : ""}</span>
                                  : <span className="text-emerald-700">Pronto para gerar a proposta</span>}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                            {podeEditar && (o.eh_estufa === false && !o.proposta ? (
                              <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={faltam.length ? irNegociacao : gerar}>
                                <FileSignature className="h-3.5 w-3.5" /> Gerar proposta (opcional)
                              </Button>
                            ) : faltam.length ? (
                              <Button size="sm" variant="outline" className="h-7 gap-1 border-[#d97021]/50 text-xs text-[#b45309]" onClick={irNegociacao}>
                                <FileSignature className="h-3.5 w-3.5" /> Completar e gerar proposta
                              </Button>
                            ) : (
                              <Button size="sm" className="h-7 gap-1 bg-emerald-600 text-xs hover:bg-emerald-700" onClick={gerar}>
                                <FileSignature className="h-3.5 w-3.5" /> {o.proposta ? "Gerar de novo" : "Gerar proposta"}
                              </Button>
                            ))}
                            {o.proposta && (
                              <Link href={`/propostas/${o.proposta.id}`} className="text-xs font-medium text-[#d97021] hover:underline">Ver proposta</Link>
                            )}
                            </div>
                          </div>
                        )
                      })()}
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-2">
                        {ehPrincipal ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#d97021]"><Check className="h-4 w-4" /> Escolhido</span>
                        ) : podeEditar && (
                          <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={escolhendo === o.id} onClick={() => escolherPrincipal(o.id)}>
                            <Star className="h-4 w-4" /> {escolhendo === o.id ? "Escolhendo..." : "Escolher como orçamento do lead"}
                          </Button>
                        )}
                        <Link href={`/orcamentos/${o.id}`} className="ml-auto text-xs font-medium text-[#d97021] hover:underline">Abrir</Link>
                        {podeEditar && (
                          <button title="Desligar do lead (o orçamento continua guardado)" aria-label="Desligar do lead" className="text-muted-foreground hover:text-foreground" onClick={() => desligarOrcamento(o.id)}>
                            <Unlink className="h-4 w-4" />
                          </button>
                        )}
                        {podeEditar && o.status !== "Aprovado" && (
                          <button title="Excluir este orçamento" aria-label="Excluir este orçamento" className="text-muted-foreground hover:text-red-600" onClick={() => excluirOrcamento(o)}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            {orcamentos.length > 1 && <CompararOpcoes leadId={lead.id} ids={opcoesOrdenadas.map(o => o.id)} principalId={principal?.id || null} />}
          </Cartao>
          </>)}
          {aba === "entrega" && (<>
          <Cartao titulo="Entregas na região" icone={<MapPin className="h-4 w-4 text-muted-foreground" />}>
            <EntregasNaRegiao leadId={lead.id} cidade={lead.cidade} uf={lead.uf} />
          </Cartao>

          <Cartao titulo="Entrega e frete" icone={<Truck className="h-4 w-4 text-muted-foreground" />}
            acoes={lead.status === "ganho" && (
              <Link href={`/entregas?lead=${lead.id}`} className={buttonVariants({ size: "sm", className: "gap-1 bg-emerald-600 hover:bg-emerald-700" })}>
                <Truck className="h-4 w-4" /> Programar entrega
              </Link>
            )}>
            <div className="space-y-5">
              {entregas.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[13px] font-semibold text-slate-700">Entregas deste cliente</div>
                  {entregas.map(en => <LinhaEntrega key={en.id} en={en} />)}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                <Truck className="h-4 w-4" />
                <span className="flex-1">O cálculo do frete agora fica em <b className="text-foreground">Negócio → Itens da negociação</b>, junto com o frete combinado.</span>
                <button className="text-xs font-semibold text-[#d97021] hover:underline" onClick={() => setAba("negocio")}>ir para lá</button>
              </div>
            </div>
          </Cartao>
          </>)}
          {aba === "qualificacao" && (<>
          <Cartao titulo="Qualificação do lead" icone={<ClipboardList className="h-4 w-4 text-muted-foreground" />}
            acoes={podeEditar && camposMudaram && (
              <Button size="sm" className="gap-1 bg-[#d97021] hover:bg-[#c3631b]" disabled={salvando === "campos"} onClick={() => salvar("campos")}>
                <Save className="h-4 w-4" /> {salvando === "campos" ? "Salvando..." : "Salvar qualificação"}
              </Button>
            )}>
            <CamposQualificacao campos={quadro.campos} funilId={lead.funil_id} valores={campos} onChange={setCampos}
              config={quadro.config} desabilitado={!podeEditar} />
          </Cartao>
          </>)}
          {aba === "rastreamento" && (
            <LeadRastreamento lead={lead} atividades={atividades} historico={ficha.historico || []} etapasNomes={ficha.etapasNomes || []} nomeUsuario={nomeUsuario} />
          )}
          {aba === "dados" && (<>
          <Cartao titulo="Dados do lead" icone={<UserRound className="h-4 w-4 text-muted-foreground" />}
            acoes={podeEditar && dadosMudaram && (
              <Button size="sm" className="gap-1 bg-[#d97021] hover:bg-[#c3631b]" disabled={salvando === "dados"} onClick={() => salvar("dados")}>
                <Save className="h-4 w-4" /> {salvando === "dados" ? "Salvando..." : "Salvar dados"}
              </Button>
            )}>
            <fieldset disabled={!podeEditar}>
              <LeadCampos valores={valores} onChange={setValores} origens={quadro.origens} usuarios={quadro.usuarios} podeTrocarVendedor={quadro.isAdmin}
                prazoTravado={lead.status === "ganho"} />
            </fieldset>
            <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Criado em {dataHora.format(new Date(lead.criado_em))}</span>
              {quadro.isAdmin && (
                <Button variant="ghost" size="sm" className="text-red-600 gap-1" onClick={async () => {
                  if (!confirm("Excluir este lead e todo o histórico dele? Os orçamentos e o cliente continuam existindo.")) return
                  const r = await excluirLead(lead.id)
                  if (!r.ok) return toast.error(r.erro)
                  toast.success("Lead excluído")
                  router.push(`/crm?funil=${lead.funil_id}`)
                }}>
                  <Trash2 className="h-4 w-4" /> Excluir lead
                </Button>
              )}
            </div>
          </Cartao>
          </>)}
        </div>

        {/* ------------------------------------------------ Coluna lateral */}
        <div className="space-y-5">
          {lead.status === "ganho" && (
            <PrazoContrato leadId={lead.id} prazo={lead.prazo_entrega} situacao={prazoInfo} isAdmin={quadro.isAdmin}
              historico={historicoPrazos} onMudou={atualizar} />
          )}
          <Cartao titulo="Cliente" icone={<UserRound className="h-4 w-4 text-muted-foreground" />}>
            <ClienteDoLead lead={lead} cliente={cliente} podeEditar={podeEditar} modo={modoCliente} setModo={setModoCliente}
              onMudou={atualizar}
              depoisDeLigar={(clienteId) => { if (irParaOrcamento) { setIrParaOrcamento(false); abrirOrcamentoNovo(clienteId) } }} />
          </Cartao>

          <Tarefas leadId={lead.id} tarefas={tarefas} nomeUsuario={nomeUsuario} onMudou={atualizar} />

          <Historico leadId={lead.id} atividades={atividades} nomeUsuario={nomeUsuario} userId={quadro.userId} isAdmin={quadro.isAdmin} onMudou={atualizar} />
        </div>
      </div>

      {/* Antes do orçamento: escolher ou cadastrar o cliente */}
      <Dialog open={precisaCliente} onOpenChange={o => { if (!o) { setPrecisaCliente(false); setIrParaOrcamento(false) } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Quem é o cliente deste orçamento?</DialogTitle>
            <DialogDescription>O orçamento precisa de um cliente. Escolha um já cadastrado ou cadastre agora — depois o orçamento abre direto.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {([
              ["buscar", "Selecionar cliente cadastrado", "Já existe no sistema"],
              ["simples", "Cadastro simples", "Nome, telefone e cidade — completa depois"],
              ["completo", "Cadastro completo", "CPF/CNPJ, endereço e contato"],
            ] as const).map(([m, t, d]) => (
              <button key={m} className="rounded-lg border p-3 text-left hover:border-[#d97021] hover:bg-orange-50 transition-colors"
                onClick={() => { setPrecisaCliente(false); setModoCliente(m) }}>
                <div className="font-medium text-sm">{t}</div>
                <div className="text-xs text-muted-foreground">{d}</div>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Celular: atalhos de contato sempre à mão */}
      {(lead.telefone || whats) && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t bg-background/95 p-3 backdrop-blur md:hidden">
          {lead.telefone && (
            <a href={`tel:${lead.telefone}`} className={buttonVariants({ variant: "outline", className: "flex-1 gap-1.5" })}>
              <Phone className="h-4 w-4" /> Ligar
            </a>
          )}
          {whats && (
            <a href={whats} target="_blank" rel="noreferrer" className={buttonVariants({ className: "flex-1 gap-1.5 bg-emerald-600 hover:bg-emerald-700" })}>
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          )}
        </div>
      )}

      <GanhoDialog alvo={ganho} onFechar={() => setGanho(null)} onFeito={() => { setGanho(null); atualizar() }} />
      <PerdidoDialog alvo={perdido} motivos={quadro.motivos} config={quadro.config} onFechar={() => setPerdido(null)} onFeito={() => { setPerdido(null); atualizar() }} />
      <EnviarFunilDialog
        alvo={enviar ? { leadId: lead.id, titulo: lead.titulo, funilAtualId: lead.funil_id, vendedorId: lead.vendedor_id } : null}
        funis={quadro.funis}
        usuarios={quadro.usuarios}
        onFechar={() => setEnviar(false)}
        onFeito={(funilId) => { setEnviar(false); router.push(`/crm?funil=${funilId}`) }}
      />
    </fieldset>
  )
}

// ======================================================================

/** Um orçamento do lead com os passos até o contrato */
const FRETES = [
  "Entregamos — frete incluso no preço",
  "Entregamos — frete cobrado à parte",
  "Cliente retira na fábrica",
  "Transportadora do cliente",
  "A combinar",
]

const BASES_PRAZO = [
  { v: "pagamento", r: "do pagamento da entrada", texto: "a contar do efetivo pagamento da primeira parcela do valor ajustado" },
  { v: "assinatura", r: "da assinatura do contrato", texto: "a contar da assinatura do contrato" },
  { v: "projeto", r: "da aprovação do projeto", texto: "a contar da aprovação do projeto" },
] as const

/** Soma dias à data (úteis: pula sábado e domingo; feriados não entram na conta) */
function somarPrazo(inicio: string, dias: number, uteis: boolean) {
  const d = new Date(inicio + "T12:00:00")
  if (!uteis) d.setDate(d.getDate() + dias)
  else {
    let falta = dias
    while (falta > 0) {
      d.setDate(d.getDate() + 1)
      const s = d.getDay()
      if (s !== 0 && s !== 6) falta--
    }
  }
  return d.toISOString().slice(0, 10)
}

/** Lê "30 dias úteis a contar da assinatura do contrato" de volta para os campos */
function lerPrazo(t: string | null | undefined) {
  const s = (t || "").toLowerCase()
  const n = s.match(/(\d+)/)?.[1]
  const base = BASES_PRAZO.find(b => s.includes(b.v === "pagamento" ? "pagamento" : b.v === "assinatura" ? "assinatura" : "projeto"))?.v
  return { dias: n || "30", uteis: !/corrid/.test(s), base: (base || "pagamento") as (typeof BASES_PRAZO)[number]["v"] }
}

/** Recria a negociação quando o que está salvo muda (senão os campos ficam com o valor antigo) */
export function chaveNegociacao(o: CrmOrcamentoResumo, lead: { prazo_entrega: string | null; entrega_prevista?: string | null }) {
  return [o.id, o.forma_pagamento, o.tipo_frete, o.frete, o.desconto, o.desconto_frete, o.outras_despesas, JSON.stringify(o.condicoes_pagamento ?? null),
    o.endereco_entrega, o.prazo_texto, lead.prazo_entrega, lead.entrega_prevista, o.descricao_proposta, o.numero_pedido, o.data_validade, o.cultura,
    JSON.stringify(o.medidas ?? null)].join("|")
}

/**
 * Itens da negociação: medidas, valores, pagamento, frete, entrega e dados da proposta
 * (gravam no orçamento do lead e vão para a proposta). Aparece no lead e na tela do orçamento.
 */
export function ItensNegociacao({ leadId, o, podeEditar, onSalvo, onFaltam, lead, enderecoCliente, cidadeLead, ufLead, viagemDisponivel, ondeCliente = "no cartão Cliente, ao lado" }: {
  leadId: string; o: CrmOrcamentoResumo; podeEditar: boolean; onSalvo: () => void
  /** avisa o quadro de cima o que falta, enquanto digita */
  onFaltam?: (faltam: string[]) => void
  lead: { status: string; prazo_entrega: string | null; entrega_prevista: string | null }
  enderecoCliente: string
  cidadeLead: string | null; ufLead: string | null; viagemDisponivel: string | null
  /** onde o vendedor completa o cadastro do cliente (muda entre o lead e a tela do orçamento) */
  ondeCliente?: string
}) {
  const [calculadora, setCalculadora] = useState(false)
  const [destinoFrete, setDestinoFrete] = useState<DestinoFrete | null>(null)
  const inicial = lerPrazo(o.prazo_texto)
  const [endereco, setEndereco] = useState(o.endereco_entrega || "")
  const [dias, setDias] = useState(inicial.dias)
  const [uteis, setUteis] = useState(inicial.uteis)
  const [basePrazo, setBasePrazo] = useState(inicial.base)
  const [inicioPrazo, setInicioPrazo] = useState(hojeISO())
  const [prazoFinal, setPrazoFinal] = useState(lead.prazo_entrega || "")
  const [prevista, setPrevista] = useState(lead.entrega_prevista || "")
  const fechado = lead.status === "ganho"
  const nDias = Math.max(1, Math.round(Number(dias) || 0))
  const prazoTexto = `${nDias} dias ${uteis ? "úteis" : "corridos"} ${BASES_PRAZO.find(b => b.v === basePrazo)!.texto}`
  const calcularFinal = (n = nDias, u = uteis, ini = inicioPrazo) => { if (!fechado) setPrazoFinal(somarPrazo(ini, n, u)) }
  const previstaDepois = !!prevista && !!prazoFinal && prevista > prazoFinal

  // dados da proposta (os mesmos dos detalhes comerciais do orçamento)
  const router = useRouter()
  const diasAte = (iso: string | null | undefined) => iso ? String(Math.max(0, Math.round((new Date(iso + "T12:00:00").getTime() - new Date(hojeISO() + "T12:00:00").getTime()) / 86400000))) : ""
  // descrição: o que o vendedor escreveu; vazio = a automática (muda junto com a cultura)
  const [descricao, setDescricao] = useState(o.descricao_proposta || "")
  const [numeroPedido, setNumeroPedido] = useState(o.numero_pedido || "")
  const [validadeDias, setValidadeDias] = useState(diasAte(o.data_validade))
  const [cultura, setCultura] = useState(o.cultura || "")
  const [gerando, setGerando] = useState(false)
  // sem mexer nos dias, mantém a data que já estava no orçamento
  const dataValidade = validadeDias === diasAte(o.data_validade) ? (o.data_validade || "") : validadeDias.trim() ? (() => { const d = new Date(hojeISO() + "T12:00:00"); d.setDate(d.getDate() + Math.max(0, Math.round(Number(validadeDias) || 0))); return d.toISOString().slice(0, 10) })() : ""
  const condicoesOriginais = lerCondicoes(o.condicoes_pagamento)
  const [partesPagamento, setPartesPagamento] = useState<PartePagamento[]>(condicoesOriginais)
  const [tipoFrete, setTipoFrete] = useState(o.tipo_frete || "")
  const [frete, setFrete] = useState(o.frete ? String(o.frete).replace(".", ",") : "")
  const [desconto, setDesconto] = useState(o.desconto ? String(o.desconto).replace(".", ",") : "")
  const [outras, setOutras] = useState(o.outras_despesas ? String(o.outras_despesas).replace(".", ",") : "")
  const [descFrete, setDescFrete] = useState(o.desconto_frete ? String(o.desconto_frete).replace(".", ",") : "")
  const [modoDescFrete, setModoDescFrete] = useState<"valor" | "pct">("valor")
  const [descFretePct, setDescFretePct] = useState("")
  const [salvando, setSalvando] = useState(false)
  // cliente retira na fábrica: sem endereço e sem data de entrega
  const retira = ehRetirada(tipoFrete)
  // venda só de materiais (sem arco nem poste): a proposta em PDF é opcional
  const soMateriais = o.eh_estufa === false

  // medidas da estufa: orçamento rápido traz do formulário; pedido do Sensio / materiais acerta aqui
  const medInicial = o.medidas || o.medidas_sugeridas || null
  const txtNum = (n?: number | null) => (n ? String(n).replace(".", ",") : "")
  const [med, setMed] = useState({
    n_modulos: txtNum(medInicial?.n_modulos), largura_modulo: txtNum(medInicial?.largura_modulo),
    comprimento: txtNum(medInicial?.comprimento_estufa), vao: String(medInicial?.vao || 3), pe_direito: txtNum(medInicial?.pe_direito),
  })
  const nb = (t: string) => Number(String(t).replace(",", ".")) || 0
  const editaMedidas = !!o.medidas_editaveis
  const precisaMedidas = !!o.eh_estufa
  const medDigitada: MedidasEstufa | null = nb(med.n_modulos) >= 1 && nb(med.largura_modulo) > 0 && nb(med.comprimento) > 0
    ? completarMedidas({ n_modulos: nb(med.n_modulos), largura_modulo: nb(med.largura_modulo), comprimento_estufa: nb(med.comprimento), vao: nb(med.vao) || 3, pe_direito: nb(med.pe_direito) || null, tipo_arco: medInicial?.tipo_arco })
    : null
  const medidasUsadas = editaMedidas ? medDigitada : (o.medidas || null)
  const medidasMudaram = editaMedidas && !!medDigitada
    && (!!o.medidas_a_conferir || !o.medidas || JSON.stringify(parametrosDasMedidas(medDigitada)) !== JSON.stringify(parametrosDasMedidas(o.medidas)))
  const estimadas = editaMedidas && (!!o.medidas_a_conferir || (!o.medidas && !!o.medidas_sugeridas))

  // croqui: feito numa janela por cima da negociação (não sai da página) ou sozinho ao gerar a proposta
  const [croquiUrl, setCroquiUrl] = useState(o.croqui_url || "")
  const [croquiAberto, setCroquiAberto] = useState(false)
  const jsonMedidas = JSON.stringify(medidasUsadas)
  const hashCroqui = useMemo(() => {
    const p = { ...(o.parametros || {}), ...(medidasUsadas ? parametrosDasMedidas(medidasUsadas) : {}) } as Record<string, unknown>
    const salvo = p.croqui_3d && typeof p.croqui_3d === "object" && !medidasMudaram ? p.croqui_3d as Record<string, unknown> : null
    return hashDaConfig(salvo || configDoOrcamento(p as never))
  }, [jsonMedidas, medidasMudaram]) // eslint-disable-line react-hooks/exhaustive-deps

  const valorFrete = Number(frete.replace(/\./g, "").replace(",", ".")) || 0
  const valorDesconto = Number(desconto.replace(/\./g, "").replace(",", ".")) || 0
  // desconto em % sobre os itens (grava sempre em R$)
  const [modoDesconto, setModoDesconto] = useState<"valor" | "pct">("valor")
  const [descontoPct, setDescontoPct] = useState("")
  const mudarDescontoPct = (t: string) => {
    setDescontoPct(t)
    const p = Number(t.replace(",", ".")) || 0
    setDesconto(p > 0 ? (Math.round(o.valor_total * p) / 100).toFixed(2).replace(".", ",") : "")
  }
  const trocarModoDesconto = (m: "valor" | "pct") => {
    if (m === "pct") setDescontoPct(valorDesconto && o.valor_total ? String(Math.round((valorDesconto / o.valor_total) * 10000) / 100).replace(".", ",") : "")
    setModoDesconto(m)
  }
  const valorOutras = Number(outras.replace(/\./g, "").replace(",", ".")) || 0
  // mesma conta do fechamento do orçamento e da proposta
  const valorDescFrete = Math.min(valorFrete, Number(descFrete.replace(/\./g, "").replace(",", ".")) || 0)
  const mudarDescFretePct = (t: string) => {
    setDescFretePct(t)
    const p = Number(t.replace(",", ".")) || 0
    setDescFrete(p > 0 ? (Math.round(valorFrete * p) / 100).toFixed(2).replace(".", ",") : "")
  }
  const trocarModoDescFrete = (m: "valor" | "pct") => {
    if (m === "pct") setDescFretePct(valorDescFrete && valorFrete ? String(Math.round((valorDescFrete / valorFrete) * 10000) / 100).replace(".", ",") : "")
    setModoDescFrete(m)
  }
  const total = totalLiquidoOrcamento({ valor_total: o.valor_total, desconto: valorDesconto, frete: valorFrete, desconto_frete: valorDescFrete, outras_despesas: valorOutras })
  // texto da forma de pagamento: montado das formas escolhidas (ou o texto antigo, se ainda não tem formas)
  const forma = partesPagamento.length ? resumoCondicoes(partesPagamento, total) : (o.forma_pagamento || "")
  const descricaoAuto = descricaoSugerida(medidasUsadas ? { ...(o.parametros || {}), ...parametrosDasMedidas(medidasUsadas) } : o.parametros, cultura)
  const partesMudaram = JSON.stringify(partesPagamento) !== JSON.stringify(condicoesOriginais)
  const mudou = partesMudaram || forma !== (o.forma_pagamento || "") || tipoFrete !== (o.tipo_frete || "") || valorFrete !== (o.frete || 0)
    || valorDesconto !== (o.desconto || 0) || valorOutras !== (o.outras_despesas || 0) || valorDescFrete !== (o.desconto_frete || 0)
    || endereco !== (o.endereco_entrega || "") || prazoTexto !== (o.prazo_texto || "")
    || prazoFinal !== (lead.prazo_entrega || "") || prevista !== (lead.entrega_prevista || "")
    || descricao !== (o.descricao_proposta || "") || numeroPedido !== (o.numero_pedido || "") || cultura !== (o.cultura || "")
    || dataValidade !== (o.data_validade || "") || medidasMudaram

  // o que falta para gerar a proposta (calcula na tela com o que já foi digitado)
  const faltaCliente = (o.faltam_para_proposta || []).filter(f => /cliente/i.test(f))
  const faltaAqui = [
    precisaMedidas && !medidasUsadas && "Medidas da estufa",
    !soMateriais && !cultura.trim() && "Cultura / uso da estufa",
    !retira && !endereco.trim() && "Endereço de entrega",
    !forma.trim() && "Forma de pagamento",
    !retira && !prazoTexto.trim() && "Prazo de entrega",
  ].filter(Boolean) as string[]
  const faltam = [...faltaAqui, ...faltaCliente]
  const chaveFaltam = faltam.join("|")
  useEffect(() => { onFaltam?.(chaveFaltam ? chaveFaltam.split("|") : []) }, [chaveFaltam]) // eslint-disable-line react-hooks/exhaustive-deps

  // blocos recolhidos: abre só o que ainda falta preencher
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set([
    precisaMedidas && (!medidasUsadas || estimadas) && "estufa",
    !forma.trim() && "pagamento", !retira && !endereco.trim() && "entrega", !soMateriais && !cultura.trim() && "proposta",
  ].filter(Boolean) as string[]))

  // rascunho: o que foi digitado e não salvo fica guardado neste navegador.
  // Sair da página (croqui, outro lead, recarregar) não perde nada; ao salvar, o rascunho some.
  const chaveRascunho = `af-negociacao-${o.id}`
  const assinatura = [o.forma_pagamento, o.tipo_frete, o.frete, o.desconto, o.desconto_frete, o.outras_despesas, JSON.stringify(o.condicoes_pagamento ?? null),
    o.endereco_entrega, o.prazo_texto, lead.prazo_entrega, lead.entrega_prevista, o.descricao_proposta, o.numero_pedido, o.data_validade, o.cultura,
    JSON.stringify(o.medidas ?? null)].join("|")
  const camposRascunho = { endereco, dias, uteis, basePrazo, inicioPrazo, prazoFinal, prevista, descricao, numeroPedido, validadeDias, cultura, partesPagamento, tipoFrete, frete, desconto, outras, descFrete, med }
  const jsonRascunho = JSON.stringify(camposRascunho)
  // como a tela abriu (antes de qualquer digitação): só guarda rascunho se o vendedor mexeu em algo
  const [jsonAbertura] = useState(jsonRascunho)
  const [rascunhoLido, setRascunhoLido] = useState(false)
  const [recuperado, setRecuperado] = useState(false)
  useEffect(() => {
    try {
      const r = JSON.parse(localStorage.getItem(chaveRascunho) || "null")
      // só volta o rascunho se o orçamento não mudou depois dele (senão vale o que está salvo)
      if (r && r.assinatura === assinatura && r.campos && podeEditar) {
        const c = r.campos
        if ("endereco" in c) setEndereco(c.endereco); if ("dias" in c) setDias(c.dias); if ("uteis" in c) setUteis(c.uteis)
        if ("basePrazo" in c) setBasePrazo(c.basePrazo); if ("inicioPrazo" in c) setInicioPrazo(c.inicioPrazo)
        if ("prazoFinal" in c) setPrazoFinal(c.prazoFinal); if ("prevista" in c) setPrevista(c.prevista)
        if ("descricao" in c) setDescricao(c.descricao); if ("numeroPedido" in c) setNumeroPedido(c.numeroPedido)
        if ("validadeDias" in c) setValidadeDias(c.validadeDias); if ("cultura" in c) setCultura(c.cultura)
        if (Array.isArray(c.partesPagamento)) setPartesPagamento(c.partesPagamento)
        if ("tipoFrete" in c) setTipoFrete(c.tipoFrete); if ("frete" in c) setFrete(c.frete); if ("desconto" in c) setDesconto(c.desconto)
        if ("outras" in c) setOutras(c.outras); if ("descFrete" in c) setDescFrete(c.descFrete)
        if (c.med && typeof c.med === "object") setMed(m => ({ ...m, ...c.med }))
        setRecuperado(true)
      } else if (r) localStorage.removeItem(chaveRascunho)
    } catch { /* navegador sem armazenamento: segue sem rascunho */ }
    setRascunhoLido(true)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!rascunhoLido || !podeEditar) return
    try {
      if (mudou && jsonRascunho !== jsonAbertura) localStorage.setItem(chaveRascunho, JSON.stringify({ assinatura, campos: camposRascunho, em: Date.now() }))
      else localStorage.removeItem(chaveRascunho)
    } catch { /* sem armazenamento */ }
  }, [jsonRascunho, mudou, rascunhoLido]) // eslint-disable-line react-hooks/exhaustive-deps
  const descartarRascunho = () => {
    try { localStorage.removeItem(chaveRascunho) } catch { /* sem armazenamento */ }
    window.location.reload()
  }
  const alternar = (id: string) => setAbertos(a => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const curto = (t: string, n = 60) => t.length > n ? t.slice(0, n - 1) + "…" : t

  const salvar = async (): Promise<boolean> => {
    if (previstaDepois && !confirm("A data prevista ficou depois da data final do contrato. Salvar mesmo assim?")) return false
    setSalvando(true)
    const r = await salvarNegociacao(leadId, o.id, {
      forma_pagamento: forma, tipo_frete: tipoFrete, frete: valorFrete, desconto: valorDesconto, outras_despesas: valorOutras, desconto_frete: valorDescFrete,
      ...(partesMudaram ? { condicoes_pagamento: partesPagamento.length ? partesPagamento : null } : {}),
      endereco_entrega: endereco, prazo_texto: prazoTexto,
      // retirada: não mexe na data final do contrato
      prazo_final: fechado || retira ? undefined : (prazoFinal || null), entrega_prevista: prevista || null,
      descricao_proposta: descricao, numero_pedido: numeroPedido, data_validade: dataValidade || null, cultura,
      frete_destino: destinoFrete,
      ...(medidasMudaram && medDigitada ? { medidas: medDigitada } : {}),
    })
    setSalvando(false)
    if (!r.ok) { toast.error(r.erro); return false }
    try { localStorage.removeItem(chaveRascunho) } catch { /* sem armazenamento */ }
    setRecuperado(false)
    toast.success("Negociação salva")
    onSalvo()
    return true
  }
  // gera a proposta direto daqui: salva o que mudou e abre a geração
  const gerarProposta = async () => {
    if (faltam.length) return toast.error(`Para gerar a proposta falta: ${faltam.join(", ")}.`)
    setGerando(true)
    if (mudou && !(await salvar())) { setGerando(false); return }
    // sem croqui: faz sozinho no 3D (câmera padrão). Se não der, a proposta sai sem croqui.
    if (!croquiUrl && precisaMedidas && medidasUsadas) {
      const aviso = toast.loading("Fazendo o croqui da estufa no 3D…")
      try {
        setCroquiUrl(await gerarCroquiAutomatico(o.id, hashCroqui))
        toast.success("Croqui feito. Para trocar a vista, use “Trocar croqui” na negociação.", { id: aviso })
      } catch {
        toast.message("Não deu para fazer o croqui agora; a proposta sai sem ele.", { id: aviso })
      }
    }
    router.push(`/orcamentos/${o.id}/proposta`)
  }
  const chip = (ativo: boolean) => `rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${ativo ? "border-[#d97021] bg-orange-50 text-[#b45309]" : "bg-background text-muted-foreground hover:text-foreground"}`

  return (
    <div id="negociacao" className="scroll-mt-20">
    <Cartao titulo="Itens da negociação" icone={<ClipboardList className="h-4 w-4 text-muted-foreground" />}
      acoes={podeEditar && (
        <Button size="sm" className="gap-1 bg-[#d97021] hover:bg-[#c3631b]" disabled={salvando || !mudou} onClick={() => salvar()}>
          <Save className="h-4 w-4" /> {salvando ? "Salvando..." : "Salvar negociação"}
        </Button>
      )}>
      <p className="mb-3 text-xs text-muted-foreground">
        Orçamento {o.numero_pedido || `#${o.id.slice(0, 8).toUpperCase()}`}{" "}<SeloSensio parametros={o.parametros} className="align-middle" />. O que for combinado aqui vai para a proposta.
        {podeEditar && <> O que você digita fica guardado neste aparelho até salvar.</>}
      </p>
      {recuperado && (
        <p className="mb-3 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950">
          Voltamos com o que foi preenchido e ainda não foi salvo.{" "}
          <button type="button" className="font-medium text-sky-800 underline" onClick={descartarRascunho}>Descartar e usar o que está salvo</button>
        </p>
      )}

      <div className="divide-y overflow-hidden rounded-xl border">
        {/* ---- a estufa: medidas (vão para a proposta, a descrição, o croqui e a área do lead) */}
        {(precisaMedidas || editaMedidas) && (
        <BlocoNegociacao titulo="Estufa" aberto={abertos.has("estufa")} onAlternar={() => alternar("estufa")}
          falta={precisaMedidas && (!medidasUsadas || estimadas)} ok={!!medidasUsadas && !estimadas}
          resumo={medidasUsadas ? `${resumoMedidas(medidasUsadas)}${estimadas ? " · estimado, confira" : ""}` : precisaMedidas ? "Faltam as medidas da estufa" : "Venda de materiais (sem estufa)"}>
          {!editaMedidas ? (
            <p className="text-sm text-slate-700">
              {medidasUsadas ? <><b>{resumoMedidas(medidasUsadas)}</b> · {detalheMedidas(medidasUsadas)}. </> : null}
              As medidas vêm do orçamento rápido. Para mudar, <Link href={`/orcamentos/${o.id}`} className="font-medium text-[#d97021] hover:underline">abra o orçamento</Link>.
            </p>
          ) : (
            <>
              {estimadas && (
                <p className="text-sm text-amber-900">
                  O pedido do Sensio não traz as medidas. Estimamos pelos arcos, postes e calhas do pedido: confira com o que foi combinado com o cliente e salve.
                </p>
              )}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                {([
                  ["n_modulos", "Módulos", "2"], ["largura_modulo", "Largura do módulo (m)", "8"], ["comprimento", "Comprimento (m)", "50"],
                ] as const).map(([k, rot, ph]) => (
                  <label key={k} className="space-y-1.5">
                    <span className="text-xs text-muted-foreground">{rot}</span>
                    <input className={inputClasse} inputMode="decimal" value={med[k]} disabled={!podeEditar} placeholder={ph}
                      onChange={e => setMed(m => ({ ...m, [k]: e.target.value.replace(/[^\d,.]/g, "") }))} />
                  </label>
                ))}
                <div className="space-y-1.5">
                  <span className="text-xs text-muted-foreground">Vão</span>
                  <div className="flex gap-1.5" role="radiogroup" aria-label="Vão">
                    {["3", "4"].map(v => (
                      <button key={v} type="button" role="radio" aria-checked={nb(med.vao) === Number(v)} disabled={!podeEditar}
                        onClick={() => setMed(m => ({ ...m, vao: v }))} className={`${chip(nb(med.vao) === Number(v))} h-9 whitespace-nowrap px-3.5`}>{v} m</button>
                    ))}
                  </div>
                </div>
                <label className="space-y-1.5">
                  <span className="text-xs text-muted-foreground">Pé-direito (m)</span>
                  <input className={inputClasse} inputMode="decimal" value={med.pe_direito} disabled={!podeEditar} placeholder="3"
                    onChange={e => setMed(m => ({ ...m, pe_direito: e.target.value.replace(/[^\d,.]/g, "") }))} />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">
                {medDigitada ? <>Fica <b className="text-foreground">{resumoMedidas(medDigitada)}</b> · {detalheMedidas(medDigitada)}.</> : "Preencha módulos, largura e comprimento."}
                {!precisaMedidas && " Se for só venda de materiais, deixe em branco."}
              </p>
            </>
          )}
        </BlocoNegociacao>
        )}
        {/* ---- valores do pedido: desconto no produto e outras despesas */}
        <BlocoNegociacao titulo="Valores" aberto={abertos.has("valores")} onAlternar={() => alternar("valores")} ok
          resumo={`Total ${brlCentavos.format(total)}${valorDesconto > 0 ? ` · desconto ${brlCentavos.format(valorDesconto)}` : ""}`}>
          <div className="grid gap-x-6 gap-y-3 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Itens do orçamento</span>
                <b className="tabular-nums">{brlCentavos.format(o.valor_total)}</b>
              </div>
              <div className="grid gap-1">
                <span className="text-xs font-medium text-red-700">Desconto nos produtos</span>
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-md border border-slate-300 bg-background p-0.5" role="radiogroup" aria-label="Desconto em">
                    {(["valor", "pct"] as const).map(m => (
                      <button key={m} type="button" role="radio" aria-checked={modoDesconto === m} disabled={!podeEditar}
                        onClick={() => trocarModoDesconto(m)}
                        className={`h-8 rounded px-2.5 text-sm font-bold ${modoDesconto === m ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                        {m === "pct" ? "%" : "R$"}
                      </button>
                    ))}
                  </div>
                  <input className={`${inputClasse} h-9 w-32 text-right`} inputMode="decimal" disabled={!podeEditar}
                    value={modoDesconto === "pct" ? descontoPct : desconto}
                    onChange={e => modoDesconto === "pct" ? mudarDescontoPct(e.target.value) : setDesconto(e.target.value)}
                    placeholder="0" aria-label={modoDesconto === "pct" ? "Desconto em porcentagem" : "Desconto em reais"} />
                  <span className="text-xs text-slate-700 tabular-nums">
                    {valorDesconto > 0 ? (modoDesconto === "pct" ? `= ${brlCentavos.format(valorDesconto)}` : `= ${(o.valor_total ? (valorDesconto / o.valor_total) * 100 : 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`) : ""}
                  </span>
                </div>
              </div>
              <div className="grid gap-1">
                <span className="text-xs text-muted-foreground">Outras despesas (R$)</span>
                <input className={`${inputClasse} h-9 w-32 text-right`} inputMode="decimal" disabled={!podeEditar} value={outras} onChange={e => setOutras(e.target.value)} placeholder="0,00" aria-label="Outras despesas em reais" />
              </div>
            </div>
            <div className="flex flex-col justify-end gap-1 rounded-lg bg-background p-3 text-sm ring-1 ring-border">
              <div className="flex justify-between"><span className="text-muted-foreground">Itens</span><span className="tabular-nums">{brlCentavos.format(o.valor_total)}</span></div>
              {valorDesconto > 0 && <div className="flex justify-between text-red-700"><span>Desconto nos produtos</span><span className="tabular-nums">− {brlCentavos.format(valorDesconto)}</span></div>}
              <div className="flex justify-between"><span className="text-muted-foreground">Frete</span><span className="tabular-nums">{valorFrete ? brlCentavos.format(valorFrete) : "—"}</span></div>
              {valorDescFrete > 0 && <div className="flex justify-between text-red-700"><span>Desconto no frete</span><span className="tabular-nums">− {brlCentavos.format(valorDescFrete)}</span></div>}
              {valorOutras > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Outras despesas</span><span className="tabular-nums">{brlCentavos.format(valorOutras)}</span></div>}
              <div className="mt-1 flex justify-between border-t pt-1.5 font-bold"><span>Total para o cliente</span><span className="tabular-nums text-[#d97021]">{brlCentavos.format(total)}</span></div>
            </div>
          </div>
        </BlocoNegociacao>

        {/* ---- forma de pagamento */}
        <BlocoNegociacao titulo="Pagamento" aberto={abertos.has("pagamento")} onAlternar={() => alternar("pagamento")}
          falta={!forma.trim()} ok={!!forma.trim()} resumo={forma.trim() ? curto(forma) : "Falta definir"}>
          <p className="text-xs text-muted-foreground">Pode combinar mais de uma, ex.: metade no PIX e o restante em 6x no cartão de crédito.</p>
          <CondicoesPagamentoEditor partes={partesPagamento} onChange={setPartesPagamento} total={total}
            disabled={!podeEditar} textoAntigo={o.forma_pagamento} />
        </BlocoNegociacao>

        {/* ---- frete */}
        <BlocoNegociacao titulo="Frete" aberto={abertos.has("frete")} onAlternar={() => alternar("frete")} ok={!!tipoFrete.trim()}
          resumo={tipoFrete.trim() ? curto(`${tipoFrete}${valorFrete ? ` · ${brlCentavos.format(Math.max(0, valorFrete - valorDescFrete))}` : ""}`) : "Não combinado"}>
          <div className="flex flex-wrap gap-1.5">
            {FRETES.map(f => <button key={f} type="button" className={chip(tipoFrete === f)} onClick={() => setTipoFrete(f)}>{f}</button>)}
          </div>
          <input className={inputClasse} value={tipoFrete} onChange={e => setTipoFrete(e.target.value)} placeholder="Ou escreva como ficou combinado" />
          <div className="flex items-center gap-2">
            <span className="w-32 text-xs text-muted-foreground">Valor do frete (R$)</span>
            <input className={`${inputClasse} h-9 w-36`} inputMode="decimal" value={frete} onChange={e => setFrete(e.target.value)} placeholder="0,00" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-32 text-xs font-medium text-red-700">Desconto no frete</span>
            <div className="inline-flex rounded-md border border-slate-300 bg-background p-0.5" role="radiogroup" aria-label="Desconto no frete em">
              {(["valor", "pct"] as const).map(m => (
                <button key={m} type="button" role="radio" aria-checked={modoDescFrete === m} disabled={!podeEditar || !valorFrete}
                  onClick={() => trocarModoDescFrete(m)}
                  className={`h-8 rounded px-2.5 text-sm font-bold ${modoDescFrete === m ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                  {m === "pct" ? "%" : "R$"}
                </button>
              ))}
            </div>
            <input className={`${inputClasse} h-9 w-28 text-right`} inputMode="decimal" disabled={!podeEditar || !valorFrete}
              value={modoDescFrete === "pct" ? descFretePct : descFrete}
              onChange={e => modoDescFrete === "pct" ? mudarDescFretePct(e.target.value) : setDescFrete(e.target.value)}
              placeholder={valorFrete ? "0" : "sem frete"} aria-label={modoDescFrete === "pct" ? "Desconto no frete em porcentagem" : "Desconto no frete em reais"} />
            {valorDescFrete > 0 && (
              <span className="text-xs tabular-nums text-slate-700">
                frete fica {brlCentavos.format(Math.max(0, valorFrete - valorDescFrete))}
              </span>
            )}
          </div>
          {podeEditar && (
            <button type="button" onClick={() => setCalculadora(c => !c)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${calculadora ? "border-[#d97021] bg-orange-50 text-[#b45309]" : "border-[#d97021]/50 text-[#d97021] hover:bg-orange-50"}`}>
              <Truck className="h-4 w-4" /> {calculadora ? "Fechar a calculadora" : "Calcular frete pela tabela"}
            </button>
          )}
          {destinoFrete?.cidade && <p className="text-xs text-muted-foreground">Calculado para {destinoFrete.cidade}{destinoFrete.uf ? ` - ${destinoFrete.uf}` : ""}.</p>}
          <EntregasProximasFrete leadId={leadId} cidade={destinoFrete?.cidade || cidadeLead} uf={destinoFrete?.uf || ufLead} />

      {/* calculadora de frete: o valor calculado cai no frete combinado (salva com "Salvar negociação") */}
      {calculadora && (
        <div className="mt-4 rounded-xl border border-[#d97021]/30 bg-orange-50/30 p-3">
          <div className="mb-2 text-[13px] font-semibold text-slate-700">Calcular frete</div>
          <CalculadoraFrete uf={ufLead} cidade={cidadeLead} leadId={leadId} orcamentoFixo={o.id} viagemDisponivel={viagemDisponivel}
            onAplicar={(valor, desc, destino) => {
              setFrete(valor ? String(valor).replace(".", ",") : "")
              setTipoFrete(desc || "Entregamos — frete cobrado à parte")
              setDestinoFrete(destino)
              setCalculadora(false)
            }} />
        </div>
      )}
        </BlocoNegociacao>

      {/* ---- entrega */}
        {retira ? (
        <BlocoNegociacao titulo="Entrega" aberto={abertos.has("entrega")} onAlternar={() => alternar("entrega")} ok
          resumo={`Cliente retira na fábrica${prevista ? ` · combinado para ${formatarData(prevista)}` : ""}`}>
          <p className="text-sm text-slate-700">
            O cliente vem buscar na empresa: não precisa de endereço nem de data de entrega. Na venda fechada, a retirada é registrada em Entregas.
          </p>
          <label className="block max-w-xs space-y-1.5">
            <span className="text-xs text-muted-foreground">Dia combinado para retirar (opcional)</span>
            <input type="date" className={inputClasse} value={prevista} onChange={e => setPrevista(e.target.value)} />
          </label>
        </BlocoNegociacao>
        ) : (
        <BlocoNegociacao titulo="Entrega" aberto={abertos.has("entrega")} onAlternar={() => alternar("entrega")}
          falta={!endereco.trim()} ok={!!endereco.trim()}
          resumo={endereco.trim() ? curto(`${endereco} · ${nDias} dias ${uteis ? "úteis" : "corridos"}${prazoFinal ? ` · até ${formatarData(prazoFinal)}` : ""}`) : "Falta o endereço de entrega"}>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Endereço de entrega</span>
              {enderecoCliente && endereco !== enderecoCliente && (
                <button type="button" className="text-xs font-medium text-[#d97021] hover:underline" onClick={() => setEndereco(enderecoCliente)}>usar o do cliente</button>
              )}
            </div>
            <textarea className={`${inputClasse} min-h-[64px] py-2`} value={endereco} onChange={e => setEndereco(e.target.value)}
              placeholder="Rua, número, zona rural / referência, cidade - UF" />
            {!endereco && <p className="text-xs text-amber-700">Confirme o endereço com o cliente: ele é obrigatório para a proposta.</p>}
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Prazo do contrato</span>
            <div className="flex flex-wrap items-center gap-1.5 text-sm">
              <input className={`${inputClasse} h-8 w-16`} inputMode="numeric" value={dias} disabled={fechado}
                onChange={e => { setDias(e.target.value); calcularFinal(Math.max(1, Math.round(Number(e.target.value) || 0))) }} />
              <span className="text-muted-foreground">dias</span>
              {([true, false] as const).map(u => (
                <button key={String(u)} type="button" disabled={fechado} className={chip(uteis === u)} onClick={() => { setUteis(u); calcularFinal(nDias, u) }}>{u ? "úteis" : "corridos"}</button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">a contar</span>
              {BASES_PRAZO.map(b => <button key={b.v} type="button" disabled={fechado} className={chip(basePrazo === b.v)} onClick={() => setBasePrazo(b.v)}>{b.r}</button>)}
            </div>
            <p className="text-xs text-muted-foreground">Na proposta: “no prazo de até {prazoTexto.toUpperCase()}”.</p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Começa a contar em</span>
            <input type="date" className={inputClasse} value={inicioPrazo} disabled={fechado}
              onChange={e => { setInicioPrazo(e.target.value); if (e.target.value) calcularFinal(nDias, uteis, e.target.value) }} />
            <p className="text-xs text-muted-foreground">Data prevista {BASES_PRAZO.find(b => b.v === basePrazo)!.r}.</p>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-foreground">Data final da entrega (contrato)</span>
            <input type="date" className={inputClasse} value={prazoFinal} disabled={fechado} onChange={e => setPrazoFinal(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              {fechado ? "Venda fechada: para mudar, use “Alterar prazo” no cartão Prazo do contrato."
                : <>Calculada pelo prazo{uteis ? " (sem sábados e domingos; feriados não contam)" : ""}. <button type="button" className="font-medium text-[#d97021] hover:underline" onClick={() => calcularFinal()}>recalcular</button></>}
            </p>
          </div>
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Data de entrega prevista</span>
            <input type="date" className={inputClasse} value={prevista} onChange={e => setPrevista(e.target.value)} />
            <p className={`text-xs ${previstaDepois ? "font-medium text-red-600" : "text-muted-foreground"}`}>
              {previstaDepois ? "Depois da data final do contrato!" : "Quando o vendedor combinou entregar (pode ser antes do prazo final)."}
            </p>
          </div>
        </div>
        </BlocoNegociacao>
        )}

      {/* ---- proposta */}
        <BlocoNegociacao titulo="Proposta" aberto={abertos.has("proposta")} onAlternar={() => alternar("proposta")}
          falta={!soMateriais && !cultura.trim()} ok={soMateriais || !!cultura.trim()}
          resumo={soMateriais ? "Venda de materiais: a proposta em PDF é opcional" : cultura.trim() ? curto(`Cultura: ${cultura}${dataValidade ? ` · vale até ${formatarData(dataValidade)}` : ""}`) : "Falta a cultura / uso da estufa"}>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Descrição da proposta {descricao.trim() ? "" : <span className="text-slate-500">(automática, pode editar)</span>}</span>
            {descricao.trim() && descricaoAuto && descricao.trim() !== descricaoAuto && (
              <button type="button" className="text-xs font-medium text-[#d97021] hover:underline" onClick={() => setDescricao("")}>usar a automática</button>
            )}
          </div>
          <textarea className={`${inputClasse} min-h-[56px] py-2`} value={descricao || descricaoAuto}
            onChange={e => setDescricao(e.target.value === descricaoAuto ? "" : e.target.value)}
            placeholder="Ex.: 48L x 52C x 3A, secagem de café, 3 cortinas..." />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Cultura / uso da estufa</span>
            <CulturaSelect value={cultura} onChange={setCultura} />
          </div>
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Número do pedido (opcional)</span>
            <input className={inputClasse} value={numeroPedido} onChange={e => setNumeroPedido(e.target.value)} placeholder={`Em branco usa ${o.id.slice(0, 8).toUpperCase()}`} />
          </div>
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Validade da proposta</span>
            <div className="flex items-center gap-2">
              <input className={`${inputClasse} w-20`} inputMode="numeric" value={validadeDias} onChange={e => setValidadeDias(e.target.value.replace(/\D/g, ""))} placeholder="5" />
              <span className="text-xs text-muted-foreground">dias{dataValidade ? ` — vence em ${formatarData(dataValidade)}` : ""}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {croquiUrl ? (
            <a href={croquiUrl} target="_blank" rel="noreferrer" title="Abrir o croqui">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={croquiUrl} alt="Croqui da estufa" className="h-14 w-24 rounded border object-cover" />
            </a>
          ) : null}
          <span className="text-muted-foreground">
            {croquiUrl ? "Croqui da proposta." : precisaMedidas && medidasUsadas ? "Sem croqui: ao gerar a proposta ele é feito sozinho no 3D." : "Sem croqui."}
          </span>
          {podeEditar && (precisaMedidas ? !!medidasUsadas : true) && (
            <button type="button" onClick={() => setCroquiAberto(true)}
              className="rounded-md border border-[#d97021]/50 px-2.5 py-1 text-xs font-medium text-[#d97021] [@media(hover:hover)]:hover:bg-orange-50">
              {croquiUrl ? "Trocar croqui (3D ou 2D)" : "Escolher a vista do croqui"}
            </button>
          )}
        </div>
        <CroquiNaNegociacao aberto={croquiAberto} onFechar={() => setCroquiAberto(false)} orcamentoId={o.id} hash={hashCroqui}
          onSalvo={u => { setCroquiUrl(u); router.refresh() }} />
        </BlocoNegociacao>
      </div>

      {podeEditar && (
        <div id="negociacao-acoes" className={`mt-3 flex flex-wrap items-center gap-3 rounded-lg border p-3 ${faltam.length && !soMateriais ? "border-amber-200 bg-amber-50/60" : "border-emerald-200 bg-emerald-50/60"}`}>
          <FileSignature className={`h-5 w-5 shrink-0 ${faltam.length && !soMateriais ? "text-amber-600" : "text-emerald-600"}`} />
          <div className="min-w-0 flex-1 text-sm">
            <div className="mb-0.5 text-xs text-muted-foreground">
              Total para o cliente <b className="text-[#d97021]">{brlCentavos.format(total)}</b>
              {mudou && <span className="ml-2 font-medium text-[#d97021]">· alterações não salvas</span>}
            </div>
            {soMateriais && !o.proposta ? (
              <><b>Venda de materiais:</b> não precisa de proposta em PDF. Salve a negociação e marque como ganho quando o cliente fechar.{faltam.length ? <span className="text-xs text-muted-foreground"> Se quiser a proposta mesmo assim, falta: {faltam.join(", ")}.</span> : null}</>
            ) : faltam.length ? (
              <><b>Para gerar a proposta falta:</b> {faltam.join(", ")}.{faltaCliente.length ? <span className="text-xs text-muted-foreground"> Os dados do cliente se completam {ondeCliente}.</span> : null}</>
            ) : o.proposta ? (
              <><b>Proposta já gerada</b> ({o.proposta.status} · {formatarData(o.proposta.criado_em)}). Gere de novo se mudou algo.</>
            ) : <b>Tudo pronto para gerar a proposta.</b>}
          </div>
          {o.proposta && <Link href={`/propostas/${o.proposta.id}`} className="text-xs font-medium text-[#d97021] hover:underline">ver proposta</Link>}
          {soMateriais && !o.proposta ? (
            mudou ? (
              <Button size="sm" className="gap-1 bg-[#d97021] hover:bg-[#c3631b]" disabled={salvando} onClick={() => salvar()}>
                <Save className="h-4 w-4" /> {salvando ? "Salvando..." : "Salvar negociação"}
              </Button>
            ) : !faltam.length && (
              <Button size="sm" variant="outline" className="gap-1" disabled={gerando} onClick={gerarProposta}>
                <FileSignature className="h-4 w-4" /> {gerando ? "Abrindo..." : "Gerar proposta (opcional)"}
              </Button>
            )
          ) : (
          <Button size="sm" className="gap-1 bg-emerald-600 hover:bg-emerald-700" disabled={gerando || !!faltam.length} onClick={gerarProposta}>
            <FileSignature className="h-4 w-4" /> {gerando ? "Abrindo..." : mudou ? "Salvar e gerar proposta" : "Gerar proposta"}
          </Button>
          )}
        </div>
      )}
    </Cartao>
    </div>
  )
}

/** Um bloco da negociação: título, resumo numa linha e o conteúdo quando aberto */
function BlocoNegociacao({ titulo, resumo, falta, ok, aberto, onAlternar, children }: {
  titulo: string; resumo: string; falta?: boolean; ok?: boolean
  aberto: boolean; onAlternar: () => void; children: React.ReactNode
}) {
  return (
    <section>
      <button type="button" onClick={onAlternar} aria-expanded={aberto}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors [@media(hover:hover)]:hover:bg-slate-50">
        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${falta ? "bg-amber-500" : ok ? "bg-emerald-500" : "bg-slate-300"}`} />
        <span className="w-24 shrink-0 text-sm font-semibold sm:w-28">{titulo}</span>
        <span className={`min-w-0 flex-1 truncate text-sm ${falta ? "text-amber-700" : "text-slate-600"}`}>{resumo}</span>
        <ChevronDown aria-hidden className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ease-[var(--ease-out)] ${aberto ? "rotate-180" : ""}`} />
      </button>
      {aberto && <div className="space-y-2.5 px-4 pb-4 pt-1">{children}</div>}
    </section>
  )
}

const PERIODOS_FRETE = [2, 7, 15, 30]

/**
 * Entregas e viagens indo para perto do cliente nos próximos dias (2, 7, 15, 30):
 * ajuda o vendedor a combinar o frete aproveitando uma viagem.
 */
function EntregasProximasFrete({ leadId, cidade, uf }: { leadId: string; cidade: string | null; uf: string | null }) {
  const [periodo, setPeriodo] = useState(30)
  const [raio, setRaio] = useState(150)
  const [itens, setItens] = useState<EntregaNaRegiao[] | null>(null)
  const [aberto, setAberto] = useState(false)
  const temLocal = !!cidade && !!uf

  useEffect(() => {
    if (!temLocal) return
    let ativo = true
    buscarEntregasNaRegiao(cidade, uf, raio, leadId)
      .then(r => { if (ativo) setItens(r.itens) })
      .catch(() => { if (ativo) setItens([]) })
    return () => { ativo = false }
  }, [cidade, uf, raio, leadId, temLocal])

  if (!temLocal) return <p className="text-xs text-muted-foreground">Informe a cidade do lead para ver entregas indo para a região.</p>

  const hoje = hojeISO()
  const somar = (n: number) => { const d = new Date(hoje + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
  // data da passagem pela região: saída da viagem; sem viagem, a chegada prevista ou o prazo
  const dataDe = (e: EntregaNaRegiao) => (e.viagem?.saida_prevista || e.chegada_prevista || e.prazo_entrega || "").slice(0, 10)
  const noPeriodo = (n: number) => (itens || []).filter(e => { const d = dataDe(e); return !!d && d >= hoje && d <= somar(n) })
  const lista = noPeriodo(periodo).sort((a, b) => dataDe(a).localeCompare(dataDe(b)) || a.distancia_km - b.distancia_km)
  const semData = (itens || []).filter(e => !dataDe(e)).length

  return (
    <div className="space-y-2 rounded-lg border bg-muted/20 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold"><Truck className="h-4 w-4 text-blue-600" /> Entregas indo para a região</span>
        <select value={raio} onChange={e => setRaio(Number(e.target.value))} className="h-6 rounded border bg-background px-1 text-xs" title="Distância da cidade do cliente">
          {[50, 100, 150, 200, 300].map(k => <option key={k} value={k}>até {k} km</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-1">
        {PERIODOS_FRETE.map(n => {
          const qtd = itens ? noPeriodo(n).length : null
          return (
            <button key={n} type="button" onClick={() => { setPeriodo(n); setAberto(true) }}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium transition-colors ${periodo === n ? "border-blue-500 bg-blue-50 text-blue-800" : "bg-background text-muted-foreground hover:text-foreground"}`}>
              {n} dias
              <span className={`rounded-full px-1 tabular-nums ${qtd ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground"}`}>{qtd ?? "…"}</span>
            </button>
          )
        })}
      </div>
      {itens === null ? (
        <p className="text-xs text-muted-foreground">Procurando entregas…</p>
      ) : lista.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nenhuma entrega a até {raio} km de {cidade} nos próximos {periodo} dias.
          {semData ? ` ${semData} entrega(s) a programar sem data por perto.` : ""}
        </p>
      ) : (
        <>
          <button type="button" className="text-xs font-medium text-blue-700 hover:underline" onClick={() => setAberto(a => !a)}>
            {lista.length} entrega(s) nos próximos {periodo} dias · {aberto ? "esconder" : "ver"}
          </button>
          {aberto && (
            <ul className="divide-y rounded-md border bg-background">
              {lista.slice(0, 8).map(e => {
                const st = STATUS_ENTREGA[e.status]
                return (
                  <li key={e.id} className="flex items-center gap-2 px-2 py-1.5 text-xs">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: st?.cor }} title={st?.rotulo} />
                    <span className="min-w-0 flex-1 truncate">
                      <b>{[e.cidade, e.uf].filter(Boolean).join(" - ") || e.destinatario}</b>
                      <span className="text-muted-foreground"> · ~{e.distancia_km} km · {st?.rotulo}{e.veiculo ? ` · ${e.veiculo}` : ""}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatarData(dataDe(e))}</span>
                    {e.viagem && <Link href={`/entregas/viagem/${e.viagem.id}`} className="shrink-0 text-[#d97021] hover:underline">viagem</Link>}
                  </li>
                )
              })}
              {lista.length > 8 && <li className="px-2 py-1 text-xs text-muted-foreground">+ {lista.length - 8} entrega(s)</li>}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">Dá para combinar o frete aproveitando uma dessas viagens (use “aproveitar viagem” na calculadora).</p>
        </>
      )}
    </div>
  )
}

/** O que muda de uma opção de orçamento para outra (escolhas da estufa e itens) */
function CompararOpcoes({ leadId, ids, principalId }: { leadId: string; ids: string[]; principalId: string | null }) {
  const [dados, setDados] = useState<ComparacaoOrcamentos | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [tudo, setTudo] = useState(false)
  const chave = ids.join(",")
  // opções mudaram (nova, desligada): precisa comparar de novo
  const [chaveDados, setChaveDados] = useState("")
  const desatualizado = !!dados && chaveDados !== chave

  const carregar = async () => {
    setCarregando(true)
    const r = await compararOrcamentos(leadId, ids)
    setCarregando(false)
    if (!r.ok) return toast.error(r.erro)
    setDados(r.dados!)
    setChaveDados(chave)
  }

  if (!dados || desatualizado) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3">
        <Layers className="h-5 w-5 text-muted-foreground" />
        <span className="flex-1 text-sm text-muted-foreground">Compare as opções lado a lado: preço, preço por m², onde o valor muda e o que muda na estufa.</span>
        <Button size="sm" variant="outline" disabled={carregando} onClick={carregar}>{carregando ? "Comparando..." : "Comparar as opções"}</Button>
      </div>
    )
  }

  const ops = dados.opcoes
  // referência: o orçamento do lead; sem ele, a mais barata
  const refIdx = Math.max(0, ops.findIndex(o => o.id === principalId) >= 0 ? ops.findIndex(o => o.id === principalId) : ops.reduce((m, o, i) => o.valor < ops[m].valor ? i : m, 0))
  const ehDoLead = !!principalId && ops[refIdx].id === principalId
  const nomeRef = ehDoLead ? "o orçamento do lead" : "a mais barata"
  const aoRef = ehDoLead ? "ao orçamento do lead" : "à mais barata"
  const titulo = (i: number) => ops[i].medida || ops[i].nome
  const porM2 = (i: number) => ops[i].area ? ops[i].valor / ops[i].area! : null
  const iMaisBarata = ops.reduce((m, o, i) => o.valor < ops[m].valor ? i : m, 0)
  const comArea = ops.map((_, i) => i).filter(i => porM2(i) != null)
  const iMelhorM2 = comArea.length > 1 ? comArea.reduce((m, i) => porM2(i)! < porM2(m)! ? i : m) : -1
  const frases = frasesDoResumo(ops.map(o => ({ id: o.id, nome: o.nome, medida: o.medida, area: o.area, valor: o.valor })), ops[refIdx].id)

  const partes = dados.partes.filter(p => p.diferenca >= 1)
  const iguais = dados.partes.filter(p => p.diferenca < 1)
  const difs = dados.parametros.filter(p => p.difere)
  const outrasEscolhas = dados.parametros.filter(p => !p.difere)
  const linhas = tudo ? [...difs, ...outrasEscolhas] : difs
  const col = (i: number) => i === refIdx ? "bg-orange-50/70" : ""
  const numero = (n: number | null) => n === null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
  const sinal = (d: number) => `${d > 0 ? "+" : "−"}${brlCentavos.format(Math.abs(d))}`
  const corDif = (d: number) => d > 0 ? "text-red-700" : "text-emerald-700"

  return (
    <div className="mt-4 space-y-5 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-base font-semibold">Comparação das opções</div>
        <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setDados(null)}>fechar</button>
      </div>

      {/* resumo em frases */}
      <ul className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-sm text-slate-800">
        {frases.map(f => <li key={f} className="flex gap-2"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#d97021]" />{f}</li>)}
      </ul>

      {/* cartões lado a lado */}
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(ops.length, 4)}, minmax(0, 1fr))` }}>
        {ops.map((o, i) => {
          const dif = o.valor - ops[refIdx].valor
          return (
            <div key={o.id} className={`rounded-lg border p-3 ${i === refIdx ? "border-[#d97021] bg-orange-50/50" : ""}`}>
              <div className="flex flex-wrap gap-1">
                {o.id === principalId && <span className="rounded-full bg-[#d97021] px-2 py-0.5 text-[11px] font-semibold text-white">Orçamento do lead</span>}
                {i === iMaisBarata && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">Mais barata</span>}
                {i === iMelhorM2 && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800 ring-1 ring-inset ring-sky-200">Melhor preço por m²</span>}
              </div>
              <div className="mt-1.5 text-lg font-bold leading-tight">{titulo(i)}</div>
              <div className="text-xs text-muted-foreground">
                {[o.area ? `${o.area.toLocaleString("pt-BR")} m²` : null, o.pe_direito ? `pé-direito ${String(o.pe_direito).replace(".", ",")} m` : null, o.medida ? o.nome : null].filter(Boolean).join(" · ")}
              </div>
              <div className="mt-2 text-lg font-semibold tabular-nums text-[#d97021]">{brlCentavos.format(o.valor)}</div>
              {porM2(i) != null && <div className="text-xs text-slate-700 tabular-nums">{brlCentavos.format(porM2(i)!)} por m²</div>}
              <div className={`mt-1 text-xs font-medium ${i === refIdx ? "text-muted-foreground" : Math.abs(dif) < 1 ? "text-muted-foreground" : corDif(dif)}`}>
                {i === refIdx ? "base da comparação" : Math.abs(dif) < 1 ? `mesmo valor que ${nomeRef}` : `${sinal(dif)} que ${nomeRef}`}
              </div>
            </div>
          )
        })}
      </div>

      {/* onde o preço muda: por parte da estufa */}
      <section>
        <h4 className="text-sm font-semibold">Onde o preço muda</h4>
        <p className="mb-2 text-xs text-muted-foreground">Quanto cada parte da estufa custa em cada opção. A diferença é em relação {aoRef}.</p>
        {partes.length === 0 ? (
          <p className="text-sm text-muted-foreground">As partes da estufa custam o mesmo nas opções.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">Parte</th>
                  {ops.map((o, i) => <th key={o.id} className={`px-2 py-1.5 text-right font-medium ${col(i)}`}>{titulo(i)}</th>)}
                </tr>
              </thead>
              <tbody>
                {partes.map(p => (
                  <tr key={p.nome} className="border-b last:border-0">
                    <td className="py-1.5 pr-3">{p.nome}</td>
                    {p.valores.map((v, i) => {
                      const d = v - p.valores[refIdx]
                      return (
                        <td key={i} className={`px-2 py-1.5 text-right tabular-nums ${col(i)}`}>
                          {v ? brlCentavos.format(v) : <span className="text-muted-foreground">não tem</span>}
                          {i !== refIdx && Math.abs(d) >= 1 && <div className={`text-[11px] font-medium ${corDif(d)}`}>{sinal(d)}</div>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {iguais.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Iguais nas opções: {iguais.map(p => p.nome.toLowerCase()).join(", ")}.</p>}
          </div>
        )}
      </section>

      {/* o que muda na estufa */}
      <section>
        <h4 className="text-sm font-semibold">O que muda na estufa</h4>
        {linhas.length === 0 ? (
          <p className="text-sm text-muted-foreground">As escolhas da estufa são iguais nas opções{dados.parametros.some(p => p.incompleto) ? " (algumas opções não têm todas as escolhas salvas)" : ""}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">Escolha</th>
                  {ops.map((o, i) => <th key={o.id} className={`px-2 py-1.5 font-medium ${col(i)}`}>{titulo(i)}</th>)}
                </tr>
              </thead>
              <tbody>
                {linhas.map(p => (
                  <tr key={p.rotulo} className={`border-b last:border-0 ${p.difere ? "" : "text-muted-foreground"}`}>
                    <td className="py-1.5 pr-3">{p.nome}</td>
                    {p.valores.map((v, i) => (
                      <td key={i} className={`px-2 py-1.5 ${col(i)} ${naoInformado(v) ? "text-muted-foreground" : p.difere && v.toLowerCase() !== String(p.valores[refIdx]).toLowerCase() ? "font-semibold text-amber-800" : ""}`}>
                        {naoInformado(v) ? "não informado" : v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {outrasEscolhas.length > 0 && (
          <button className="mt-1 text-xs font-medium text-[#d97021] hover:underline" onClick={() => setTudo(t => !t)}>
            {tudo ? "mostrar só o que muda" : `mostrar também as ${outrasEscolhas.length} escolhas iguais ou não informadas`}
          </button>
        )}
      </section>

      {/* item por item, com busca e filtro por parte */}
      {dados.itens.length > 0 && <ItemAItem itens={dados.itens} titulos={ops.map((_, i) => titulo(i))} refIdx={refIdx} aoRef={aoRef} />}
    </div>
  )
}

/** Comparação item a item, com busca por nome ou código e filtro por parte da estufa */
function ItemAItem({ itens, titulos, refIdx, aoRef }: {
  itens: ComparacaoOrcamentos["itens"]; titulos: string[]; refIdx: number; aoRef: string
}) {
  const [busca, setBusca] = useState("")
  const [soMuda, setSoMuda] = useState(true)
  const [parte, setParte] = useState("")
  const [limite, setLimite] = useState(30)
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  const termos = norm(busca).split(/\s+/).filter(Boolean)
  const partes = [...new Set(itens.map(i => i.parte))].sort()
  const mudam = itens.filter(i => i.muda).length
  const filtrados = itens.filter(i =>
    (!soMuda || i.muda) && (!parte || i.parte === parte)
    && termos.every(t => norm(`${i.descricao} ${i.codigo}`).includes(t)))
  const vistos = filtrados.slice(0, limite)
  const soma = titulos.map((_, k) => Math.round(filtrados.reduce((s, i) => s + (i.valor[k] || 0), 0) * 100) / 100)
  const qtdTxt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
  const sinalBrl = (d: number) => `${d > 0 ? "+" : "−"}${brlCentavos.format(Math.abs(d))}`
  const sinalQtd = (d: number, un: string) => `${d > 0 ? "+" : "−"}${qtdTxt(Math.abs(d))} ${un}`
  const cor = (d: number) => d > 0 ? "text-red-700" : "text-emerald-700"
  const col = (k: number) => k === refIdx ? "bg-orange-50/70" : ""
  const chip = (ativo: boolean) => `rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${ativo ? "border-[#0b3930] bg-[#0b3930] text-white" : "border-slate-300 text-slate-700 [@media(hover:hover)]:hover:border-slate-500"}`

  return (
    <section>
      <h4 className="text-sm font-semibold">Item por item</h4>
      <p className="mb-2 text-xs text-muted-foreground">
        {mudam} de {itens.length} itens mudam entre as opções. Quantidade e valor de cada item; a diferença é em relação {aoRef}.
      </p>

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input type="search" value={busca} onChange={e => { setBusca(e.target.value); setLimite(30) }}
          placeholder="Buscar item pelo nome ou código (ex.: poste, filme, 3037)"
          className={`${inputClasse} h-9 min-w-0 flex-1 sm:max-w-sm`} aria-label="Buscar item" />
        <div className="inline-flex rounded-md border border-slate-300 p-0.5" role="radiogroup" aria-label="Quais itens">
          {([[true, `Só o que muda (${mudam})`], [false, `Todos (${itens.length})`]] as const).map(([v, r]) => (
            <button key={String(v)} type="button" role="radio" aria-checked={soMuda === v} onClick={() => { setSoMuda(v); setLimite(30) }}
              className={`h-8 rounded px-2.5 text-xs font-semibold ${soMuda === v ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}>{r}</button>
          ))}
        </div>
      </div>
      {partes.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Parte da estufa">
          <button type="button" role="radio" aria-checked={!parte} className={chip(!parte)} onClick={() => setParte("")}>Todas as partes</button>
          {partes.map(p => (
            <button key={p} type="button" role="radio" aria-checked={parte === p} className={chip(parte === p)} onClick={() => { setParte(parte === p ? "" : p); setLimite(30) }}>{p}</button>
          ))}
        </div>
      )}

      {filtrados.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          Nenhum item {busca ? <>com “{busca}”</> : null}{soMuda ? " entre os que mudam" : ""}{parte ? ` em ${parte.toLowerCase()}` : ""}.
          {soMuda && <> <button className="font-medium text-[#d97021] hover:underline" onClick={() => setSoMuda(false)}>Procurar em todos os itens</button></>}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5 pr-3 font-medium">Item</th>
                {titulos.map((t, k) => <th key={k} className={`px-2 py-1.5 text-right font-medium ${col(k)}`}>{t}</th>)}
              </tr>
            </thead>
            <tbody>
              {vistos.map(it => (
                <tr key={`${it.codigo}|${it.unidade}`} className={`border-b align-top last:border-0 ${it.muda ? "" : "text-slate-500"}`}>
                  <td className="py-1.5 pr-3">
                    <div className="font-medium">{it.descricao}</div>
                    <div className="text-[11px] text-muted-foreground">{[it.codigo && `cód. ${it.codigo}`, it.parte].filter(Boolean).join(" · ")}</div>
                  </td>
                  {it.qtd.map((q, k) => {
                    const v = it.valor[k] || 0
                    const qRef = it.qtd[refIdx], vRef = it.valor[refIdx] || 0
                    const dQ = (q || 0) - (qRef || 0), dV = v - vRef
                    return (
                      <td key={k} className={`px-2 py-1.5 text-right tabular-nums ${col(k)}`}>
                        {q === null ? <span className="text-muted-foreground">não tem</span> : (
                          <>
                            <div>{qtdTxt(q)} {it.unidade}</div>
                            <div className="text-xs">{brlCentavos.format(v)}</div>
                            {q > 0 && <div className="text-[11px] text-muted-foreground">{brlCentavos.format(v / q)} / {it.unidade}</div>}
                          </>
                        )}
                        {k !== refIdx && (Math.abs(dQ) > 0.001 || Math.abs(dV) >= 0.01) && (
                          <div className={`text-[11px] font-medium ${cor(dV || dQ)}`}>
                            {Math.abs(dQ) > 0.001 ? sinalQtd(dQ, it.unidade) : "mesma qtd."}{Math.abs(dV) >= 0.01 ? ` · ${sinalBrl(dV)}` : ""}
                          </div>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 font-semibold">
                <td className="py-1.5 pr-3">Soma {busca || parte || soMuda ? "dos itens filtrados" : "de todos os itens"} ({filtrados.length})</td>
                {soma.map((v, k) => {
                  const d = v - soma[refIdx]
                  return (
                    <td key={k} className={`px-2 py-1.5 text-right tabular-nums ${col(k)}`}>
                      {brlCentavos.format(v)}
                      {k !== refIdx && Math.abs(d) >= 0.01 && <div className={`text-[11px] ${cor(d)}`}>{sinalBrl(d)}</div>}
                    </td>
                  )
                })}
              </tr>
            </tfoot>
          </table>
          {filtrados.length > limite && (
            <button className="mt-1 text-xs font-medium text-[#d97021] hover:underline" onClick={() => setLimite(l => l + 50)}>
              mostrar mais {Math.min(50, filtrados.length - limite)} de {filtrados.length - limite}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function OrcamentoFluxo({ o, fechado, podeEditar, onDesligar, onFechado, onCompletarCliente, faltamAgora, naPagina }: {
  o: CrmOrcamentoResumo
  /** o que falta com a negociação ainda não salva (só o orçamento do lead) */
  faltamAgora?: string[] | null
  /** a negociação deste orçamento está nesta página: os botões rolam até ela */
  naPagina?: boolean
  /** abre o cadastro do cliente (cartão Cliente) para completar o que falta */
  onCompletarCliente?: () => void
  fechado: boolean
  podeEditar: boolean
  onDesligar: () => void
  /** lead ganho: marcar/desmarcar como fechado pelo cliente */
  onFechado?: (fechado: boolean) => void
}) {
  const [mudando, setMudando] = useState(false)
  const faltam = faltamAgora ?? o.faltam_para_proposta ?? []
  const irPara = (id: string) => () => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
  // o que falta se divide em: detalhes comerciais (no orçamento) e cadastro do cliente
  const faltaCliente = faltam.filter(f => /cliente/i.test(f))
  const faltaComercial = faltam.filter(f => !/cliente/i.test(f))
  const detalhesOk = faltaComercial.length === 0
  const prontoProposta = faltam.length === 0
  const propostaOk = !!o.proposta
  const semCliente = (f: string) => f.replace(/ do Cliente$/i, "")
  const motivoBloqueio = [
    faltaComercial.length ? `Nos detalhes comerciais falta: ${faltaComercial.join(", ")}.` : "",
    faltaCliente.length ? `No cadastro do cliente falta: ${faltaCliente.map(semCliente).join(", ")}.` : "",
  ].filter(Boolean).join(" ")

  type Passo = {
    nome: string; ok: boolean; texto: string; dica?: string; emBreve?: boolean
    href?: string; acao?: string; principal?: boolean
    bloqueado?: string // motivo: mostra o botão desabilitado com o motivo ao lado
    lista?: string[] // o que falta, escrito embaixo
    onClick?: () => void // ação sem link (ex.: abrir o cadastro do cliente)
  }
  const passos: Passo[] = [
    { nome: "Orçamento", ok: true, texto: brlCentavos.format(o.valor_total), href: `/orcamentos/${o.id}`, acao: "Abrir orçamento" },
    {
      nome: "Detalhes comerciais", ok: detalhesOk,
      texto: detalhesOk ? "Completo" : `Faltam ${faltaComercial.length}`, dica: faltaComercial.join(", "), lista: faltaComercial,
      ...(naPagina
        ? { onClick: irPara("negociacao"), acao: detalhesOk ? "Ver na negociação" : "Preencher na negociação" }
        : { href: `/orcamentos/${o.id}/editar#comercial`, acao: detalhesOk ? "Ver detalhes comerciais" : "Abrir detalhes comerciais" }),
      principal: !detalhesOk,
    },
    propostaOk
      ? o.proposta!.status === "Enviada"
        ? { nome: "Proposta", ok: true, texto: `Enviada${o.proposta!.enviada_em ? ` ${formatarData(o.proposta!.enviada_em)}` : ""}`, href: `/propostas/${o.proposta!.id}`, acao: "Ver proposta" }
        : { nome: "Proposta", ok: false, texto: "Falta enviar", dica: `Gerada em ${formatarData(o.proposta!.criado_em)}`, href: `/propostas/${o.proposta!.id}`, acao: "Enviar ao cliente", principal: !fechado }
      : prontoProposta
        ? (podeEditar
          ? { nome: "Proposta", ok: false, texto: "Pronta para gerar", href: `/orcamentos/${o.id}/proposta`, acao: "Gerar proposta", principal: true }
          : { nome: "Proposta", ok: false, texto: "Ainda não gerada" })
        : !faltaComercial.length && onCompletarCliente
          ? { nome: "Proposta", ok: false, texto: "Falta o cadastro do cliente", lista: faltaCliente.map(semCliente), acao: "Completar cadastro do cliente", onClick: onCompletarCliente, principal: true }
          : { nome: "Proposta", ok: false, texto: "Bloqueada", acao: "Gerar proposta", bloqueado: motivoBloqueio },
    { nome: "Contrato", ok: false, texto: "Em breve", emBreve: true },
  ]
  // venda só de materiais: proposta em PDF opcional (não trava nada)
  if (o.eh_estufa === false && !propostaOk) {
    passos[2] = prontoProposta && podeEditar
      ? { nome: "Proposta", ok: true, texto: "Não precisa", dica: "Venda de materiais: a proposta em PDF é opcional", href: `/orcamentos/${o.id}/proposta`, acao: "Gerar mesmo assim" }
      : { nome: "Proposta", ok: true, texto: "Não precisa", dica: "Venda de materiais: a proposta em PDF é opcional" }
  }

  return (
    <div className={`rounded-xl border p-3 transition-colors ${fechado ? "border-emerald-300 bg-emerald-50/40" : "hover:border-[#d97021]/40"}`}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <FileText className="h-4 w-4 text-muted-foreground" />
        <span className="font-semibold text-sm">{o.numero_pedido || `#${o.id.slice(0, 8).toUpperCase()}`}</span>
        <SeloSensio parametros={o.parametros} />
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COR_STATUS_ORC[o.status] || "bg-muted"}`}>{o.status}</span>
        {fechado && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">Fechado</span>}
        {o.frete ? <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-200" title={o.tipo_frete || ""}>Frete {brlCentavos.format(o.frete)}</span>
          : <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">sem frete</span>}
        <span className="text-xs text-muted-foreground">
          {formatarData(o.criado_em)}
          {o.largura && o.comprimento ? ` · ${o.largura} × ${o.comprimento} m (${Math.round(o.largura * o.comprimento).toLocaleString("pt-BR")} m²)` : ""}
        </span>
        {onFechado && (
          <label className={`ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset transition-colors ${fechado ? "bg-emerald-600 text-white ring-emerald-600" : "bg-background text-muted-foreground ring-border hover:text-foreground"}`}>
            <input type="checkbox" className="h-4 w-4 accent-white" checked={fechado} disabled={mudando}
              onChange={async e => { setMudando(true); await onFechado(e.target.checked); setMudando(false) }} />
            Cliente fechou
          </label>
        )}
        {podeEditar && (
          <button title="Desligar do lead" className={`${onFechado ? "" : "ml-auto "}text-muted-foreground hover:text-red-600`} onClick={onDesligar}>
            <Unlink className="h-4 w-4" />
          </button>
        )}
      </div>
      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {passos.map((p, i) => (
          <li key={p.nome} className={`relative rounded-lg border p-2.5 ${p.ok ? "border-emerald-200 bg-emerald-50/60" : p.emBreve ? "border-dashed bg-muted/30" : "bg-background"}`}>
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700">
              <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[11px] ${p.ok ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground"}`}>
                {p.ok ? <Check className="h-2.5 w-2.5" /> : i + 1}
              </span>
              {p.nome}
            </div>
            <div className="mt-1 text-sm font-medium truncate" title={p.dica || p.texto}>{p.texto}</div>
            {!!p.lista?.length && (
              <ul className="mt-1 space-y-0.5 text-xs leading-snug text-amber-800">
                {p.lista.map(f => <li key={f} className="flex gap-1.5"><span aria-hidden className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-500" />{f}</li>)}
              </ul>
            )}
            {p.emBreve ? (
              <span className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground"><FileSignature className="h-3.5 w-3.5" /> em desenvolvimento</span>
            ) : p.bloqueado ? (
              <div className="mt-1.5 space-y-1">
                <button disabled title={p.bloqueado}
                  className="inline-flex cursor-not-allowed items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                  {p.acao}
                </button>
                <p className="text-xs leading-snug text-amber-700">{p.bloqueado}</p>
              </div>
            ) : p.onClick && p.principal ? (
              <button type="button" onClick={p.onClick} className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-[#d97021] px-2 py-1 text-xs font-medium text-white transition-[background-color,transform] hover:bg-[#c3631b] active:scale-[0.97]">
                {p.acao} <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : p.onClick ? (
              <button type="button" onClick={p.onClick} className="mt-1 inline-flex items-center gap-0.5 text-xs font-medium text-[#d97021] hover:underline">
                {p.acao} <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : p.href && p.principal ? (
              <Link href={p.href} className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-[#d97021] px-2 py-1 text-xs font-medium text-white hover:bg-[#c3631b]">
                {p.acao} <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            ) : p.href ? (
              <Link href={p.href} className="mt-1 inline-flex items-center gap-0.5 text-xs font-medium text-[#d97021] hover:underline">
                {p.acao} <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  )
}

function LigarOrcamento({ leadId, clienteId, onLigado }: { leadId: string; clienteId: string | null; onLigado: () => void }) {
  const [aberto, setAberto] = useState(false)
  const [lista, setLista] = useState<Awaited<ReturnType<typeof listarOrcamentosSemLead>> | null>(null)
  const [escolhido, setEscolhido] = useState("")
  useEffect(() => {
    if (!aberto) return
    setLista(null); setEscolhido("")
    listarOrcamentosSemLead(clienteId).then(setLista)
  }, [aberto, clienteId])

  return (
    <>
      <Button size="sm" variant="outline" className="gap-1" onClick={() => setAberto(true)}>
        <Link2 className="h-4 w-4" /> Ligar existente
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Ligar orçamento já feito</DialogTitle>
            <DialogDescription>{clienteId ? "Orçamentos deste cliente que ainda não estão em nenhum lead." : "Orçamentos que ainda não estão em nenhum lead."}</DialogDescription>
          </DialogHeader>
          {!lista ? <p className="text-sm text-muted-foreground">Carregando...</p>
            : lista.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum orçamento disponível.</p>
            : (
              <div className="max-h-72 overflow-y-auto divide-y rounded-lg border">
                {lista.map(o => (
                  <label key={o.id} className={`flex items-center gap-3 p-3 text-sm cursor-pointer ${escolhido === o.id ? "bg-orange-50" : "hover:bg-muted/50"}`}>
                    <input type="radio" checked={escolhido === o.id} onChange={() => setEscolhido(o.id)} className="accent-[#d97021]" />
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium truncate">{o.numero_pedido || o.id.slice(0, 8).toUpperCase()} · {o.cliente_nome}</span>
                      <span className="block text-xs text-muted-foreground">{o.status} · {formatarData(o.criado_em)}</span>
                    </span>
                    <b>{brlCentavos.format(o.valor_total)}</b>
                  </label>
                ))}
              </div>
            )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button disabled={!escolhido} className="bg-[#d97021] hover:bg-[#c3631b]" onClick={async () => {
              const r = await vincularOrcamento(leadId, escolhido)
              if (!r.ok) return toast.error(r.erro)
              toast.success("Orçamento ligado ao lead")
              setAberto(false)
              onLigado()
            }}>Ligar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

function Tarefas({ leadId, tarefas, nomeUsuario, onMudou }: {
  leadId: string
  tarefas: CrmFichaLead["tarefas"]
  nomeUsuario: (id: string | null) => string
  onMudou: () => void
}) {
  const [lista, setLista] = useState(tarefas)
  useEffect(() => { setLista(tarefas) }, [tarefas])

  const [titulo, setTitulo] = useState("")
  const [data, setData] = useState("")
  const [dataInvalida, setDataInvalida] = useState(false)
  const [erroData, setErroData] = useState<string | null>(null)
  const [chaveData, setChaveData] = useState(0)
  const [salvando, setSalvando] = useState(false)
  const hoje = hojeISO()
  const abertas = lista.filter(t => !t.concluida).length

  const limparData = () => {
    setData("")
    setDataInvalida(false)
    setErroData(null)
    setChaveData(k => k + 1)
  }

  const aoMudarData = (e: React.SyntheticEvent<HTMLInputElement>) => {
    const val = e.currentTarget.value
    const bad = !!e.currentTarget.validity?.badInput
    setData(val)
    setDataInvalida(bad)
    setErroData(validarDataOpcional(val, bad))
  }

  const salvarTarefa = async () => {
    if (!titulo.trim() || salvando) return
    const erro = validarDataOpcional(data, dataInvalida)
    if (erro) {
      setErroData(erro)
      toast.error(erro)
      return
    }
    setSalvando(true)
    const r = await criarTarefa(leadId, titulo, data.trim() || null)
    setSalvando(false)
    if (!r.ok) {
      setErroData(r.erro)
      return toast.error(r.erro)
    }
    if (r.dados) setLista(prev => [r.dados!, ...prev])
    setTitulo("")
    limparData()
    toast.success("Tarefa adicionada")
    onMudou()
  }

  return (
    <Cartao titulo={`Tarefas${abertas ? ` (${abertas})` : ""}`} icone={<ListTodo className="h-4 w-4 text-muted-foreground" />}>
      <form
        noValidate
        className="space-y-2"
        onSubmit={e => {
          e.preventDefault()
          salvarTarefa()
        }}
      >
        <input
          className={inputClasse}
          aria-label="Título da tarefa"
          value={titulo}
          onChange={e => setTitulo(e.target.value)}
          placeholder="Ex.: Ligar para confirmar medidas"
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[150px] flex items-center gap-1">
            <input
              key={chaveData}
              className={`${inputClasse} ${erroData ? "border-red-500 ring-1 ring-red-500" : ""}`}
              type="date"
              min="2000-01-01"
              max="2100-12-31"
              aria-label="Data da tarefa"
              aria-invalid={!!erroData}
              value={data}
              onChange={aoMudarData}
              onInput={aoMudarData}
              onKeyDown={e => {
                if ((e.key === "Backspace" || e.key === "Delete" || e.key === "Escape") && (dataInvalida || erroData)) {
                  limparData()
                }
              }}
            />
            {(data || dataInvalida || erroData) && (
              <button
                type="button"
                onClick={limparData}
                title="Limpar data"
                aria-label="Limpar data"
                className="shrink-0 rounded-md border p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Button
            type="submit"
            disabled={salvando || !titulo.trim()}
            className="shrink-0 gap-1 bg-[#d97021] hover:bg-[#c3631b]"
          >
            <Plus className="h-4 w-4" /> Adicionar tarefa
          </Button>
        </div>
        {erroData && (
          <p role="alert" className="text-xs font-medium text-red-600">
            {erroData}
          </p>
        )}
      </form>
      {lista.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {lista.map(t => {
            const atrasada = !t.concluida && t.vence_em && t.vence_em < hoje
            return (
              <li key={t.id} className={`group flex items-start gap-2.5 rounded-lg border p-2.5 text-sm ${atrasada ? "border-red-200 bg-red-50/60" : ""}`}>
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#d97021]" checked={t.concluida} onChange={async (e) => {
                  const concluida = e.target.checked
                  setLista(prev => prev.map(x => x.id === t.id ? { ...x, concluida } : x))
                  await alternarTarefa(t.id, concluida)
                  onMudou()
                }} />
                <div className="flex-1 min-w-0">
                  <div className={t.concluida ? "line-through text-muted-foreground" : ""}>{t.titulo}</div>
                  <div className="text-xs text-muted-foreground flex flex-wrap gap-x-2">
                    {t.vence_em && <span className={`inline-flex items-center gap-1 ${atrasada ? "text-red-600 font-semibold" : ""}`}><CalendarClock className="h-3.5 w-3.5" />{formatarData(t.vence_em)}</span>}
                    <span>{nomeUsuario(t.responsavel_id)}</span>
                  </div>
                </div>
                <button type="button" aria-label="Excluir tarefa" className="opacity-60 hover:opacity-100 group-hover:opacity-100 focus:opacity-100 text-muted-foreground hover:text-red-600" onClick={async () => {
                  setLista(prev => prev.filter(x => x.id !== t.id))
                  await excluirTarefa(t.id)
                  onMudou()
                }}><Trash2 className="h-4 w-4" /></button>
              </li>
            )
          })}
        </ul>
      )}
    </Cartao>
  )
}

function Historico({ leadId, atividades, nomeUsuario, userId, isAdmin, onMudou }: {
  leadId: string
  atividades: CrmFichaLead["atividades"]
  nomeUsuario: (id: string | null) => string
  userId: string
  isAdmin: boolean
  onMudou: () => void
}) {
  const [lista, setLista] = useState(atividades)
  useEffect(() => { setLista(atividades) }, [atividades])

  const [tipo, setTipo] = useState("nota")
  const [direcao, setDirecao] = useState<"saida" | "entrada">("saida")
  const ehContato = ["ligacao", "whatsapp", "visita", "email"].includes(tipo)
  const [texto, setTexto] = useState("")
  const [salvando, setSalvando] = useState(false)
  const [notaSalva, setNotaSalva] = useState(false)
  const corDoTipo = useMemo(() => (t: string) =>
    t === "ganho" ? "bg-emerald-600" : t === "perdido" ? "bg-red-600" : t === "etapa" ? "bg-sky-500" : t === "orcamento" ? "bg-violet-500" : t === "sistema" ? "bg-slate-400" : "bg-[#d97021]", [])

  const registrarNota = async () => {
    if (!texto.trim() || salvando) return
    setSalvando(true)
    const r = await adicionarAtividade(leadId, tipo, texto, ehContato ? direcao : null)
    setSalvando(false)
    if (!r.ok) return toast.error(r.erro)
    if (r.dados) setLista(prev => [r.dados!, ...prev])
    setTexto("")
    setDirecao("saida")
    setNotaSalva(true)
    setTimeout(() => setNotaSalva(false), 4000)
    toast.success("Nota salva")
    onMudou()
  }

  return (
    <Cartao titulo="Histórico" icone={<MessageCircle className="h-4 w-4 text-muted-foreground" />}>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1">
          {TIPOS_ATIVIDADE.map(t => (
            <button key={t.valor} type="button" onClick={() => setTipo(t.valor)}
              className={`rounded-full px-2.5 py-0.5 text-xs transition-colors ${tipo === t.valor ? "bg-[#d97021] text-white" : "bg-muted hover:bg-muted/70"}`}>
              {t.rotulo}
            </button>
          ))}
        </div>
        {ehContato && (
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Quem falou">
            {([["saida", "Nós entramos em contato"], ["entrada", "O cliente respondeu / chamou"]] as const).map(([v, r]) => (
              <button key={v} type="button" role="radio" aria-checked={direcao === v} onClick={() => setDirecao(v)}
                className={`rounded-lg border-2 px-2.5 py-1 text-xs font-semibold transition-colors ${direcao === v ? (v === "entrada" ? "border-sky-600 bg-sky-50 text-sky-900" : "border-[#d97021] bg-orange-50 text-[#9a4a12]") : "border-slate-200 text-slate-700 hover:border-slate-400"}`}>
                {r}
              </button>
            ))}
          </div>
        )}
        <Textarea rows={2} value={texto} onChange={e => { setTexto(e.target.value); if (notaSalva) setNotaSalva(false) }} placeholder="O que foi conversado / combinado?" />
        <div className="flex items-center justify-between gap-2">
          <div>
            {notaSalva && (
              <span role="status" className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="h-4 w-4" /> Nota salva
              </span>
            )}
          </div>
          <Button size="sm" disabled={salvando || !texto.trim()} onClick={registrarNota}>
            {salvando ? "Salvando..." : "Registrar"}
          </Button>
        </div>
      </div>
      <ol className="relative mt-4 space-y-4 border-l pl-5">
        {lista.map(a => (
          <li key={a.id} className="group text-sm">
            <span className={`absolute -left-1.5 mt-1.5 h-3.5 w-3.5 rounded-full border-2 border-background ${corDoTipo(a.tipo)}`} />
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <b className="text-foreground">{ROTULO_ATIVIDADE[a.tipo] || a.tipo}</b>
              {a.direcao === "entrada" && <span className="rounded bg-sky-50 px-1.5 py-0.5 font-semibold text-sky-900 ring-1 ring-sky-200">cliente</span>}
              <span>{dataHora.format(new Date(a.criado_em))}</span>
              <span>· {nomeUsuario(a.usuario_id)}</span>
              {["nota", "ligacao", "whatsapp", "visita", "email"].includes(a.tipo) && (a.usuario_id === userId || isAdmin) && (
                <button type="button" aria-label="Apagar registro" className="opacity-60 hover:opacity-100 group-hover:opacity-100 focus:opacity-100 hover:text-red-600" onClick={async () => {
                  if (!confirm("Apagar este registro?")) return
                  setLista(prev => prev.filter(x => x.id !== a.id))
                  await excluirAtividade(a.id)
                  onMudou()
                }}><Trash2 className="h-3.5 w-3.5" /></button>
              )}
            </div>
            <p className="whitespace-pre-wrap">{a.descricao}</p>
          </li>
        ))}
      </ol>
    </Cartao>
  )
}

/** Uma entrega do lead (status, viagem, caminhão, motorista e datas) */
function LinhaEntrega({ en }: { en: EntregaDoLead }) {
  const st = STATUS_ENTREGA[en.status]
  const aoVivo = en.viagem?.status === "em_rota" && posicaoRecente(en.viagem.ultima_posicao_em)
  const passos: { nome: string; feito: boolean; atual: boolean }[] = [
    { nome: "Solicitada", feito: true, atual: en.status === "a_programar" },
    { nome: "Programada", feito: ["programada", "em_rota", "entregue"].includes(en.status), atual: en.status === "programada" },
    { nome: "Em rota", feito: ["em_rota", "entregue"].includes(en.status), atual: en.status === "em_rota" },
    { nome: "Entregue", feito: en.status === "entregue", atual: en.status === "entregue" },
  ]
  return (
    <div className={`rounded-xl border p-3 ${en.status === "cancelada" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <MapPin className="h-4 w-4 text-[#d97021]" />
            <b>{[en.cidade, en.uf].filter(Boolean).join(" - ") || en.destinatario}</b>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${st.classe}`}>{st.rotulo}</span>
            {aoVivo && <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-medium text-white">● ao vivo</span>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            {en.distancia_km != null && <span>{formatarKm(en.distancia_km)}</span>}
            {en.viagem && <span>Saída {formatarData(en.viagem.saida_prevista)}</span>}
            {en.chegada_prevista && <span>Chegada prevista {formatarData(en.chegada_prevista)}</span>}
            {en.entregue_em && <span className="text-emerald-700">Entregue {formatarData(en.entregue_em)}</span>}
            {en.veiculo && <span>Veículo: {en.veiculo}</span>}
            {en.motorista && <span>{en.motorista}</span>}
            {en.peso_kg ? <span>{Number(en.peso_kg).toLocaleString("pt-BR")} kg</span> : null}
          </div>
        </div>
        {en.viagem && <Link href={`/entregas/viagem/${en.viagem.id}`} className="text-xs font-medium text-[#d97021] hover:underline">ver viagem</Link>}
      </div>
      {en.status !== "cancelada" && (
        <ol className="mt-3 grid grid-cols-4 gap-1">
          {passos.map(p => (
            <li key={p.nome} className="space-y-1">
              <div className={`h-1.5 rounded-full ${p.feito ? (p.nome === "Entregue" ? "bg-emerald-500" : "bg-[#d97021]") : "bg-muted"}`} />
              <div className={`text-[11px] ${p.atual ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{p.nome}</div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
