"use server"

import { revalidatePath } from "next/cache"
import { createAdminClient, createClient, obterUsuario } from "@/utils/supabase/server"
import { lerPedidosVendaSensio, type PedidoVendaSensio } from "@/lib/pedido-sensio-xlsx"
import { registrarOrcamentoNoLead } from "./crm"
import { medidasDosItens, parametrosDasMedidas, type MedidasEstufa } from "@/lib/medidas-estufa"

type Resultado<T = undefined> = { ok: true; dados: T } | { ok: false; erro: string }

/** Vendedor ou administrador, e o lead precisa estar visível para o usuário */
async function conferirAcesso(leadId: string) {
  const user = await obterUsuario()
  if (!user) throw new Error("Usuário não autenticado")
  const cargo = user.user_metadata?.cargo
  if (cargo !== "Vendedor" && cargo !== "Administrador") throw new Error("Só vendedor ou administrador pode importar pedidos do Sensio.")
  const supabase = await createClient()
  const { data: lead } = await supabase.from("crm_leads").select("id, cliente_id, vendedor_id, titulo").eq("id", leadId).maybeSingle()
  if (!lead) throw new Error("Lead não encontrado (ou você não tem acesso a ele).")
  return { user, lead }
}

export type PreviaPedidoSensio = {
  pedidos: (PedidoVendaSensio & { jaImportado: boolean; codigosNovos: string[]; medidas: MedidasEstufa | null })[]
  clienteDoLead: string | null
}

/** Lê o arquivo e devolve os pedidos para conferir antes de importar */
export async function lerArquivoPedidoSensio(leadId: string, formData: FormData): Promise<Resultado<PreviaPedidoSensio>> {
  try {
    const { lead } = await conferirAcesso(leadId)
    const file = formData.get("file") as File | null
    if (!file) throw new Error("Nenhum arquivo enviado")
    const pedidos = lerPedidosVendaSensio(Buffer.from(await file.arrayBuffer()))
    const admin = await createAdminClient()

    const codigos = Array.from(new Set(pedidos.flatMap(p => p.itens.map(i => i.codigo))))
    const existentes = new Set<string>()
    for (let i = 0; i < codigos.length; i += 300) {
      const { data } = await admin.from("produtos").select("codigo").in("codigo", codigos.slice(i, i + 300))
      for (const p of data || []) existentes.add(String(p.codigo))
    }
    const { data: jaNoLead } = await admin.from("orcamentos").select("parametros_utilizados").eq("lead_id", leadId)
    const importados = new Set((jaNoLead || []).map(o => String((o.parametros_utilizados as Record<string, unknown> | null)?.pedido_sensio ?? "")).filter(Boolean))
    let clienteDoLead: string | null = null
    if (lead.cliente_id) {
      const { data: c } = await admin.from("clientes").select("nome").eq("id", lead.cliente_id).maybeSingle()
      clienteDoLead = c?.nome || null
    }
    return {
      ok: true,
      dados: {
        clienteDoLead,
        pedidos: pedidos.map(p => ({
          ...p,
          jaImportado: !!p.codigo && importados.has(p.codigo),
          codigosNovos: Array.from(new Set(p.itens.filter(i => !existentes.has(i.codigo)).map(i => i.codigo))),
          // medidas da estufa estimadas pelos produtos (o vendedor confere na negociação)
          medidas: medidasDosItens(p.itens),
        })),
      },
    }
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) }
  }
}

/** Cria o orçamento do lead com os itens e preços do pedido do Sensio */
export async function importarPedidoSensio(leadId: string, pedido: PedidoVendaSensio, opcoes: {
  /** o vendedor diz: estufa (medidas, cultura, proposta) ou insumos (só materiais) */
  tipo: "estufa" | "insumos"
  /** o pedido passa a ser o orçamento do lead */
  orcamentoDoLead?: boolean
} = { tipo: "insumos" }): Promise<Resultado<{ orcamentoId: string }>> {
  try {
    const { user, lead } = await conferirAcesso(leadId)
    const itens = (pedido.itens || []).map(i => ({
      codigo: String(i.codigo).trim(), descricao: String(i.descricao || "").trim(), unidade: String(i.unidade || "un").trim() || "un",
      preco: Math.round((Number(i.preco) || 0) * 100) / 100, quantidade: Number(i.quantidade) || 0,
    })).filter(i => i.codigo && i.quantidade > 0 && isFinite(i.preco))
    if (!itens.length) throw new Error("O pedido não tem itens.")
    const admin = await createAdminClient()

    // 1) produtos que ainda não existem no cadastro (com o nome e o preço do pedido)
    const codigos = Array.from(new Set(itens.map(i => i.codigo)))
    const existentes = new Set<string>()
    for (let i = 0; i < codigos.length; i += 300) {
      const { data, error } = await admin.from("produtos").select("codigo").in("codigo", codigos.slice(i, i + 300))
      if (error) throw new Error(error.message)
      for (const p of data || []) existentes.add(String(p.codigo))
    }
    const novos = codigos.filter(c => !existentes.has(c)).map(c => {
      const i = itens.find(x => x.codigo === c)!
      return { codigo: c, descricao: i.descricao || `Produto ${c}`, unidade: i.unidade, preco_unitario: i.preco }
    })
    if (novos.length) {
      const { error } = await admin.from("produtos").insert(novos)
      if (error) throw new Error(`Erro ao cadastrar produtos novos: ${error.message}`)
    }

    // 2) cliente: o do lead; se o lead não tem, cria com os dados do pedido e liga ao lead
    let clienteId = lead.cliente_id as string | null
    if (!clienteId) {
      const nome = (pedido.cliente || lead.titulo || "Cliente do Sensio").trim()
      const uf = (pedido.endereco.match(/\b([A-Z]{2})\s*$/) || [])[1] || null
      const { data: c, error } = await admin.from("clientes").insert({
        nome, endereco: pedido.endereco || null, cidade_uf: uf, vendedor_id: lead.vendedor_id || user.id,
      }).select("id").single()
      if (error) throw new Error(`Erro ao cadastrar o cliente: ${error.message}`)
      clienteId = c.id as string
      await admin.from("crm_leads").update({ cliente_id: clienteId }).eq("id", leadId)
    }

    // 3) orçamento (tipo insumos: lista de itens com quantidade) + itens
    const valorTotal = Math.round(itens.reduce((s, i) => s + Math.round(i.preco * i.quantidade * 100) / 100, 0) * 100) / 100
    // desconto dado no Sensio (o "Valor Total" dos itens já vem com ele): vai para o desconto do orçamento,
    // que é o mesmo da negociação e da proposta
    const totalSensio = (pedido.itens || []).reduce((s, i) => s + (Number(i.total) || 0), 0)
    const desconto = Math.max(0, Math.round(((Number(pedido.desconto) || 0) || (totalSensio > 0 ? valorTotal - totalSensio : 0)) * 100) / 100)
    const ehEstufa = opcoes.tipo === "estufa"
    const medidas = ehEstufa ? medidasDosItens(itens) : null
    const dados: Record<string, unknown> = {
      cliente_id: clienteId,
      vendedor_id: lead.vendedor_id || user.id,
      lead_id: leadId,
      status: "Rascunho",
      valor_total: valorTotal,
      tipo: "insumos",
      parametros_utilizados: {
        tipo_orcamento: "insumos", origem: "sensio",
        pedido_sensio: pedido.codigo || null, pedido_sensio_data: pedido.data || null,
        pedido_sensio_status: pedido.status || null, pedido_sensio_vendedor: pedido.vendedor || null,
        pedido_sensio_cliente: pedido.cliente || null,
        pedido_tipo: ehEstufa ? "estufa" : "insumos",
        // medidas estimadas pelos produtos: a negociação pede para o vendedor conferir
        ...(medidas ? { ...parametrosDasMedidas(medidas), medidas_origem: "sensio" } : {}),
      },
      ...(desconto >= 0.01 && desconto < valorTotal ? { desconto } : {}),
    }
    let { data: orc, error: errOrc } = await admin.from("orcamentos").insert(dados).select("id").single()
    if (errOrc && /tipo/.test(errOrc.message) && /column|schema cache/i.test(errOrc.message)) {
      const { tipo: _t, ...resto } = dados
      ;({ data: orc, error: errOrc } = await admin.from("orcamentos").insert(resto).select("id").single())
    }
    if (errOrc || !orc) throw new Error(`Erro ao criar o orçamento: ${errOrc?.message}`)
    const orcamentoId = orc.id as string
    const { error: errItens } = await admin.from("orcamento_itens").insert(itens.map(i => ({
      orcamento_id: orcamentoId, produto_codigo: i.codigo, posicao_id: null, descricao_customizada: null,
      quantidade: i.quantidade, unidade: i.unidade, preco_unitario: i.preco,
      valor_total: Math.round(i.preco * i.quantidade * 100) / 100, origem: "manual",
    })))
    if (errItens) {
      await admin.from("orcamentos").delete().eq("id", orcamentoId)
      throw new Error(`Erro ao gravar os itens: ${errItens.message}`)
    }

    // 4) histórico do lead (e valor do negócio, se ainda não tinha) — o valor já com o desconto
    await registrarOrcamentoNoLead(leadId, orcamentoId, Math.round((valorTotal - (Number(dados.desconto) || 0)) * 100) / 100)
    if (opcoes.orcamentoDoLead) {
      // vira o orçamento do lead (o valor do negócio acompanha)
      const liquido = Math.round((valorTotal - (Number(dados.desconto) || 0)) * 100) / 100
      const { data: l0 } = await admin.from("crm_leads").select("status").eq("id", leadId).maybeSingle()
      await admin.from("crm_leads").update({ orcamento_principal_id: orcamentoId, ...(l0?.status === "aberto" ? { valor_estimado: liquido } : {}) }).eq("id", leadId)
    }
    // dados do lead que faltam: área da estufa, cidade e UF do endereço do pedido
    const { data: l } = await admin.from("crm_leads").select("area_m2, cidade, uf").eq("id", leadId).maybeSingle()
    if (l) {
      const campos: Record<string, unknown> = {}
      if (medidas && !Number(l.area_m2)) campos.area_m2 = Math.round(medidas.n_modulos * medidas.largura_modulo * medidas.comprimento_estufa)
      // endereço do Sensio: "Rua X, 10 - Bairro - Cidade - PR"
      const partes = String(pedido.endereco || "").split(" - ").map(t => t.trim()).filter(Boolean)
      const uf = partes.length && /^[A-Z]{2}$/.test(partes[partes.length - 1]) ? partes[partes.length - 1] : null
      const cidade = uf && partes.length >= 3 ? partes[partes.length - 2] : null
      if (uf && !l.uf) campos.uf = uf
      if (cidade && !l.cidade) campos.cidade = cidade
      if (Object.keys(campos).length) await admin.from("crm_leads").update(campos).eq("id", leadId)
    }
    revalidatePath(`/crm/lead/${leadId}`)
    revalidatePath("/orcamentos")
    return { ok: true, dados: { orcamentoId } }
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : String(e) }
  }
}
