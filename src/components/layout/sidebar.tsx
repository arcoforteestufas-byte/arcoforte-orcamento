"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import type { ResumoPrazos } from "@/lib/entregas-types"
import { Tractor, Home, Users, Package, Settings, LogOut, FileText, Search, FileSearch, BookOpen, Kanban, Truck, ClipboardCheck, FilePlus, PanelLeftClose, PanelLeftOpen } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useSettings } from "@/contexts/SettingsContext"
import { User as SupabaseUser } from "@supabase/supabase-js"

const navigation = [
  { name: "Painel", href: "/", icon: Home, adminOnly: false },
  { name: "CRM", href: "/crm", icon: Kanban, adminOnly: false, escondeLogistica: true },
  // vendedor faz orçamento e proposta só pelo cartão do lead no CRM
  { name: "Orçamentos", href: "/orcamentos", icon: FileText, adminOnly: false, escondeVendedor: true, escondeLogistica: true },
  { name: "Propostas", href: "/propostas", icon: FileText, adminOnly: false, escondeVendedor: true, escondeLogistica: true },
  // vendedor (só o cargo Vendedor, não o SDR) não vê a lista geral, mas pode gerar uma proposta avulsa
  { name: "Proposta avulsa", href: "/propostas/nova", icon: FilePlus, adminOnly: false, soVendedor: true },
  { name: "Entregas", href: "/entregas", icon: Truck, adminOnly: false },
  { name: "Expedição", href: "/expedicao", icon: ClipboardCheck, adminOnly: false, soExpedicao: true },
  { name: "Croquis", href: "/croquis", icon: FileSearch, adminOnly: false },
  { name: "Clientes", href: "/clientes", icon: Users, adminOnly: false },
  { name: "Produtos", href: "/produtos", icon: Package, adminOnly: true },
  { name: "Configurações", href: "/admin/configuracoes", icon: Settings, adminOnly: true },
]

/** Menu recolhido (só ícones): guardado no navegador; o atributo no <html> é posto antes de desenhar (layout raiz) */
function useMenuRecolhido() {
  const [recolhido, setRecolhido] = useState(false)
  useEffect(() => { setRecolhido(document.documentElement.dataset.menu === "recolhido") }, [])
  const alternar = () => {
    const novo = !recolhido
    setRecolhido(novo)
    if (novo) document.documentElement.dataset.menu = "recolhido"
    else delete document.documentElement.dataset.menu
    try { localStorage.setItem("menu-recolhido", novo ? "1" : "0") } catch {}
  }
  return { recolhido, alternar }
}

export function Sidebar({ user, onClose, recolhivel = false }: { user?: SupabaseUser | null, onClose?: () => void, recolhivel?: boolean }) {
  const { recolhido: recolhidoEstado, alternar } = useMenuRecolhido()
  const recolhido = recolhivel && recolhidoEstado
  // classes "in-data-[menu=recolhido]:…" valem só quando o <html> tem data-menu="recolhido" (menu do computador)
  const pathname = usePathname()
  const { settings } = useSettings()

  const cargo = user?.user_metadata?.cargo || 'Visualizador'
  const isAdministrador = cargo === 'Administrador'
  const nome = user?.user_metadata?.nome || user?.email?.split('@')[0] || 'Usuário'

  const isVendedor = cargo === 'Vendedor' || cargo === 'SDR'
  const isLogistica = cargo === 'Logística'
  const isExpedicao = cargo === 'Expedição'
  const filteredNavigation = navigation.filter(item => isExpedicao
    // expedição só trabalha na separação/conferência
    ? item.href === "/expedicao"
    : (!item.adminOnly || isAdministrador)
      && !(isVendedor && item.escondeVendedor) && !(isLogistica && item.escondeLogistica)
      && !(item.soExpedicao && !isAdministrador && !isLogistica)
      // só o cargo Vendedor (o SDR não faz orçamento nem proposta)
      && !(item.soVendedor && cargo !== 'Vendedor'))

  // alerta de prazo do contrato no item Entregas (admin e logística), atualizado ao navegar (no máx. a cada 2 min)
  const [resumo, setResumo] = useState<ResumoPrazos | null>(null)
  const ultimaBusca = useRef(0)
  const veAlerta = isAdministrador || isLogistica
  // Busca o alerta fora da fila de navegação (rota GET), depois que a tela já abriu,
  // e atualiza a cada 5 minutos. Antes rodava a cada troca de tela e atrasava a navegação.
  useEffect(() => {
    if (!veAlerta) return
    let vivo = true
    const buscar = () => {
      ultimaBusca.current = Date.now()
      fetch("/api/resumo-prazos", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(d => { if (vivo) setResumo(d) }).catch(() => {})
    }
    const primeira = setTimeout(buscar, 2000)
    const repetir = setInterval(buscar, 5 * 60 * 1000)
    return () => { vivo = false; clearTimeout(primeira); clearInterval(repetir) }
  }, [veAlerta])
  const alerta = resumo ? resumo.atrasada + resumo.depois_prazo + resumo.risco : 0
  const alertaGrave = !!resumo && resumo.atrasada + resumo.depois_prazo > 0

  return (
    <div className={cn("flex h-full w-72 flex-col border-r border-slate-200 bg-white z-40 transition-[width] duration-200", (recolhivel ? "in-data-[menu=recolhido]:w-[4.75rem]" : ""))}>
      <div className={cn("flex flex-col items-center justify-center border-b border-slate-200 px-4 py-8 [@media(max-height:760px)]:py-3", (recolhivel ? "in-data-[menu=recolhido]:px-2 in-data-[menu=recolhido]:py-3" : ""))}>
        <div className={cn("w-36 max-h-24 flex items-center justify-center rounded-xl mb-1 text-primary relative min-h-[60px] [@media(max-height:760px)]:min-h-[36px] [@media(max-height:760px)]:w-24", (recolhivel ? "in-data-[menu=recolhido]:w-12 in-data-[menu=recolhido]:min-h-[36px]" : ""))}>
          {settings.logo_url ? (
            <Image
              src={settings.logo_url}
              alt={`Logo ${settings.nome_empresa}`}
              fill
              className="object-contain"
            />
          ) : (
            <div className="flex flex-col items-center justify-center">
              <span className="font-black text-2xl tracking-tighter">AF</span>
            </div>
          )}
        </div>
        <span className={cn("font-black text-base tracking-tight text-slate-800", (recolhivel ? "in-data-[menu=recolhido]:hidden" : ""))}>{settings.nome_empresa}</span>
        <span className={cn("text-[11px] text-primary mt-0.5 font-bold [@media(max-height:760px)]:hidden", (recolhivel ? "in-data-[menu=recolhido]:hidden" : ""))}>Orçamento</span>
      </div>

      {recolhivel && (
        <div className={cn("flex px-4 pt-3", (recolhivel ? "in-data-[menu=recolhido]:justify-center in-data-[menu=recolhido]:px-2" : ""))}>
          <button type="button" onClick={alternar}
            aria-label={recolhido ? "Abrir o menu" : "Recolher o menu"} title={recolhido ? "Abrir o menu" : "Recolher o menu (só ícones)"}
            aria-expanded={!recolhido}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950">
            {recolhido ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
            <span className={(recolhivel ? "in-data-[menu=recolhido]:hidden" : "")}>Recolher menu</span>
          </button>
        </div>
      )}

      <div className={cn("flex-1 overflow-auto overflow-x-hidden py-6 [@media(max-height:760px)]:py-3", recolhivel && "pt-3")}>
        <nav className={cn("grid gap-1.5 px-4 text-sm font-medium", (recolhivel ? "in-data-[menu=recolhido]:px-2" : ""))} aria-label="Menu principal">
          {filteredNavigation.map((item) => {
            const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href))
              // vendedor dentro de um orçamento/proposta continua "no CRM"
              || (isVendedor && item.href === "/crm" && (pathname.startsWith("/orcamentos") || (pathname.startsWith("/propostas") && !pathname.startsWith("/propostas/nova"))))
              // logística abrindo um lead ganho (ou o orçamento dele) continua "em Entregas"
              || (isLogistica && item.href === "/entregas" && (pathname.startsWith("/crm") || pathname.startsWith("/orcamentos") || pathname.startsWith("/propostas")))
            return (
              <Link
                key={item.name}
                href={item.href}
                title={recolhido ? item.name : undefined}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-3 rounded-md px-3 py-2 transition-colors duration-150",
                  (recolhivel ? "in-data-[menu=recolhido]:justify-center in-data-[menu=recolhido]:px-0 in-data-[menu=recolhido]:py-3" : ""),
                  isActive
                    ? "bg-slate-100 font-semibold text-slate-950"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-950"
                )}
                onClick={() => onClose?.()}
              >
                <item.icon className={cn("h-5 w-5 shrink-0", isActive ? "text-primary" : "text-slate-500")} aria-hidden />
                <span className={(recolhivel ? "in-data-[menu=recolhido]:sr-only" : "")}>{item.name}</span>
                {item.href === "/entregas" && alerta > 0 && (
                  <span title="Vendas com prazo do contrato atrasado ou em risco"
                    className={cn("ml-auto text-xs font-semibold tabular-nums",
                      (recolhivel ? "in-data-[menu=recolhido]:absolute in-data-[menu=recolhido]:right-1 in-data-[menu=recolhido]:top-0.5 in-data-[menu=recolhido]:ml-0 in-data-[menu=recolhido]:min-w-4 in-data-[menu=recolhido]:px-1 in-data-[menu=recolhido]:leading-4" : ""),
                      alertaGrave ? "text-red-700" : "text-amber-700")}>
                    {alerta}
                  </span>
                )}
              </Link>
            )
          })}
        </nav>
      </div>

      <div className={cn("mt-auto p-4 [@media(max-height:760px)]:p-2 border-t border-slate-200 bg-white", (recolhivel ? "in-data-[menu=recolhido]:p-2" : ""))}>
        <div className={cn("flex items-center gap-3 mb-4 [@media(max-height:760px)]:mb-1 px-2 py-2 rounded-xl bg-slate-50 border border-slate-200", (recolhivel ? "in-data-[menu=recolhido]:justify-center in-data-[menu=recolhido]:border-0 in-data-[menu=recolhido]:bg-transparent in-data-[menu=recolhido]:px-0 in-data-[menu=recolhido]:mb-1" : ""))} title={recolhido ? `${nome} · ${cargo}` : undefined}>
          {user?.user_metadata?.foto_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.user_metadata.foto_url} alt={nome} className="h-10 w-10 rounded-full object-cover shadow-sm shrink-0 ring-2 ring-white" />
          ) : (
            <div className="h-10 w-10 rounded-full bg-primary flex items-center justify-center text-white shadow-sm shrink-0">
              <span className="font-bold text-xs">{nome.substring(0, 2).toUpperCase()}</span>
            </div>
          )}
          <div className={cn("flex flex-col overflow-hidden", (recolhivel ? "in-data-[menu=recolhido]:hidden" : ""))}>
            <span className="text-sm font-bold text-slate-800 leading-tight truncate" title={nome}>{nome}</span>
            <span className="text-xs text-slate-600 truncate" title={cargo}>{cargo}</span>
          </div>
        </div>
        <Button
          variant="ghost"
          className={cn("w-full justify-start gap-2 text-slate-700 hover:text-slate-950 hover:bg-slate-100", (recolhivel ? "in-data-[menu=recolhido]:justify-center in-data-[menu=recolhido]:px-0" : ""))}
          title={recolhido ? "Desconectar" : undefined}
          onClick={async () => {
            const { createClient } = await import('@/utils/supabase/client')
            const supabase = createClient()
            await supabase.auth.signOut()
            window.location.href = '/login'
          }}
        >
          <LogOut className="h-5 w-5" />
          <span className={(recolhivel ? "in-data-[menu=recolhido]:sr-only" : "")}>Desconectar</span>
        </Button>
        <div className={cn("mt-3 text-center flex flex-col items-center [@media(max-height:760px)]:hidden", (recolhivel ? "in-data-[menu=recolhido]:hidden" : ""))}>
          <span className="text-[10px] text-slate-500 font-medium">
            v{require("../../../package.json").version}
          </span>
          {process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA && (
            <span className="text-[9px] text-slate-300">
              {process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA.substring(0, 7)}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
