// Pedido do Sensio COM PREÇOS, para virar orçamento do lead no CRM.
// (src/lib/pedido-sensio.ts é outro: lê o pedido para a entrega, com pesos e sem preços.)
import * as XLSX from "xlsx"
import { numeroBR } from "./tabela-preco"

export type ItemPedidoVendaSensio = { codigo: string; descricao: string; unidade: string; preco: number; quantidade: number; total: number; obs: string }
export type PedidoVendaSensio = {
  codigo: string
  status: string
  data: string
  cliente: string
  endereco: string
  vendedor: string
  itens: ItemPedidoVendaSensio[]
  /** total a pagar (soma do "Valor Total" dos itens, menos o desconto do pedido) */
  total: number
  /** soma de preço × quantidade, antes dos descontos */
  bruto: number
  /** desconto dado no Sensio: nos itens (preço × qtd maior que o valor total) e/ou no pedido */
  desconto: number
}

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()

/** Data do Excel (número) ou texto "dd/mm/aaaa" → "dd/mm/aaaa" */
function dataTexto(v: unknown) {
  if (typeof v === "number" && v > 20000) {
    const d = XLSX.SSF.parse_date_code(v)
    if (d) return `${String(d.d).padStart(2, "0")}/${String(d.m).padStart(2, "0")}/${d.y}`
  }
  return String(v ?? "").trim()
}

/**
 * Lê a "Planilha de Venda" exportada do Sensio.
 * Formato: cabeçalho (Código, Status, Data, Cliente, Endereço, Vendedor, Código Item, Item, UN, Valor Unitário, Quantidade, Valor Total, Obs do item),
 * uma linha com os dados do pedido e, abaixo, uma linha por item. Pode ter vários pedidos no mesmo arquivo.
 */
export function lerPedidosVendaSensio(buffer: Buffer | ArrayBuffer): PedidoVendaSensio[] {
  const wb = XLSX.read(buffer, { type: buffer instanceof ArrayBuffer ? "array" : "buffer" })
  for (const aba of wb.SheetNames) {
    const m = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[aba], { header: 1, defval: null, raw: true })
    const iCab = m.findIndex((l, i) => i < 30 && (l || []).some(c => norm(c) === "codigo item") && (l || []).some(c => norm(c) === "quantidade"))
    if (iCab < 0) continue
    const cab = (m[iCab] || []).map(norm)
    const col = (...nomes: string[]) => cab.findIndex(c => nomes.includes(c))
    const c = {
      pedido: col("codigo", "pedido", "numero"), status: col("status"), data: col("data"), cliente: col("cliente"),
      endereco: col("endereco"), vendedor: col("vendedor"), item: col("codigo item"), descricao: col("item", "descricao"),
      un: col("un", "unidade"), preco: col("valor unitario", "preco unitario"), qtd: col("quantidade", "qtd"),
      total: col("valor total", "total"), obs: col("obs do item", "obs", "observacao"),
      desconto: col("desconto", "valor desconto", "desconto r$", "vlr desconto", "desc"),
    }
    const v = (l: unknown[], i: number) => (i >= 0 ? l[i] : null)
    const pedidos: PedidoVendaSensio[] = []
    let atual: PedidoVendaSensio | null = null
    for (const l of m.slice(iCab + 1)) {
      if (!l || !l.some(x => x !== null && String(x).trim() !== "")) continue
      const codItem = String(v(l, c.item) ?? "").trim()
      const codPedido = String(v(l, c.pedido) ?? "").trim()
      if (codPedido && !codItem) {
        atual = {
          codigo: codPedido, status: String(v(l, c.status) ?? "").trim(), data: dataTexto(v(l, c.data)),
          cliente: String(v(l, c.cliente) ?? "").trim(), endereco: String(v(l, c.endereco) ?? "").replace(/\s+-\s+-\s+/g, " - ").trim(),
          vendedor: String(v(l, c.vendedor) ?? "").trim(), itens: [], total: 0, bruto: 0,
          // desconto no pedido inteiro (na linha do pedido)
          desconto: Math.max(0, numeroBR(v(l, c.desconto)) ?? 0),
        }
        pedidos.push(atual)
        continue
      }
      if (!codItem) continue
      if (!atual) { atual = { codigo: "", status: "", data: "", cliente: "", endereco: "", vendedor: "", itens: [], total: 0, bruto: 0, desconto: 0 }; pedidos.push(atual) }
      const quantidade = numeroBR(v(l, c.qtd)) ?? 0
      const preco = numeroBR(v(l, c.preco)) ?? 0
      const descItem = Math.max(0, numeroBR(v(l, c.desconto)) ?? 0)
      const total = numeroBR(v(l, c.total)) ?? Math.round((preco * quantidade - descItem) * 100) / 100
      if (quantidade <= 0) continue
      atual.itens.push({
        codigo: codItem, descricao: String(v(l, c.descricao) ?? "").replace(/\s+/g, " ").trim(), unidade: String(v(l, c.un) ?? "un").trim() || "un",
        preco: Math.round(preco * 100) / 100, quantidade, total: Math.round(total * 100) / 100, obs: String(v(l, c.obs) ?? "").trim(),
      })
    }
    for (const p of pedidos) {
      const r2 = (n: number) => Math.round(n * 100) / 100
      p.bruto = r2(p.itens.reduce((s, i) => s + r2(i.preco * i.quantidade), 0))
      const liquidoItens = r2(p.itens.reduce((s, i) => s + i.total, 0))
      // desconto nos itens: o "Valor Total" do Sensio já vem com o desconto
      const descItens = Math.max(0, r2(p.bruto - liquidoItens))
      p.desconto = r2((descItens >= 0.01 ? descItens : 0) + p.desconto)
      p.total = r2(p.bruto - p.desconto)
    }
    const comItens = pedidos.filter(p => p.itens.length)
    if (comItens.length) return comItens
  }
  throw new Error("Não reconheci a planilha. Exporte do Sensio pela tela do pedido (Planilha de Venda): ela precisa ter as colunas Código Item, Item, Quantidade e Valor Unitário.")
}
