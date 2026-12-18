/**
 * Comparação das opções de orçamento de um lead em linguagem simples:
 * nomes das escolhas sem cara de pergunta de formulário, itens agrupados por parte da estufa
 * e frases prontas ("custa R$ 925 a mais e tem 104 m² a mais").
 */

/** "Qual é a fixação superior?" → "Fixação superior"; "Nº de Travamentos em X (por vão)" → "Travamentos em X (por vão)" */
export function nomeEscolha(rotulo: string) {
  let s = String(rotulo || "").trim().replace(/\?+\s*$/, "")
  s = s.replace(/^(qual\s+é\s+(o|a|os|as)\s+|qual\s+(o|a)\s+|qual\s+|tem\s+|possui\s+|com\s+|os\s+|as\s+|o\s+|a\s+)/i, "")
  s = s.replace(/^n[º°o]\.?\s*de\s+/i, "")
  s = s.replace(/\s+são\s+/i, " ").replace(/\s+é\s+/i, " ")
  s = s.replace(/\s+/g, " ").trim()
  return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/\bx\b/, "X") : rotulo
}

/** Valor de uma escolha numa frase curta: "Com fechamento lateral", "Sem fixação inferior", "Tipo de arco: duplo" */
export function fraseEscolha(rotulo: string, valor: string) {
  const nome = nomeEscolha(rotulo)
  const minusc = nome.charAt(0).toLowerCase() + nome.slice(1)
  if (valor === "Sim") return `Com ${minusc}`
  if (valor === "Não") return `Sem ${minusc}`
  if (valor === "0") return `Sem ${minusc}`
  return `${nome}: ${String(valor).toLowerCase()}`
}

/** Sem valor salvo (opção feita antes do campo existir, ou pedido do Sensio): não é "sem", é "não informado" */
export const naoInformado = (v: string | null | undefined) => v == null || v === "—" || v === ""

/** Parte da estufa de um item, pelo nome do produto (funciona também para pedidos do Sensio, que não têm grupo) */
export function parteDaEstufa(descricao: string) {
  const d = String(descricao || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase()
  if (/^ARCO\b/.test(d)) return "Arcos"
  if (/^POSTE\b/.test(d)) return "Postes"
  if (/CALHA|^SAIDA\b|AGUA/.test(d)) return "Calhas e saídas de água"
  if (/FILME|PLASTICO/.test(d)) return "Filme (cobertura)"
  if (/TELA|SOMBRITE|OPTINET|CLARITE/.test(d)) return "Telas"
  if (/PORTA/.test(d)) return "Portas"
  if (/CABO|ESTICADOR|CHUMBADOR|TRAVAMENTO|CONTRA ?VENTO|TENSOR/.test(d)) return "Cabos e travamentos"
  if (/MOLA|PERFIL|^LATERAL|^FRONTAL|^DORSAL|ENCAIXE|ESPERA|EMENDA|CANTONEIRA|TUBO/.test(d)) return "Perfis e fixação"
  if (/PARAF|PORCA|ARRUELA|SELANTE|\bPU\b|REBITE|ABRACADEIRA/.test(d)) return "Parafusos e acessórios"
  if (/MURETA|CONCRETO|FUNDACAO|SAPATA|CIMENTO/.test(d)) return "Fundação"
  return "Outros"
}

const fmtNum = (n: number, casas = 2) => n.toLocaleString("pt-BR", { maximumFractionDigits: casas })
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const brl0 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })

export type OpcaoResumo = { id: string; nome: string; medida: string | null; area: number | null; valor: number }

/**
 * Frases do resumo, comparando com a opção de referência (a do lead):
 * "20 × 52 m custa R$ 925 a mais e tem 104 m² a mais: cada m² a mais sai por R$ 8,90."
 * e quem é a mais barata e o melhor preço por m².
 */
export function frasesDoResumo(opcoes: OpcaoResumo[], refId: string | null) {
  if (opcoes.length < 2) return []
  const nome = (o: OpcaoResumo) => o.medida ? `${o.medida}` : o.nome
  const frases: string[] = []
  const ref = opcoes.find(o => o.id === refId) || null

  const maisBarata = opcoes.reduce((m, o) => o.valor < m.valor ? o : m)
  const comArea = opcoes.filter(o => o.area && o.area > 0)
  const melhorM2 = comArea.length > 1 ? comArea.reduce((m, o) => o.valor / o.area! < m.valor / m.area! ? o : m) : null

  if (ref) {
    for (const o of opcoes) {
      if (o.id === ref.id) continue
      const dif = Math.round((o.valor - ref.valor) * 100) / 100
      const difArea = o.area && ref.area ? Math.round(o.area - ref.area) : null
      const preco = Math.abs(dif) < 1 ? "custa o mesmo" : `custa ${brl0.format(Math.abs(dif))} a ${dif > 0 ? "mais" : "menos"}`
      let texto = `${nome(o)} ${preco} que o orçamento do lead (${nome(ref)})`
      if (difArea) {
        texto += ` e tem ${fmtNum(Math.abs(difArea), 0)} m² a ${difArea > 0 ? "mais" : "menos"}`
        if (difArea > 0 && dif > 0) texto += `: cada m² a mais sai por ${brl.format(dif / difArea)}`
        else if (difArea > 0 && dif <= 0) texto += `: é maior e não custa mais`
        else if (difArea < 0 && dif >= 0) texto += `: é menor e não sai mais barata`
        else if (difArea < 0 && dif < 0) texto += `: cada m² a menos economiza ${brl.format(dif / difArea)}`
      }
      frases.push(texto + ".")
    }
  }
  frases.push(`Mais barata no total: ${nome(maisBarata)} (${brl0.format(maisBarata.valor)}).`)
  if (melhorM2) {
    const outras = comArea.filter(o => o.id !== melhorM2.id)
    const pior = outras.reduce((m, o) => o.valor / o.area! > m.valor / m.area! ? o : m)
    if (melhorM2.id !== maisBarata.id || outras.length) {
      frases.push(`Melhor preço por m²: ${nome(melhorM2)} (${brl.format(melhorM2.valor / melhorM2.area!)}/m², contra ${brl.format(pior.valor / pior.area!)}/m² de ${nome(pior)}).`)
    }
  }
  return frases
}
