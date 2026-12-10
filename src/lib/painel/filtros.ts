// Filtros do painel do administrador (vêm da URL)
import { HOJE, dataLocal, type LeadPainel } from "./dados"

export type AbaPainel = "geral" | "vendas" | "prospeccao"
export type FiltrosPainel = {
  aba: AbaPainel
  periodo: string
  de: string
  ate: string
  vendedor: string
  origem: string
  uf: string
  tipo: "" | "estufa" | "insumos"
}

export const PERIODOS: { valor: string; rotulo: string }[] = [
  { valor: "mes", rotulo: "Este mês" },
  { valor: "mes_passado", rotulo: "Mês passado" },
  { valor: "7d", rotulo: "Últimos 7 dias" },
  { valor: "30d", rotulo: "Últimos 30 dias" },
  { valor: "90d", rotulo: "Últimos 90 dias" },
  { valor: "ano", rotulo: "Este ano" },
  { valor: "12m", rotulo: "Últimos 12 meses" },
  { valor: "personalizado", rotulo: "Escolher datas" },
]

const isoDia = (d: Date) => d.toISOString().slice(0, 10)
const somaDias = (dia: string, n: number) => isoDia(new Date(new Date(dia + "T12:00:00Z").getTime() + n * 86400000))
const br = (dia: string) => dia.split("-").reverse().join("/")

export function lerFiltros(sp: Record<string, string | string[] | undefined>): FiltrosPainel {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "")
  const aba = (["geral", "vendas", "prospeccao"] as const).includes(s("aba") as AbaPainel) ? (s("aba") as AbaPainel) : "geral"
  const periodo = PERIODOS.some(p => p.valor === s("periodo")) ? s("periodo") : "mes"
  const tipo = s("tipo") === "estufa" || s("tipo") === "insumos" ? (s("tipo") as "estufa" | "insumos") : ""
  return { aba, periodo, de: s("de"), ate: s("ate"), vendedor: s("vendedor"), origem: s("origem"), uf: s("uf").toUpperCase(), tipo }
}

/** Intervalo do período (datas locais, inclusive) e o período anterior de mesmo tamanho */
export function intervalo(f: FiltrosPainel) {
  const hoje = HOJE()
  const [y, m] = hoje.split("-").map(Number)
  let de = hoje, ate = hoje, rotulo = ""
  switch (f.periodo) {
    case "mes_passado": {
      const d = new Date(Date.UTC(y, m - 2, 1)); de = isoDia(d); ate = isoDia(new Date(Date.UTC(y, m - 1, 0))); rotulo = "mês passado"; break
    }
    case "7d": de = somaDias(hoje, -6); rotulo = "últimos 7 dias"; break
    case "30d": de = somaDias(hoje, -29); rotulo = "últimos 30 dias"; break
    case "90d": de = somaDias(hoje, -89); rotulo = "últimos 90 dias"; break
    case "ano": de = `${y}-01-01`; rotulo = `${y}`; break
    case "12m": de = isoDia(new Date(Date.UTC(y - 1, m - 1, Number(hoje.slice(8)) + 1))); rotulo = "últimos 12 meses"; break
    case "personalizado": {
      const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)
      de = ok(f.de) ? f.de : `${hoje.slice(0, 7)}-01`; ate = ok(f.ate) ? f.ate : hoje
      if (de > ate) [de, ate] = [ate, de]
      rotulo = `${br(de)} a ${br(ate)}`; break
    }
    default: de = `${hoje.slice(0, 7)}-01`; rotulo = "este mês"
  }
  const dias = Math.round((new Date(ate + "T12:00:00Z").getTime() - new Date(de + "T12:00:00Z").getTime()) / 86400000) + 1
  const antAte = somaDias(de, -1), antDe = somaDias(de, -dias)
  return { de, ate, rotulo, dias, antDe, antAte }
}

export const noIntervalo = (iso: string | null | undefined, de: string, ate: string) => {
  if (!iso) return false
  const d = dataLocal(iso)
  return d >= de && d <= ate
}

/** Filtros de vendedor, origem e UF sobre os leads */
export function filtrarLeads(leads: LeadPainel[], f: FiltrosPainel) {
  return leads.filter(l => (!f.vendedor || l.vendedor_id === f.vendedor)
    && (!f.origem || (f.origem === "_sem" ? !l.origem_id : l.origem_id === f.origem))
    && (!f.uf || (l.uf || "").toUpperCase() === f.uf))
}

export const temFiltro = (f: FiltrosPainel) => !!(f.vendedor || f.origem || f.uf || f.tipo)
