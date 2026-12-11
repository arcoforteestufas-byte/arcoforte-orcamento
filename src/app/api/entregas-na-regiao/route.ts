import { NextResponse, type NextRequest } from "next/server"
import { entregasNaRegiao } from "@/app/actions/entregas"

export const dynamic = "force-dynamic"

/** Entregas indo para a região do lead. Rota GET para não segurar a troca de tela enquanto calcula. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  try {
    const r = await entregasNaRegiao(q.get("cidade"), q.get("uf"), Number(q.get("raio")) || 200, q.get("lead"))
    return NextResponse.json(r, { headers: { "Cache-Control": "private, no-store" } })
  } catch {
    return NextResponse.json({ centro: null, itens: [] })
  }
}
