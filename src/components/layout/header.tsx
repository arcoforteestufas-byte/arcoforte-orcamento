"use client"

import { Search, Menu, X } from "lucide-react"
import { MenuAcessibilidade } from "./menu-acessibilidade"
import { useState } from "react"
import Image from "next/image"
import { Sidebar } from "./sidebar"
import { useSettings } from "@/contexts/SettingsContext"
import { User as SupabaseUser } from "@supabase/supabase-js"

export function Header({ user }: { user?: SupabaseUser | null }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { settings } = useSettings()

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between bg-primary px-4 sm:px-6 shadow-sm border-b border-primary/20">
        <div className="flex items-center gap-3 z-10">
          <button 
            className="lg:hidden flex items-center gap-2 rounded-lg px-2 py-1.5 text-white hover:bg-black/15 transition-colors"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menu"
          >
            <Menu className="h-6 w-6" />
            <span className="hidden sm:inline text-sm font-semibold">Menu</span>
          </button>
        </div>

        {/* Logo Centralizada no Mobile */}
        <div className="absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 sm:hidden flex items-center justify-center pointer-events-none z-0">
          {settings.logo_url ? (
            <div className="relative w-[170px] h-[48px] bg-white rounded flex items-center justify-center shadow-sm shrink-0 overflow-hidden">
              <div className="relative w-full h-full flex items-center justify-center">
                <Image 
                  src={settings.logo_url} 
                  alt={`Logo`} 
                  fill
                  sizes="170px"
                  className="object-contain scale-[1.55]" 
                  priority
                />
              </div>
            </div>
          ) : (
            <span className="text-white font-black tracking-widest text-sm line-clamp-1 bg-primary px-2">
              {settings.nome_empresa.toUpperCase()}
            </span>
          )}
        </div>
        
        <div className="flex items-center gap-3">
          <div className="relative hidden md:block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white" />
            <input
              type="search"
              placeholder="Busca rápida..."
              aria-label="Busca rápida"
              className="h-9 w-56 lg:w-64 rounded-md bg-black/15 pl-9 pr-4 text-sm text-white placeholder:text-white/90 focus:bg-white focus:text-slate-900 focus:placeholder:text-slate-500 focus:outline-none transition-colors"
            />
          </div>
          <MenuAcessibilidade preferenciaConta={user?.user_metadata?.acessibilidade} />
        </div>
      </header>

      {/* Mobile Menu Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div 
            className="fixed inset-0 bg-black/50 animate-in fade-in duration-200"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-72 max-w-[85%] flex-col bg-white shadow-xl animate-in slide-in-from-left duration-300 ease-[var(--ease-drawer)]">
            <button 
              className="absolute right-3 top-3 text-slate-700 hover:text-slate-950 hover:bg-slate-100 z-50 p-2 rounded-full"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
            >
              <X className="h-6 w-6" />
            </button>
            <Sidebar user={user} onClose={() => setMobileMenuOpen(false)} />
          </div>
        </div>
      )}
    </>
  )
}
