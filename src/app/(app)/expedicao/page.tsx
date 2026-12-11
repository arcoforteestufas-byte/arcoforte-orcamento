import { filaExpedicao } from "@/app/actions/expedicao"
import { obterUsuario } from "@/utils/supabase/server"
import { ExpedicaoClient } from "./expedicao-client"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function ExpedicaoPage() {
  const [{ entregas, erro }, user] = await Promise.all([filaExpedicao(), obterUsuario()])
  const cargo = String(user?.user_metadata?.cargo || "")
  return <ExpedicaoClient entregas={entregas} erro={erro || null} relatorios={cargo === "Administrador" || cargo === "Logística"} />
}
