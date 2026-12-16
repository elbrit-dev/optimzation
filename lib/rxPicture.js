// lib/rxPicture.js
//
// 15 Dec 2026 (user: "a screenshot of a prescription already sent must come up as a duplicate") · THE PICTURE
// FINGERPRINT OF A PRESCRIPTION. The old one (64 bits of the whole picture, billFingerprint.imageHash) changes as soon
// as anything is around the paper: black bars, a chat, the gallery's buttons. And it can't tell two printed
// prescriptions of one layout apart. This one is a small map of the WRITING only (what is darker than the paper just
// around it), and the prescription is LOOKED FOR inside the other picture: any size, any place, a little turned.
//
//   makeMap(bytes)        -> "v1.<w>.<h>.<base64>"  (long side 400, 16 shades, zipped: 15-30 KB)
//   openMap(text)         -> the map ready to compare (null when it isn't one, or there is hardly any writing on it)
//   compare(a, b)         -> { like: 0…1, part }, both ways round (a screenshot sent first, the paper after: the same)
//
// Measured (lib/__tests__/rxPicture.test.js): the same prescription as a screenshot / resaved / cropped / turned a
// little is over SAME; two prescriptions of one printed layout stay under it. Between CLOSE and SAME, and for a photo
// taken again from another side, the two pictures are shown to the AI (surveyAiJob).
//
// Server only (sharp). Nothing here reads words: the map is for comparing.

import { deflateSync, inflateSync } from "node:zlib";

export const SAME = 0.9;
export const CLOSE = 0.6;
const LONG = 400;
/* the one looked for (small) and the one it is looked for in, coarse to fine */
const STEPS = [
  [44, 74],
  [120, 200],
  [240, 400],
];

/* part: only this part of the picture, as shares of it { x, y, w, h } (to look closer at a paper small in a screenshot) */
export async function makeMap(bytes, part = null) {
  const sharp = (await import("sharp")).default;
  let img = sharp(bytes).rotate().flatten({ background: "#fff" });
  if (part) {
    const up = await img.toBuffer({ resolveWithObject: true });
    const left = Math.max(0, Math.floor(part.x * up.info.width));
    const top = Math.max(0, Math.floor(part.y * up.info.height));
    img = sharp(up.data).extract({ left, top, width: Math.max(1, Math.min(up.info.width - left, Math.ceil(part.w * up.info.width))), height: Math.max(1, Math.min(up.info.height - top, Math.ceil(part.h * up.info.height))) });
  }
  const { data, info } = await img.greyscale().resize(LONG, LONG, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const step = info.channels;
  const px = new Uint8Array(w * h);
  for (let i = 0; i < px.length; i += 1) px[i] = data[i * step];
  const paper = closed(px, w, h, 5);
  const out = Buffer.alloc(Math.ceil((w * h) / 2));
  for (let i = 0; i < px.length; i += 1) {
    /* (the paper's own grain and the photo's noise, under a tenth, are no writing) */
    const ink = Math.min(15, Math.max(0, Math.round(((paper[i] - px[i] - 8) * 15) / 56)));
    out[i >> 1] |= i & 1 ? ink : ink << 4;
  }
  return `v1.${w}.${h}.${deflateSync(out, { level: 9 }).toString("base64")}`;
}

/* the picture with its thin dark strokes filled in (the brightest within r, then the darkest of those): what is then
   missing is the writing. A dark area wider than that — a black bar, a shadow, the table — stays dark: no writing */
function closed(px, w, h, r) {
  const pass = (src, pick) => {
    const mid = new Uint8Array(w * h);
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) {
        let v = src[y * w + x];
        for (let u = Math.max(0, x - r); u <= Math.min(w - 1, x + r); u += 1) v = pick(v, src[y * w + u]);
        mid[y * w + x] = v;
      }
    for (let y = 0; y < h; y += 1)
      for (let x = 0; x < w; x += 1) {
        let v = mid[y * w + x];
        for (let u = Math.max(0, y - r); u <= Math.min(h - 1, y + r); u += 1) v = pick(v, mid[u * w + x]);
        out[y * w + x] = v;
      }
    return out;
  };
  return pass(pass(px, Math.max), Math.min);
}

/* a map made smaller: each point the average of what it covers */
function shrink(m, long) {
  const k = long / Math.max(m.w, m.h);
  if (k >= 1) return m;
  const w = Math.max(1, Math.round(m.w * k));
  const h = Math.max(1, Math.round(m.h * k));
  const o = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.floor((y * m.h) / h);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * m.h) / h));
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.floor((x * m.w) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * m.w) / w));
      let t = 0;
      for (let v = y0; v < y1; v += 1) for (let u = x0; u < x1; u += 1) t += m.o[v * m.w + u];
      o[y * w + x] = t / ((y1 - y0) * (x1 - x0));
    }
  }
  return { w, h, o };
}
/* a fine map a little spread (3 x 3), so a hair's breadth off still meets */
function spread(m) {
  const o = new Float32Array(m.w * m.h);
  for (let y = 0; y < m.h; y += 1)
    for (let x = 0; x < m.w; x += 1) {
      let t = 0;
      let n = 0;
      for (let v = Math.max(0, y - 1); v <= Math.min(m.h - 1, y + 1); v += 1)
        for (let u = Math.max(0, x - 1); u <= Math.min(m.w - 1, x + 1); u += 1) {
          const k = (v === y ? 2 : 1) * (u === x ? 2 : 1);
          t += k * m.o[v * m.w + u];
          n += k;
        }
      o[y * m.w + x] = t / n;
    }
  return { w: m.w, h: m.h, o };
}

/* the map's own dots, as they are (for lib/rxPoints.js) */
export function dotsOf(text) {
  const p = String(text || "").split(".");
  if (p.length !== 4 || p[0] !== "v1") return null;
  const w = Number(p[1]);
  const h = Number(p[2]);
  try {
    const raw = inflateSync(Buffer.from(p[3], "base64"));
    const o = new Float32Array(w * h);
    for (let i = 0; i < o.length; i += 1) o[i] = i & 1 ? raw[i >> 1] & 15 : raw[i >> 1] >> 4;
    return { w, h, o };
  } catch {
    return null;
  }
}
/* the turn (in radians, up to 12 degrees) that puts its lines level: where the rows are most unlike each other */
function slant(m) {
  const score = (t) => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const rows = new Float64Array(m.h * 2);
    for (let y = 0; y < m.h; y += 1)
      for (let x = 0; x < m.w; x += 1) {
        const v = m.o[y * m.w + x];
        if (v) rows[Math.max(0, Math.min(rows.length - 1, Math.round((y - m.h / 2) * c - (x - m.w / 2) * s + m.h)))] += v;
      }
    let d = 0;
    for (let i = 1; i < rows.length; i += 1) d += (rows[i] - rows[i - 1]) ** 2;
    return d;
  };
  let best = [score(0) * 1.02, 0];
  for (let k = -12; k <= 12; k += 1) {
    const t = (k * Math.PI) / 180;
    const v = score(t);
    if (v > best[0]) best = [v, t];
  }
  for (const k of [-0.6, -0.3, 0.3, 0.6]) {
    const t = best[1] + (k * Math.PI) / 180;
    const v = score(t);
    if (best[1] && v > best[0]) best = [v, t];
  }
  return best[1];
}
function turned(m, t) {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const w = Math.round(Math.abs(m.w * c) + Math.abs(m.h * s));
  const h = Math.round(Math.abs(m.h * c) + Math.abs(m.w * s));
  const o = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const dx = x - w / 2;
      const dy = y - h / 2;
      const u = Math.round(dx * c - dy * s + m.w / 2);
      const v = Math.round(dx * s + dy * c + m.h / 2);
      if (u >= 0 && v >= 0 && u < m.w && v < m.h) o[y * w + x] = m.o[v * m.w + u];
    }
  return { w, h, o };
}

/* quick: only the small maps, for rough() (many at once) */
export function openMap(text, quick = false) {
  const p = String(text || "").split(".");
  if (p.length !== 4 || p[0] !== "v1") return null;
  const w = Number(p[1]);
  const h = Number(p[2]);
  if (!(w > 20 && h > 20 && w <= LONG && h <= LONG)) return null;
  let raw;
  try {
    raw = inflateSync(Buffer.from(p[3], "base64"));
  } catch {
    return null;
  }
  if (raw.length < Math.floor((w * h) / 2)) return null;
  const o = new Float32Array(w * h);
  let ink = 0;
  for (let i = 0; i < o.length; i += 1) {
    o[i] = i & 1 ? raw[i >> 1] & 15 : raw[i >> 1] >> 4;
    if (o[i] > 2) ink += 1;
  }
  if (ink < o.length * 0.004) return null; /* a blank page matches anything */
  let full = { w, h, o };
  const t = slant(shrink(full, 200));
  const turn = Math.abs(t) > 0.008 ? t : 0;
  if (turn) full = turned(full, t);
  const main = mainPart(full);
  return { ...sizes(full, quick), turn, of: [w, h], full: [full.w, full.h], main: main ? { ...sizes(main, quick), box: { x: main.x, y: main.y, w: main.w, h: main.h, long: Math.max(full.w, full.h) } } : null };
}
const sizes = (m, quick) => {
  const use = quick ? STEPS.slice(0, 1) : STEPS;
  return { small: use.map((s) => spread(shrink(m, s[0]))), large: use.map((s) => spread(shrink(m, s[1]))) };
};

/* the picture without what stands apart from it (a status bar, the buttons of the gallery, a chat's head): the rows and
   columns with most of the writing, up to a clear gap. null when that is nearly all of it */
function mainPart(m) {
  const cut = (n, at) => {
    const gap = Math.max(5, Math.round(n * 0.035));
    const runs = [];
    let from = -1;
    let last = -1;
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      const v = at(i);
      if (v > 0.06) {
        if (from < 0) from = i;
        else if (i - last > gap) {
          runs.push([sum, from, last]);
          from = i;
          sum = 0;
        }
        last = i;
        sum += v;
      }
    }
    if (from >= 0) runs.push([sum, from, last]);
    runs.sort((p, q) => q[0] - p[0]);
    return runs[0] || [0, 0, n - 1];
  };
  const row = cut(m.h, (y) => {
    let t = 0;
    for (let x = 0; x < m.w; x += 1) t += m.o[y * m.w + x];
    return t / m.w;
  });
  const col = cut(m.w, (x) => {
    let t = 0;
    for (let y = row[1]; y <= row[2]; y += 1) t += m.o[y * m.w + x];
    return t / (row[2] - row[1] + 1);
  });
  const w = col[2] - col[1] + 1;
  const h = row[2] - row[1] + 1;
  if (w < 60 || h < 60 || w * h > m.w * m.h * 0.88) return null;
  const o = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) o.set(m.o.subarray((row[1] + y) * m.w + col[1], (row[1] + y) * m.w + col[1] + w), y * w);
  return { w, h, o, x: col[1], y: row[1] };
}

/* ---- laying a on b once its rough place is known. H takes a point of a to b (3 x 3: size, turn, lean, and the far
   side smaller than the near one, as in a photo taken from an angle) */
const put = (H, x, y) => {
  const z = H[6] * x + H[7] * y + 1;
  return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z];
};
/* least squares of the pairs [x, y, u, v, weight]: 6 numbers, or all 8 */
function solve(pairs, n) {
  const M = Array.from({ length: n }, () => new Float64Array(n + 1));
  const add = (r, q, k) => {
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) M[i][j] += k * r[i] * r[j];
      M[i][n] += k * r[i] * q;
    }
  };
  for (const [x, y, u, v, k] of pairs) {
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u, k);
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v, k);
  }
  for (let i = 0; i < n; i += 1) {
    let top = i;
    for (let r = i + 1; r < n; r += 1) if (Math.abs(M[r][i]) > Math.abs(M[top][i])) top = r;
    [M[i], M[top]] = [M[top], M[i]];
    if (Math.abs(M[i][i]) < 1e-9) return null;
    for (let r = 0; r < n; r += 1) {
      if (r === i) continue;
      const f = M[r][i] / M[i][i];
      for (let c = i; c <= n; c += 1) M[r][c] -= f * M[i][c];
    }
  }
  const out = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i += 1) out[i] = M[i][n] / M[i][i];
  return out;
}
/* each square of a with writing on it: where near its place does it fit b best -> pairs, and the plain fit of each */
function squares(a, b, H, size, reach) {
  const out = [];
  for (let y0 = 0; y0 + size <= a.h; y0 += size)
    for (let x0 = 0; x0 + size <= a.w; x0 += size) {
      const P = [];
      const U = [];
      const V = [];
      let sa = 0;
      let saa = 0;
      for (let y = y0; y < y0 + size; y += 1)
        for (let x = x0; x < x0 + size; x += 1) {
          const q = a.o[y * a.w + x];
          const c = put(H, x, y);
          P.push(q);
          U.push(Math.round(c[0]));
          V.push(Math.round(c[1]));
          sa += q;
          saa += q * q;
        }
      const n = P.length;
      const va = saa - (sa * sa) / n;
      if (sa / n < 0.25 || va < n * 0.3) continue;
      let best = [-1, 0, 0];
      let plain = 0;
      for (let dy = -reach; dy <= reach; dy += 1)
        for (let dx = -reach; dx <= reach; dx += 1) {
          let sb = 0;
          let sbb = 0;
          let sab = 0;
          let out1 = 0;
          for (let i = 0; i < n; i += 1) {
            const u = U[i] + dx;
            const v = V[i] + dy;
            if (u < 0 || v < 0 || u >= b.w || v >= b.h) {
              out1 += 1;
              continue;
            }
            const q = b.o[v * b.w + u];
            sb += q;
            sbb += q * q;
            sab += P[i] * q;
          }
          if (out1 > n * 0.3) continue;
          const d = va * (sbb - (sb * sb) / n);
          const r = d > 1e-6 ? (sab - (sa * sb) / n) / Math.sqrt(d) : 0;
          if (!dx && !dy) plain = r;
          if (r > best[0]) best = [r, dx, dy];
        }
      const c = put(H, x0 + size / 2, y0 + size / 2);
      out.push({ x: x0 + size / 2, y: y0 + size / 2, u: c[0] + best[1], v: c[1] + best[2], r: best[0], plain, ink: sa });
    }
  return out;
}
function lay(a, b, H, size, reach, full) {
  const sq = squares(a, b, H, size, reach).filter((q) => q.r > 0.45);
  if (sq.length < 5) return H;
  let use = sq;
  let G = H;
  for (let k = 0; k < 3; k += 1) {
    const n = full && use.length >= 10 ? 8 : 6;
    const S = solve(use.map((q) => [q.x, q.y, q.u, q.v, (q.r - 0.35) ** 2]), n);
    if (!S) return G;
    G = S;
    const off = sq.map((q) => {
      const c = put(G, q.x, q.y);
      return Math.hypot(c[0] - q.u, c[1] - q.v);
    });
    const mid = [...off].sort((p, q) => p - q)[Math.floor(off.length / 2)];
    const lim = Math.max(1.2, mid * 2);
    const kept = sq.filter((q, i) => off[i] <= lim);
    if (kept.length < 5) break;
    use = kept;
  }
  /* never a mirror, a sliver or a wild lean */
  const det = G[0] * G[4] - G[1] * G[3];
  const was = H[0] * H[4] - H[1] * H[3];
  return det > was * 0.6 && det < was * 1.6 ? G : H;
}
/* the plain likeness of a laid on b, over the part of a that b shows: a screenshot zoomed in, or a photo with the foot
   of the page left out, has nothing there (b's writing under a ends in a straight line).
   -> [likeness, share of a's writing that is in view, share of b's] */
function judge(a, b, H) {
  let x0 = a.w;
  let x1 = -1;
  let y0 = a.h;
  let y1 = -1;
  const W = a.w * a.h;
  const under = new Float32Array(W).fill(-1);
  for (let y = 0; y < a.h; y += 1)
    for (let x = 0; x < a.w; x += 1) {
      const c = put(H, x, y);
      const u = Math.round(c[0]);
      const v = Math.round(c[1]);
      if (u < 0 || v < 0 || u >= b.w || v >= b.h) continue;
      const q = b.o[v * b.w + u];
      under[y * a.w + x] = q;
      if (q > 1.5) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  let inkAll = 0;
  for (let i = 0; i < W; i += 1) inkAll += a.o[i];
  let n = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let y = y0; y <= y1; y += 1)
    for (let x = x0; x <= x1; x += 1) {
      const q = under[y * a.w + x];
      if (q < 0) continue;
      const p = a.o[y * a.w + x];
      n += 1;
      sa += p;
      sb += q;
      saa += p * p;
      sbb += q * q;
      sab += p * q;
    }
  const d = n ? (saa - (sa * sa) / n) * (sbb - (sb * sb) / n) : 0;
  let inkB = 0;
  for (let i = 0; i < b.o.length; i += 1) inkB += b.o[i];
  const area = Math.abs(H[0] * H[4] - H[1] * H[3]); /* (b's points are that many to one of a's) */
  return [d > 0 ? (sab - (sa * sb) / n) / Math.sqrt(d) : 0, inkAll ? sa / inkAll : 0, inkB ? Math.min(1, (sb * area) / inkB) : 0];
}

/* how alike: a's writing laid on b at this size, turn and place (its middle at cx, cy); at least half of a in view */
function fit(a, b, s, turn, cx, cy, st) {
  const cos = Math.cos(turn) * s;
  const sin = Math.sin(turn) * s;
  const ax = (a.w - 1) / 2;
  const ay = (a.h - 1) / 2;
  let n = 0;
  let all = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let y = 0; y < a.h; y += st) {
    const dy = y - ay;
    for (let x = 0; x < a.w; x += st) {
      all += 1;
      const dx = x - ax;
      const u = Math.round(cx + dx * cos - dy * sin);
      const v = Math.round(cy + dx * sin + dy * cos);
      if (u < 0 || v < 0 || u >= b.w || v >= b.h) continue;
      const p = a.o[y * a.w + x];
      const q = b.o[v * b.w + u];
      n += 1;
      sa += p;
      sb += q;
      saa += p * p;
      sbb += q * q;
      sab += p * q;
    }
  }
  if (n < all * 0.5) return 0;
  const d = (saa - (sa * sa) / n) * (sbb - (sb * sb) / n);
  return d > 0 ? (sab - (sa * sb) / n) / Math.sqrt(d) : 0;
}

/* the best places of a inside b on the small maps: every size, every place. a is made that size once, and only the
   part in view is compared (the sums of b's part come from a running total) */
function places(a, b) {
  const full = Math.min(b.w / a.w, b.h / a.h);
  const big = Math.max(b.w / a.w, b.h / a.h);
  const W1 = b.w + 1;
  const S = new Float64Array(W1 * (b.h + 1));
  const SS = new Float64Array(W1 * (b.h + 1));
  for (let y = 0; y < b.h; y += 1)
    for (let x = 0; x < b.w; x += 1) {
      const q = b.o[y * b.w + x];
      S[(y + 1) * W1 + x + 1] = q + S[y * W1 + x + 1] + S[(y + 1) * W1 + x] - S[y * W1 + x];
      SS[(y + 1) * W1 + x + 1] = q * q + SS[y * W1 + x + 1] + SS[(y + 1) * W1 + x] - SS[y * W1 + x];
    }
  const box = (T, x0, y0, x1, y1) => T[y1 * W1 + x1] - T[y0 * W1 + x1] - T[y1 * W1 + x0] + T[y0 * W1 + x0];
  const found = [];
  for (let s = full * 0.36; s <= big * 1.4; s *= 1.07) {
    const top = [];
    const w = Math.round(a.w * s);
    const h = Math.round(a.h * s);
    if (w < 8 || h < 8) continue;
    const t = new Float32Array(w * h);
    const T = new Float64Array((w + 1) * (h + 1));
    const TT = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y += 1) {
      const v = Math.min(a.h - 1, Math.floor(((y + 0.5) * a.h) / h));
      for (let x = 0; x < w; x += 1) {
        const p = a.o[v * a.w + Math.min(a.w - 1, Math.floor(((x + 0.5) * a.w) / w))];
        t[y * w + x] = p;
        const i = (y + 1) * (w + 1) + x + 1;
        T[i] = p + T[i - w - 1] + T[i - 1] - T[i - w - 2];
        TT[i] = p * p + TT[i - w - 1] + TT[i - 1] - TT[i - w - 2];
      }
    }
    const boxT = (M, x0, y0, x1, y1) => M[y1 * (w + 1) + x1] - M[y0 * (w + 1) + x1] - M[y1 * (w + 1) + x0] + M[y0 * (w + 1) + x0];
    for (let oy = -(h >> 1); oy <= b.h - (h >> 1); oy += 2) {
      const y0 = Math.max(0, -oy);
      const y1 = Math.min(h, b.h - oy);
      if (y1 - y0 < h * 0.5) continue;
      for (let ox = -(w >> 1); ox <= b.w - (w >> 1); ox += 2) {
        const x0 = Math.max(0, -ox);
        const x1 = Math.min(w, b.w - ox);
        const n = (x1 - x0) * (y1 - y0);
        if (n < w * h * 0.5) continue;
        const sa = boxT(T, x0, y0, x1, y1);
        const sb = box(S, ox + x0, oy + y0, ox + x1, oy + y1);
        const d = (boxT(TT, x0, y0, x1, y1) - (sa * sa) / n) * (box(SS, ox + x0, oy + y0, ox + x1, oy + y1) - (sb * sb) / n);
        if (!(d > 1e-6)) continue;
        let sab = 0;
        for (let y = y0; y < y1; y += 1) {
          let i = y * w + x0;
          let j = (y + oy) * b.w + ox + x0;
          for (let x = x0; x < x1; x += 1) sab += t[i++] * b.o[j++];
        }
        const r = (sab - (sa * sb) / n) / Math.sqrt(d);
        /* this size's three best places, apart from each other */
        if (r > 0.3 && (top.length < 3 || r > top[top.length - 1][0])) {
          const near = top.findIndex((o) => Math.abs(o[3] - (ox + (w - 1) / 2)) <= 3 && Math.abs(o[4] - (oy + (h - 1) / 2)) <= 3);
          if (near >= 0) {
            if (r <= top[near][0]) continue;
            top.splice(near, 1);
          }
          top.push([r, w / a.w, 0, ox + (w - 1) / 2, oy + (h - 1) / 2]);
          top.sort((p, q) => q[0] - p[0]);
          if (top.length > 3) top.pop();
        }
      }
    }
    found.push(...top);
  }
  found.sort((p, q) => q[0] - p[0]);
  const out = [];
  for (const f of found) {
    if (out.every((o) => Math.abs(o[1] - f[1]) > 0.09 * f[1] || Math.abs(o[3] - f[3]) > 3 || Math.abs(o[4] - f[4]) > 3)) out.push(f);
    if (out.length >= 6) break;
  }
  return out;
}

function settle(a, b, at, moves, turns, sizes, st) {
  let cur = [fit(a, b, at[1], at[2], at[3], at[4], st), at[1], at[2], at[3], at[4]];
  for (const m of moves) {
    for (let k = 0; k < 4; k += 1) {
      const c = cur;
      for (const ds of sizes)
        for (const dt of turns)
          for (const dy of [-m, 0, m])
            for (const dx of [-m, 0, m]) {
              const r = fit(a, b, c[1] * (1 + ds), c[2] + dt, c[3] + dx, c[4] + dy, st);
              if (r > cur[0] + 1e-6) cur = [r, c[1] * (1 + ds), c[2] + dt, c[3] + dx, c[4] + dy];
            }
      if (cur === c) break;
    }
  }
  return cur;
}

/* sent: 1 = a is the one sent, 2 = b is: at least 2/5 of ITS writing must be in view (one letterhead alone is not a
   prescription) */
function lookFor(a, b, sent = 1) {
  let best = [0, 0, null];
  for (let at of places(a.small[0], b.large[0])) {
    at = settle(a.small[0], b.large[0], at, [0.6], [-0.035, 0, 0.035], [-0.03, 0, 0.03], 1);
    const A = a.small;
    const B = b.large;
    const c = Math.cos(at[2]) * at[1];
    const s = Math.sin(at[2]) * at[1];
    const ax = (A[0].w - 1) / 2;
    const ay = (A[0].h - 1) / 2;
    let H = [c, -s, at[3] - c * ax + s * ay, s, c, at[4] - s * ax - c * ay, 0, 0];
    const up = (l) => {
      const ka = A[l].w / A[l - 1].w;
      const kb = B[l].w / B[l - 1].w;
      H = [(H[0] * kb) / ka, (H[1] * kb) / ka, H[2] * kb, (H[3] * kb) / ka, (H[4] * kb) / ka, H[5] * kb, H[6] / ka, H[7] / ka];
    };
    up(1);
    H = lay(A[1], B[1], H, 20, 6, false);
    H = lay(A[1], B[1], H, 16, 3, false);
    const mid = judge(A[1], B[1], H);
    if (mid[0] < 0.45) continue;
    up(2);
    H = lay(A[2], B[2], H, 30, 4, true);
    H = lay(A[2], B[2], H, 24, 2, true);
    const r = judge(A[2], B[2], H);
    if (r[sent] >= 0.4 && r[0] > best[0]) best = [r[0], r[sent], H];
    if (best[0] >= 0.88) break;
  }
  return best;
}

/* x by its main part (without the bars and buttons around it), found in y. What else is written on x inside y's page then
   counts too: a clinic's printed head is on all of its prescriptions, and only the head alike is another prescription */
function byMain(x, y, sent) {
  const r = lookFor(x.main, y, sent);
  if (!r[2]) return r;
  const last = STEPS.length - 1;
  const X = x.small[last];
  const Y = y.large[last];
  const box = x.main.box;
  const kf = Math.max(X.w, X.h) / box.long;
  const km = Math.max(x.main.small[last].w, x.main.small[last].h) / Math.max(box.w, box.h);
  /* a point of x's whole map -> the same point of its main part's map -> y */
  const k = km / kf;
  const G = r[2];
  const tx = -box.x * km;
  const ty = -box.y * km;
  const z = G[6] * tx + G[7] * ty + 1;
  const H = [(G[0] * k) / z, (G[1] * k) / z, (G[0] * tx + G[1] * ty + G[2]) / z, (G[3] * k) / z, (G[4] * k) / z, (G[3] * tx + G[4] * ty + G[5]) / z, (G[6] * k) / z, (G[7] * k) / z];
  let inside = 0;
  let stray = 0;
  for (let v = 0; v < X.h; v += 1)
    for (let u = 0; u < X.w; u += 1) {
      const q = X.o[v * X.w + u];
      if (!q) continue;
      const c = put(H, u, v);
      if (c[0] < 0 || c[1] < 0 || c[0] >= Y.w || c[1] >= Y.h) continue;
      const fx = u / kf;
      const fy = v / kf;
      if (fx >= box.x - 2 && fy >= box.y - 2 && fx <= box.x + box.w + 2 && fy <= box.y + box.h + 2) inside += q;
      else stray += q;
    }
  if (stray <= inside * 0.12) return r;
  const j = judge(X, Y, lay(X, Y, H, 30, 4, true));
  return [j[0], j[sent], null];
}

/* a part of the straightened map (x0…x1, y0…y1) as shares of the picture itself, a little more around it */
function partOf(m, x0, y0, x1, y1) {
  const c = Math.cos(m.turn);
  const s = Math.sin(m.turn);
  const P = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ].map(([x, y]) => {
    const dx = x - m.full[0] / 2;
    const dy = y - m.full[1] / 2;
    return [(dx * c - dy * s + m.of[0] / 2) / m.of[0], (dx * s + dy * c + m.of[1] / 2) / m.of[1]];
  });
  const l = Math.max(0, Math.min(...P.map((q) => q[0])) - 0.02);
  const t = Math.max(0, Math.min(...P.map((q) => q[1])) - 0.015);
  return { x: l, y: t, w: Math.min(1, Math.max(...P.map((q) => q[0])) + 0.02) - l, h: Math.min(1, Math.max(...P.map((q) => q[1])) + 0.015) - t };
}

/* 16 Dec 2026 · LAID ON BY ITS POINTS (lib/rxPoints.js meet): H puts a dot of the sent one's map on the new one's — any turn,
   any size, any part of it. -> { like, part: how much of the sent one's writing is in view, own: how much of the new one's
   writing lies on it } (own near 1 and part small: the new photo is a cut-out of the sent one) */
export function layAt(sent, now, H) {
  const ka = STEPS[2][0] / Math.max(sent.w, sent.h);
  const a = spread(shrink(sent, STEPS[2][0]));
  const b = spread(now);
  const at = [H[0] / ka, H[1] / ka, H[2], H[3] / ka, H[4] / ka, H[5], 0, 0];
  let best = judge(a, b, at);
  let G = at;
  for (const [size, reach, full] of [[30, 6, false], [24, 4, true], [20, 2, true]]) {
    const L = lay(a, b, G, size, reach, full);
    const r = judge(a, b, L);
    if (r[0] >= best[0]) {
      best = r;
      G = L;
    }
  }
  let out = { like: best[0] || 0, part: best[1] || 0, own: best[2] || 0, odd: odd(a, b, G) };
  if (out.like < 0.9 || out.odd > 0.1) {
    const c = cutAt(a, b, G);
    /* (a real part missing: two prescriptions of one printed form both show all of it) */
    if (c && c.part < 0.8 && c.like > out.like) out = { ...c, own: out.own };
  }
  const r = (v, k) => Math.round(Math.min(1, Math.max(0, v)) * k) / k;
  return { like: r(out.like, 1000), part: r(out.part, 100), own: r(out.own, 100), odd: r(out.odd, 100) };
}
/* A PART OF THE PAPER ONLY (16 Dec 2026, the live test: a screenshot of a photo with the doctor cut off has a black bar there, and
   that counted as writing that differs). When nearly all the writing of the new one lies on the same writing of the sent one, the
   two are compared there only, square by square: what is cut off or covered says nothing. Writing of its own anywhere on
   the paper (another patient, another medicine) ends this */
function cutAt(a, b, H) {
  const S = 12;
  const un = new Float32Array(a.w * a.h).fill(-1);
  for (let y = 0; y < a.h; y += 1)
    for (let x = 0; x < a.w; x += 1) {
      const c = put(H, x, y);
      const u = Math.round(c[0]);
      const v = Math.round(c[1]);
      if (u >= 0 && v >= 0 && u < b.w && v < b.h) un[y * a.w + x] = b.o[v * b.w + u];
    }
  const cols = Math.ceil(a.w / S);
  const rows = Math.ceil(a.h / S);
  const sq = Array.from({ length: cols * rows }, (_, i) => alikeAt(a, un, (i % cols) * S, Math.floor(i / cols) * S, S));
  const has = (q) => Boolean(q && q.ib / q.n >= 0.4);
  let yes = 0;
  let no = 0;
  let seen = 0;
  for (const q of sq)
    if (has(q)) {
      if (q.top >= 0.6) {
        yes += q.ib;
        seen += 1;
      } else no += q.ib;
    }
  if (seen < 6 || no > (yes + no) * 0.1) return null;
  /* the squares with its writing, and the empty ones beside them */
  let n = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let i = 0; i < sq.length; i += 1) {
    const q = sq[i];
    if (!q) continue;
    if (!has(q)) {
      if (q.ia / q.n >= 0.4) continue;
      const cx = i % cols;
      const cy = Math.floor(i / cols);
      let by = false;
      for (let v = -1; v <= 1 && !by; v += 1) for (let u = -1; u <= 1; u += 1) if (cx + u >= 0 && cx + u < cols && cy + v >= 0 && cy + v < rows && has(sq[(cy + v) * cols + cx + u])) by = true;
      if (!by) continue;
    }
    for (let y = Math.floor(i / cols) * S; y < Math.min(a.h, (Math.floor(i / cols) + 1) * S); y += 1)
      for (let x = (i % cols) * S; x < Math.min(a.w, ((i % cols) + 1) * S); x += 1) {
        const v = un[y * a.w + x];
        if (v < 0) continue;
        const p = a.o[y * a.w + x];
        n += 1;
        sa += p;
        sb += v;
        saa += p * p;
        sbb += v * v;
        sab += p * v;
      }
  }
  let all = 0;
  for (let i = 0; i < a.o.length; i += 1) all += a.o[i];
  const d = (saa - (sa * sa) / n) * (sbb - (sb * sb) / n);
  return { like: d > 0 ? (sab - (sa * sb) / n) / Math.sqrt(d) : 0, part: all ? sa / all : 0, odd: no / (yes + no) };
}
/* one square of the sent one's map: the writing on each, and how alike the two are in it (a step or two off still meets) */
function alikeAt(a, un, u, v, S) {
  let n = 0;
  let ia = 0;
  let ib = 0;
  const A = [];
  for (let y = v; y < Math.min(v + S, a.h); y += 1)
    for (let x = u; x < Math.min(u + S, a.w); x += 1) {
      const q = un[y * a.w + x];
      if (q < 0) continue;
      n += 1;
      ia += a.o[y * a.w + x];
      ib += q;
      A.push([x, y]);
    }
  if (n < S * S * 0.6) return null;
  let top = -1;
  for (let dy = -2; dy <= 2; dy += 1)
    for (let dx = -2; dx <= 2; dx += 1) {
      let sa = 0;
      let sb = 0;
      let saa = 0;
      let sbb = 0;
      let sab = 0;
      for (const [x, y] of A) {
        const p = a.o[y * a.w + x];
        const q = Math.max(0, un[Math.min(a.h - 1, Math.max(0, y + dy)) * a.w + Math.min(a.w - 1, Math.max(0, x + dx))]);
        sa += p;
        sb += q;
        saa += p * p;
        sbb += q * q;
        sab += p * q;
      }
      const d = (saa - (sa * sa) / n) * (sbb - (sb * sb) / n);
      top = Math.max(top, d > 1e-6 ? (sab - (sa * sb) / n) / Math.sqrt(d) : 0);
    }
  return { n, ia, ib, top };
}
/* WHAT DIFFERS: the share of the squares with writing (on either) where the two don't say the same. Two prescriptions of one
   printed form are very alike as a picture; the name, the date and the medicines are where they are not */
function odd(a, b, H) {
  const S = 16;
  const in1 = (c) => c[0] >= 0 && c[1] >= 0 && c[0] < b.w && c[1] < b.h;
  /* the part of a that b shows, from b's writing under it */
  let x0 = a.w;
  let x1 = -1;
  let y0 = a.h;
  let y1 = -1;
  const un = new Float32Array(a.w * a.h).fill(-1);
  for (let y = 0; y < a.h; y += 1)
    for (let x = 0; x < a.w; x += 1) {
      const c = put(H, x, y).map(Math.round);
      if (!in1(c)) continue;
      const q = b.o[c[1] * b.w + c[0]];
      un[y * a.w + x] = q;
      if (q > 1.5) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  let all = 0;
  let bad = 0;
  for (let v = y0; v + S / 2 <= y1; v += S)
    for (let u = x0; u + S / 2 <= x1; u += S) {
      const q = alikeAt(a, un, u, v, S);
      if (!q || Math.max(q.ia, q.ib) / q.n < 0.55) continue;
      const w = Math.max(q.ia, q.ib);
      all += w;
      if (q.top < 0.6) bad += w;
    }
  return all ? Math.round((bad / all) * 100) / 100 : 1;
}

/* { like: 0…1, part: how much of the prescription's writing is in view, at: where the first is on the second (shares of
   it, when that is a small part of it) }. The first way round is enough when it is found; else the other way (a
   screenshot sent first, the paper now) */
export function compare(a, b) {
  if (!a || !b) return { like: 0, part: 0, at: null };
  let r = lookFor(a, b);
  let at = null;
  if (r[2]) {
    const A = a.small[STEPS.length - 1];
    const B = b.large[STEPS.length - 1];
    const P = [put(r[2], 0, 0), put(r[2], A.w, 0), put(r[2], 0, A.h), put(r[2], A.w, A.h)];
    const k = b.full[0] / B.w;
    const xs = P.map((p) => p[0] * k);
    const ys = P.map((p) => p[1] * k);
    at = partOf(b, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
  }
  for (const [x, y, sent] of [
    [b, a, 2],
    [a, b, 1],
  ]) {
    if (r[0] >= SAME || (sent === 1 && !x.main)) continue;
    const o = x.main ? byMain(x, y, sent) : lookFor(x, y, sent);
    if (o[0] > r[0]) r = o;
  }
  return { like: Math.round(r[0] * 1000) / 1000, part: Math.round(Math.min(1, r[1]) * 100) / 100, at };
}
/* where its main part is (without the bars and buttons around it), as shares of the picture; null: it is all of it */
export const mainAt = (m) => (m?.main ? partOf(m, m.main.box.x, m.main.box.y, m.main.box.x + m.main.box.w, m.main.box.y + m.main.box.h) : null);
/* the same, with the new picture itself at hand: a paper that is small in it (a chat, a thumbnail) is looked at again
   from close by */
export async function compareClose(a, b, bytes) {
  let r = compare(a, b);
  const seen = [];
  const box = b?.main?.box;
  const near = box ? partOf(b, box.x, box.y, box.x + box.w, box.y + box.h) : null;
  for (const at of [r.at, near]) {
    if (!at || r.like >= 0.86 || r.like < 0.3 || at.w * at.h > 0.75 || at.w < 0.1 || at.h < 0.1) continue;
    if (seen.some((q) => Math.abs(q.x - at.x) + Math.abs(q.y - at.y) + Math.abs(q.w - at.w) + Math.abs(q.h - at.h) < 0.08)) continue;
    seen.push(at);
    const c = openMap(await makeMap(bytes, at).catch(() => ""));
    const z = c ? compare(a, c) : null;
    /* (a part of it looked at alone must not be less than the paper: the same share of the writing in view) */
    if (z && z.like > r.like && z.part >= Math.min(0.5, r.part)) r = { ...z, at };
  }
  return r;
}
/* the quick look: how well the small maps meet somewhere (to choose which of many to lay on properly) */
export function rough(a, b) {
  if (!a || !b) return 0;
  const x = b.main || b;
  return Math.max(places(a.small[0], b.large[0])[0]?.[0] || 0, places(x.small[0], a.large[0])[0]?.[0] || 0);
}
export const likeness = (a, b) => compare(a, b).like;
