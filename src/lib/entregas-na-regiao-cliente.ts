import type { RegiaoDoLead } from "@/lib/entregas-types"

/** Chama a rota /api/entregas-na-regiao (fora da fila de navegação do Next). */
export async function buscarEntregasNaRegiao(cidade: string | null | undefined, uf: string | null | undefined, raio = 200, leadId?: string | null): Promise<RegiaoDoLead> {
  const q = new URLSearchParams({ cidade: cidade || "", uf: uf || "", raio: String(raio), ...(leadId ? { lead: leadId } : {}) })
  const r = await fetch(`/api/entregas-na-regiao?${q}`, { cache: "no-store" })
  if (!r.ok) throw new Error("falhou")
  return r.json()
}
