"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { CheckCircle2, FileSpreadsheet, Loader2, Pencil, Plus, Star, Trash2, Upload, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  atualizarTabelaPreco, criarTabelaPreco, definirTabelaPadrao, excluirTabelaPreco, importarTabelaPreco, type TabelaPreco,
} from "@/app/actions/tabelas-precos"
import { numeroBR, precoComMargem } from "@/lib/tabela-preco"

type ArquivoFila = { arquivo: File; nome: string; status: "pendente" | "enviando" | "ok" | "erro"; msg?: string }

function nomeDoArquivo(nome: string) {
  return nome.replace(/\.xlsx?$/i, "").replace(/\s*\(\d+\)\s*$/, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim()
}
const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const pct = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })

/** Campo de margem que salva ao sair (ou Enter) */
function CampoMargem({ tabela, onSalvar }: { tabela: TabelaPreco; onSalvar: (m: number) => void }) {
  const [valor, setValor] = useState(pct(tabela.margem))
  const salvar = () => {
    const n = numeroBR(valor)
    if (n === null || n <= -100) { toast.error("Margem inválida."); setValor(pct(tabela.margem)); return }
    if (n !== tabela.margem) onSalvar(n)
    setValor(pct(n))
  }
  return (
    <div className="flex items-center justify-end gap-1">
      <Input value={valor} onChange={e => setValor(e.target.value)} onBlur={salvar}
        onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur() }}
        inputMode="decimal" className="h-8 w-20 text-right tabular-nums" aria-label={`Margem da tabela ${tabela.nome}`} />
      <span className="text-muted-foreground">%</span>
    </div>
  )
}

export function TabelasPrecosClient({ tabelas }: { tabelas: TabelaPreco[] }) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [fila, setFila] = useState<ArquivoFila[]>([])
  const [importando, setImportando] = useState(false)
  const [atualizarVenda, setAtualizarVenda] = useState(true)
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [nova, setNova] = useState({ nome: "", margem: "" })

  const existe = (nome: string) => tabelas.find(t => t.nome.trim().toUpperCase() === nome.trim().toUpperCase())

  const acao = async (id: string, fn: () => Promise<{ success: boolean; error?: string; message?: string }>, ok?: string) => {
    setOcupado(id)
    const r = await fn()
    setOcupado(null)
    if (!r.success) toast.error(r.error || "Não deu certo.")
    else { if (r.message || ok) toast.success(r.message || ok); router.refresh() }
  }

  const adicionarArquivos = (files: FileList | null) => {
    if (!files?.length) return
    const novos = Array.from(files).filter(f => /\.xlsx?$/i.test(f.name)).map(f => ({ arquivo: f, nome: nomeDoArquivo(f.name), status: "pendente" as const }))
    if (novos.length < files.length) toast.warning("Só arquivos .xlsx são aceitos.")
    setFila(f => [...f.filter(x => x.status !== "ok"), ...novos])
    if (inputRef.current) inputRef.current.value = ""
  }

  const importar = async () => {
    setImportando(true)
    let ok = 0
    for (let i = 0; i < fila.length; i++) {
      if (fila[i].status === "ok") continue
      setFila(f => f.map((x, j) => j === i ? { ...x, status: "enviando", msg: undefined } : x))
      const fd = new FormData()
      fd.append("file", fila[i].arquivo)
      fd.append("nome", fila[i].nome)
      fd.append("atualizar_venda", String(atualizarVenda))
      const r = await importarTabelaPreco(fd)
      if (r.success) ok++
      setFila(f => f.map((x, j) => j === i ? { ...x, status: r.success ? "ok" : "erro", msg: r.success ? r.message : r.error } : x))
    }
    setImportando(false)
    if (ok) { toast.success(`${ok} tabela(s) importada(s).`); router.refresh() }
  }

  const pendentes = fila.filter(f => f.status !== "ok").length

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Tabelas</CardTitle>
          <CardDescription>
            Mude a margem direto no campo (salva ao sair dele). Use margem negativa para desconto.
            Tabelas desativadas não aparecem para o vendedor.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {tabelas.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Nenhuma tabela ainda.
              <span className="mt-1 block text-xs">Se der erro ao criar, rode o arquivo <b>tabelas-precos.sql</b> no Supabase (ele já cria as tabelas do Sensio).</span>
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-2 py-2 font-medium">Nome</th>
                    <th className="px-2 py-2 font-medium text-right">Margem</th>
                    <th className="px-2 py-2 font-medium text-right whitespace-nowrap">Produto de R$ 100,00</th>
                    <th className="px-2 py-2 font-medium text-center">Ativa</th>
                    <th className="px-2 py-2 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {tabelas.map(t => (
                    <tr key={t.id} className={`border-b last:border-0 ${t.ativa ? "" : "opacity-50"}`}>
                      <td className="px-2 py-2">
                        {editando?.id === t.id ? (
                          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); const n = editando.nome; setEditando(null); acao(t.id, () => atualizarTabelaPreco(t.id, { nome: n })) }}>
                            <Input autoFocus value={editando.nome} onChange={e => setEditando({ id: t.id, nome: e.target.value })} className="h-8 min-w-[200px]" />
                            <Button type="submit" size="sm" className="h-8">Salvar</Button>
                            <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setEditando(null)}>Cancelar</Button>
                          </form>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{t.nome}</span>
                            {t.padrao && <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 gap-1"><Star className="h-3 w-3 fill-amber-500 text-amber-500" /> Padrão</Badge>}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        <CampoMargem key={`${t.id}-${t.margem}`} tabela={t}
                          onSalvar={m => acao(t.id, () => atualizarTabelaPreco(t.id, { margem: m }), `Margem de "${t.nome}" agora é ${pct(m)}%.`)} />
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">{moeda(precoComMargem(100, t.margem))}</td>
                      <td className="px-2 py-2 text-center">
                        <input type="checkbox" checked={t.ativa} disabled={t.padrao || ocupado === t.id} title={t.padrao ? "A tabela padrão fica sempre ativa" : ""}
                          onChange={e => acao(t.id, () => atualizarTabelaPreco(t.id, { ativa: e.target.checked }))} className="h-4 w-4 accent-emerald-600" />
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex justify-end gap-1">
                          {ocupado === t.id && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground self-center" />}
                          {!t.padrao && (
                            <Button size="sm" variant="ghost" className="h-8 gap-1 text-xs" disabled={!!ocupado}
                              onClick={() => acao(t.id, () => definirTabelaPadrao(t.id), `"${t.nome}" agora é a tabela padrão.`)}>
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

          <form className="flex flex-wrap items-end gap-2 border-t pt-4"
            onSubmit={async e => {
              e.preventDefault()
              const m = numeroBR(nova.margem) ?? 0
              await acao("nova", () => criarTabelaPreco(nova.nome, m), "Tabela criada.")
              setNova({ nome: "", margem: "" })
            }}>
            <div className="grid gap-1 flex-1 min-w-[220px]">
              <label className="text-xs text-muted-foreground">Nova tabela</label>
              <Input value={nova.nome} onChange={e => setNova({ ...nova, nome: e.target.value })} placeholder="Ex.: CARTAO CREDITO 10X" className="h-9" />
            </div>
            <div className="grid gap-1 w-28">
              <label className="text-xs text-muted-foreground">Margem %</label>
              <Input value={nova.margem} onChange={e => setNova({ ...nova, margem: e.target.value })} placeholder="0" inputMode="decimal" className="h-9 text-right" />
            </div>
            <Button type="submit" disabled={!nova.nome.trim() || ocupado === "nova"} className="h-9 gap-1">
              <Plus className="h-4 w-4" /> Criar
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" /> Importar do Sensio (opcional)</CardTitle>
          <CardDescription>
            Exporte a tabela no Sensio e mande o XLSX aqui: o sistema pega a margem da tabela e, se a planilha tiver a coluna
            Preço de Venda, atualiza o preço de venda dos produtos. Pode mandar várias de uma vez.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <label
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); adicionarArquivos(e.dataTransfer.files) }}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-muted-foreground hover:border-emerald-500 hover:bg-emerald-50/40"
          >
            <FileSpreadsheet className="h-7 w-7 text-emerald-600" />
            <span><b className="text-foreground">Clique para escolher</b> ou arraste os arquivos .xlsx aqui</span>
            <input ref={inputRef} type="file" accept=".xlsx,.xls" multiple className="hidden" onChange={e => adicionarArquivos(e.target.files)} />
          </label>

          {fila.length > 0 && (
            <>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Arquivo</th>
                      <th className="px-3 py-2 font-medium">Nome da tabela</th>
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
                          {f.status !== "ok" && (
                            <span className={`mt-1 block text-[11px] ${existe(f.nome) ? "text-amber-700" : "text-muted-foreground"}`}>
                              {existe(f.nome) ? "Já existe: só a margem dessa tabela será atualizada." : "Tabela nova."}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-xs max-w-[340px]">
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={atualizarVenda} onChange={e => setAtualizarVenda(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
                  Atualizar também o preço de venda dos produtos
                </label>
                <Button onClick={importar} disabled={importando || pendentes === 0} className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700">
                  {importando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {importando ? "Importando…" : `Importar ${pendentes} arquivo(s)`}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
