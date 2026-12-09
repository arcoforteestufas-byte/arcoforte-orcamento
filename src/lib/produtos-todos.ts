import type { SupabaseClient } from "@supabase/supabase-js"

/** Todos os produtos ativos (o Supabase devolve no máximo 1000 por consulta, então busca em páginas) */
export async function buscarTodosProdutosAtivos(supabase: SupabaseClient) {
  const todos: Record<string, unknown>[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from("produtos").select("*").eq("ativo", true).order("codigo").range(de, de + 999)
    if (error) throw new Error(error.message)
    todos.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return todos
}
