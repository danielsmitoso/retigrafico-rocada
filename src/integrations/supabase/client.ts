// Cliente do banco (Lovable Cloud / Supabase). A chave publicável é pública por definição;
// a segurança fica nas políticas de acesso das tabelas e do bucket.
import { createClient } from "@supabase/supabase-js";

import type { Database } from "./types";

const URL_PADRAO = "https://c--0b369d32-cd84-46c6-9cbe-5678321d2f54-prod.lovable.cloud";

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || URL_PADRAO;
const SUPABASE_KEY =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  "sb_publishable_kZZkAP2eAg0shw5u4ZlfKA_qAG1CU56";

if (!SUPABASE_KEY) {
  console.error("[Supabase] Falta VITE_SUPABASE_PUBLISHABLE_KEY no .env ou nos segredos do GitHub.");
}

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_KEY ?? "sem-chave", {
  auth: { persistSession: false, autoRefreshToken: false },
});
