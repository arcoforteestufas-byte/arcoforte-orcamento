import { NextResponse } from "next/server"
import { carregarConfiguracoesServidor } from "@/app/actions/configuracoes"

export const dynamic = "force-dynamic"

/** Configurações da empresa (nome, logo, cor). Rota GET para não travar a fila de navegação. */
export async function GET() {
  try {
    return NextResponse.json(await carregarConfiguracoesServidor(), { headers: { "Cache-Control": "private, no-store" } })
  } catch {
    return NextResponse.json({ sucesso: false })
  }
}
