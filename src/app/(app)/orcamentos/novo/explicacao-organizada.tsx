"use client"

import { useState } from "react"
import { Calculator } from "lucide-react"

/**
 * Explicação de uma regra em partes, em vez de um parágrafo corrido:
 *  - "Como medimos": as frases que explicam a regra
 *  - "Onde vai": listas do tipo "internos 240 m, laterais 124,39 m e fundo 42,13 m" viram uma tabela com a soma
 *  - "A conta": somas, sobras e arredondamentos viram uma sequência (573,45 m → 602,12 m → 610 m)
 * Serve para qualquer regra: o texto vem do pacote de regras, já com os números do orçamento.
 */

const NUM = String.raw`-?\d[\d.]*(?:,\d+)?`
const UNID = String.raw`(?:m²|m2|m|cm|mm|kg|un|pç|%)(?![A-Za-zÀ-ÿ])`
const reValorNoFim = new RegExp(String.raw`(${NUM})\s*(${UNID})?\s*\.?$`, "i")
const reItem = new RegExp(String.raw`^(.+?)\s+(${NUM})\s*(${UNID})?\.?$`, "i")
const reNumero = new RegExp(String.raw`(${NUM}\s*(?:${UNID})?)`, "gi")

/** detalhe: a conta da linha, escrita na regra entre colchetes ("15 arcos × 2 módulos × 8 m") */
type Linha = { rotulo: string; valor: string; detalhe: string | null }
type Passo = { rotulo: string; valor: string }

/** Quebra em frases, sem quebrar o que está dentro de [colchetes] (a conta de cada lugar) */
function frases(texto: string) {
  const t = texto.replace(/\s+/g, " ").trim()
  const out: string[] = []
  let nivel = 0, ini = 0
  for (let k = 0; k < t.length; k++) {
    const c = t[k]
    if (c === "[") nivel++
    else if (c === "]") nivel = Math.max(0, nivel - 1)
    else if (nivel === 0 && /[.!?]/.test(c) && t[k + 1] === " " && /[A-ZÀ-Ú0-9(]/.test(t[k + 2] || "")) {
      out.push(t.slice(ini, k + 1).trim()); ini = k + 2
    }
  }
  out.push(t.slice(ini).trim())
  return out.filter(Boolean)
}

/** Frases simples (sem colchetes) */
function frasesSimples(texto: string) {
  return texto.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9(])/).map(f => f.trim()).filter(Boolean)
}

/** Separa "a, b e c" sem quebrar o que está dentro de [colchetes] */
function separarFora(texto: string) {
  const out: string[] = []
  let nivel = 0, atual = ""
  for (let k = 0; k < texto.length; k++) {
    const c = texto[k]
    if (c === "[") nivel++
    if (c === "]") nivel = Math.max(0, nivel - 1)
    if (nivel === 0) {
      if (c === "," && texto[k + 1] === " ") { out.push(atual); atual = ""; k++; continue }
      if (texto.startsWith(" e ", k)) { out.push(atual); atual = ""; k += 2; continue }
    }
    atual += c
  }
  out.push(atual)
  return out
}

/** "módulo(s)" → "módulos", "lateral(is)" → "laterais" */
const plural = (t: string) => t
  .replace(/\b1 (\S+?)\((s|is)\)/g, "1 $1")
  .replace(/al\(is\)/g, "ais").replace(/\(s\)/g, "s")
const maiuscula = (t: string) => t ? t.charAt(0).toUpperCase() + t.slice(1) : t

/** "12 arcos internos por módulo" → { valor: "12", nome: "Arcos internos por módulo" }; "10 m de cabo por arco" → { "10 m", "Cabo por arco" } */
function lerFator(f: string) {
  const m = f.trim().match(new RegExp(String.raw`^(${NUM})\s*(${UNID})?\s*(.*)$`, "i"))
  if (!m) return { valor: "", nome: maiuscula(f.trim()) }
  const nome = plural(m[3].replace(/^(de|da|do)\s+/i, "").trim())
  return { valor: `${m[1]}${m[2] ? ` ${m[2]}` : ""}`, nome: maiuscula(nome) }
}

/** Uma parte da conta: "2 postes de canto × 4,44 m = 8,89 m" → fatores e resultado (o resultado vem da regra) */
function lerTermo(termo: string) {
  const [conta, res] = termo.split(/\s+=\s+/)
  const fatores = conta.split(/\s+×\s+/).map(f => f.trim()).filter(Boolean).map(lerFator)
  const r = (res || "").trim()
  const zero = /^0(\s|$)/.test(r) || fatores.some(f => /^0$/.test(f.valor))
  return { fatores, resultado: r || null, zero }
}

/**
 * A conta de uma linha. A regra escreve "[explicação || conta]":
 *  - a explicação em palavras (por onde o cabo passa, quantos são e de quanto), frase por frase
 *  - a conta: uma parte só vira "30 cabos × 8 m = 240 m"; várias partes viram uma tabelinha com o total
 */
function DetalheLinha({ detalhe, valor, rotulo }: { detalhe: string; valor: string; rotulo: string }) {
  const [textoBruto, contaBruta] = detalhe.includes("||") ? detalhe.split("||") : ["", detalhe]
  const texto = frasesSimples(textoBruto)
  const termos = contaBruta.trim().split(/\s+\+\s+/).map(lerTermo)
  const visiveis = termos.filter(t => !t.zero)
  const lista = visiveis.length ? visiveis : termos
  const umaParte = lista.length === 1
  return (
    <div className="mb-2 mt-0.5 space-y-2 rounded-lg border border-orange-200 bg-orange-50/40 px-3 py-2.5 text-[13px]">
      <div className="text-xs font-semibold text-slate-600">Como chegamos em {valor} de {rotulo.toLowerCase()}</div>
      {texto.length > 0 && (
        <ol className="space-y-1 text-slate-700">
          {texto.map((f, k) => (
            <li key={k} className="flex gap-2 leading-relaxed">
              <span className="mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200">{k + 1}</span>
              <span>{comNumeros(plural(f))}</span>
            </li>
          ))}
        </ol>
      )}
      {umaParte ? (
        <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-md bg-white px-2.5 py-1.5 ring-1 ring-inset ring-orange-200">
          <span className="text-xs font-medium text-slate-500">Conta</span>
          <span className="tabular-nums text-slate-800">
            {lista[0].fatores.map((f, k) => (
              <span key={k}>{k > 0 && <span className="mx-1.5 text-slate-400">×</span>}<b className="font-semibold">{f.valor}</b>{f.nome ? ` ${f.nome.toLowerCase()}` : ""}</span>
            ))}
            <span className="mx-1.5 text-slate-400">=</span>
            <b className="font-bold text-[#d97021]">{lista[0].resultado || valor}</b>
          </span>
        </div>
      ) : (
        <table className="w-full rounded-md bg-white ring-1 ring-inset ring-orange-200">
          <tbody>
            {lista.map((t, k) => {
              const [qtd, ...resto] = t.fatores
              return (
                <tr key={k} className="border-b border-orange-100">
                  <td className="w-5 py-1 pl-2.5 text-slate-400">{k > 0 ? "+" : ""}</td>
                  <td className="py-1 text-slate-700">{qtd?.nome}</td>
                  <td className="whitespace-nowrap py-1 pr-3 text-right tabular-nums text-slate-600">{[qtd?.valor, ...resto.map(f => f.valor)].filter(Boolean).join(" × ")}</td>
                  <td className="w-20 py-1 pr-2.5 text-right font-semibold tabular-nums text-slate-900">{t.resultado}</td>
                </tr>
              )
            })}
            <tr>
              <td className="py-1 pl-2.5 text-slate-400">=</td>
              <td className="py-1 font-semibold text-slate-900" colSpan={2}>Total</td>
              <td className="py-1 pr-2.5 text-right font-bold tabular-nums text-[#d97021]">{valor}</td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  )
}

/** "Cabo em cada lugar: internos 240 m, laterais 124,39 m e fundo 42,13 m." → título + linhas */
function lerLista(frase: string): { titulo: string; linhas: Linha[] } | null {
  const i = frase.indexOf(":")
  if (i < 0) return null
  const titulo = frase.slice(0, i).trim()
  const partes = separarFora(frase.slice(i + 1).replace(/\.$/, "")).map(p => p.trim()).filter(Boolean)
  if (partes.length < 2) return null
  const linhas: Linha[] = []
  for (const p of partes) {
    const det = p.match(/\s*\[([^\]]*)\]\s*$/)
    const semDet = det ? p.slice(0, det.index).trim() : p
    const m = semDet.match(reItem)
    if (!m) return null
    linhas.push({ rotulo: m[1].trim(), valor: `${m[2]}${m[3] ? ` ${m[3]}` : ""}`, detalhe: det ? det[1].trim() : null })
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

/** Tabela da lista: cada linha com o ícone que abre a conta dela */
function TabelaLista({ titulo, linhas }: { titulo: string; linhas: Linha[] }) {
  const [aberta, setAberta] = useState<number | null>(null)
  const zero = (v: string) => /^0(\s|$)/.test(v)
  return (
    <div>
      <div className="mb-1 text-xs font-semibold text-slate-500">{titulo}</div>
      <table className="w-full text-sm">
        <tbody>
          {linhas.map((r, i) => {
            const temConta = !!r.detalhe && !zero(r.valor)
            return [
              <tr key={i} className={`${aberta === i ? "" : "border-b"} border-slate-100 last:border-0`}>
                <td className="py-1 pr-2 text-slate-700">
                  {r.rotulo.charAt(0).toUpperCase() + r.rotulo.slice(1)}
                  {zero(r.valor) && <span className="ml-2 text-xs text-slate-400">não marcado</span>}
                </td>
                <td className={`py-1 text-right font-semibold tabular-nums ${zero(r.valor) ? "text-slate-400" : "text-slate-900"}`}>{r.valor}</td>
                <td className="w-8 py-1 pl-2 text-right">
                  {temConta && (
                    <button type="button" onClick={() => setAberta(aberta === i ? null : i)} aria-expanded={aberta === i}
                      title={aberta === i ? "Esconder a conta" : `Ver a conta de ${r.rotulo}`} aria-label={`Ver a conta de ${r.rotulo}`}
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${aberta === i ? "bg-[#d97021] text-white" : "text-[#d97021] hover:bg-orange-50"}`}>
                      <Calculator className="h-3.5 w-3.5" />
                    </button>
                  )}
                </td>
              </tr>,
              aberta === i && r.detalhe ? (
                <tr key={`${i}-d`} className="border-b border-slate-100">
                  <td colSpan={3}><DetalheLinha detalhe={r.detalhe} valor={r.valor} rotulo={r.rotulo} /></td>
                </tr>
              ) : null,
            ]
          })}
        </tbody>
      </table>
    </div>
  )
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

      {listas.map((l, k) => <TabelaLista key={k} titulo={l.titulo} linhas={l.linhas} />)}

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
