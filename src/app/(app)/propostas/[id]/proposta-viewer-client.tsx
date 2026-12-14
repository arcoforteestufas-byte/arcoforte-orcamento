"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Printer, ArrowLeft, FileText, Send, Loader2, CheckCircle2 } from "lucide-react"
import { registrarEnvioProposta } from "@/app/actions/crm"
import Link from "next/link"
import ReactMarkdown from "react-markdown"
import dynamic from "next/dynamic"

// Importar react-pdf via dynamic import para rodar apenas no client side
const PDFViewer = dynamic(
  () => import("@react-pdf/renderer").then((mod) => mod.PDFViewer),
  { ssr: false, loading: () => <p className="text-center p-12 text-muted-foreground">Carregando visualizador de PDF...</p> }
)
const PDFDownloadLink = dynamic(
  () => import("@react-pdf/renderer").then((mod) => mod.PDFDownloadLink),
  { ssr: false }
)
import { PropostaDocument } from "../../components/PropostaDocument"

const dataBR = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString("pt-BR") : ""

export function PropostaViewerClient({ proposta, voltarPara = "/propostas" }: { proposta: any; voltarPara?: string }) {
  const hasDadosJson = !!proposta.dados_json
  const router = useRouter()
  const [enviando, setEnviando] = useState(false)
  const enviada = proposta.status === "Enviada"
  const nomeArquivo = `proposta_${String(proposta.cliente_nome || "cliente").replace(/\s+/g, "_")}.pdf`

  /**
   * Enviar ao cliente: gera o PDF, registra o envio (histórico, etapa e tarefa de retorno)
   * e abre o WhatsApp. No celular manda o PDF direto pelo compartilhar; no computador
   * baixa o PDF e abre a conversa para anexar.
   */
  const enviar = async () => {
    // abre a janela já no clique (senão o navegador bloqueia como pop-up)
    // compartilhar com o arquivo só no celular (no computador abre a janela do sistema, não o WhatsApp)
    const podeCompartilhar = typeof navigator !== "undefined" && "canShare" in navigator && window.matchMedia("(pointer: coarse)").matches
    const janela = podeCompartilhar ? null : window.open("about:blank", "_blank")
    setEnviando(true)
    try {
      let arquivo: File | null = null
      if (hasDadosJson) {
        const { pdf } = await import("@react-pdf/renderer")
        const blob = await pdf(<PropostaDocument dados={proposta.dados_json} />).toBlob()
        arquivo = new File([blob], nomeArquivo, { type: "application/pdf" })
      }
      const r = await registrarEnvioProposta(proposta.id)
      if (!r.ok) { janela?.close(); toast.error(r.erro); return }
      const { telefone, mensagem, etapa, retornoEm } = r.dados!

      if (arquivo && podeCompartilhar && navigator.canShare({ files: [arquivo] })) {
        await navigator.share({ files: [arquivo], text: mensagem }).catch(() => null)
      } else {
        if (arquivo) {
          const url = URL.createObjectURL(arquivo)
          const a = document.createElement("a")
          a.href = url; a.download = nomeArquivo; a.click()
          setTimeout(() => URL.revokeObjectURL(url), 10000)
        }
        const digitos = telefone.replace(/\D/g, "")
        const numero = digitos ? (digitos.length <= 11 ? `55${digitos}` : digitos) : ""
        const link = `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`
        if (janela) janela.location.href = link
        else window.open(link, "_blank")
      }
      toast.success([
        "Proposta marcada como enviada.",
        arquivo && !podeCompartilhar ? "O PDF foi baixado: anexe na conversa do WhatsApp." : "",
        etapa ? `Lead foi para "${etapa}".` : "",
        retornoEm ? `Tarefa de retorno para ${retornoEm.split("-").reverse().join("/")}.` : "",
      ].filter(Boolean).join(" "), { duration: 7000 })
      router.refresh()
    } catch (e) {
      janela?.close()
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar.")
    } finally {
      setEnviando(false)
    }
  }

  const handlePrint = () => {
    window.print()
  }

  return (
    <div className="flex flex-col gap-6 pb-12 print:pb-0 h-[calc(100vh-100px)]">
      <div className="flex items-center justify-between gap-4 print:hidden shrink-0">
        <div className="flex items-center gap-4">
          <Link href={voltarPara} title={voltarPara.startsWith("/crm") ? "Voltar ao lead" : "Voltar"} className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground h-9 w-9">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h2 className="text-3xl font-bold tracking-tight">Proposta Comercial</h2>
            <p className="text-muted-foreground">
              Cliente: {proposta.cliente_nome}
              {enviada && <span className="ml-2 inline-flex items-center gap-1 text-sm font-medium text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Enviada{proposta.enviada_em ? ` em ${dataBR(proposta.enviada_em)}` : ""}</span>}
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          {proposta.arquivo_docx_url && (
            <a href={proposta.arquivo_docx_url} target="_blank" rel="noopener noreferrer">
              <Button variant="outline" className="gap-2">
                <FileText className="h-4 w-4" />
                Baixar Word
              </Button>
            </a>
          )}
          {hasDadosJson ? (
            <>
              <PDFDownloadLink document={<PropostaDocument dados={proposta.dados_json} />} fileName={nomeArquivo}>
                <Button variant="outline" className="gap-2">
                  <Printer className="h-4 w-4" />
                  Baixar PDF
                </Button>
              </PDFDownloadLink>
              <Button onClick={enviar} disabled={enviando} className="gap-2 bg-[#d97021] hover:bg-[#c3631b] text-white">
                {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {enviada ? "Enviar de novo" : "Enviar ao cliente"}
              </Button>
            </>
          ) : (
            <Button 
              onClick={handlePrint}
              className="gap-2 bg-[#d97021] hover:bg-[#c3631b] text-white"
            >
              <Printer className="h-4 w-4" />
              Imprimir Histórico (Markdown)
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 w-full bg-slate-100 border rounded-lg overflow-hidden shadow-inner">
        {hasDadosJson ? (
          <PDFViewer width="100%" height="100%" className="w-full h-full border-none">
            <PropostaDocument dados={proposta.dados_json} />
          </PDFViewer>
        ) : (
          <div className="flex justify-center p-8 overflow-y-auto h-full">
            <div className="w-full max-w-4xl bg-white border rounded-lg shadow-sm p-12 print:p-0 print:border-none print:shadow-none print:w-full print:max-w-none proposta-print-container">
              <div className="max-w-none text-slate-800">
                <p className="text-sm text-red-500 mb-8 font-bold">
                  Aviso: Esta proposta é antiga e não possui o histórico visual de PDF (dados_json). 
                  Abaixo está o texto salvo em Markdown.
                </p>
                <ReactMarkdown
                  components={{
                    h1: ({node, ...props}) => <h1 className="text-3xl font-bold text-[#d97021] border-b pb-4 mb-6" {...props} />,
                    h2: ({node, ...props}) => <h2 className="text-xl font-bold text-slate-800 mt-8 mb-4 border-b pb-2" {...props} />,
                    h3: ({node, ...props}) => <h3 className="text-lg font-bold text-slate-700 mt-6 mb-3" {...props} />,
                    table: ({node, ...props}) => <table className="w-full border-collapse my-6 text-sm" {...props} />,
                    th: ({node, ...props}) => <th className="border border-slate-300 bg-slate-100 p-2 text-left font-bold" {...props} />,
                    td: ({node, ...props}) => <td className="border border-slate-300 p-2" {...props} />,
                    ul: ({node, ...props}) => <ul className="list-disc pl-6 mb-4 space-y-2" {...props} />,
                    ol: ({node, ...props}) => <ol className="list-decimal pl-6 mb-4 space-y-2" {...props} />,
                    li: ({node, ...props}) => <li className="text-slate-700 leading-relaxed" {...props} />,
                    strong: ({node, ...props}) => <strong className="font-bold text-slate-900" {...props} />,
                    p: ({node, ...props}) => {
                      if (Array.isArray(props.children) && typeof props.children[0] === 'string' && (props.children[0] as string).includes('Vendedor (ArcoForte)')) {
                        return (
                          <div className="flex justify-between mt-24">
                            <div className="border-t border-black w-[45%] text-center pt-2">
                              Vendedor (ArcoForte)
                            </div>
                            <div className="border-t border-black w-[45%] text-center pt-2">
                              Assinatura do Cliente<br/>
                              <span className="text-xs">Local e Data: ___________________, ____/____/______</span>
                            </div>
                          </div>
                        )
                      }
                      return <p className="mb-4 text-slate-700 leading-relaxed" {...props} />
                    }
                  }}
                >
                  {proposta.texto_conteudo}
                </ReactMarkdown>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
