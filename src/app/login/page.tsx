import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Mail, Lock, LogIn, ArrowRight } from "lucide-react"
import { login } from "./actions"
import Link from "next/link"
import { ClearCacheButton } from "@/components/clear-cache-button"
import { createClient } from "@/utils/supabase/server"

type Props = {
  searchParams: Promise<{ message?: string }>
}

export default async function LoginPage({ searchParams }: Props) {
  const { message } = await searchParams;
  
  const supabase = await createClient()
  const { data: config } = await supabase.from('configuracoes').select('logo_url').limit(1).single()

  return (
    <div className="grid min-h-screen w-full bg-white lg:grid-cols-[minmax(0,1.1fr)_minmax(28rem,1fr)]">
      {/* Painel da marca: o perfil dos arcos de uma estufa em linhas */}
      <aside className="relative hidden overflow-hidden bg-[var(--grafite)] text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <svg aria-hidden viewBox="0 0 640 360" preserveAspectRatio="xMidYMax slice" className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] w-full text-white/[0.08]">
          <g fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M0 360 C 0 150, 160 150, 160 360 C 160 150, 320 150, 320 360 C 320 150, 480 150, 480 360 C 480 150, 640 150, 640 360" />
            <path d="M0 360 C 0 230, 160 230, 160 360 M160 360 C 160 230, 320 230, 320 360 M320 360 C 320 230, 480 230, 480 360 M480 360 C 480 230, 640 230, 640 360" />
            <path d="M80 158 V360 M240 158 V360 M400 158 V360 M560 158 V360" />
            <path d="M0 300 H640" strokeDasharray="2 10" />
          </g>
        </svg>
        <div className="relative inline-flex h-14 w-fit items-center rounded-lg bg-white px-3 shadow-[0_8px_24px_rgb(0_0_0/0.3)]">
          {config?.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={config.logo_url} alt="ArcoForte" className="h-11 w-auto object-contain" />
          ) : (
            <span className="text-xl font-black text-[var(--grafite)] [font-stretch:120%]">ArcoForte</span>
          )}
        </div>
        <div className="relative max-w-md pb-24">
          <h1 className="text-4xl font-bold leading-[1.1]">Do orçamento à entrega da estufa, num lugar só.</h1>
          <p className="mt-4 text-base text-white/70">Orçamentos, CRM, propostas e logística da ArcoForte.</p>
        </div>
      </aside>

      <main className="flex flex-col">
        <div className="h-1.5 bg-primary lg:hidden" aria-hidden />
        <div className="flex flex-1 items-center justify-center px-6 py-12 sm:px-10">
          <div className="w-full max-w-[400px]">
            <div className="mb-8 lg:hidden">
              {config?.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={config.logo_url} alt="ArcoForte" className="h-16 w-auto object-contain" />
              ) : (
                <div className="inline-flex rounded-lg bg-[#fff3eb] p-3"><LogIn className="h-6 w-6 text-primary" /></div>
              )}
            </div>
            <h2 className="text-2xl font-bold text-slate-950">Entrar</h2>
            <p className="mt-1 text-sm text-slate-600">Use o e-mail e a senha da sua conta ArcoForte.</p>

            {message && (
              <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
                {message}
              </div>
            )}

            <form action={login} className="mt-8 grid gap-5">
              <div className="grid gap-1.5">
                <Label htmlFor="email" className="text-sm font-medium text-slate-800">E-mail</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-500" />
                  <Input name="email" id="email" type="email" autoComplete="email" placeholder="seuemail@arcoforte.com.br" required className="h-11 pl-10" />
                </div>
              </div>

              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-sm font-medium text-slate-800">Senha</Label>
                  <Link href="#" className="text-xs font-medium text-[#b4561a] hover:underline">Esqueci a senha</Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-500" />
                  <Input name="password" id="password" type="password" autoComplete="current-password" placeholder="••••••••" required className="h-11 pl-10" />
                </div>
              </div>

              <Button type="submit" size="lg" className="mt-2 h-11 w-full text-base">
                Entrar
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            <div className="mt-8 border-t border-border pt-6 text-center">
              <ClearCacheButton />
            </div>
          </div>
        </div>
        <p className="pb-6 text-center text-xs text-slate-500">© 2026 ArcoForte</p>
      </main>
    </div>
  )
}
