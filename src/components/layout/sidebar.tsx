"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { resumoPrazos } from "@/app/actions/entregas"
import type { ResumoPrazos } from "@/lib/entregas-types"
import { Tractor, Home, Users, Package, Settings, LogOut, FileText, Search, FileSearch, BookOpen, Kanban, Truck, ClipboardCheck, FilePlus, PanelLeftClose, PanelLeftOpen } from "lucide-react"

import { cn } from "@/lib/utils"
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
  useEffect(() => {
    if (!veAlerta || Date.now() - ultimaBusca.current < 120000) return
    ultimaBusca.current = Date.now()
    resumoPrazos().then(setResumo).catch(() => {})
  }, [veAlerta, pathname])
  const alerta = resumo ? resumo.atrasada + resumo.depois_prazo + resumo.risco : 0
  const alertaGrave = !!resumo && resumo.atrasada + resumo.depois_prazo > 0

  const R = recolhivel // classes do menu recolhido só no menu do computador
  return (
    <div className={cn("relative z-40 flex h-full w-68 flex-col bg-[var(--grafite)] text-white transition-[width] duration-200", R && "in-data-[menu=recolhido]:w-[4.75rem]")}>
      {/* Marca: plaqueta branca com o logo sobre o desenho dos arcos da estufa */}
      <div className={cn("relative overflow-hidden px-5 pb-5 pt-6 [@media(max-height:760px)]:py-3", R && "in-data-[menu=recolhido]:px-2.5 in-data-[menu=recolhido]:py-3")}>
        <svg aria-hidden viewBox="0 0 272 72" preserveAspectRatio="none" className={cn("pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full text-white/[0.07]", R && "in-data-[menu=recolhido]:hidden")}>
          <g fill="none" stroke="currentColor" strokeWidth="1.25">
            <path d="M0 72 C 0 30, 68 30, 68 72 C 68 30, 136 30, 136 72 C 136 30, 204 30, 204 72 C 204 30, 272 30, 272 72" />
            <path d="M0 72 C 0 46, 68 46, 68 72 M68 72 C 68 46, 136 46, 136 72 M136 72 C 136 46, 204 46, 204 72 M204 72 C 204 46, 272 46, 272 72" />
            <path d="M34 39 V72 M102 39 V72 M170 39 V72 M238 39 V72" />
          </g>
        </svg>
        <div className="relative flex items-center gap-3">
          <div className={cn("relative flex h-12 w-full max-w-[11.5rem] items-center justify-center overflow-hidden rounded-lg bg-white px-2 shadow-[0_1px_0_rgb(255_255_255/0.1),0_6px_16px_rgb(0_0_0/0.25)] [@media(max-height:760px)]:h-10", R && "in-data-[menu=recolhido]:h-11 in-data-[menu=recolhido]:w-11 in-data-[menu=recolhido]:px-1")}>
            {settings.logo_url ? (
              <Image src={settings.logo_url} alt={`Logo ${settings.nome_empresa}`} fill sizes="184px" className="object-contain p-1.5" />
            ) : (
              <span className="text-lg font-black tracking-tight text-[var(--grafite)] [font-stretch:120%]">AF</span>
            )}
          </div>
        </div>
        <div className={cn("relative mt-3 flex items-baseline gap-2 [@media(max-height:760px)]:hidden", R && "in-data-[menu=recolhido]:hidden")}>
          <span className="text-[15px] font-bold leading-none [font-stretch:115%]">{settings.nome_empresa}</span>
          <span className="text-xs font-medium leading-none text-primary">Orçamento</span>
        </div>
      </div>

      <div className={cn("flex-1 overflow-auto overflow-x-hidden border-t border-white/10 py-4 [@media(max-height:760px)]:py-2", R && "in-data-[menu=recolhido]:py-3")}>
        <nav className={cn("grid gap-0.5 px-3 text-sm font-medium", R && "in-data-[menu=recolhido]:px-2")} aria-label="Menu principal">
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
                  "group relative flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors",
                  R && "in-data-[menu=recolhido]:justify-center in-data-[menu=recolhido]:px-0 in-data-[menu=recolhido]:py-3",
                  isActive ? "bg-white/[0.09] text-white" : "text-white/70 hover:bg-white/[0.05] hover:text-white"
                )}
                onClick={() => onClose?.()}
              >
                {/* marcador do item atual: barra laranja na borda */}
                {isActive && <span aria-hidden className={cn("absolute -left-3 top-1.5 bottom-1.5 w-1 rounded-r-full bg-primary", R && "in-data-[menu=recolhido]:-left-2")} />}
                <item.icon className={cn("h-5 w-5 shrink-0", isActive ? "text-primary" : "text-white/70 group-hover:text-white")} aria-hidden />
                <span className={R ? "in-data-[menu=recolhido]:sr-only" : ""}>{item.name}</span>
                {item.href === "/entregas" && alerta > 0 && (
                  <span title="Vendas com prazo do contrato atrasado ou em risco"
                    className={cn("ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-5",
                      R && "in-data-[menu=recolhido]:absolute in-data-[menu=recolhido]:right-1 in-data-[menu=recolhido]:top-0.5 in-data-[menu=recolhido]:ml-0 in-data-[menu=recolhido]:min-w-4 in-data-[menu=recolhido]:px-1 in-data-[menu=recolhido]:leading-4",
                      alertaGrave ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950")}>
                    {alerta}
                  </span>
                )}
              </Link>
            )
          })}
        </nav>
      </div>

      <div className={cn("mt-auto border-t border-white/10 p-3 [@media(max-height:760px)]:p-2", R && "in-data-[menu=recolhido]:p-2")}>
        <div className={cn("mb-2 flex items-center gap-3 rounded-lg px-2 py-2", R && "in-data-[menu=recolhido]:justify-center in-data-[menu=recolhido]:px-0")} title={recolhido ? `${nome} · ${cargo}` : undefined}>
          {user?.user_metadata?.foto_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.user_metadata.foto_url} alt={nome} className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-white/15" />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white ring-2 ring-white/10">
              <span className="text-xs font-bold">{nome.substring(0, 2).toUpperCase()}</span>
            </div>
          )}
          <div className={cn("flex min-w-0 flex-col", R && "in-data-[menu=recolhido]:hidden")}>
            <span className="truncate text-sm font-semibold leading-tight text-white" title={nome}>{nome}</span>
            <span className="truncate text-xs text-white/70" title={cargo}>{cargo}</span>
          </div>
        </div>
        <div className={cn("flex items-center gap-1", R && "in-data-[menu=recolhido]:flex-col")}>
          <button
            type="button"
            className={cn("flex flex-1 items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-white/70 hover:bg-white/[0.06] hover:text-white", R && "in-data-[menu=recolhido]:w-full in-data-[menu=recolhido]:flex-none in-data-[menu=recolhido]:justify-center in-data-[menu=recolhido]:px-0")}
            title={recolhido ? "Sair" : undefined}
            onClick={async () => {
              const { createClient } = await import('@/utils/supabase/client')
              const supabase = createClient()
              await supabase.auth.signOut()
              window.location.href = '/login'
            }}
          >
            <LogOut className="h-5 w-5" aria-hidden />
            <span className={R ? "in-data-[menu=recolhido]:sr-only" : ""}>Sair</span>
          </button>
          {recolhivel && (
            <button type="button" onClick={alternar}
              aria-label={recolhido ? "Abrir o menu" : "Recolher o menu"} title={recolhido ? "Abrir o menu" : "Recolher o menu (só ícones)"}
              aria-expanded={!recolhido}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white/70 hover:bg-white/[0.06] hover:text-white in-data-[menu=recolhido]:w-full">
              {recolhido ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
            </button>
          )}
        </div>
        <div className={cn("mt-2 text-center text-[10px] text-white/45 [@media(max-height:760px)]:hidden", R && "in-data-[menu=recolhido]:hidden")}>
          v{require("../../../package.json").version}
          {process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA && <> · {process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA.substring(0, 7)}</>}
        </div>
      </div>
    </div>
  )
}
