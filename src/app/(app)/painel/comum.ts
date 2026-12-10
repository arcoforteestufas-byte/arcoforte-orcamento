import { HOJE, diasEntre, type EtapaPainel, type FunilPainel, type LeadPainel } from "@/lib/painel/dados"

/** Funil de vendas principal: o primeiro que permite marcar Ganho (sem funil pai) */
export function funilPrincipal(funis: FunilPainel[]) {
  const ativos = funis.filter(f => f.ativo)
  return ativos.find(f => f.permite_ganho && !f.funil_pai_id) || ativos.find(f => !f.funil_pai_id) || ativos[0] || null
}

/** Etapas abertas de um funil com a quantidade e o valor dos leads */
export function etapasDoFunil(funilId: string, etapas: EtapaPainel[], leads: LeadPainel[]) {
  return etapas.filter(e => e.funil_id === funilId && e.tipo === "aberta").sort((a, b) => a.ordem - b.ordem).map(e => {
    const ls = leads.filter(l => l.status === "aberto" && l.etapa_id === e.id)
    return { nome: e.nome, cor: e.cor || "#64748b", qtd: ls.length, valor: ls.reduce((s, l) => s + l.valor, 0) }
  })
}

/** Leads abertos parados há N dias ou mais na mesma etapa (mais parados primeiro) */
export function leadsParados(leads: LeadPainel[], dias: number) {
  const hoje = HOJE()
  return leads.filter(l => l.status === "aberto")
    .map(l => ({ l, dias: diasEntre(l.etapa_desde.slice(0, 10), hoje) }))
    .filter(x => x.dias >= dias).sort((a, b) => b.dias - a.dias)
}

/** Próximo contato vencido ou para hoje */
export function contatosDoDia(leads: LeadPainel[]) {
  const hoje = HOJE()
  return leads.filter(l => l.status === "aberto" && l.proxima_acao_em && l.proxima_acao_em <= hoje)
    .sort((a, b) => (a.proxima_acao_em || "").localeCompare(b.proxima_acao_em || ""))
}

/** Valor ponderado pela chance de fechar de cada etapa */
export function pipelinePonderado(leads: LeadPainel[], etapas: EtapaPainel[]) {
  const prob = new Map(etapas.map(e => [e.id, (e.probabilidade || 0) / 100]))
  return leads.filter(l => l.status === "aberto").reduce((s, l) => s + l.valor * (prob.get(l.etapa_id) ?? 0), 0)
}
