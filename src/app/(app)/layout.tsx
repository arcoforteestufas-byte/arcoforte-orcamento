import { Sidebar } from "@/components/layout/sidebar"
import { Header } from "@/components/layout/header"
import { ChatWidget } from "@/components/chat-widget"
import { Conteudo } from "@/components/layout/conteudo"
import { SettingsProvider } from "@/contexts/SettingsContext"

import { obterUsuario } from "@/utils/supabase/server"

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await obterUsuario()

  return (
    <SettingsProvider>
      <div className="app-shell flex h-screen w-full bg-slate-50 overflow-hidden font-sans selection:bg-primary/20 selection:text-primary">
        <div className="hidden lg:block print:hidden">
        <Sidebar user={user} recolhivel />
      </div>
      
      <div className="app-shell flex flex-1 flex-col h-full overflow-hidden relative">
        <div className="print:hidden"><Header user={user} /></div>
        
        <main className="app-shell flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 z-10 print:p-0">
          <Conteudo>{children}</Conteudo>
        </main>
      </div>

      <div className="print:hidden"><ChatWidget /></div>
    </div>
    </SettingsProvider>
  )
}
