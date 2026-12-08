// Acesso à base de dados Supabase (PostgREST) com a chave de serviço. Só corre no servidor.
function headers(extra = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", ...extra };
}

async function call(url, init) {
  const res = await fetch(url, init);
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* sem JSON */ }
  if (!res.ok) throw new Error(data?.message || `Erro da base de dados (${res.status}).`);
  return data;
}

// query: "user_id=eq.xxx&order=publish_at.asc"
export function select(table, query = "") {
  return call(`${process.env.SUPABASE_URL}/rest/v1/${table}?${query}`, { headers: headers() });
}

export function insert(table, row) {
  return call(`${process.env.SUPABASE_URL}/rest/v1/${table}`, {
    method: "POST", headers: headers({ prefer: "return=representation" }), body: JSON.stringify(row),
  });
}

export function upsert(table, row, onConflict) {
  return call(`${process.env.SUPABASE_URL}/rest/v1/${table}?on_conflict=${onConflict}`, {
    method: "POST", headers: headers({ prefer: "resolution=merge-duplicates,return=representation" }), body: JSON.stringify(row),
  });
}

// Devolve as linhas alteradas; vazio se o filtro não apanhou nenhuma (útil para "reservar" um post).
export function update(table, query, fields) {
  return call(`${process.env.SUPABASE_URL}/rest/v1/${table}?${query}`, {
    method: "PATCH", headers: headers({ prefer: "return=representation" }), body: JSON.stringify(fields),
  });
}

export function remove(table, query) {
  return call(`${process.env.SUPABASE_URL}/rest/v1/${table}?${query}`, { method: "DELETE", headers: headers() });
}

export function rpc(name, args) {
  return call(`${process.env.SUPABASE_URL}/rest/v1/rpc/${name}`, { method: "POST", headers: headers(), body: JSON.stringify(args) });
}
