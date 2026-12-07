import { createClient } from "@supabase/supabase-js";

// Estas duas variáveis são públicas por desenho (a chave "anon" só serve para o login;
// as tabelas estão fechadas por RLS e só as funções do servidor lhes acedem).
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(url && key);
export const supabase = supabaseConfigured ? createClient(url, key) : null;

export async function accessToken() {
  if (!supabase) return "";
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || "";
}
