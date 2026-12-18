"use client"

/**
 * Explicação de uma regra em partes, em vez de um parágrafo corrido:
 *  - "Como medimos": as frases que explicam a regra
 *  - "Onde vai": listas do tipo "internos 240 m, laterais 124,39 m e fundo 42,13 m" viram uma tabela com a soma
 *  - "A conta": somas, sobras e arredondamentos viram uma sequência (573,45 m → 602,12 m → 610 m)
 * Serve para qualquer regra: o texto vem do pacote de regras, já com os números do orçamento.
 */

const NUM = String.raw`-?\d[\d.]*(?:,\d+)?`
const UNID = String.raw`(?:m²|m2|m|cm|mm|kg|un|pç|peças?|postes?|arcos?|vãos?|módulos?|rolos?|barras?|kits?|cabos?|%)`
const reValorNoFim = new RegExp(String.raw`(${NUM})\s*(${UNID})?\s*\.?$`, "i")
const reItem = new RegExp(String.raw`^(.+?)\s+(${NUM})\s*(${UNID})?\.?$`, "i")
const reNumero = new RegExp(String.raw`(${NUM}\s*(?:${UNID})?)`, "gi")

type Linha = { rotulo: string; valor: string }
type Passo = { rotulo: string; valor: string }

function frases(texto: string) {
  return texto.replace(/\s+/g, " ").trim()
    .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9(])/)
    .map(f => f.trim()).filter(Boolean)
}

/** "Cabo em cada lugar: internos 240 m, laterais 124,39 m e fundo 42,13 m." → título + linhas */
function lerLista(frase: string): { titulo: string; linhas: Linha[] } | null {
  const i = frase.indexOf(":")
  if (i < 0) return null
  const titulo = frase.slice(0, i).trim()
  const partes = frase.slice(i + 1).replace(/\.$/, "").split(/,\s+|\s+e\s+/).map(p => p.trim()).filter(Boolean)
  if (partes.length < 2) return null
  const linhas: Linha[] = []
  for (const p of partes) {
    const m = p.match(reItem)
    if (!m) return null
    linhas.push({ rotulo: m[1].trim(), valor: `${m[2]}${m[3] ? ` ${m[3]}` : ""}` })
  }
  return { titulo, linhas }
}

/** Frase de conta: "Somando dá 573,45 m", "Com 5% de sobra ficam 602,12 m", "Arredondando ...: 610 m" */
function lerPasso(frase: string): Passo | null {
  if (!/(^somando|^soma|sobra|arredond|^no total|^total|^ao todo|^dá\b|^fica)/i.test(frase)) return null
  const m = frase.match(reValorNoFim)
  if (!m) return null
  const rotulo = frase.slice(0, m.index).replace(/[\s:,=]+$/, "").replace(/\s+(dá|ficam|fica|são|é|resulta em|resultam em)$/i, "").trim()
  const nome = /^(somando|soma)$/i.test(rotulo) ? "Soma de tudo" : rotulo.charAt(0).toUpperCase() + rotulo.slice(1)
  return { rotulo: nome, valor: `${m[1]}${m[2] ? ` ${m[2]}` : ""}` }
}

/** Números em negrito dentro do texto */
function comNumeros(texto: string) {
  const pedacos = texto.split(reNumero)
  return pedacos.map((p, i) => i % 2 === 1 ? <b key={i} className="font-semibold text-slate-900 tabular-nums">{p}</b> : p)
}

export function ExplicacaoOrganizada({ texto }: { texto: string }) {
  const todas = frases(texto)
  const explicacao: string[] = []
  const listas: { titulo: string; linhas: Linha[] }[] = []
  const passos: Passo[] = []
  for (const f of todas) {
    const l = lerLista(f)
    if (l) { listas.push(l); continue }
    const p = lerPasso(f)
    if (p) { passos.push(p); continue }
    // frase longa com duas ideias ("cada cabo dos postes ..., e cada cabo do X ...") vira dois itens
    explicacao.push(...f.split(/,\s+e\s+(?=cada\b)/i).map((x, i, arr) => {
      const t = x.trim()
      const cap = t.charAt(0).toUpperCase() + t.slice(1)
      return i < arr.length - 1 && !/[.!?]$/.test(cap) ? `${cap}.` : cap
    }))
  }

  // regra simples (uma ou duas frases, sem lista nem conta): parágrafo com os números destacados
  if (!listas.length && passos.length < 2) {
    return <p className="leading-relaxed text-slate-700">{comNumeros(todas.join(" "))}</p>
  }

  return (
    <div className="space-y-3">
      {explicacao.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-semibold text-slate-500">Como medimos</div>
          <ul className="space-y-1 text-slate-700">
            {explicacao.map((f, i) => (
              <li key={i} className="flex gap-2 leading-relaxed">
                <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#d97021]" />
                <span>{comNumeros(f)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {listas.map((l, k) => (
        <div key={k}>
          <div className="mb-1 text-xs font-semibold text-slate-500">{l.titulo}</div>
          <table className="w-full text-sm">
            <tbody>
              {l.linhas.map((r, i) => (
                <tr key={i} className="border-b border-slate-100 last:border-0">
                  <td className="py-1 pr-3 text-slate-700">{r.rotulo.charAt(0).toUpperCase() + r.rotulo.slice(1)}</td>
                  <td className="py-1 text-right font-semibold tabular-nums text-slate-900">{r.valor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {passos.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-semibold text-slate-500">A conta</div>
          <ol className="space-y-1">
            {passos.map((p, i) => {
              const ultimo = i === passos.length - 1
              return (
                <li key={i} className={`flex items-baseline justify-between gap-3 rounded-md px-2.5 py-1.5 ${ultimo ? "bg-orange-50 ring-1 ring-inset ring-orange-200" : "bg-slate-50"}`}>
                  <span className="flex items-baseline gap-2 text-slate-700">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">{i + 1}</span>
                    {p.rotulo}
                  </span>
                  <span className={`whitespace-nowrap font-semibold tabular-nums ${ultimo ? "text-[#d97021]" : "text-slate-900"}`}>{p.valor}</span>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </div>
  )
}
