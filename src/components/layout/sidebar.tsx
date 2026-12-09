"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { resumoPrazos } from "@/app/actions/entregas"
import type { ResumoPrazos } from "@/lib/entregas-types"
import { Tractor, Home, Users, Package, Settings, LogOut, FileText, Search, FileSearch, BookOpen, Kanban, Truck, ClipboardCheck, FilePlus } from "lucide-react"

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

export function Sidebar({ user, onClose }: { user?: SupabaseUser | null, onClose?: () => void }) {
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

  return (
    <div className="flex h-full w-72 flex-col border-r border-slate-200 bg-white shadow-[4px_0_24px_rgba(0,0,0,0.02)] z-40">
      <div className="flex flex-col items-center justify-center border-b border-slate-200 px-4 py-8 [@media(max-height:760px)]:py-3 bg-gradient-to-b from-slate-50/50 to-transparent">
        <div className="w-36 max-h-24 flex items-center justify-center rounded-xl mb-1 text-primary relative min-h-[60px] [@media(max-height:760px)]:min-h-[36px] [@media(max-height:760px)]:w-24">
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
        <span className="font-black text-base tracking-tight text-slate-800">{settings.nome_empresa.toUpperCase()}</span>
        <span className="text-[11px] text-primary uppercase tracking-widest mt-0.5 font-bold [@media(max-height:760px)]:hidden">Orçamento</span>
      </div>

      <div className="flex-1 overflow-auto py-6 [@media(max-height:760px)]:py-3">
        <nav className="grid gap-1.5 px-4 text-sm font-medium">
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
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 transition-all",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-md shadow-primary/20"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-950"
                )}
                onClick={() => onClose?.()}
              >
                <item.icon className={cn("h-5 w-5 shrink-0", isActive ? "text-primary-foreground" : "text-slate-600")} aria-hidden />
                {item.name}
                {item.href === "/entregas" && alerta > 0 && (
                  <span title="Vendas com prazo do contrato atrasado ou em risco"
                    className={cn("ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-5",
                      alertaGrave ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950")}>
                    {alerta}
                  </span>
                )}
              </Link>
            )
          })}
        </nav>
      </div>

      <div className="mt-auto p-4 [@media(max-height:760px)]:p-2 border-t border-slate-200 bg-white">
        <div className="flex items-center gap-3 mb-4 [@media(max-height:760px)]:mb-1 px-2 py-2 rounded-xl bg-slate-50 border border-slate-200">
          {user?.user_metadata?.foto_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.user_metadata.foto_url} alt={nome} className="h-10 w-10 rounded-full object-cover shadow-sm shrink-0 ring-2 ring-white" />
          ) : (
            <div className="h-10 w-10 rounded-full bg-gradient-to-br from-primary to-[#ff8c42] flex items-center justify-center text-white shadow-sm shrink-0">
              <span className="font-bold text-xs">{nome.substring(0, 2).toUpperCase()}</span>
            </div>
          )}
          <div className="flex flex-col overflow-hidden">
            <span className="text-sm font-bold text-slate-800 leading-tight truncate" title={nome}>{nome}</span>
            <span className="text-[11px] text-primary font-bold truncate" title={cargo.toUpperCase()}>{cargo.toUpperCase()}</span>
          </div>
        </div>
        <Button
          variant="ghost"
          className="w-full justify-start gap-2 text-slate-700 hover:text-slate-950 hover:bg-slate-100"
          onClick={async () => {
            const { createClient } = await import('@/utils/supabase/client')
            const supabase = createClient()
            await supabase.auth.signOut()
            window.location.href = '/login'
          }}
        >
          <LogOut className="h-4 w-4" />
          Desconectar
        </Button>
        <div className="mt-3 text-center flex flex-col items-center [@media(max-height:760px)]:hidden">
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
