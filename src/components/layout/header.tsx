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
      <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between border-b border-border bg-white/95 px-4 backdrop-blur supports-backdrop-filter:bg-white/85 sm:px-6">
        <div className="flex items-center gap-3 z-10">
          <button 
            className="lg:hidden flex items-center gap-2 rounded-md px-2 py-1.5 text-slate-800 hover:bg-slate-100 transition-colors"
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
            <div className="relative w-[150px] h-[40px] flex items-center justify-center shrink-0 overflow-hidden">
              <div className="relative w-full h-full flex items-center justify-center">
                <Image 
                  src={settings.logo_url} 
                  alt={`Logo`} 
                  fill
                  sizes="170px"
                  className="object-contain" 
                  priority
                />
              </div>
            </div>
          ) : (
            <span className="text-slate-900 font-bold text-base line-clamp-1 [font-stretch:115%]">
              {settings.nome_empresa}
            </span>
          )}
        </div>
        
        <div className="flex items-center gap-3">
          <div className="relative hidden md:block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              type="search"
              placeholder="Busca rápida..."
              aria-label="Busca rápida"
              className="h-9 w-56 lg:w-72 rounded-md border border-transparent bg-slate-100 pl-9 pr-4 text-sm text-slate-900 placeholder:text-slate-500 focus:border-primary focus:bg-white focus:outline-none focus:ring-3 focus:ring-primary/15 transition-colors"
            />
          </div>
          <MenuAcessibilidade preferenciaConta={user?.user_metadata?.acessibilidade} />
        </div>
      </header>

      {/* Mobile Menu Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div 
            className="fixed inset-0 bg-black/50 transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-72 max-w-[85%] flex-col bg-[var(--grafite)] shadow-xl animate-in slide-in-from-left-4 duration-300">
            <button 
              className="absolute right-3 top-3 text-white/80 hover:text-white hover:bg-white/10 z-50 p-2 rounded-full"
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
