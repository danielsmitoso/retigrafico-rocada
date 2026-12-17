// Leituras do painel do escritório.
import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Sessao = Tables<"sessoes">;
export type Quadro = Tables<"quadros">;
export type Trecho = Tables<"trechos">;

const PAGINA = 1000;

export const sessoesQuery = queryOptions({
  queryKey: ["painel", "sessoes"],
  queryFn: async (): Promise<Sessao[]> => {
    const { data, error } = await supabase
      .from("sessoes")
      .select("*")
      .order("criado_em", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return data;
  },
});

/** Busca todos os quadros da sessão, de 1000 em 1000. */
export async function buscarQuadros(sessaoId: string): Promise<Quadro[]> {
  const todos: Quadro[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase
      .from("quadros")
      .select("*")
      .eq("sessao_id", sessaoId)
      .order("distancia_m", { ascending: true })
      .order("id", { ascending: true })
      .range(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    todos.push(...data);
    if (data.length < PAGINA) break;
  }
  return todos;
}

export const sessaoQuery = (sessaoId: string) =>
  queryOptions({
    queryKey: ["painel", "sessao", sessaoId],
    queryFn: async () => {
      const valido = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessaoId);
      if (!valido) throw notFound();
      const { data: sessao, error } = await supabase
        .from("sessoes")
        .select("*")
        .eq("id", sessaoId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!sessao) throw notFound();
      const [quadros, trechos] = await Promise.all([
        buscarQuadros(sessaoId),
        supabase
          .from("trechos")
          .select("*")
          .eq("sessao_id", sessaoId)
          .order("indice", { ascending: true })
          .limit(5000)
          .then(({ data, error: erro }) => {
            if (erro) throw new Error(erro.message);
            return data;
          }),
      ]);
      return { sessao, quadros, trechos };
    },
  });
