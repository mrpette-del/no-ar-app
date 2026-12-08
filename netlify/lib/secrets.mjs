import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function secret() {
  const s = process.env.APP_SECRET || "";
  if (s.length < 32) throw new Error("APP_SECRET em falta ou com menos de 32 caracteres.");
  return s;
}
const derive = (label) => createHash("sha256").update(`${label}:${secret()}`).digest();

// Cifra os tokens da Meta antes de os guardar na base de dados (AES-256-GCM).
export function encrypt(plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derive("enc"), iv);
  const data = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

export function decrypt(token) {
  const [iv, tag, data] = String(token).split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", derive("enc"), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

// "state" do OAuth: prova que o regresso da Meta pertence a este utilizador e é recente.
export function signState(userId, ttlMs = 15 * 60 * 1000) {
  const body = Buffer.from(JSON.stringify({ u: userId, e: Date.now() + ttlMs })).toString("base64url");
  const sig = createHmac("sha256", derive("state")).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyState(state) {
  const [body, sig] = String(state || "").split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", derive("state")).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const { u, e } = JSON.parse(Buffer.from(body, "base64url").toString());
    return e > Date.now() ? u : null;
  } catch {
    return null;
  }
}
