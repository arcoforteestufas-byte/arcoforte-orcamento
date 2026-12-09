"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { CheckCircle2, FileSpreadsheet, Loader2, Pencil, Star, Trash2, Upload, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  atualizarTabelaPreco, definirTabelaPadrao, excluirTabelaPreco, importarTabelaPreco, type TabelaPreco,
} from "@/app/actions/tabelas-precos"

type ArquivoFila = { arquivo: File; nome: string; padrao: boolean; status: "pendente" | "enviando" | "ok" | "erro"; msg?: string }

/** "TABELA_A_VISTA (1).xlsx" → "TABELA A VISTA" */
function nomeDoArquivo(nome: string) {
  return nome.replace(/\.xlsx?$/i, "").replace(/\s*\(\d+\)\s*$/, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim()
}

const dataBR = (s: string | null) => s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"

export function TabelasPrecosClient({ tabelas }: { tabelas: TabelaPreco[] }) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [fila, setFila] = useState<ArquivoFila[]>([])
  const [importando, setImportando] = useState(false)
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)

  const existe = (nome: string) => tabelas.find(t => t.nome.trim().toUpperCase() === nome.trim().toUpperCase())

  const adicionar = (files: FileList | null) => {
    if (!files?.length) return
    const novos = Array.from(files).filter(f => /\.xlsx?$/i.test(f.name)).map(f => {
      const nome = nomeDoArquivo(f.name)
      return { arquivo: f, nome, padrao: !!existe(nome)?.padrao, status: "pendente" as const }
    })
    if (novos.length < files.length) toast.warning("Só arquivos .xlsx são aceitos.")
    setFila(f => [...f.filter(x => x.status !== "ok"), ...novos])
    if (inputRef.current) inputRef.current.value = ""
  }

  const importar = async () => {
    setImportando(true)
    let ok = 0
    for (let i = 0; i < fila.length; i++) {
      const item = fila[i]
      if (item.status === "ok") continue
      setFila(f => f.map((x, j) => j === i ? { ...x, status: "enviando", msg: undefined } : x))
      const fd = new FormData()
      fd.append("file", item.arquivo)
      fd.append("nome", item.nome)
      fd.append("padrao", String(item.padrao))
      const r = await importarTabelaPreco(fd)
      if (r.success) ok++
      setFila(f => f.map((x, j) => j === i ? { ...x, status: r.success ? "ok" : "erro", msg: r.success ? r.message : r.error } : x))
    }
    setImportando(false)
    if (ok) { toast.success(`${ok} tabela(s) importada(s).`); router.refresh() }
  }

  const acao = async (id: string, fn: () => Promise<{ success: boolean; error?: string; message?: string }>) => {
    setOcupado(id)
    const r = await fn()
    setOcupado(null)
    if (!r.success) toast.error(r.error || "Não deu certo.")
    else { if (r.message) toast.success(r.message); router.refresh() }
  }

  const pendentes = fila.filter(f => f.status !== "ok").length

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" /> Importar do Sensio</CardTitle>
          <CardDescription>
            Pode mandar vários arquivos de uma vez. O nome da tabela vem do nome do arquivo e dá para trocar antes de importar.
            Se já existir uma tabela com o mesmo nome, os preços dela são substituídos.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <label
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); adicionar(e.dataTransfer.files) }}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-muted-foreground hover:border-emerald-500 hover:bg-emerald-50/40"
          >
            <FileSpreadsheet className="h-8 w-8 text-emerald-600" />
            <span><b className="text-foreground">Clique para escolher</b> ou arraste os arquivos .xlsx aqui</span>
            <input ref={inputRef} type="file" accept=".xlsx,.xls" multiple className="hidden" onChange={e => adicionar(e.target.files)} />
          </label>

          {fila.length > 0 && (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Arquivo</th>
                    <th className="px-3 py-2 font-medium">Nome da tabela</th>
                    <th className="px-3 py-2 font-medium text-center">Padrão</th>
                    <th className="px-3 py-2 font-medium">Situação</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {fila.map((f, i) => (
                    <tr key={i} className="border-t align-top">
                      <td className="px-3 py-2 text-xs text-muted-foreground max-w-[180px] truncate" title={f.arquivo.name}>{f.arquivo.name}</td>
                      <td className="px-3 py-2 min-w-[220px]">
                        <Input value={f.nome} disabled={f.status === "ok" || importando}
                          onChange={e => setFila(fs => fs.map((x, j) => j === i ? { ...x, nome: e.target.value } : x))} className="h-8" />
                        {existe(f.nome) && f.status !== "ok" && <span className="mt-1 block text-[11px] text-amber-700">Já existe: os preços dessa tabela serão substituídos.</span>}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <input type="radio" name="padrao-fila" checked={f.padrao} disabled={f.status === "ok" || importando}
                          onChange={() => setFila(fs => fs.map((x, j) => ({ ...x, padrao: j === i })))} className="h-4 w-4 accent-emerald-600" />
                      </td>
                      <td className="px-3 py-2 text-xs max-w-[320px]">
                        {f.status === "pendente" && <span className="text-muted-foreground">Aguardando</span>}
                        {f.status === "enviando" && <span className="inline-flex items-center gap-1 text-blue-700"><Loader2 className="h-3 w-3 animate-spin" /> Importando…</span>}
                        {f.status === "ok" && <span className="inline-flex items-start gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-px" /> {f.msg}</span>}
                        {f.status === "erro" && <span className="inline-flex items-start gap-1 text-red-700"><XCircle className="h-3.5 w-3.5 shrink-0 mt-px" /> {f.msg}</span>}
                      </td>
                      <td className="px-2 py-2">
                        {f.status !== "enviando" && !importando && (
                          <button type="button" onClick={() => setFila(fs => fs.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-red-600" aria-label="Tirar da lista">
                            <XCircle className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {fila.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                A tabela <b>padrão</b> é a que abre selecionada no orçamento e também atualiza o preço do cadastro de produtos.
              </p>
              <Button onClick={importar} disabled={importando || pendentes === 0} className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700">
                {importando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {importando ? "Importando…" : `Importar ${pendentes} tabela(s)`}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tabelas cadastradas</CardTitle>
          <CardDescription>Tabelas desativadas não aparecem para o vendedor no orçamento.</CardDescription>
        </CardHeader>
        <CardContent>
          {tabelas.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhuma tabela ainda. Importe os arquivos do Sensio acima.
              <span className="mt-1 block text-xs">Se a importação disser que as tabelas não existem, rode o arquivo <b>tabelas-precos.sql</b> no Supabase.</span>
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-2 py-2 font-medium">Nome</th>
                    <th className="px-2 py-2 font-medium text-right">Produtos</th>
                    <th className="px-2 py-2 font-medium">Importada em</th>
                    <th className="px-2 py-2 font-medium text-center">Ativa</th>
                    <th className="px-2 py-2 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {tabelas.map(t => (
                    <tr key={t.id} className={`border-b last:border-0 ${t.ativa ? "" : "opacity-50"}`}>
                      <td className="px-2 py-2.5">
                        {editando?.id === t.id ? (
                          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); const n = editando.nome; setEditando(null); acao(t.id, () => atualizarTabelaPreco(t.id, { nome: n })) }}>
                            <Input autoFocus value={editando.nome} onChange={e => setEditando({ id: t.id, nome: e.target.value })} className="h-8" />
                            <Button type="submit" size="sm" className="h-8">Salvar</Button>
                            <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setEditando(null)}>Cancelar</Button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{t.nome}</span>
                            {t.padrao && <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 gap-1"><Star className="h-3 w-3 fill-amber-500 text-amber-500" /> Padrão</Badge>}
                          </div>
                        )}
                        {t.arquivo && editando?.id !== t.id && <span className="block text-[11px] text-muted-foreground">{t.arquivo}</span>}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{t.qtd_itens}</td>
                      <td className="px-2 py-2.5 text-xs text-muted-foreground whitespace-nowrap">{dataBR(t.importada_em)}</td>
                      <td className="px-2 py-2.5 text-center">
                        <input type="checkbox" checked={t.ativa} disabled={t.padrao || ocupado === t.id} title={t.padrao ? "A tabela padrão fica sempre ativa" : ""}
                          onChange={e => acao(t.id, () => atualizarTabelaPreco(t.id, { ativa: e.target.checked }))} className="h-4 w-4 accent-emerald-600" />
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex justify-end gap-1">
                          {ocupado === t.id && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground self-center" />}
                          {!t.padrao && (
                            <Button size="sm" variant="ghost" className="h-8 gap-1 text-xs" disabled={!!ocupado}
                              onClick={() => acao(t.id, () => definirTabelaPadrao(t.id))}>
                              <Star className="h-3.5 w-3.5" /> Tornar padrão
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" className="h-8 w-8 p-0" aria-label="Renomear" disabled={!!ocupado}
                            onClick={() => setEditando({ id: t.id, nome: t.nome })}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-red-600 hover:text-red-700" aria-label="Excluir" disabled={!!ocupado}
                            onClick={() => { if (confirm(`Excluir a tabela "${t.nome}"? Orçamentos já salvos não mudam.`)) acao(t.id, () => excluirTabelaPreco(t.id)) }}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
