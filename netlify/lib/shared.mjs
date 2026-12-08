export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export function fail(message, status = 400) {
  return json({ error: message }, status);
}

export async function readJson(req) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export function clamp(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function cleanText(value, maxLength) {
  return String(value ?? "").replace(/\u0000/g, "").trim().slice(0, maxLength);
}

// Aceita "#moto #classica", "moto, classica" ou um array; devolve "#moto #classica".
export function normalizeHashtags(input, max = 12) {
  const raw = Array.isArray(input) ? input.join(" ") : String(input ?? "");
  const tags = raw
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, ""))
    .filter(Boolean);
  const unique = [...new Set(tags.map((t) => t.toLowerCase()))].slice(0, max);
  return unique.map((t) => `#${t}`).join(" ");
}

// Identifica o utilizador pelo token de sessão do Supabase (cabeçalho Authorization: Bearer ...).
// Devolve { user } ou { denied } (uma Response pronta a devolver).
export async function requireUser(req) {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return { denied: fail("O servidor não tem o Supabase configurado.", 500) };
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return { denied: fail("Inicia sessão para continuar.", 401) };
  let response;
  try {
    response = await fetch(`${base}/auth/v1/user`, { headers: { apikey: key, authorization: `Bearer ${token}` } });
  } catch {
    return { denied: fail("Não foi possível validar a sessão.", 502) };
  }
  if (!response.ok) return { denied: fail("Sessão inválida ou expirada. Inicia sessão outra vez.", 401) };
  const user = await response.json().catch(() => null);
  if (!user?.id) return { denied: fail("Sessão inválida.", 401) };
  return { user: { id: user.id, email: user.email || "" } };
}
