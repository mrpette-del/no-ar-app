// Reel com as fotos (slideshow): o Cloudinary junta as fotos com transições, tudo no endereço.
// Precisa de um vídeo base muito curto (preto); é criado uma vez no telemóvel e fica na conta.
import { uploadToCloudinary } from "./autopilot.js";

const KEY = "nuar_base_blank";
export const SLIDE_TRANSITIONS = [
  { id: "fade", label: "Fundido" },
  { id: "radial", label: "Radial" },
  { id: "pixelize", label: "Pixelizar" },
  { id: "circlecrop", label: "Círculo" },
  { id: "mix", label: "Variadas" },
];
const MIX = ["fade", "radial", "pixelize", "circlecrop"];

async function makeBlankVideo() {
  const canvas = document.createElement("canvas");
  canvas.width = 270; canvas.height = 480;
  const ctx = canvas.getContext("2d");
  const stream = canvas.captureStream(10);
  const type = ["video/webm;codecs=vp8", "video/webm", "video/mp4"].find((t) => window.MediaRecorder?.isTypeSupported?.(t));
  if (!type) throw new Error("Este navegador não consegue preparar o vídeo base.");
  const rec = new MediaRecorder(stream, { mimeType: type });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((res) => { rec.onstop = res; });
  rec.start();
  const t0 = performance.now();
  await new Promise((res) => {
    const draw = () => {
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 270, 480);
      if (performance.now() - t0 < 1500) requestAnimationFrame(draw); else res();
    };
    draw();
  });
  rec.stop();
  await done;
  const ext = type.includes("mp4") ? "mp4" : "webm";
  return new File([new Blob(chunks, { type })], `base.${ext}`, { type });
}

export async function ensureBase() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved?.publicId) {
      const r = await fetch(`https://res.cloudinary.com/${saved.cloudName}/video/upload/${saved.publicId}.mp4`, { method: "HEAD" });
      if (r.ok) return saved;
    }
  } catch { /* cria de novo */ }
  const a = await uploadToCloudinary(await makeBlankVideo());
  const base = { cloudName: a.cloudName, publicId: a.publicId };
  try { localStorage.setItem(KEY, JSON.stringify(base)); } catch { /* sem armazenamento */ }
  return base;
}

// asset: { cloudName, publicId (vídeo base), slides: [publicId das fotos], sec, transition }
export function slideshowUrl(asset, effects = [], preview = false) {
  const crop = `ar_9:16,c_fill,w_${preview ? 540 : 1080}`;
  const sec = Number(asset.sec) || 3;
  const chain = [`du_0.2`, crop];
  asset.slides.forEach((id, k) => {
    const tr = asset.transition === "mix" ? MIX[k % MIX.length] : (asset.transition || "fade");
    chain.push(`fl_splice:transition_(name_${tr};du_1.0),l_${id.replace(/\//g, ":")}`, `du_${sec.toFixed(1)}`, crop, "fl_layer_apply");
  });
  chain.push(...effects, preview ? "q_auto:low,vc_h264,ac_aac" : "q_auto,vc_h264,ac_aac");
  return `https://res.cloudinary.com/${asset.cloudName}/video/upload/${chain.join("/")}/${asset.publicId}.mp4`;
}
