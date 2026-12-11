import { select } from "./db.mjs";
import { PLANS, effectivePlan } from "./plans.mjs";

export async function loadProfile(userId) {
  const rows = await select("profiles", `user_id=eq.${userId}`);
  return rows[0] || null;
}

export function planInfo(profile) {
  const id = effectivePlan(profile);
  const limits = PLANS[id];
  return {
    id, label: limits.label,
    limits: { ai: limits.ai, posts: limits.posts },
    used: { ai: profile?.ai_used ?? 0, posts: profile?.posts_used ?? 0 },
    expiresAt: profile?.plan_expires_at || null,
  };
}

export function publicProfile(profile) {
  return {
    business: profile.business || {},
    publishDays: profile.publish_days,
    publishHour: profile.publish_hour,
    publishMinute: Number.isInteger(profile.business?.publishMinute) ? profile.business.publishMinute : 0,
    autoApprove: profile.auto_approve,
    networks: { instagram: true, facebook: true, tiktok: false, ...(profile.networks || {}) },
    timezone: profile.timezone,
  };
}
