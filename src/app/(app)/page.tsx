import { createClient, obterUsuario } from "@/utils/supabase/server"
import { PainelAdmin } from "./painel/painel-admin"
import { PainelVendedor } from "./painel/painel-vendedor"
import { PainelLogistica } from "./painel/painel-logistica"
import { Saudacao } from "./painel/ui"
import { lerFiltros } from "@/lib/painel/filtros"

export const dynamic = 'force-dynamic'
export const revalidate = 0

/** Painel inicial: cada cargo vê o que importa para o trabalho dele */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createClient()
  const user = await obterUsuario()
  const cargo = String(user?.user_metadata?.cargo || 'Visualizador')
  const nome = String(user?.user_metadata?.nome || user?.email?.split('@')[0] || 'você')

  if (!user) return null
  if (cargo === 'Administrador') return <PainelAdmin supabase={supabase} nome={nome} filtros={lerFiltros(await searchParams)} />
  if (cargo === 'Vendedor' || cargo === 'SDR') return <PainelVendedor supabase={supabase} userId={user.id} nome={nome} sdr={cargo === 'SDR'} />
  if (cargo === 'Logística') return <PainelLogistica supabase={supabase} nome={nome} />
  return (
    <div className="flex flex-col gap-6">
      <Saudacao nome={nome} subtitulo="Use o menu ao lado para abrir as telas liberadas para você." />
    </div>
  )
}
