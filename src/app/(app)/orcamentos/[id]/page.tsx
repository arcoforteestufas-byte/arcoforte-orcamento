import { createClient, obterUsuario } from "@/utils/supabase/server"
import { notFound, redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import Link from "next/link"
import { ArrowLeft, Box, ChevronDown, Pencil } from "lucide-react"
import { PdfButtons } from "./pdf-buttons"
import { ItemOrcamento } from "@/utils/engine"
import { OrcamentoComercial } from "./orcamento-comercial-client"
import { CompletarClienteDialog } from "./completar-cliente-dialog"
import { ehOrcamentoInsumos } from "@/lib/tipo-orcamento"

export default async function OrcamentoViewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient()
  // Logística só consulta (abre o orçamento a partir de um lead ganho em Entregas)
  const user = await obterUsuario()
  const somenteLeitura = user?.user_metadata?.cargo === 'Logística'

  // 1. Fetch Orçamento
  const { data: orcamento, error: orcError } = await supabase
    .from('orcamentos')
    .select(`
      *,
      clientes ( nome, documento, cidade_uf, telefone, email, endereco, contato ),
      usuarios ( nome, telefone )
    `)
    .eq('id', id)
    .single()

  if (orcError || !orcamento) {
    console.error('Erro ao buscar orçamento', {
      id,
      message: orcError?.message,
      code: orcError?.code,
      details: orcError?.details,
      hint: orcError?.hint,
      temOrcamento: !!orcamento,
    })
    notFound()
  }

  // orçamento de um lead do CRM: abre direto a tela do orçamento (a parte comercial fica lá embaixo)
  if (orcamento.lead_id && !somenteLeitura) redirect(`/orcamentos/${orcamento.id}/editar?lead=${orcamento.lead_id}`)

  // 2. Fetch Itens
  const { data: itens, error: itensError } = await supabase
    .from('orcamento_itens')
    .select(`
      *,
      produtos ( descricao ),
      posicoes (
        nome,
        grupos_componentes ( nome )
      )
    `)
    .eq('orcamento_id', id)
    .order('criado_em', { ascending: true })

  // Transformar os itens do DB no formato ItemOrcamento esperado pelo PDF
  const itensFormatados: ItemOrcamento[] = (itens || []).map((item: any) => ({
    regra_id: '', // Não precisamos mais da regra aqui
    posicao_id: item.posicao_id || '',
    grupo_id: '',
    grupo_nome: item.posicoes?.grupos_componentes?.nome || 'Itens Avulsos',
    posicao_nome: item.posicoes?.nome || 'Avulso',
    produto_codigo: item.produto_codigo,
    produto_descricao: item.produtos?.descricao || 'Produto não encontrado',
    quantidade_bruta: Number(item.quantidade),
    quantidade_final: Number(item.quantidade),
    unidade: item.unidade,
    preco_unitario: Number(item.preco_unitario),
    valor_total: Number(item.valor_total),
    peso_bruto_total: 0,
    peso_liquido_total: 0,
    isManualChange: item.origem === 'manual',
    manualOriginalProduto: item.descricao_customizada?.replace('Substituiu: ', '') || ''
  }))

  const insumos = ehOrcamentoInsumos(orcamento)
  const formatadorMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
  const dataCriacao = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(orcamento.criado_em))

  return (
    <div className="flex flex-col gap-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href={orcamento.lead_id ? `/crm/lead/${orcamento.lead_id}` : "/orcamentos"} className={buttonVariants({ variant: "outline", size: "icon" })}>
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h2 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
              Detalhes do Orçamento
              <Badge variant="outline" className={insumos ? "border-sky-300 bg-sky-50 text-sky-800 text-sm" : "border-orange-300 bg-orange-50 text-orange-800 text-sm"}>
                {insumos ? "Insumos" : "Estufa"}
              </Badge>
              {orcamento.parametros_utilizados?.pedido_sensio && (
                <Badge variant="outline" className="border-slate-300 bg-slate-50 text-slate-800 text-sm">
                  Pedido Sensio {orcamento.parametros_utilizados.pedido_sensio}
                </Badge>
              )}
            </h2>
            <p className="text-muted-foreground">
              ID: #{orcamento.id.split('-')[0].toUpperCase()}
              {orcamento.lead_id && (
                <Link href={`/crm/lead/${orcamento.lead_id}`} className="ml-3 text-[#d97021] hover:underline">← Voltar ao lead</Link>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {!insumos && (
        <Link
          href={`/croquis?orc=${orcamento.id}`}
          className={buttonVariants({ variant: "outline", className: "gap-2" })}
        >
          <Box className="h-4 w-4" />
          Ver em 3D
        </Link>
        )}
        {somenteLeitura ? (
          <Badge variant="outline" className="w-fit bg-slate-50 text-slate-600">Somente leitura</Badge>
        ) : (
        <Link
          href={`/orcamentos/${orcamento.id}/editar`}
          className={buttonVariants({ variant: "default", className: "gap-2 bg-[#d97021] hover:bg-[#c3631b]" })}
        >
          <Pencil className="h-4 w-4" />
          Editar Orçamento
        </Link>
        )}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between pb-2">
            <div>
              <CardTitle>Cliente: {orcamento.clientes?.nome}</CardTitle>
              <CardDescription className="mt-1">
                {orcamento.clientes?.documento ? `Documento: ${orcamento.clientes.documento}` : "Sem documento registrado"} <br/>
                {orcamento.clientes?.cidade_uf ? `Local: ${orcamento.clientes.cidade_uf}` : "Local não informado"}
              </CardDescription>
            </div>
            <div className="flex flex-col items-end gap-2">
              <Badge variant="outline" className="bg-orange-50 text-orange-600 border-orange-200 uppercase tracking-wider">
                {orcamento.status}
              </Badge>
              {!somenteLeitura && <CompletarClienteDialog clienteId={orcamento.cliente_id} cliente={orcamento.clientes} />}
            </div>
          </CardHeader>
          <CardContent className="text-sm text-slate-500 mt-4">
            Gerado em {dataCriacao}
          </CardContent>
        </Card>

        <Card className="bg-zinc-900 text-white">
          <CardHeader>
            <CardTitle className="text-lg text-zinc-300">Resumo Financeiro</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold text-[#d97021] mt-2 mb-4">
              {formatadorMoeda.format(orcamento.valor_total)}
            </div>
            
            <PdfButtons itens={itensFormatados} orcamento={orcamento} />
          </CardContent>
        </Card>
      </div>

      <OrcamentoComercial orcamento={orcamento} somenteLeitura={somenteLeitura} />

      <details className="group flex flex-col overflow-hidden rounded-xl bg-card text-sm text-card-foreground ring-1 ring-foreground/10">
        <summary className="cursor-pointer select-none list-none flex items-center justify-between px-4 py-4 font-medium text-base [&::-webkit-details-marker]:hidden">
          <span>{insumos ? "Itens do orçamento" : "Lista de Materiais Salva"}</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-4 pb-4">
          <div className="space-y-6">
            {Array.from(new Set(itensFormatados.map(i => i.grupo_nome))).map(grupo => (
              <div key={grupo}>
                {!insumos && <h3 className="font-bold border-b pb-2 mb-3 text-slate-700">{grupo}</h3>}
                <div className="space-y-2">
                  {itensFormatados.filter(i => i.grupo_nome === grupo).map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center text-sm bg-slate-50 p-2 rounded">
                      <div>
                        <span className="font-medium">{item.produto_descricao}</span>
                        {!insumos && <span className="text-xs text-muted-foreground ml-2">({item.posicao_nome})</span>}
                        {item.isManualChange && (
                          <Badge variant="outline" className="ml-2 text-[10px] h-5 bg-orange-50 text-orange-600 border-orange-200">
                            Substituído
                          </Badge>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="font-bold">{item.quantidade_final} {item.unidade}</span>
                        <span className="text-xs text-muted-foreground block">
                          {formatadorMoeda.format(item.valor_total)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </details>
    </div>
  )
}
