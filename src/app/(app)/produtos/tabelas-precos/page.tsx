import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { listarTabelasPrecos } from "@/app/actions/tabelas-precos"
import { TabelasPrecosClient } from "./tabelas-precos-client"

export const dynamic = "force-dynamic"

export default async function TabelasPrecosPage() {
  const tabelas = await listarTabelasPrecos()
  return (
    <div className="flex flex-col gap-6 max-w-5xl">
      <div>
        <Link href="/produtos" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Produtos
        </Link>
        <h2 className="text-3xl font-bold tracking-tight">Tabelas de preços</h2>
        <p className="text-muted-foreground">
          Igual ao Sensio: cada tabela tem uma margem, aplicada sobre o preço de venda do produto. Ex.: À vista com 3% → R$ 105,00 vira R$ 108,15. No orçamento, o vendedor escolhe a tabela.
        </p>
      </div>
      <TabelasPrecosClient tabelas={tabelas} />
    </div>
  )
}
