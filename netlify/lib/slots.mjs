// Calcula a próxima hora de publicação num fuso horário (por omissão, Portugal).
function offsetMs(utcMs, tz) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(Math.floor(utcMs / 1000) * 1000));
  const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second) - Math.floor(utcMs / 1000) * 1000;
}

function localToUtc(y, m, d, hour, tz, minute = 0) {
  const naive = Date.UTC(y, m, d, hour, minute);
  let utc = naive - offsetMs(naive, tz);
  utc = naive - offsetMs(utc, tz); // segunda passagem trata das mudanças de hora
  return utc;
}

function localDate(utcMs, tz) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(utcMs));
  const v = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
  return { y: v.year, m: v.month - 1, d: v.day };
}

// days: 0 = domingo ... 6 = sábado. Devolve milissegundos UTC estritamente depois de `afterMs`.
export function nextSlot(afterMs, days, hour, tz = "Europe/Lisbon", minute = 0) {
  const valid = [...new Set((days || []).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))];
  if (!valid.length) throw new Error("Escolhe pelo menos um dia de publicação.");
  const { y, m, d } = localDate(afterMs, tz);
  for (let i = 0; i < 400; i++) {
    const dayDate = new Date(Date.UTC(y, m, d + i));
    if (!valid.includes(dayDate.getUTCDay())) continue;
    const utc = localToUtc(dayDate.getUTCFullYear(), dayDate.getUTCMonth(), dayDate.getUTCDate(), hour, tz, minute);
    if (utc > afterMs) return utc;
  }
  throw new Error("Não foi possível calcular o horário.");
}
