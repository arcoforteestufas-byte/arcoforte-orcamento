import { createAdminClient, obterUsuario } from "@/utils/supabase/server"
import { SeloSensio } from "@/components/selo-sensio"
import { notFound } from "next/navigation"
import { OrcamentoForm } from "../../novo/orcamento-form"
import { ItemOrcamento } from "@/utils/engine"
import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { ArrowLeft, Box, Receipt } from "lucide-react"
import { anexarExplicacoes } from "@/lib/explicacoes-regras"
import { listarTabelasPrecos } from "@/app/actions/tabelas-precos"
import { InsumosForm } from "../../novo/insumos-form"
import { buscarTodosProdutosAtivos } from "@/lib/produtos-todos"
import { ehOrcamentoInsumos } from "@/lib/tipo-orcamento"
import { SecaoComercial } from "../secao-comercial"

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const revalidate = 0

export default async function EditarOrcamentoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabaseAdmin = await createAdminClient()

  const user = await obterUsuario()
  const cargo = user?.user_metadata?.cargo || 'Visualizador'
  const isAdministrador = cargo === 'Administrador'

  // 1. Buscar o orçamento existente
  const { data: orcamento, error: orcError } = await supabaseAdmin
    .from('orcamentos')
    .select(`
      *,
      clientes ( nome, documento, cidade_uf, telefone, email, endereco, contato ),
      usuarios ( nome, telefone )
    `)
    .eq('id', id)
    .single()

  if (orcError || !orcamento) {
    console.error('Erro ao buscar orçamento para edição:', { id, orcError })
    notFound()
  }

  // 2. Buscar os itens do orçamento
  const { data: itens } = await supabaseAdmin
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

  const itensFormatados: ItemOrcamento[] = (itens || []).map((item: any) => ({
    regra_id: '',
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

  // 3. Buscar parâmetros, produtos, regras e clientes
  const { data: parametrosDef } = await supabaseAdmin
    .from('parametros_estufa')
    .select('*')
    .eq('ativo', true)
    .order('criado_em', { ascending: true })

  const { data: produtos } = await supabaseAdmin
    .from('produtos')
    .select('*')
    .eq('ativo', true)

  const { data: regras } = await supabaseAdmin
    .from('regras_calculo')
    .select(`
      id, posicao_id, produto_codigo, formula_quantidade, condicao_aplicabilidade,
      unidade_medida, regra_arredondamento, margem_perda,
      posicoes (nome, grupo_id, grupos_componentes (nome, ordem))
    `)
    .eq('ativo', true)

  const regrasComExplicacao = await anexarExplicacoes(supabaseAdmin, regras as any[])

  let clientesQuery = supabaseAdmin
    .from('clientes')
    .select('id, nome, documento, cidade_uf')
    .order('nome', { ascending: true })

  if (!isAdministrador && user) {
    clientesQuery = clientesQuery.eq('vendedor_id', user.id)
  }

  const { data: clientes } = await clientesQuery

  const tabelasPreco = (await listarTabelasPrecos(true)).map(t => ({ id: t.id, nome: t.nome, padrao: t.padrao, margem: t.margem }))

  if (ehOrcamentoInsumos(orcamento)) {
    return (
      <div className="flex flex-col gap-6 max-w-6xl mx-auto w-full">
        <div className="flex items-center gap-4">
          <Link href={orcamento.lead_id ? `/crm/lead/${orcamento.lead_id}` : `/orcamentos/${orcamento.id}`} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label={orcamento.lead_id ? "Voltar ao lead" : "Voltar ao orçamento"}>
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-3xl font-bold tracking-tight">
              {orcamento.parametros_utilizados?.pedido_tipo === "estufa" ? "Orçamento de estufa" : "Orçamento de insumos"} #ORC-{orcamento.id.split('-')[0].toUpperCase()}
              <SeloSensio parametros={orcamento.parametros_utilizados} className="text-sm" />
            </h2>
            <p className="text-muted-foreground">Cliente, produtos e quantidades. Mais abaixo: proposta, frete e formas de pagamento.</p>
          </div>
        </div>
        <InsumosForm
          produtos={(await buscarTodosProdutosAtivos(supabaseAdmin)) as any}
          clientes={clientes || []}
          tabelasPreco={tabelasPreco}
          orcamentoInicial={{
            id: orcamento.id,
            cliente_id: orcamento.cliente_id,
            tabela_preco_id: orcamento.tabela_preco_id ?? null,
            tabela_preco_margem: orcamento.tabela_preco_margem != null ? Number(orcamento.tabela_preco_margem) : null,
            lead_id: orcamento.lead_id ?? null,
            itens: itensFormatados.map(i => ({
              produto_codigo: i.produto_codigo, produto_descricao: i.produto_descricao, unidade: i.unidade,
              quantidade: i.quantidade_final, preco_unitario: i.preco_unitario,
            })),
          }}
        />
        <SecaoComercial orcamento={orcamento} itens={itensFormatados} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6 max-w-5xl lg:max-w-none mx-auto">
      <div className="flex flex-wrap items-center gap-4">
        <Link href={orcamento.lead_id ? `/crm/lead/${orcamento.lead_id}` : `/orcamentos/${orcamento.id}`} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label={orcamento.lead_id ? "Voltar ao lead" : "Voltar ao orçamento"}>
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <h2 className="text-3xl font-bold tracking-tight">
            Orçamento de estufa #ORC-{orcamento.id.split('-')[0].toUpperCase()}
          </h2>
          <p className="text-muted-foreground">
            Medidas, acessórios e lista de materiais. Mais abaixo: proposta, frete e formas de pagamento.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="#comercial" className={buttonVariants({ variant: "outline", className: "gap-2" })}>
            <Receipt className="h-4 w-4" /> Proposta e fechamento
          </a>
          <Link href={`/croquis?orc=${orcamento.id}`} className={buttonVariants({ variant: "outline", className: "gap-2" })}>
            <Box className="h-4 w-4" /> Ver em 3D
          </Link>
        </div>
      </div>

      <OrcamentoForm
        parametrosDef={parametrosDef || []}
        regras={regrasComExplicacao as any}
        produtos={produtos || []}
        clientes={clientes || []}
        tabelasPreco={tabelasPreco}
        orcamentoInicial={{
          id: orcamento.id,
          cliente_id: orcamento.cliente_id,
          tabela_preco_id: orcamento.tabela_preco_id ?? null,
          tabela_preco_margem: orcamento.tabela_preco_margem != null ? Number(orcamento.tabela_preco_margem) : null,
          lead_id: orcamento.lead_id ?? null,
          status: orcamento.status,
          parametros_utilizados: orcamento.parametros_utilizados || {},
          itens: itensFormatados
        }}
      />
      <SecaoComercial orcamento={orcamento} itens={itensFormatados} />
    </div>
  )
}

