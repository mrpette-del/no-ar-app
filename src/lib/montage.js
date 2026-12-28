// Montagem: junta excertos de vários vídeos num só Reel, tudo no próprio endereço do Cloudinary.
// O primeiro excerto é o vídeo base; os outros entram em sequência (fl_splice) e cada um é
// recortado e ajustado a 9:16 para terem todos o mesmo tamanho.
// Partilhado entre a app e o servidor (o servidor confirma que o Cloudinary aceita o endereço).
//
// asset.fx (opcional, editor de vídeo do modo manual):
//   transition: "corte" | "fade" | "fadelongo"  (entre excertos, fundido a negro)
//   fadeIn / fadeOut: entrada e saída suaves no início e no fim do vídeo
//   pip: { publicId, start, dur, corner, size, at }  (vídeo pequeno por cima do principal)
const CORNERS = { "sup-esq": "north_west", "sup-dir": "north_east", "inf-esq": "south_west", "inf-dir": "south_east" };
const FADE_MS = { fade: 500, fadelongo: 1000 };
const EDGE_MS = 1000;

export function montageUrl({ cloudName, segments, fx }, effects = [], preview = false) {
  const crop = `ar_9:16,c_fill,w_${preview ? 540 : 1080}`;
  const num = (n) => Number(n).toFixed(1);
  const t = FADE_MS[fx?.transition] || 0;
  const last = segments.length - 1;
  // Efeitos de entrada/saída do excerto i: fundido a negro entre excertos e entrada/saída suaves nas pontas.
  const fades = (i) => {
    const out = [];
    if ((i > 0 && t) || (i === 0 && fx?.fadeIn)) out.push(`e_fade:${i === 0 ? EDGE_MS : t}`);
    if ((i < last && t) || (i === last && fx?.fadeOut)) out.push(`e_fade:-${i === last ? EDGE_MS : t}`);
    return out;
  };
  const [first, ...rest] = segments;
  // O vídeo pequeno fica no primeiro excerto (o Cloudinary mantém uma sobreposição até ao fim do vídeo
  // onde foi aplicada, por isso assim fica contido nesse excerto).
  const pipParts = [];
  const p = fx?.pip;
  if (p?.publicId) {
    const size = { pequeno: 0.28, medio: 0.38, grande: 0.5 }[p.size] || 0.38;
    const at = Math.max(0, Math.min(Number(p.at) || 0, Math.max(0, first.dur - 1)));
    pipParts.push(
      `l_video:${p.publicId.replace(/\//g, ":")},so_${num(p.start)},du_${num(p.dur)}`,
      `c_scale,w_${size}`,
      `fl_layer_apply,g_${CORNERS[p.corner] || "south_east"},x_0.04,y_0.04,so_${num(at)}`,
    );
  }
  const chain = [`so_${num(first.start)},du_${num(first.dur)}`, crop, ...pipParts, ...fades(0)];
  rest.forEach((s, k) => {
    chain.push(`du_${num(s.dur)},so_${num(s.start)},fl_splice,l_video:${s.publicId.replace(/\//g, ":")}`, crop, ...fades(k + 1), "fl_layer_apply");
  });
  chain.push(...effects, preview ? "q_auto:low,vc_h264,ac_aac" : "q_auto,vc_h264,ac_aac");
  return `https://res.cloudinary.com/${cloudName}/video/upload/${chain.join("/")}/${first.publicId}.mp4`;
}
