"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { ArrowRight, CheckCircle2, Minus, PackagePlus, Plus, Save, Search, ShoppingCart, Trash2, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { createClient } from "@/utils/supabase/client"
import { registrarOrcamentoNoLead } from "@/app/actions/crm"
import { numeroBR, precoComMargem } from "@/lib/tabela-preco"

type ProdutoInsumo = {
  codigo: string
  descricao: string
  unidade: string
  preco_unitario: number
  peso_bruto_kg?: number | null
  categoria?: string | null
}
type Cliente = { id: string; nome: string; documento: string | null; cidade_uf: string | null }
type Linha = { codigo: string; descricao: string; unidade: string; qtdTexto: string; preco: number }

export type OrcamentoInsumosInicial = {
  id: string
  cliente_id: string
  tabela_preco_id?: string | null
  tabela_preco_margem?: number | null
  /** lead do CRM a que o orçamento pertence (Avançar volta para ele) */
  lead_id?: string | null
  itens: { produto_codigo: string; produto_descricao: string; unidade: string; quantidade: number; preco_unitario: number }[]
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
const qtdNumero = (t: string) => { const n = numeroBR(t); return n !== null && n > 0 ? n : 0 }
const qtdTexto = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })

export function InsumosForm({ produtos, clientes, tabelasPreco = [], orcamentoInicial }: {
  produtos: ProdutoInsumo[]
  clientes: Cliente[]
  tabelasPreco?: { id: string; nome: string; padrao: boolean; margem: number }[]
  orcamentoInicial?: OrcamentoInsumosInicial
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const leadIdCrm = searchParams.get("lead") || orcamentoInicial?.lead_id || null
  const clienteInicialCrm = searchParams.get("cliente") || ""

  // ---------- cliente ----------
  const [listaClientes, setListaClientes] = useState(clientes)
  const [clienteId, setClienteId] = useState(orcamentoInicial?.cliente_id || clienteInicialCrm || "")
  const [novoClienteAberto, setNovoClienteAberto] = useState(false)
  const [novoCliente, setNovoCliente] = useState({ nome: "", documento: "", cidade_uf: "" })

  // ---------- tabela de preços (margem não aparece para o vendedor) ----------
  const [tabelaPrecoId, setTabelaPrecoId] = useState<string>(() =>
    orcamentoInicial ? (orcamentoInicial.tabela_preco_id || "") : (tabelasPreco.find(t => t.padrao)?.id || ""))
  const tabela = tabelasPreco.find(t => t.id === tabelaPrecoId)
  const margem: number = tabela ? tabela.margem
    : (tabelaPrecoId && orcamentoInicial?.tabela_preco_id === tabelaPrecoId ? (orcamentoInicial.tabela_preco_margem ?? 0) : 0)
  const precoDe = (p: ProdutoInsumo) => precoComMargem(Number(p.preco_unitario) || 0, margem)
  const porCodigo = useMemo(() => new Map(produtos.map(p => [String(p.codigo), p])), [produtos])

  // ---------- itens ----------
  const [linhas, setLinhas] = useState<Linha[]>(() => (orcamentoInicial?.itens || []).map(i => ({
    codigo: String(i.produto_codigo), descricao: i.produto_descricao, unidade: i.unidade, qtdTexto: qtdTexto(i.quantidade), preco: i.preco_unitario,
  })))
  // trocou a tabela: reprecifica (na abertura mantém os preços salvos)
  const margemAplicada = useRef<string | null>(null)
  useEffect(() => {
    const chave = `${tabelaPrecoId}|${margem}`
    if (margemAplicada.current === null) { margemAplicada.current = chave; return }
    if (margemAplicada.current === chave) return
    margemAplicada.current = chave
    setLinhas(ls => ls.map(l => { const p = porCodigo.get(l.codigo); return p ? { ...l, preco: precoDe(p) } : l }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabelaPrecoId, margem])

  const qtdRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const adicionar = (p: ProdutoInsumo) => {
    const codigo = String(p.codigo)
    setLinhas(ls => {
      const ja = ls.find(l => l.codigo === codigo)
      if (ja) return ls.map(l => l.codigo === codigo ? { ...l, qtdTexto: qtdTexto(qtdNumero(l.qtdTexto) + 1) } : l)
      return [...ls, { codigo, descricao: p.descricao, unidade: p.unidade || "un", qtdTexto: "1", preco: precoDe(p) }]
    })
    toast.success(`${p.descricao} adicionado`, { duration: 1500 })
    setTimeout(() => { qtdRefs.current[codigo]?.focus(); qtdRefs.current[codigo]?.select() }, 50)
  }
  const mudarQtd = (codigo: string, texto: string) => setLinhas(ls => ls.map(l => l.codigo === codigo ? { ...l, qtdTexto: texto } : l))
  const somar = (codigo: string, delta: number) =>
    setLinhas(ls => ls.map(l => l.codigo === codigo ? { ...l, qtdTexto: qtdTexto(Math.max(0, qtdNumero(l.qtdTexto) + delta)) } : l))
  const remover = (codigo: string) => setLinhas(ls => ls.filter(l => l.codigo !== codigo))

  // ---------- busca de produtos ----------
  const [busca, setBusca] = useState("")
  const [categoria, setCategoria] = useState("")
  const categorias = useMemo(() => Array.from(new Set(produtos.map(p => (p.categoria || "").trim()).filter(Boolean))).sort().slice(0, 12), [produtos])
  const resultados = useMemo(() => {
    const termos = semAcento(busca).split(/\s+/).filter(Boolean)
    if (!termos.length && !categoria) return []
    return produtos.filter(p => {
      if (categoria && (p.categoria || "").trim() !== categoria) return false
      const texto = semAcento(`${p.codigo} ${p.descricao}`)
      return termos.every(t => texto.includes(t))
    }).slice(0, 40)
  }, [busca, categoria, produtos])

  // ---------- totais ----------
  const itensValidos = linhas.filter(l => qtdNumero(l.qtdTexto) > 0)
  const total = itensValidos.reduce((s, l) => s + Math.round(l.preco * qtdNumero(l.qtdTexto) * 100) / 100, 0)
  const pesoKg = itensValidos.reduce((s, l) => s + (Number(porCodigo.get(l.codigo)?.peso_bruto_kg) || 0) * qtdNumero(l.qtdTexto), 0)
  const semPeso = itensValidos.filter(l => !(Number(porCodigo.get(l.codigo)?.peso_bruto_kg) > 0)).length

  // ---------- salvar ----------
  const [idSalvo, setIdSalvo] = useState<string | undefined>(orcamentoInicial?.id)
  const [salvando, setSalvando] = useState(false)
  const leadRegistrado = useRef(false)
  const foto = JSON.stringify([clienteId, tabelaPrecoId, linhas.map(l => [l.codigo, qtdNumero(l.qtdTexto), l.preco])])
  const [fotoSalva, setFotoSalva] = useState<string | null>(() => (orcamentoInicial ? "__inicial" : null))
  useEffect(() => { if (fotoSalva === "__inicial") setFotoSalva(foto) }, [fotoSalva, foto])
  const salvoSemAlteracoes = !!idSalvo && fotoSalva === foto
  // avisa a chave Estufa/Insumos que há dados não salvos
  const alterado = linhas.length > 0 && !salvoSemAlteracoes
  useEffect(() => {
    if (alterado) document.body.dataset.orcamentoAlterado = "1"
    else delete document.body.dataset.orcamentoAlterado
    return () => { delete document.body.dataset.orcamentoAlterado }
  }, [alterado])
  const destinoAvancar = (id: string) => (leadIdCrm ? `/crm/lead/${leadIdCrm}?salvo=${id}` : `/orcamentos/${id}`)

  const salvar = async (avancar: boolean) => {
    if (!clienteId) return toast.warning("Selecione o cliente.")
    if (!itensValidos.length) return toast.warning("Adicione pelo menos um item com quantidade.")
    setSalvando(true)
    const supabase = createClient()
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error("Usuário não autenticado")
      const valorTotal = Math.round(total * 100) / 100
      const dados: Record<string, unknown> = {
        cliente_id: clienteId,
        parametros_utilizados: { tipo_orcamento: "insumos" },
        valor_total: valorTotal,
        tipo: "insumos",
        ...(tabelasPreco.length > 0 ? { tabela_preco_id: tabelaPrecoId || null, tabela_preco_margem: tabelaPrecoId ? margem : null } : {}),
      }
      // se o SQL do tipo de orçamento ainda não foi rodado, grava sem a coluna (o tipo fica em parametros_utilizados)
      const semTipo = (e: { message?: string } | null) => !!e?.message && /tipo/.test(e.message) && /column|schema cache/i.test(e.message)
      let orcamentoId = idSalvo
      if (orcamentoId) {
        let { error } = await supabase.from("orcamentos").update(dados).eq("id", orcamentoId)
        if (semTipo(error)) { const { tipo: _t, ...resto } = dados; ({ error } = await supabase.from("orcamentos").update(resto).eq("id", orcamentoId)) }
        if (error) throw error
        const { error: del } = await supabase.from("orcamento_itens").delete().eq("orcamento_id", orcamentoId)
        if (del) throw del
      } else {
        const novo: Record<string, unknown> = { ...dados, vendedor_id: user.id, status: "Rascunho", ...(leadIdCrm ? { lead_id: leadIdCrm } : {}) }
        let { data, error } = await supabase.from("orcamentos").insert(novo).select("id").single()
        if (semTipo(error)) { const { tipo: _t, ...resto } = novo; ({ data, error } = await supabase.from("orcamentos").insert(resto).select("id").single()) }
        if (error) throw error
        orcamentoId = data!.id as string
      }
      const itens = itensValidos.map(l => {
        const q = qtdNumero(l.qtdTexto)
        return {
          orcamento_id: orcamentoId, produto_codigo: l.codigo, posicao_id: null, descricao_customizada: null,
          quantidade: q, unidade: l.unidade, preco_unitario: l.preco, valor_total: Math.round(l.preco * q * 100) / 100, origem: "manual",
        }
      })
      const { error: errItens } = await supabase.from("orcamento_itens").insert(itens)
      if (errItens) throw errItens

      const eraNovo = !idSalvo
      setIdSalvo(orcamentoId)
      setFotoSalva(foto)
      if (eraNovo) {
        // vai para a tela do orçamento salvo (aparece a parte comercial: proposta, frete, pagamento)
        if (!avancar) router.replace(`/orcamentos/${orcamentoId}/editar${leadIdCrm ? `?lead=${leadIdCrm}` : ""}`)
        if (leadIdCrm && !leadRegistrado.current) {
          leadRegistrado.current = true
          try { await registrarOrcamentoNoLead(leadIdCrm, orcamentoId!, valorTotal) } catch (e) { console.error("registrarOrcamentoNoLead", e) }
        }
      }
      if (avancar) router.push(destinoAvancar(orcamentoId!))
      else {
        toast.success(eraNovo ? "Orçamento de insumos salvo!" : "Alterações salvas!", { description: "Você continua aqui. Proposta, frete e pagamento ficam mais abaixo." })
        if (!eraNovo) router.refresh()
      }
    } catch (e: unknown) {
      toast.error("Erro ao salvar: " + (e instanceof Error ? e.message : (e as { message?: string })?.message || String(e)))
    } finally {
      setSalvando(false)
    }
  }
  const avancar = () => (salvoSemAlteracoes && idSalvo ? router.push(destinoAvancar(idSalvo)) : salvar(true))

  const salvarCliente = async () => {
    if (!novoCliente.nome.trim()) return toast.error("O nome é obrigatório")
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return toast.error("Usuário não autenticado")
    const { data, error } = await supabase.from("clientes").insert({
      nome: novoCliente.nome.trim(), documento: novoCliente.documento || null, cidade_uf: novoCliente.cidade_uf || null, vendedor_id: user.id,
    }).select("id").single()
    if (error) return toast.error("Erro ao salvar cliente: " + error.message)
    setListaClientes(l => [...l, { id: data.id, nome: novoCliente.nome.trim(), documento: novoCliente.documento || null, cidade_uf: novoCliente.cidade_uf || null }])
    setClienteId(data.id)
    setNovoCliente({ nome: "", documento: "", cidade_uf: "" })
    setNovoClienteAberto(false)
    toast.success("Cliente cadastrado!")
  }

  const botoes = (grande = false) => (
    <div className={cn("grid gap-2", grande ? "grid-cols-2" : "grid-cols-1")}>
      <Button variant="outline" onClick={() => salvar(false)} disabled={salvando || salvoSemAlteracoes}
        className={cn("gap-2 border-zinc-600 bg-transparent text-zinc-100 hover:bg-zinc-800 hover:text-white", grande && "py-6")}>
        {salvoSemAlteracoes ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Save className="h-4 w-4" />}
        {salvando ? "Salvando..." : salvoSemAlteracoes ? "Salvo" : "Salvar"}
      </Button>
      <Button onClick={avancar} disabled={salvando} className={cn("gap-2 bg-[#d97021] text-white hover:bg-[#c3631b]", grande && "py-6")}>
        {leadIdCrm ? "Avançar para o lead" : "Avançar"} <ArrowRight className="h-4 w-4" />
      </Button>
    </div>
  )

  return (
    <div className="grid gap-6 pb-32 md:pb-0 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-6">
        {/* Cliente e tabela */}
        <Card className="overflow-hidden border-slate-200 shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-[#d97021] to-[#ff9e5e]" />
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="flex items-center gap-2 text-xl text-slate-800"><User className="h-5 w-5 text-[#d97021]" /> Cliente</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 pt-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label>Cliente</Label>
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <Select value={clienteId} onValueChange={v => setClienteId(v || "")}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Selecione o cliente...">{clienteId ? listaClientes.find(c => c.id === clienteId)?.nome : undefined}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {listaClientes.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}{c.documento ? ` (${c.documento})` : ""}</SelectItem>)}
                      {listaClientes.length === 0 && <div className="px-2 py-4 text-center text-sm text-slate-500">Nenhum cliente cadastrado.</div>}
                    </SelectContent>
                  </Select>
                </div>
                <Button variant="outline" className="gap-1 border-[#d97021] text-[#b4561a] hover:bg-[#fff3eb]" onClick={() => setNovoClienteAberto(true)}>
                  <Plus className="h-4 w-4" /> Novo
                </Button>
              </div>
            </div>
            {tabelasPreco.length > 0 && (
              <div className="grid gap-2">
                <Label>Tabela de preços</Label>
                <Select value={tabelaPrecoId || "__sem"} onValueChange={v => setTabelaPrecoId(!v || v === "__sem" ? "" : v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue>{tabela?.nome || (tabelaPrecoId ? "Tabela removida ou desativada" : "Sem tabela")}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {tabelasPreco.map(t => <SelectItem key={t.id} value={t.id}>{t.nome}</SelectItem>)}
                    {!tabelaPrecoId && <SelectItem value="__sem">Sem tabela</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Adicionar produtos */}
        <Card className="overflow-hidden border-slate-200 shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-slate-700 to-slate-900" />
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="flex items-center gap-2 text-xl text-slate-800"><PackagePlus className="h-5 w-5 text-slate-700" /> Adicionar itens</CardTitle>
            <CardDescription>Busque pelo nome ou código: plástico filme, tela ou qualquer produto do catálogo.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 pt-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
              <Input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Ex.: filme 150, tela 50%, 3000..."
                aria-label="Buscar produto" className="h-11 pl-10 text-base"
                onKeyDown={e => { if (e.key === "Enter" && resultados[0]) { e.preventDefault(); adicionar(resultados[0]); setBusca("") } }} />
            </div>
            {categorias.length > 0 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoria">
                {categorias.map(c => (
                  <button key={c} type="button" onClick={() => setCategoria(categoria === c ? "" : c)} aria-pressed={categoria === c}
                    className={cn("rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                      categoria === c ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700 hover:border-slate-500")}>
                    {c}
                  </button>
                ))}
              </div>
            )}
            {(busca || categoria) && (
              <div className="max-h-[22rem] overflow-y-auto rounded-lg border">
                {resultados.length === 0 ? (
                  <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nenhum produto encontrado.</p>
                ) : (
                  <ul className="divide-y">
                    {resultados.map(p => {
                      const naLista = linhas.some(l => l.codigo === String(p.codigo))
                      return (
                        <li key={p.codigo}>
                          <button type="button" onClick={() => adicionar(p)}
                            className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-orange-50 focus-visible:bg-orange-50">
                            <span className="w-14 shrink-0 font-mono text-xs text-slate-600">{p.codigo}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium text-slate-900">{p.descricao}</span>
                              <span className="block text-xs text-slate-600">{p.unidade} · {brl.format(precoDe(p))}</span>
                            </span>
                            <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold",
                              naLista ? "bg-emerald-50 text-emerald-800" : "bg-[#d97021] text-white")}>
                              {naLista ? <><CheckCircle2 className="h-4 w-4" /> +1</> : <><Plus className="h-4 w-4" /> Adicionar</>}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Itens */}
        <Card className="overflow-hidden border-slate-200 shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-emerald-500 to-emerald-700" />
          <CardHeader className="border-b border-slate-100 pb-4">
            <CardTitle className="flex items-center gap-2 text-xl text-slate-800">
              <ShoppingCart className="h-5 w-5 text-emerald-600" /> Itens do orçamento
              <span className="text-base font-normal text-muted-foreground">({itensValidos.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            {linhas.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Nenhum item ainda. Busque um produto acima e clique em Adicionar.</p>
            ) : (
              <ul className="divide-y">
                {linhas.map(l => {
                  const q = qtdNumero(l.qtdTexto)
                  return (
                    <li key={l.codigo} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                      <div className="min-w-[12rem] flex-1">
                        <div className="text-sm font-semibold text-slate-900">{l.descricao}</div>
                        <div className="text-xs text-slate-600">Cód. {l.codigo} · {brl.format(l.preco)} / {l.unidade}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" size="icon" aria-label={`Diminuir ${l.descricao}`} onClick={() => somar(l.codigo, -1)}><Minus className="h-4 w-4" /></Button>
                        <Input ref={el => { qtdRefs.current[l.codigo] = el }} value={l.qtdTexto} inputMode="decimal"
                          onChange={e => mudarQtd(l.codigo, e.target.value)}
                          onBlur={() => mudarQtd(l.codigo, qtdTexto(q))}
                          aria-label={`Quantidade de ${l.descricao}`}
                          className={cn("h-9 w-24 text-center text-base font-semibold tabular-nums", q === 0 && "border-red-400")} />
                        <Button type="button" variant="outline" size="icon" aria-label={`Aumentar ${l.descricao}`} onClick={() => somar(l.codigo, 1)}><Plus className="h-4 w-4" /></Button>
                        <span className="ml-1 w-8 text-xs text-slate-600">{l.unidade}</span>
                      </div>
                      <div className="w-28 text-right text-base font-bold tabular-nums">{brl.format(Math.round(l.preco * q * 100) / 100)}</div>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${l.descricao}`} className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => remover(l.codigo)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Resumo */}
      <div className="hidden md:block">
        <div className="sticky top-6 rounded-xl border border-zinc-800 bg-zinc-900 p-5 text-white shadow-md">
          <div className="text-sm text-zinc-400">Total do orçamento</div>
          <div className="mb-3 text-4xl font-bold text-[#d97021] tabular-nums">{brl.format(total)}</div>
          <div className="mb-4 grid grid-cols-2 gap-y-1 text-sm">
            <span className="text-zinc-400">Itens</span><span className="text-right text-zinc-100">{itensValidos.length}</span>
            <span className="text-zinc-400">Peso (frete)</span>
            <span className="text-right text-zinc-100" title={semPeso ? `${semPeso} produto(s) sem peso cadastrado` : undefined}>
              {pesoKg > 0 ? `${pesoKg.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} kg${semPeso ? " *" : ""}` : "—"}
            </span>
          </div>
          {botoes()}
        </div>
      </div>

      {/* Barra do celular */}
      <div className="fixed bottom-0 left-0 right-0 z-50 border-t border-zinc-800 bg-zinc-900 p-4 md:hidden">
        <div className="mb-3 flex items-center justify-between px-1">
          <span className="text-sm font-medium text-zinc-400">Total:</span>
          <span className="text-2xl font-bold text-[#d97021]">{brl.format(total)}</span>
        </div>
        {botoes(true)}
      </div>

      <Dialog open={novoClienteAberto} onOpenChange={setNovoClienteAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo cliente</DialogTitle>
            <DialogDescription>Só os dados básicos agora. O restante pode ser completado depois em Clientes.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid gap-2">
              <Label htmlFor="ins-nome">Nome / Razão social *</Label>
              <Input id="ins-nome" value={novoCliente.nome} onChange={e => setNovoCliente({ ...novoCliente, nome: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="ins-doc">CPF / CNPJ</Label>
                <Input id="ins-doc" value={novoCliente.documento} onChange={e => setNovoCliente({ ...novoCliente, documento: e.target.value })} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="ins-cid">Cidade / UF</Label>
                <Input id="ins-cid" value={novoCliente.cidade_uf} onChange={e => setNovoCliente({ ...novoCliente, cidade_uf: e.target.value })} placeholder="Ex.: Anápolis / GO" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNovoClienteAberto(false)}>Cancelar</Button>
            <Button onClick={salvarCliente} className="bg-[#d97021] hover:bg-[#c3631b]">Salvar cliente</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
