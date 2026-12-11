import { NextResponse } from "next/server"
import { resumoPrazos } from "@/app/actions/entregas"

export const dynamic = "force-dynamic"

/**
 * Alerta de prazos do menu (item Entregas).
 * É uma rota comum (GET), e não uma "server action": as server actions entram na mesma
 * fila da navegação do Next, e enquanto esta conta roda (ela lê todas as vendas fechadas)
 * a troca de tela ficava esperando.
 */
export async function GET() {
  try {
    return NextResponse.json(await resumoPrazos(), { headers: { "Cache-Control": "private, no-store" } })
  } catch {
    return NextResponse.json(null)
  }
}
