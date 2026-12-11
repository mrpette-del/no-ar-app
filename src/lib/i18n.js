import { LANGS, ROWS, PATTERNS } from "./translations.js";

/* Tradução da interface: o texto original da app é português; este módulo troca-o em
   tempo real pelo idioma escolhido (texto, placeholders e títulos). */

const KEY = "nuar_lang";
const IDS = LANGS.map((l) => l.id);
const norm = (s) => s.replace(/\s+/g, " ").trim();

const DICT = new Map(ROWS.map((r) => [norm(r[0]), r]));
const PATS = PATTERNS.map(([re, outs]) => ({ re, outs }));

let current = "pt";
try {
  const saved = localStorage.getItem(KEY);
  if (IDS.includes(saved)) current = saved;
  else {
    const nav = (navigator.language || "pt").slice(0, 2).toLowerCase();
    if (IDS.includes(nav)) current = nav;
  }
} catch { /* sem armazenamento */ }

const listeners = new Set();
export const getLang = () => current;
export const getLocale = () => LANGS.find((l) => l.id === current)?.locale || "pt-PT";
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export function setLang(id) {
  if (!IDS.includes(id) || id === current) return;
  current = id;
  try { localStorage.setItem(KEY, id); } catch { /* ignora */ }
  document.documentElement.lang = id;
  retranslateAll();
  listeners.forEach((fn) => fn(id));
}

// Traduz uma frase em português (devolve-a igual se não houver tradução).
export function tr(text) {
  if (current === "pt" || !text) return text;
  const key = norm(text);
  const row = DICT.get(key);
  if (row) return text.replace(text.trim(), row[IDS.indexOf(current)]);
  const idx = IDS.indexOf(current) - 1;
  for (const { re, outs } of PATS) {
    const m = key.match(re);
    if (m) {
      const out = outs[idx].replace(/\{(\d)\}/g, (_, n) => m[Number(n) + 1] ?? "");
      return text.replace(text.trim(), out);
    }
  }
  return text;
}

/* Data legível no idioma escolhido, ex.: "sexta-feira, 11/12 às 10h00". */
export function formatDateTime(value) {
  const d = new Date(value);
  if (current === "pt") {
    const dias = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
    const pad = (n) => String(n).padStart(2, "0");
    return `${dias[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${pad(d.getHours())}h${pad(d.getMinutes())}`;
  }
  return new Intl.DateTimeFormat(getLocale(), { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
}

/* ---------- tradução do ecrã ---------- */

const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const textState = new WeakMap(); // nó → { orig, shown }
const attrState = new WeakMap(); // elemento → { attr: { orig, shown } }

function doText(node) {
  const value = node.nodeValue;
  if (!value || !value.trim()) return;
  const st = textState.get(node);
  if (st && value === st.shown) {
    const t = tr(st.orig);
    if (t !== st.shown) { st.shown = t; node.nodeValue = t; }
    return;
  }
  const t = tr(value);
  textState.set(node, { orig: value, shown: t });
  if (t !== value) node.nodeValue = t;
}

function doAttrs(el) {
  for (const a of ATTRS) {
    const value = el.getAttribute?.(a);
    if (!value) continue;
    const map = attrState.get(el) || {};
    const st = map[a];
    let orig = value;
    if (st && value === st.shown) orig = st.orig;
    const t = tr(orig);
    map[a] = { orig, shown: t };
    attrState.set(el, map);
    if (t !== value) el.setAttribute(a, t);
  }
}

function walk(root) {
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1) return;
  const tag = root.tagName;
  if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA" || root.hasAttribute?.("data-no-tr")) return;
  doAttrs(root);
  for (const child of root.childNodes) walk(child);
}

function retranslateAll() {
  if (typeof document !== "undefined") walk(document.body);
}

let started = false;
export function startTranslator() {
  if (started || typeof document === "undefined") return;
  started = true;
  document.documentElement.lang = current;
  let queued = false;
  const pending = new Set();
  const flush = () => { queued = false; const list = [...pending]; pending.clear(); list.forEach((n) => n.isConnected && walk(n)); };
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "characterData") pending.add(m.target);
      else if (m.type === "attributes") pending.add(m.target);
      else m.addedNodes.forEach((n) => pending.add(n));
    }
    if (!queued) { queued = true; queueMicrotask(flush); }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  retranslateAll();
}
