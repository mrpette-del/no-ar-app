// Limites por plano. Os pagos reiniciam todos os meses; o teste gratuito não reinicia.
// "ai" conta análises (cada nova legenda também gasta uma); "posts" conta posts aprovados.
export const PLANS = {
  trial: { label: "Teste gratuito", ai: 15, posts: 5 },
  pro: { label: "Pro", ai: 150, posts: 30 },
  ilimitado: { label: "Ilimitado", ai: 1000000, posts: 1000000 },
  expired: { label: "Expirado", ai: 0, posts: 0 },
};

export function effectivePlan(profile, now = Date.now()) {
  if (!profile) return "expired";
  if (profile.plan === "trial") return "trial";
  if (!PLANS[profile.plan]) return "expired";
  if (profile.plan === "ilimitado") return "ilimitado";
  const end = profile.plan_expires_at ? Date.parse(profile.plan_expires_at) : 0;
  return end > now ? profile.plan : "expired";
}
