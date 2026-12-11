import type { Metadata } from "next";
import { Archivo, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// Archivo: grotesca de largura variável. Títulos usam a versão mais larga (estrutura, aço);
// o texto corrido fica na largura normal.
const archivo = Archivo({
  variable: "--font-app",
  subsets: ["latin"],
  axes: ["wdth"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ArcoForte Orçamentos",
  description: "Sistema gerador de orçamentos ArcoForte",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${archivo.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Acessibilidade: aplica o tamanho do texto e o contraste escolhidos antes de desenhar a tela */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var a=JSON.parse(localStorage.getItem("acessibilidade")||"{}");if(a.texto&&a.texto!=="normal")document.documentElement.dataset.texto=a.texto;if(a.contraste==="alto")document.documentElement.dataset.contraste="alto"}catch(e){}try{var m=localStorage.getItem("menu-recolhido");if(m==="1"||(m===null&&innerWidth<1366))document.documentElement.dataset.menu="recolhido"}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-[var(--aco)]" suppressHydrationWarning>
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
