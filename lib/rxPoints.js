// lib/rxPoints.js
//
// 16 Dec 2026 (user: "they might just crop out the doctor, then send it again… like any fingerprint match") · THE POINTS OF
// A PRESCRIPTION. As a finger's print is matched by its small points and not as one picture, each prescription gets about
// 150 points: places in its writing where strokes meet or turn, each described by the strokes around it, whichever way the
// photo is turned. A part of the paper carries its own points, so a crop without the doctor, or of the medicines alone, or
// a photo lying on its side still meets the one sent.
//
//   pointsOf(map)        -> "p2.<n>.<base64>" (about 4 KB), kept with the prescription
//   openPoints(text)     -> ready to compare
//   meet(sent, now)      -> { n: points that agree on one place, size and turn, of, H }: quick (about a millisecond), so a photo is
//                           compared with every prescription sent, in every survey, whatever the words on it say
//
// Pure (works on rxPicture's map): nothing is read here.

export const VER = "p2."; /* (p1: no points near the edge of the photo: made again) */
const N = 150; /* points kept of the one sent */
const M = 420; /* points of the new photo, over its sizes */
const CELL = 7; /* a point's surroundings: 4 x 4 squares of this many dots, in 8 directions -> 128 yes / no */
const SIZES = [1.25, 1, 0.82, 0.67, 0.55, 0.45, 0.36]; /* the new photo at these sizes */
const BITS = 128;
const WORDS = BITS / 32;
export const NEAR_BITS = 30; /* two points alike: at most this many of 128 answers differ */

const gauss = (src, w, h, s) => {
  const r = Math.ceil(s * 2.5);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s)));
  const t = k.reduce((a, b) => a + b, 0);
  const mid = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      let v = 0;
      for (let i = -r; i <= r; i += 1) v += k[i + r] * src[y * w + Math.min(w - 1, Math.max(0, x + i))];
      mid[y * w + x] = v / t;
    }
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      let v = 0;
      for (let i = -r; i <= r; i += 1) v += k[i + r] * mid[Math.min(h - 1, Math.max(0, y + i)) * w + x];
      out[y * w + x] = v / t;
    }
  return out;
};
/* the map at another size (bilinear) */
function sized(m, k) {
  if (k === 1) return m;
  const w = Math.max(8, Math.round(m.w * k));
  const h = Math.max(8, Math.round(m.h * k));
  const src = k < 1 ? gauss(m.o, m.w, m.h, 0.5 / k) : m.o;
  const o = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const fy = Math.min(m.h - 1.001, Math.max(0, (y + 0.5) / k - 0.5));
    const y0 = Math.floor(fy);
    for (let x = 0; x < w; x += 1) {
      const fx = Math.min(m.w - 1.001, Math.max(0, (x + 0.5) / k - 0.5));
      const x0 = Math.floor(fx);
      const a = fx - x0;
      const b = fy - y0;
      const i = y0 * m.w + x0;
      o[y * w + x] = (src[i] * (1 - a) + src[i + 1] * a) * (1 - b) + (src[i + m.w] * (1 - a) + src[i + m.w + 1] * a) * b;
    }
  }
  return { w, h, o };
}

/* the points of one size of the map: [{ x, y (on the map given), k, turn, bits }] */
function find(m0, k, most) {
  /* empty paper around it: writing cut close to the edge of the photo has its points too */
  const edge = Math.ceil(CELL * 2 * 1.45);
  const z = sized(m0, k);
  const m = { w: z.w + 2 * edge, h: z.h + 2 * edge, o: new Float32Array((z.w + 2 * edge) * (z.h + 2 * edge)) };
  for (let y = 0; y < z.h; y += 1) for (let x = 0; x < z.w; x += 1) m.o[(y + edge) * m.w + x + edge] = z.o[y * z.w + x];
  const { w, h } = m;
  const s = gauss(m.o, w, h, 1.1);
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y += 1)
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      gx[i] = s[i + 1] - s[i - 1];
      gy[i] = s[i + w] - s[i - w];
    }
  const xx = gauss(gx.map((v) => v * v), w, h, 2);
  const yy = gauss(gy.map((v) => v * v), w, h, 2);
  const xy = gauss(gx.map((v, i) => v * gy[i]), w, h, 2);
  const c = [];
  for (let y = edge; y < h - edge; y += 1)
    for (let x = edge; x < w - edge; x += 1) {
      const i = y * w + x;
      const r = xx[i] * yy[i] - xy[i] * xy[i] - 0.05 * (xx[i] + yy[i]) ** 2;
      if (r <= 0.4) continue;
      let top = true;
      for (let v = -2; v <= 2 && top; v += 1) for (let u = -2; u <= 2; u += 1) if (u || v) {
        const j = i + v * w + u;
        const q = xx[j] * yy[j] - xy[j] * xy[j] - 0.05 * (xx[j] + yy[j]) ** 2;
        if (q > r || (q === r && j < i)) {
          top = false;
          break;
        }
      }
      if (top) c.push([r, x, y]);
    }
  c.sort((a, b) => b[0] - a[0]);
  /* spread over the paper: not all of them on the letterhead */
  const box = Math.max(24, Math.round(Math.max(w, h) / 9));
  const full = new Map();
  const per = Math.max(3, Math.ceil(most / 22));
  const out = [];
  for (const [, x, y] of c) {
    const q = `${Math.floor(x / box)},${Math.floor(y / box)}`;
    const n = full.get(q) || 0;
    if (n >= per) continue;
    full.set(q, n + 1);
    const d = describe(gx, gy, w, x, y);
    if (d) out.push({ x: (x - edge + 0.5) / k, y: (y - edge + 0.5) / k, k, turn: d.turn, bits: d.bits });
    if (out.length >= most) break;
  }
  return out;
}
function describe(gx, gy, w, x, y) {
  /* which way its strokes mostly run */
  const R = CELL * 2;
  const hist = new Float32Array(36);
  for (let v = -R; v <= R; v += 1)
    for (let u = -R; u <= R; u += 1) {
      if (u * u + v * v > R * R) continue;
      const i = (y + v) * w + x + u;
      const g = Math.hypot(gx[i], gy[i]);
      if (g < 0.2) continue;
      hist[Math.floor(((Math.atan2(gy[i], gx[i]) + Math.PI) / (2 * Math.PI)) * 36) % 36] += g * Math.exp(-(u * u + v * v) / (R * R));
    }
  const sm = hist.map((_, i) => hist[(i + 35) % 36] * 0.5 + hist[i] + hist[(i + 1) % 36] * 0.5);
  let b = 0;
  for (let i = 1; i < 36; i += 1) if (sm[i] > sm[b]) b = i;
  if (!sm[b]) return null;
  const turn = ((b + 0.5) / 36) * 2 * Math.PI - Math.PI;
  const cs = Math.cos(turn);
  const sn = Math.sin(turn);
  const V = new Float32Array(BITS);
  const half = CELL * 2;
  for (let v = -half; v < half; v += 1)
    for (let u = -half; u < half; u += 1) {
      const px = Math.round(x + (u + 0.5) * cs - (v + 0.5) * sn);
      const py = Math.round(y + (u + 0.5) * sn + (v + 0.5) * cs);
      const i = py * w + px;
      const g = Math.hypot(gx[i] || 0, gy[i] || 0);
      if (!g) continue;
      const a = ((Math.atan2(gy[i], gx[i]) - turn) / (2 * Math.PI) + 2) % 1;
      const cu = (u + half) / CELL - 0.5;
      const cv = (v + half) / CELL - 0.5;
      const ca = a * 8;
      for (const iu of [Math.floor(cu), Math.floor(cu) + 1])
        for (const iv of [Math.floor(cv), Math.floor(cv) + 1]) {
          if (iu < 0 || iv < 0 || iu > 3 || iv > 3) continue;
          const wt = (1 - Math.abs(cu - iu)) * (1 - Math.abs(cv - iv));
          const a0 = Math.floor(ca);
          V[(iv * 4 + iu) * 8 + (a0 % 8)] += g * wt * (1 - (ca - a0));
          V[(iv * 4 + iu) * 8 + ((a0 + 1) % 8)] += g * wt * (ca - a0);
        }
    }
  const mid = [...V].sort((p, q) => p - q)[BITS >> 1];
  const bits = new Uint32Array(WORDS);
  for (let i = 0; i < BITS; i += 1) if (V[i] > mid) bits[i >> 5] |= 1 << (i & 31);
  return { turn, bits };
}

/* ---- kept as text: x, y (2 bytes each), turn (1), and the 16 bytes of answers */
export function pointsOf(m) {
  const P = find(m, 1, Math.round(N * 0.62)).concat(find(m, 0.7, Math.round(N * 0.38)));
  const b = Buffer.alloc(P.length * 22);
  P.forEach((p, i) => {
    b.writeUInt16LE(Math.round(p.x * 16), i * 22);
    b.writeUInt16LE(Math.round(p.y * 16), i * 22 + 2);
    b[i * 22 + 4] = Math.round(((p.turn + Math.PI) / (2 * Math.PI)) * 255);
    b[i * 22 + 5] = Math.round(p.k * 100);
    for (let j = 0; j < WORDS; j += 1) b.writeUInt32LE(p.bits[j] >>> 0, i * 22 + 6 + j * 4);
  });
  return `${VER}${P.length}.${b.toString("base64")}`;
}
export function openPoints(text) {
  const p = String(text || "").split(".");
  if (p.length !== 3 || `${p[0]}.` !== VER) return null;
  const b = Buffer.from(p[2], "base64");
  const n = Math.floor(b.length / 22);
  if (n < 12) return null;
  const X = new Float32Array(n);
  const Y = new Float32Array(n);
  const T = new Float32Array(n);
  const K = new Float32Array(n);
  const D = new Uint32Array(n * WORDS);
  for (let i = 0; i < n; i += 1) {
    X[i] = b.readUInt16LE(i * 22) / 16;
    Y[i] = b.readUInt16LE(i * 22 + 2) / 16;
    T[i] = (b[i * 22 + 4] / 255) * 2 * Math.PI - Math.PI;
    K[i] = b[i * 22 + 5] / 100;
    for (let j = 0; j < WORDS; j += 1) D[i * WORDS + j] = b.readUInt32LE(i * 22 + 6 + j * 4);
  }
  return { n, X, Y, T, K, D };
}
/* the new photo's points, over many sizes (the paper can be small in it, or only a part of it, large). maps: [{ m, k, x, y }]: a
   map, and how its dots lie on the first one's (a closer look at a part of it) */
export function pointsNow(maps) {
  const P = [];
  for (const { m, s = 1, dx = 0, dy = 0 } of maps) for (const k of SIZES) for (const p of find(m, k, Math.round(M / 4))) P.push({ ...p, x: p.x * s + dx, y: p.y * s + dy, k: k / s });
  const n = P.length;
  const D = new Uint32Array(n * WORDS);
  P.forEach((p, i) => D.set(p.bits, i * WORDS));
  return { n, X: Float32Array.from(P, (p) => p.x), Y: Float32Array.from(P, (p) => p.y), T: Float32Array.from(P, (p) => p.turn), K: Float32Array.from(P, (p) => p.k), D };
}
const pop = (v) => {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

/* each point of the one sent with the point of the new photo most like it; then how many of those say the same thing about
   where the paper is (its turn, its size, its place) */
export function meet(a, b) {
  if (!a || !b) return { n: 0, of: 0, H: null };
  const pairs = [];
  for (let i = 0; i < a.n; i += 1) {
    let best = 99;
    let at = -1;
    let next = 99;
    const i0 = a.D[i * 4];
    const i1 = a.D[i * 4 + 1];
    const i2 = a.D[i * 4 + 2];
    const i3 = a.D[i * 4 + 3];
    for (let j = 0; j < b.n; j += 1) {
      const o = j * 4;
      const d = pop(i0 ^ b.D[o]) + pop(i1 ^ b.D[o + 1]) + pop(i2 ^ b.D[o + 2]) + pop(i3 ^ b.D[o + 3]);
      if (d < best) {
        if (at >= 0 && Math.abs(b.X[j] - b.X[at]) + Math.abs(b.Y[j] - b.Y[at]) > 12) next = best;
        best = d;
        at = j;
      } else if (d < next && Math.abs(b.X[j] - b.X[at]) + Math.abs(b.Y[j] - b.Y[at]) > 12) next = d;
    }
    if (best <= NEAR_BITS && best < next * 0.92) pairs.push([i, at, best]);
  }
  if (pairs.length < 4) return { n: pairs.length ? 1 : 0, of: a.n, H: null };
  /* each pair says: turned by t, larger by s, moved by (x, y) */
  let top = { n: 0, H: null };
  const say = pairs.map(([i, j]) => {
    const t = b.T[j] - a.T[i];
    const s = a.K[i] / b.K[j];
    const c = Math.cos(t) * s;
    const n = Math.sin(t) * s;
    return [c, -n, b.X[j] - (c * a.X[i] - n * a.Y[i]), n, c, b.Y[j] - (n * a.X[i] + c * a.Y[i])];
  });
  const count = (H, lim) => {
    const inl = [];
    for (let p = 0; p < pairs.length; p += 1) {
      const [i, j] = pairs[p];
      const u = H[0] * a.X[i] + H[1] * a.Y[i] + H[2];
      const v = H[3] * a.X[i] + H[4] * a.Y[i] + H[5];
      if (Math.abs(u - b.X[j]) < lim && Math.abs(v - b.Y[j]) < lim) inl.push(p);
    }
    return inl;
  };
  for (let p = 0; p < say.length; p += 1) {
    const inl = count(say[p], 16);
    if (inl.length > top.n) top = { n: inl.length, H: say[p], inl };
  }
  /* a better place from all that agree (size, turn, place), twice */
  for (let r = 0; r < 2 && top.n >= 4; r += 1) {
    const H = similar(top.inl.map((p) => [a.X[pairs[p][0]], a.Y[pairs[p][0]], b.X[pairs[p][1]], b.Y[pairs[p][1]]]));
    if (!H) break;
    const inl = count(H, r ? 8 : 12);
    if (inl.length < Math.max(4, top.n * 0.6)) break;
    top = { n: inl.length, H, inl };
  }
  return { n: top.n, of: a.n, H: top.H };
}
/* the size, turn and place that fits these pairs best */
function similar(P) {
  const n = P.length;
  let mx = 0;
  let my = 0;
  let mu = 0;
  let mv = 0;
  for (const [x, y, u, v] of P) {
    mx += x / n;
    my += y / n;
    mu += u / n;
    mv += v / n;
  }
  let a = 0;
  let b = 0;
  let d = 0;
  for (const [x, y, u, v] of P) {
    a += (x - mx) * (u - mu) + (y - my) * (v - mv);
    b += (x - mx) * (v - mv) - (y - my) * (u - mu);
    d += (x - mx) ** 2 + (y - my) ** 2;
  }
  if (d < 1) return null;
  const c = a / d;
  const s = b / d;
  return [c, -s, mu - (c * mx - s * my), s, c, mv - (s * mx + c * my)];
}
