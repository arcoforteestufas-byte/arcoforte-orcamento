"use client"

import { useEffect, useRef, useState } from "react"
import { createClient } from "@/utils/supabase/client"
import { useRouter } from "next/navigation"
import { useSettings } from "@/contexts/SettingsContext"
import { construirDadosJsonParaPDF } from "@/utils/construir-dados-pdf"
import { formatadorMoeda } from "@/utils/formatters"
import { ItemOrcamento } from "@/utils/engine"
import { Loader2, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { construirVariaveisDocx } from "@/utils/construir-variaveis-docx"
import { preencherDocxTemplate } from "@/utils/preencher-docx"
import { uploadArquivoParaAssets } from "@/utils/upload-asset"
import { freteLiquidoOrcamento, totalLiquidoOrcamento } from "@/lib/orcamento-totais"
import { comprimentoDaEstufa, descricaoSugerida, especificacoesDosItens } from "@/lib/proposta-especificacoes"
import { registrarPropostaGerada } from "@/app/actions/crm"

// Textos técnicos fixos (fundação, altura do arco, travessa). As especificações dos
// produtos (arco, postes, filme, tela, calha, esticadores...) saem da lista de materiais
// do orçamento: a proposta mostra exatamente o que foi orçado.
const TEXTO_FIXO = {
  profundidadeFundacao: '0,80 metr.',
  alturaArco: '1,80',
  materialTravessa: 'tubo retangular 50/30',
}

const dataBR = (d: Date) => d.toLocaleDateString('pt-BR')
// "2026-12-16" vira 16/12/2026 (sem cair para o dia anterior pelo fuso)
const isoBR = (iso: string) => dataBR(new Date(String(iso).slice(0, 10) + 'T12:00:00'))

// Proposta gerada a partir de um orçamento: diferente da "Nova Proposta Avulsa"
// (que pede tudo no formulário porque não tem de onde puxar), aqui os dados já
// existem no orçamento — então o sistema só pega e gera, sem mostrar formulário.
export function PropostaClient({ orcamento, itens }: { orcamento: any, itens: ItemOrcamento[] }) {
  const { settings, isLoading } = useSettings()
  const [erro, setErro] = useState<string | null>(null)
  const router = useRouter()
  const jaGerou = useRef(false)

  useEffect(() => {
    if (isLoading || jaGerou.current) return
    jaGerou.current = true
    gerar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading])

  const gerar = async () => {
    setErro(null)
    try {
      // parametros_utilizados usa as mesmas chaves (nome_tecnico) da tabela
      // parametros_estufa: n_modulos, largura_modulo, n_vaos, vao, pe_direito, etc.
      const param = orcamento.parametros_utilizados || {}
      const total = totalLiquidoOrcamento(orcamento)

      const optB_trigger = 'A SER PAGO VIA PIX NA ASSINATURA'
      const isVarianteB = orcamento.forma_pagamento && orcamento.forma_pagamento.includes(optB_trigger)

      const nModulos = Number(param.n_modulos) || undefined
      const larguraModulo = Number(param.largura_modulo) || undefined
      const nVaos = Number(param.n_vaos) || undefined
      const vao = Number(param.vao) || undefined
      const peDireito = param.pe_direito !== undefined && param.pe_direito !== null && param.pe_direito !== '' ? String(param.pe_direito) : ''

      const larguraTotalNum = (nModulos && larguraModulo) ? nModulos * larguraModulo : undefined
      // comprimento real: com último vão menor (ex.: 12 vãos de 4 m + 1 de 2 m = 50 m)
      const compr = comprimentoDaEstufa(param)
      const comprimentoTotalNum = compr.total || undefined
      const areaTotalNum = (larguraTotalNum && comprimentoTotalNum) ? Math.round(larguraTotalNum * comprimentoTotalNum * 100) / 100 : undefined
      const specs = especificacoesDosItens(itens)

      // emissão = hoje; validade = a combinada, senão o padrão do vendedor (ou 5 dias)
      const hoje = new Date()
      const diasPadrao = Number(orcamento.usuarios?.dias_validade_padrao) || 5
      const validadePadrao = new Date(hoje.getTime() + diasPadrao * 86400000)
      const cli = orcamento.clientes || {}
      const contato = cli.contato && cli.contato !== cli.nome ? cli.contato : ''

      const formData = {
        vendedorNome: orcamento.usuarios?.nome || '',
        vendedorTelefone: orcamento.usuarios?.telefone || '',
        orcamentoId: orcamento.numero_pedido || orcamento.id.split('-')[0].toUpperCase(),
        dataEmissao: dataBR(hoje),
        dataValidade: orcamento.data_validade ? isoBR(orcamento.data_validade) : dataBR(validadePadrao),
        clienteNome: cli.nome || '',
        clienteNomeFantasia: cli.nome_fantasia || '',
        clienteContato: [contato, cli.telefone].filter(Boolean).join(' · '),
        clienteTelefone: orcamento.clientes?.telefone || '',
        clienteEmail: orcamento.clientes?.email || '',
        clienteEndereco: orcamento.clientes?.endereco || '',
        clienteCidade: orcamento.clientes?.cidade_uf || '',
        clienteDocumento: orcamento.clientes?.documento || '',

        cultura: orcamento.cultura || '',
        descricaoProposta: (orcamento.descricao_proposta || '').trim() || descricaoSugerida(param, orcamento.cultura),
        larguraTotal: larguraTotalNum?.toString() || '',
        tamanhoArco: larguraModulo?.toString() || '',
        comprimentoTotal: comprimentoTotalNum?.toString() || '',
        distanciaArcos: vao?.toString() || '',
        largura: (larguraTotalNum && larguraModulo) ? `${nModulos} VÃO ${larguraModulo} MT` : '',
        comprimento: compr.texto,
        modulos: nModulos?.toString() || '',
        alturaLateral: peDireito,
        alturaCentral: '',
        areaTotal: areaTotalNum?.toString() || '',
        croquiUrl: param.croqui_url || '',

        ...TEXTO_FIXO,
        ...specs,

        valorEstrutura: (orcamento.valor_total || 0).toString(),
        valorTotal: total.toString(),
        frete: freteLiquidoOrcamento(orcamento) > 0 ? String(freteLiquidoOrcamento(orcamento)) : 'INCLUSO',
        prazoEntrega: orcamento.prazo_entrega || '45',
        variantePagamento: isVarianteB ? 'B' : 'A',
        // o que foi combinado na negociação (ex.: "À vista no PIX — R$ 55.478,34")
        formaPagamento: (orcamento.forma_pagamento || '').trim(),
        desconto: Number(orcamento.desconto) || 0,
        outrasDespesas: Number(orcamento.outras_despesas) || 0,
      }

      const supabase = createClient()

      const itensMapeados = (itens || []).map((i: any) => ({
        codigo: i.produto_codigo,
        nome: i.produto_descricao,
        qtd: `${i.quantidade_final} ${i.unidade}`,
        unitStr: formatadorMoeda.format(i.preco_unitario || 0),
        totalStr: formatadorMoeda.format(i.valor_total || 0)
      }))

      const dadosResolvidos = construirDadosJsonParaPDF(formData, settings, itensMapeados)

      const textoGerado = `# Proposta para ${formData.clienteNome}\n\nGerada automaticamente a partir do orçamento #${orcamento.id.split('-')[0].toUpperCase()}.`

      // Se tem um modelo Word configurado, preenche ele também e guarda o
      // arquivo .docx pronto pra download.
      let arquivoDocxUrl: string | null = null
      if (settings.modelo_word_url) {
        const formatCurrency = (v: any) => formatadorMoeda.format(Number(String(v ?? '').replace(',', '.')) || 0)
        const variaveisDocx = construirVariaveisDocx(formData, itensMapeados, formatCurrency)

        const templateResp = await fetch(settings.modelo_word_url)
        if (!templateResp.ok) throw new Error('Não foi possível baixar o modelo Word configurado em Configurações → Proposta.')
        const templateBuffer = await templateResp.arrayBuffer()

        const docxBlob = preencherDocxTemplate(templateBuffer, variaveisDocx)
        const nomeArquivo = `proposta_${orcamento.id}_${Date.now()}.docx`

        arquivoDocxUrl = await uploadArquivoParaAssets(docxBlob, nomeArquivo, true)
      }

      const { data, error } = await supabase.from('propostas').insert({
        orcamento_id: orcamento.id,
        cliente_nome: formData.clienteNome,
        valor_total: Number(formData.valorTotal) || 0,
        texto_conteudo: textoGerado,
        dados_json: dadosResolvidos,
        arquivo_docx_url: arquivoDocxUrl,
        status: 'Gerada'
      }).select().single()

      if (error) throw error

      if (data) {
        // fica no histórico do lead (se falhar, a proposta já está salva: segue)
        await registrarPropostaGerada(data.id).catch(() => null)
        // replace: o "voltar" do navegador não passa de novo por aqui (não gera proposta repetida)
        router.replace(`/propostas/${data.id}`)
      }
    } catch (err: any) {
      console.error('Erro ao gerar proposta:', err)
      setErro(err.message || 'Erro desconhecido ao gerar a proposta.')
      jaGerou.current = false
    }
  }

  if (erro) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-20 text-center">
        <AlertTriangle className="h-10 w-10 text-red-500" />
        <h2 className="text-2xl font-bold tracking-tight">Não foi possível gerar a proposta</h2>
        <p className="text-muted-foreground max-w-md">{erro}</p>
        <Button className="bg-[#d97021] hover:bg-[#c3631b] text-white" onClick={gerar}>
          Tentar novamente
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-24 text-center">
      <Loader2 className="h-10 w-10 text-[#d97021] animate-spin" />
      <h2 className="text-xl font-semibold text-slate-700">Gerando proposta comercial...</h2>
      <p className="text-muted-foreground text-sm">
        Usando os dados do orçamento #{orcamento.id.split('-')[0].toUpperCase()}.
      </p>
    </div>
  )
}
