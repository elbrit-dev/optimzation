/* 15 Dec 2026 · made-up prescriptions for the duplicate check's tests: one clinic's form (nobody's), written on by a
   pretend hand (lines drawn from a number, so the same number is the same writing), and the ways a copy comes back */
import sharp from "sharp";

const rand = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
};
/* a line of handwriting: small joined strokes */
function scrawl(r, x, y, letters, size) {
  let d = `M${x} ${y}`;
  let cx = x;
  for (let i = 0; i < letters; i += 1) {
    const w = size * (0.45 + r() * 0.5);
    const up = r() < 0.25 ? size * 1.6 : size * (0.5 + r() * 0.5);
    d += ` q${(w * r()).toFixed(1)} ${(-up).toFixed(1)} ${(w * 0.6).toFixed(1)} ${(-up * 0.2 + r() * 4).toFixed(1)} t${(w * 0.5).toFixed(1)} ${(up * (0.1 + r() * 0.3)).toFixed(1)}`;
    cx += w;
    if (r() < 0.16) {
      cx += size * 0.7;
      d += ` M${cx.toFixed(1)} ${(y + r() * 5 - 2).toFixed(1)}`;
    }
  }
  return `<path d="${d}" fill="none" stroke="#2a3a7c" stroke-width="3.2" stroke-linecap="round"/>`;
}
export const W = 1000;
export const H = 1400;
/* seed: the writing · clinic: the form · printed: typed instead of written (the same layout each time) */
export async function paper({ seed = 1, clinic = 1, lines = 5 } = {}) {
  const r = rand(seed * 7919 + 13);
  const head = `<text x="60" y="90" font-size="44" font-weight="bold" font-family="Arial" fill="#1c5">Clinic ${"ABCDEFG"[clinic]} Care</text><text x="60" y="130" font-size="22" font-family="Arial" fill="#333">Dr Made Up ${clinic}, General Physician. Reg ${clinic}0417</text>
    <line x1="50" y1="160" x2="950" y2="160" stroke="#333" stroke-width="3"/><text x="60" y="215" font-size="24" font-family="Arial">Name:</text><text x="690" y="215" font-size="24" font-family="Arial">Date:</text><text x="60" y="330" font-size="54" font-family="Arial">Rx</text>
    <line x1="50" y1="1290" x2="950" y2="1290" stroke="#333" stroke-width="2"/><text x="60" y="1330" font-size="22" font-family="Arial" fill="#333">12 Nowhere Street. Open 10 to 1 and 5 to 9. Sunday closed</text>`;
  let ink = scrawl(r, 150, 212, 12, 20) + scrawl(r, 770, 212, 7, 16);
  for (let i = 0; i < lines; i += 1) {
    const y = 420 + i * 150 + r() * 30;
    ink += scrawl(r, 120 + r() * 50, y, 11 + Math.floor(r() * 8), 26) + scrawl(r, 200 + r() * 120, y + 62, 8 + Math.floor(r() * 7), 19);
  }
  ink += scrawl(r, 640 + r() * 60, 1200, 9, 34);
  return sharp(Buffer.from(`<svg width="${W}" height="${H}"><rect width="100%" height="100%" fill="#f6f3ea"/>${head}${ink}</svg>`)).jpeg({ quality: 90 }).toBuffer();
}

const SW = 720;
const SH = 1560;
const bar = (y, h, c, t, ink = "#999") => `<rect x="0" y="${y}" width="${SW}" height="${h}" fill="${c}"/><text x="24" y="${y + h / 2 + 9}" font-size="26" font-family="Arial" fill="${ink}">${t}</text>`;
async function screen(b, { bg, width, top, over }) {
  const p = await sharp(b).rotate().resize({ width }).toBuffer({ resolveWithObject: true });
  const im = top + p.info.height > SH ? await sharp(p.data).extract({ left: 0, top: 0, width, height: SH - top }).toBuffer() : p.data;
  return sharp({ create: { width: SW, height: SH, channels: 3, background: bg } })
    .composite([{ input: im, left: Math.round((SW - width) / 2), top }, { input: Buffer.from(`<svg width="${SW}" height="${SH}">${over}</svg>`), left: 0, top: 0 }])
    .jpeg({ quality: 80 })
    .toBuffer();
}
const cut = async (b, l, t, w, h) => {
  const m = await sharp(b).metadata();
  return sharp(b).extract({ left: Math.round(m.width * l), top: Math.round(m.height * t), width: Math.round(m.width * w), height: Math.round(m.height * h) }).jpeg({ quality: 75 }).toBuffer();
};
export const COPIES = {
  "downloaded and saved again": (b) => sharp(b).jpeg({ quality: 60 }).toBuffer(),
  "sent on WhatsApp (small, squeezed)": (b) => sharp(b).resize({ width: 640 }).jpeg({ quality: 35 }).toBuffer(),
  "a screenshot of the gallery, black": (b) => screen(b, { bg: "#000", width: 720, top: 240, over: bar(0, 60, "#000", "13:40   4G") + bar(1440, 120, "#000", "Share   Edit   Delete") }),
  "a screenshot of the gallery, white": (b) => screen(b, { bg: "#fff", width: 720, top: 280, over: bar(0, 60, "#fff", "13:40   4G") + bar(70, 90, "#fff", "IMG_2031.jpg") }),
  "a screenshot of a chat": (b) => screen(b, { bg: "#e5ddd5", width: 480, top: 380, over: bar(0, 160, "#075e54", "Team group", "#fff") + bar(1440, 120, "#f0f0f0", "Message") }),
  "a screenshot zoomed in, part of it cut off": async (b) => screen(await cut(b, 0.06, 0.02, 0.88, 0.8), { bg: "#000", width: 720, top: 200, over: bar(0, 60, "#000", "13:40") }),
  "cropped a little": (b) => cut(b, 0.04, 0.03, 0.92, 0.92),
  "dark": (b) => sharp(b).modulate({ brightness: 0.55 }).jpeg({ quality: 60 }).toBuffer(),
  "turned a little": (b) => sharp(b).rotate(4, { background: "#7d7468" }).jpeg({ quality: 70 }).toBuffer(),
  "from an angle": (b) => sharp(b).affine([[1, 0.05], [0.03, 0.96]], { background: "#7d7468" }).jpeg({ quality: 70 }).toBuffer(),
};
