// Rastreamento do lead: tempos de resposta, tempo com cada responsável, etapas e interação.
// Funções puras (servidor e tela usam as mesmas contas).

export const TIPOS_CONTATO = ["ligacao", "whatsapp", "visita", "email"] as const

export type AtividadeRastreio = { tipo: string; usuario_id: string | null; criado_em: string; direcao?: string | null }
export type HistoricoRastreio = { tipo: "responsavel" | "etapa"; para_id: string | null; funil_id: string | null; criado_em: string }
export type LeadRastreio = { id: string; criado_em: string; status: string; ganho_em: string | null; perdido_em: string | null; vendedor_id: string }

export type PeriodoResponsavel = {
  usuario_id: string | null
  inicio: string
  fim: string | null
  /** minutos com o lead (até o fechamento ou agora) */
  minutos: number
  contatos: number
  /** minutos até o 1º contato dele depois de receber o lead (null = ainda não contatou) */
  primeiraRespostaMin: number | null
}

export type Rastreamento = {
  /** do lead entrar até o 1º contato da empresa */
  primeiraRespostaMin: number | null
  /** lead aberto: tempo desde o último contato da empresa (ou desde que entrou, se nunca houve) */
  semContatoMin: number | null
  /** o cliente respondeu/chamou e ninguém retornou ainda: há quanto tempo ele espera */
  clienteEsperandoMin: number | null
  /** maior intervalo sem contato da empresa enquanto o lead estava aberto */
  maiorIntervaloMin: number | null
  /** média do tempo entre o cliente falar e a empresa responder */
  respostaMediaMin: number | null
  contatosEmpresa: number
  respostasCliente: number
  /** respostas do cliente / contatos da empresa */
  taxaRespostaCliente: number | null
  /** contatos da empresa por semana com o lead aberto */
  contatosPorSemana: number | null
  diasAberto: number
  canais: { tipo: string; qtd: number }[]
  responsaveis: PeriodoResponsavel[]
  etapas: { etapa_id: string | null; funil_id: string | null; inicio: string; minutos: number }[]
  engajamento: "alto" | "medio" | "baixo" | "sem_dados"
}

const min = (a: string, b: string) => Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 60000)
export const ehContato = (a: AtividadeRastreio) => (TIPOS_CONTATO as readonly string[]).includes(a.tipo)

export function calcularRastreamento(lead: LeadRastreio, atividadesTodas: AtividadeRastreio[], historico: HistoricoRastreio[], agora = new Date().toISOString()): Rastreamento {
  const fim = lead.status === "ganho" ? lead.ganho_em || agora : lead.status === "perdido" ? lead.perdido_em || agora : agora
  const ativ = [...atividadesTodas].filter(a => ehContato(a)).sort((a, b) => a.criado_em.localeCompare(b.criado_em))
  const nossos = ativ.filter(a => a.direcao !== "entrada")
  const deles = ativ.filter(a => a.direcao === "entrada")

  const primeiraRespostaMin = nossos.length ? min(lead.criado_em, nossos[0].criado_em) : null
  const ultimoNosso = nossos.length ? nossos[nossos.length - 1].criado_em : null
  const semContatoMin = lead.status === "aberto" ? min(ultimoNosso || lead.criado_em, agora) : null

  // cliente falou por último e ninguém respondeu depois
  const ultimoDeles = deles.length ? deles[deles.length - 1].criado_em : null
  const clienteEsperandoMin = lead.status === "aberto" && ultimoDeles && (!ultimoNosso || ultimoNosso < ultimoDeles) ? min(ultimoDeles, agora) : null

  // maior intervalo sem contato da empresa (da entrada do lead até o fechamento/agora)
  const marcos = [lead.criado_em, ...nossos.map(a => a.criado_em).filter(d => d <= fim), fim]
  let maiorIntervaloMin: number | null = null
  for (let i = 1; i < marcos.length; i++) maiorIntervaloMin = Math.max(maiorIntervaloMin ?? 0, min(marcos[i - 1], marcos[i]))

  // tempo de resposta: cada fala do cliente até o próximo contato da empresa
  const tempos: number[] = []
  for (const d of deles) {
    const prox = nossos.find(n => n.criado_em > d.criado_em)
    if (prox) tempos.push(min(d.criado_em, prox.criado_em))
  }
  const respostaMediaMin = tempos.length ? tempos.reduce((s, t) => s + t, 0) / tempos.length : null

  const diasAberto = Math.max(0, min(lead.criado_em, fim) / 1440)
  const semanas = Math.max(1, diasAberto / 7)
  const contatosPorSemana = nossos.length ? nossos.length / semanas : diasAberto >= 1 ? 0 : null
  const taxaRespostaCliente = nossos.length ? Math.min(1, deles.length / nossos.length) : null

  const canaisMap = new Map<string, number>()
  for (const a of ativ) canaisMap.set(a.tipo, (canaisMap.get(a.tipo) || 0) + 1)
  const canais = [...canaisMap].map(([tipo, qtd]) => ({ tipo, qtd })).sort((a, b) => b.qtd - a.qtd)

  // responsáveis: períodos pelo histórico (sem histórico: o responsável atual desde a entrada)
  const histResp = historico.filter(h => h.tipo === "responsavel").sort((a, b) => a.criado_em.localeCompare(b.criado_em))
  const baseResp = histResp.length ? histResp : [{ tipo: "responsavel" as const, para_id: lead.vendedor_id, funil_id: null, criado_em: lead.criado_em }]
  const responsaveis: PeriodoResponsavel[] = baseResp.map((h, i) => {
    const inicio = i === 0 && h.criado_em > lead.criado_em ? lead.criado_em : h.criado_em
    const fimP = i + 1 < baseResp.length ? baseResp[i + 1].criado_em : (lead.status === "aberto" ? null : fim)
    const ate = fimP || agora
    const dele = nossos.filter(a => a.usuario_id === h.para_id && a.criado_em >= inicio && a.criado_em <= ate)
    return {
      usuario_id: h.para_id, inicio, fim: fimP, minutos: min(inicio, ate), contatos: dele.length,
      primeiraRespostaMin: dele.length ? min(inicio, dele[0].criado_em) : null,
    }
  })

  const histEtapa = historico.filter(h => h.tipo === "etapa").sort((a, b) => a.criado_em.localeCompare(b.criado_em))
  const etapas = histEtapa.map((h, i) => ({
    etapa_id: h.para_id, funil_id: h.funil_id, inicio: h.criado_em,
    minutos: min(h.criado_em, i + 1 < histEtapa.length ? histEtapa[i + 1].criado_em : fim),
  }))

  // engajamento: o cliente responde e o contato é recente
  let engajamento: Rastreamento["engajamento"] = "sem_dados"
  if (nossos.length || deles.length) {
    const recente = ultimoDeles ? min(ultimoDeles, agora) / 1440 : Infinity
    const taxa = taxaRespostaCliente ?? 0
    engajamento = taxa >= 0.6 && recente <= 7 ? "alto" : taxa >= 0.3 || recente <= 14 ? "medio" : "baixo"
  }

  return {
    primeiraRespostaMin, semContatoMin, clienteEsperandoMin, maiorIntervaloMin, respostaMediaMin,
    contatosEmpresa: nossos.length, respostasCliente: deles.length, taxaRespostaCliente, contatosPorSemana,
    diasAberto, canais, responsaveis, etapas, engajamento,
  }
}

/** "35 min", "4 h 20 min", "3 dias 5 h" */
export function formatarDuracao(minutos: number | null | undefined): string {
  if (minutos == null) return "—"
  const m = Math.round(minutos)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60), r = m % 60
  if (h < 24) return r ? `${h} h ${r} min` : `${h} h`
  const d = Math.floor(h / 24), hr = h % 24
  return hr ? `${d} dia${d > 1 ? "s" : ""} ${hr} h` : `${d} dia${d > 1 ? "s" : ""}`
}

/** cor do tempo de resposta: até 1 h bom, até 24 h atenção, mais que isso ruim */
export const tomTempo = (minutos: number | null | undefined) => minutos == null ? "neutro" : minutos <= 60 ? "bom" : minutos <= 1440 ? "alerta" : "ruim"
