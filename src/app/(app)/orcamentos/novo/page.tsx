import { createAdminClient, obterUsuario } from "@/utils/supabase/server"
import { OrcamentoForm } from "./orcamento-form"
import { anexarExplicacoes } from "@/lib/explicacoes-regras"
import { listarTabelasPrecos } from "@/app/actions/tabelas-precos"
import { EscolherTipoOrcamento } from "./escolher-tipo"
import { TrocarTipoOrcamento } from "./trocar-tipo"
import { InsumosForm } from "./insumos-form"
import { buscarTodosProdutosAtivos } from "@/lib/produtos-todos"

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const revalidate = 0

export default async function NovoOrcamentoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const query: Record<string, string> = {}
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") query[k] = v
  // vindo de um croqui é sempre estufa; sem tipo escolhido, mostra a escolha
  const tipo = query.tipo === "insumos" ? "insumos" : (query.tipo === "estufa" || query.croqui_url || query.croqui_id) ? "estufa" : null
  if (!tipo) return <EscolherTipoOrcamento query={query} />

  const supabaseAdmin = await createAdminClient()

  const user = await obterUsuario()
  const cargo = user?.user_metadata?.cargo || 'Visualizador'
  const isAdministrador = cargo === 'Administrador'

  const { data: parametrosDef, error } = await supabaseAdmin
    .from('parametros_estufa')
    .select('*')
    .eq('ativo', true)
    .order('criado_em', { ascending: true })

  // A sincronização automática de parâmetros (syncParametrosArcoforte) foi DESLIGADA em 06/11/2026.
  // Ela rodava ao abrir esta tela e APAGAVA todo parâmetro fora de uma lista fixa no código,
  // inclusive parâmetros criados pelo Sincronizador ou pelo Pacote de Regras.
  // Agora os parâmetros vêm só do banco, e são mantidos pela tela Configurações → Pacote de Regras.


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

  if (tipo === "insumos") {
    return (
      <div className="flex flex-col gap-6 max-w-6xl mx-auto w-full">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-bold tracking-tight">Orçamento de insumos</h2>
            <p className="text-muted-foreground">Escolha os produtos e as quantidades: plástico filme, tela ou qualquer item.</p>
          </div>
          <TrocarTipoOrcamento atual="insumos" query={query} />
        </div>
        <InsumosForm produtos={(await buscarTodosProdutosAtivos(supabaseAdmin)) as any} clientes={clientes || []} tabelasPreco={tabelasPreco} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6 max-w-5xl lg:max-w-none mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Orçamento de estufa</h2>
          <p className="text-muted-foreground">
            Preencha as especificações técnicas da estufa para gerar a lista de materiais.
          </p>
        </div>
        <TrocarTipoOrcamento atual="estufa" query={query} />
      </div>

      <OrcamentoForm 
        parametrosDef={parametrosDef || []} 
        regras={regrasComExplicacao as any} 
        produtos={produtos || []} 
        clientes={clientes || []}
        tabelasPreco={tabelasPreco}
      />
    </div>
  )
}
