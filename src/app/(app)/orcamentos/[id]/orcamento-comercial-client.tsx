"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { createClient } from "@/utils/supabase/client"
import { Checkbox } from "@/components/ui/checkbox"
import { Save, Loader2, Calculator } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { CalculadoraFrete, type DestinoFrete } from "../../entregas/calculadora-frete"
import { CroquiPicker } from "./croqui-picker"
import { CulturaSelect } from "./cultura-select"
import { ehOrcamentoInsumos } from "@/lib/tipo-orcamento"
import { CondicoesPagamentoEditor } from "@/components/condicoes-pagamento-editor"
import { totalLiquidoOrcamento } from "@/lib/orcamento-totais"
import { diferencaCondicoes, lerCondicoes, resumoCondicoes, type PartePagamento } from "@/lib/condicoes-pagamento"

// Helpers de data em horário local, pra não sofrer o desvio de fuso
// que "new Date('YYYY-MM-DD')" (interpretado como UTC) costuma causar.
function formatISO(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function addDaysISO(dias: number) {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return formatISO(d)
}

function diffDiasDeHoje(dataISO: string) {
  const [y, m, d] = dataISO.split("-").map(Number)
  if (!y || !m || !d) return null
  const alvo = new Date(y, m - 1, d)
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)
  alvo.setHours(0, 0, 0, 0)
  return Math.round((alvo.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24))
}

function formatDataBR(dataISO: string) {
  const [y, m, d] = dataISO.split("-").map(Number)
  if (!y || !m || !d) return ""
  return new Intl.DateTimeFormat("pt-BR").format(new Date(y, m - 1, d))
}

// Endereço completo já cadastrado no cliente, pronto pra copiar como entrega
function enderecoDoCliente(orcamento: any) {
  return [orcamento.clientes?.endereco, orcamento.clientes?.cidade_uf].filter(Boolean).join(', ')
}

export function OrcamentoComercial({ orcamento, somenteLeitura = false }: { orcamento: any; somenteLeitura?: boolean }) {
  const insumos = ehOrcamentoInsumos(orcamento)
  const router = useRouter()
  const clienteEndereco = enderecoDoCliente(orcamento)

  // Se já existe um endereço de entrega salvo e ele é diferente do endereço do
  // cliente, entende que foi um endereço customizado. Senão, parte do endereço
  // do cliente por padrão (se ele tiver um cadastrado).
  const enderecoJaCustomizado = !!orcamento.endereco_entrega && orcamento.endereco_entrega !== clienteEndereco
  const [usarEnderecoCliente, setUsarEnderecoCliente] = useState<boolean>(
    !enderecoJaCustomizado && !!clienteEndereco
  )
  const [enderecoCustom, setEnderecoCustom] = useState(enderecoJaCustomizado ? orcamento.endereco_entrega : '')

  // Calculadora de frete: parte da cidade do cliente ("Cidade / UF")
  const [calcFreteAberto, setCalcFreteAberto] = useState(false)
  const [cidadeTexto, ufTexto] = String(orcamento.clientes?.cidade_uf || "").split(/\s*[/-]\s*/)
  const ufCliente = /^[A-Za-z]{2}$/.test(ufTexto || "") ? ufTexto.toUpperCase() : null
  const cidadeCliente = ufCliente ? cidadeTexto : null

  const [formData, setFormData] = useState({
    desconto: orcamento.desconto || 0,
    frete: orcamento.frete || 0,
    desconto_frete: orcamento.desconto_frete || 0,
    outras_despesas: orcamento.outras_despesas || 0,
    forma_pagamento: orcamento.forma_pagamento || "",
    tipo_frete: orcamento.tipo_frete || "",
    endereco_entrega: !enderecoJaCustomizado && clienteEndereco ? clienteEndereco : (orcamento.endereco_entrega || ""),
    data_validade: orcamento.data_validade || "",
    descricao_proposta: orcamento.descricao_proposta || "",
    cultura: orcamento.cultura || "",
    prazo_entrega: orcamento.prazo_entrega || "",
    numero_pedido: orcamento.numero_pedido || ""
  })
  // condições de pagamento (uma ou mais formas)
  const [partesPagamento, setPartesPagamento] = useState<PartePagamento[]>(() => lerCondicoes(orcamento.condicoes_pagamento))
  // cidade para onde o frete foi calculado (vira a cidade de entrega quando a venda fecha)
  const [destinoFrete, setDestinoFrete] = useState<DestinoFrete | null>(null)

  const handleUsarEnderecoClienteChange = (usar: boolean) => {
    setUsarEnderecoCliente(usar)
    if (usar) {
      setFormData(prev => ({ ...prev, endereco_entrega: clienteEndereco }))
    } else {
      setFormData(prev => ({ ...prev, endereco_entrega: enderecoCustom }))
    }
  }
  // Quantidade de dias exibida no campo (string pra aceitar input vazio enquanto digita)
  const [validadeDias, setValidadeDias] = useState<string>(
    orcamento.data_validade ? String(diffDiasDeHoje(orcamento.data_validade) ?? "") : ""
  )
  const [isSaving, setIsSaving] = useState(false)
  const [usuarioId, setUsuarioId] = useState<string | null>(null)

  // Se esse orçamento ainda não tem validade definida, puxa o último valor
  // de "dias de validade" que esse vendedor usou, pra já vir preenchido.
  useEffect(() => {
    const preencherPadraoDoVendedor = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      setUsuarioId(user.id)

      if (orcamento.data_validade) return // já tem validade definida, não sobrescreve

      const { data: usuarioRow } = await supabase
        .from('usuarios')
        .select('dias_validade_padrao')
        .eq('id', user.id)
        .single()

      const padrao = usuarioRow?.dias_validade_padrao
      if (padrao) {
        setValidadeDias(String(padrao))
        setFormData(prev => ({ ...prev, data_validade: addDaysISO(padrao) }))
      }
    }
    preencherPadraoDoVendedor()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleDiasChange = (valor: string) => {
    setValidadeDias(valor)
    const dias = parseInt(valor, 10)
    if (!isNaN(dias)) {
      setFormData(prev => ({ ...prev, data_validade: addDaysISO(dias) }))
    } else {
      setFormData(prev => ({ ...prev, data_validade: "" }))
    }
  }

  const totalItens = orcamento.valor_total || 0
  const subtotal = totalItens
  const totalLiquido = totalLiquidoOrcamento({ valor_total: subtotal, desconto: formData.desconto, frete: formData.frete, desconto_frete: formData.desconto_frete, outras_despesas: formData.outras_despesas })

  const handleSave = async () => {
    const dif = diferencaCondicoes(partesPagamento, totalLiquido)
    if (partesPagamento.length && Math.abs(dif) >= 0.01
      && !confirm(dif < 0 ? `As formas de pagamento não fecham o total: falta ${formatadorMoeda.format(-dif)}. Salvar mesmo assim?` : `As formas de pagamento passam ${formatadorMoeda.format(dif)} do total. Salvar mesmo assim?`)) return
    setIsSaving(true)
    const supabase = createClient()

    const camposCidadeFrete = destinoFrete?.cidade
      ? { frete_cidade: destinoFrete.cidade, frete_uf: destinoFrete.uf, frete_cidade_ibge: destinoFrete.ibge }
      : {}
    const montar = (comCidade: boolean) => ({
      ...(comCidade ? camposCidadeFrete : {}),
        desconto: formData.desconto,
        frete: formData.frete,
        desconto_frete: Math.min(Number(formData.frete) || 0, Number(formData.desconto_frete) || 0),
        outras_despesas: formData.outras_despesas,
        forma_pagamento: partesPagamento.length ? resumoCondicoes(partesPagamento, totalLiquido) : formData.forma_pagamento,
        condicoes_pagamento: partesPagamento.length ? partesPagamento : null,
        tipo_frete: formData.tipo_frete,
        endereco_entrega: formData.endereco_entrega,
        data_validade: formData.data_validade || null,
        descricao_proposta: formData.descricao_proposta,
        cultura: formData.cultura,
        prazo_entrega: formData.prazo_entrega,
        numero_pedido: formData.numero_pedido || null
    })
    let { error } = await supabase.from('orcamentos').update(montar(true)).eq('id', orcamento.id)
    // antes do SQL v8 as colunas da cidade do frete não existem: salva o resto
    if (error && /frete_cidade|frete_uf/.test(error.message)) {
      ;({ error } = await supabase.from('orcamentos').update(montar(false)).eq('id', orcamento.id))
    }
    // antes do SQL das condições de pagamento / do desconto no frete: grava o resto
    if (error && /condicoes_pagamento|desconto_frete/.test(error.message)) {
      const { condicoes_pagamento: _c, desconto_frete: _d, ...semNovos } = montar(false)
      const tentativa: Record<string, unknown> = /desconto_frete/.test(error.message) ? { ...semNovos, condicoes_pagamento: _c } : semNovos
      ;({ error } = await supabase.from('orcamentos').update(tentativa).eq('id', orcamento.id))
      if (error && /condicoes_pagamento/.test(error.message)) {
        delete tentativa.condicoes_pagamento
        ;({ error } = await supabase.from('orcamentos').update(tentativa).eq('id', orcamento.id))
      }
    }

    if (error) {
      setIsSaving(false)
      alert('Erro ao salvar: ' + error.message)
      return
    }

    // Lembra, por vendedor, a quantidade de dias usada agora — vira o padrão
    // pré-preenchido na próxima proposta desse vendedor.
    const dias = parseInt(validadeDias, 10)
    if (usuarioId && !isNaN(dias)) {
      await supabase
        .from('usuarios')
        .update({ dias_validade_padrao: dias })
        .eq('id', usuarioId)
    }

    setIsSaving(false)

    // Atualiza os dados do Server Component (ex: PdfButtons) sem recarregar a página inteira
    router.refresh()
  }

  const formatadorMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

  return (
    <fieldset disabled={somenteLeitura} className="grid gap-6 md:grid-cols-2 min-w-0">
      <Card>
        <CardHeader>
          <CardTitle>Detalhes Comerciais & Logística</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Descrição da Proposta</Label>
            <Textarea
              placeholder="Ex: 48L x 52C x 3A, secagem de café, 3 cortinas..."
              value={formData.descricao_proposta}
              onChange={e => setFormData({ ...formData, descricao_proposta: e.target.value })}
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label>Número do Pedido (opcional)</Label>
            <Input
              placeholder={`Em branco usa o padrão: ${orcamento.id.split('-')[0].toUpperCase()}`}
              value={formData.numero_pedido}
              onChange={e => setFormData({ ...formData, numero_pedido: e.target.value })}
            />
          </div>
          <div className="grid gap-4">
            <div className="space-y-2">
              <Label>Validade da Proposta</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  className="w-20"
                  value={validadeDias}
                  onChange={e => handleDiasChange(e.target.value)}
                  placeholder="5"
                />
                <span className="text-sm text-muted-foreground whitespace-nowrap">
                  dias{formData.data_validade ? ` — vence em ${formatDataBR(formData.data_validade)}` : ""}
                </span>
              </div>
            </div>

          </div>
          <div className="space-y-2">
            <Label>Tipo de Frete / Informações</Label>
            <Input
              placeholder="Ex: Transporte próprio por conta do destinatário"
              value={formData.tipo_frete}
              onChange={e => setFormData({ ...formData, tipo_frete: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Endereço de Entrega{!usarEnderecoCliente && <span className="text-red-500"> *</span>}</Label>
              <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
                <Checkbox
                  checked={usarEnderecoCliente}
                  onCheckedChange={(c) => handleUsarEnderecoClienteChange(!!c)}
                  disabled={!clienteEndereco}
                />
                Usar endereço do cadastro
              </label>
            </div>
            {usarEnderecoCliente ? (
              <p className="text-sm text-slate-600 border rounded-md px-3 py-2 bg-slate-50">
                {clienteEndereco || 'Cliente não tem endereço cadastrado.'}
              </p>
            ) : (
              <Input
                placeholder="Rua, número, bairro, cidade... (obrigatório)"
                value={enderecoCustom}
                onChange={e => {
                  setEnderecoCustom(e.target.value)
                  setFormData(prev => ({ ...prev, endereco_entrega: e.target.value }))
                }}
              />
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            {!insumos && (
            <div className="space-y-2">
              <Label>Cultura / Uso da Estufa</Label>
              <CulturaSelect
                value={formData.cultura}
                onChange={v => setFormData({ ...formData, cultura: v })}
              />
            </div>
            )}
            <div className="space-y-2">
              <Label>Prazo de Entrega</Label>
              <Input
                placeholder="Ex: 45 dias úteis"
                value={formData.prazo_entrega}
                onChange={e => setFormData({ ...formData, prazo_entrega: e.target.value })}
              />
            </div>
          </div>
          {!insumos && <CroquiPicker orcamentoId={orcamento.id} parametrosUtilizados={orcamento.parametros_utilizados} />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fechamento Financeiro</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <div className="flex justify-between items-center text-sm">
              <span className="text-slate-500">Subtotal dos Itens</span>
              <span className="font-medium">{formatadorMoeda.format(subtotal)}</span>
            </div>

            <div className="grid grid-cols-3 items-center gap-4">
              <Label className="text-right text-red-700">Desconto nos produtos (R$)</Label>
              <Input
                type="number" step="0.01" className="col-span-2 text-right"
                value={formData.desconto}
                onChange={e => setFormData({ ...formData, desconto: Number(e.target.value) })}
              />
            </div>

            <div className="grid grid-cols-3 items-center gap-4">
              <Label className="text-right text-blue-500">Frete (R$)</Label>
              <div className="col-span-2 flex gap-2">
                <Input
                  type="number" step="0.01" className="text-right"
                  value={formData.frete}
                  onChange={e => setFormData({ ...formData, frete: Number(e.target.value) })}
                />
                <Button type="button" variant="outline" size="icon" title="Calcular frete pela distância" onClick={() => setCalcFreteAberto(true)}>
                  <Calculator className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <Dialog open={calcFreteAberto} onOpenChange={setCalcFreteAberto}>
              <DialogContent className="sm:max-w-3xl">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2"><Calculator className="h-5 w-5 text-[#d97021]" /> Calcular frete</DialogTitle>
                  <DialogDescription>Distância por estrada desde a origem até a cidade de entrega, pela tabela de frete da logística.</DialogDescription>
                </DialogHeader>
                <CalculadoraFrete
                  orcamentoFixo={orcamento.id}
                  uf={orcamento.frete_uf || ufCliente} cidade={orcamento.frete_cidade || cidadeCliente}
                  onAplicar={(valor, descricao, destino) => {
                    setFormData(f => ({ ...f, frete: valor, tipo_frete: descricao }))
                    setDestinoFrete(destino)
                    setCalcFreteAberto(false)
                  }} />
              </DialogContent>
            </Dialog>

            <div className="grid grid-cols-3 items-center gap-4">
              <Label className="text-right text-red-700">Desconto no frete (R$)</Label>
              <div className="col-span-2 flex items-center gap-2">
                <Input
                  type="number" step="0.01" min={0} className="text-right"
                  value={formData.desconto_frete}
                  onChange={e => setFormData({ ...formData, desconto_frete: Number(e.target.value) })}
                  disabled={!Number(formData.frete)}
                />
                {Number(formData.desconto_frete) > 0 && Number(formData.frete) > 0 && (
                  <span className="shrink-0 text-xs text-slate-700">frete fica {formatadorMoeda.format(Math.max(0, Number(formData.frete) - Number(formData.desconto_frete)))}</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 items-center gap-4">
              <Label className="text-right text-slate-500">Outras Desp. (R$)</Label>
              <Input
                type="number" step="0.01" className="col-span-2 text-right"
                value={formData.outras_despesas}
                onChange={e => setFormData({ ...formData, outras_despesas: Number(e.target.value) })}
              />
            </div>

            <div className="pt-4 border-t flex justify-between items-center">
              <span className="font-bold text-lg">Total Líquido</span>
              <span className="font-black text-2xl text-[#d97021]">
                {formatadorMoeda.format(totalLiquido)}
              </span>
            </div>
          </div>

          <div className="space-y-2 border-t pt-4">
            <Label className="text-base font-bold">Formas de pagamento</Label>
            <p className="text-xs text-muted-foreground">Pode combinar mais de uma, ex.: metade no PIX e o restante em 6x no cartão de crédito.</p>
            <CondicoesPagamentoEditor partes={partesPagamento} onChange={setPartesPagamento} total={totalLiquido}
              disabled={somenteLeitura} textoAntigo={orcamento.forma_pagamento} />
          </div>

          {!somenteLeitura && (
          <Button
            className="w-full mt-4"
            onClick={handleSave}
            disabled={isSaving}
          >
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Salvar Fechamento
          </Button>
          )}
        </CardContent>
      </Card>
    </fieldset>
  )
}
