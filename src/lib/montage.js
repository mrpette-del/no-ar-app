// Montagem: junta excertos de vários vídeos num só Reel, tudo no próprio endereço do Cloudinary.
// O primeiro excerto é o vídeo base; os outros entram em sequência (fl_splice) e cada um é
// recortado e ajustado a 9:16 para terem todos o mesmo tamanho.
// Partilhado entre a app e o servidor (o servidor confirma que o Cloudinary aceita o endereço).
export function montageUrl({ cloudName, segments }, effects = []) {
  const crop = "ar_9:16,c_fill,w_1080";
  const num = (n) => Number(n).toFixed(1);
  const [first, ...rest] = segments;
  const chain = [`so_${num(first.start)},du_${num(first.dur)}`, crop];
  for (const s of rest) {
    chain.push(`du_${num(s.dur)},so_${num(s.start)},fl_splice,l_video:${s.publicId.replace(/\//g, ":")}`, crop, "fl_layer_apply");
  }
  chain.push(...effects, "q_auto,vc_h264,ac_aac");
  return `https://res.cloudinary.com/${cloudName}/video/upload/${chain.join("/")}/${first.publicId}.mp4`;
}
