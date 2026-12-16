// lib/rxKeys.js
//
// 17 Dec 2026 (user: "I need my duplicate system to handle 100,000 prescriptions on its own") · THE SEARCH CODE OF A PRESCRIPTION.
// Meeting a photo's points with one sent takes a millisecond (lib/rxPoints.js): fine for 3,000, two minutes for 100,000. So each
// prescription also keeps a short code: 72 of its points, each with half of its answers and where it lies (about 1 KB). The app
// server holds the codes of ALL of them in memory (about 90 MB for 100,000) and looks a new photo up in all of them in one go
// (about 3 s for 100,000); only the closest few hundred are then compared properly, as before.
//
// Two photos of one paper never give the very same answers (the light, the angle), so no point is looked up whole: its 64 answers are
// cut in 4 pieces of 16, and one piece the same is enough to look closer. Pen strokes are alike everywhere, so points that are alike
// say little by themselves (72 of 72 on any two papers): what counts is how many of them put the paper on the same place, turned the
// same way. Measured on 300 made-up papers and 75 copies of five of them: the right one came first every time.
//
//   keysOf(openPoints(text))  -> "k1.<n>.<base64>", kept with the prescription ("k1.0." when there is hardly any writing)
//   new KeyList()             .put(name, survey, text) · .size · .has(name)
//   .find(pointsNow, { most, survey, own, breathe }) -> [{ name, n }]: the closest of all, and the closest of one survey
//
// Pure: nothing is fetched here.

export const KEYS = "k1.";
const K = 72; /* points kept in the code */
const SIZE = 11; /* bytes a point: 8 of answers, x, y (half dots), its turn (7 bits) with its size (1) */
const NEAR = 14; /* two points alike: at most this many of 64 answers differ */
const BLOCK = 1000; /* prescriptions in one piece of memory */
/* where the paper is said to lie: the place of this spot of the one sent (about its middle), in squares of CELL dots; 16 turns */
const CX = 142;
const CY = 190;
const CELL = 40;

/* every second answer of the 128: neighbours mostly say the same */
const half = (x) => {
  let v = x & 0x55555555;
  v = (v | (v >>> 1)) & 0x33333333;
  v = (v | (v >>> 2)) & 0x0f0f0f0f;
  v = (v | (v >>> 4)) & 0x00ff00ff;
  return (v | (v >>> 8)) & 0xffff;
};
const lo = (D, i) => (half(D[i * 4]) | (half(D[i * 4 + 1]) << 16)) >>> 0;
const hi = (D, i) => (half(D[i * 4 + 2]) | (half(D[i * 4 + 3]) << 16)) >>> 0;
const pop = (x) => {
  let v = x - ((x >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};
const TURN = 1024;
const COS = Float32Array.from({ length: TURN }, (_, i) => Math.cos((i / TURN) * 2 * Math.PI));
const SIN = Float32Array.from({ length: TURN }, (_, i) => Math.sin((i / TURN) * 2 * Math.PI));
const byte = (v, most = 255) => Math.max(0, Math.min(most, Math.round(v)));

/* pts: openPoints(text), or null */
export function keysOf(pts) {
  if (!pts?.n) return `${KEYS}0.`;
  const n = Math.min(K, pts.n);
  const b = Buffer.alloc(n * SIZE);
  for (let i = 0; i < n; i += 1) {
    const j = Math.floor((i * pts.n) / n); /* spread over both sizes and the whole paper */
    const o = i * SIZE;
    b.writeUInt32LE(lo(pts.D, j), o);
    b.writeUInt32LE(hi(pts.D, j), o + 4);
    b[o + 8] = byte(pts.X[j] / 2);
    b[o + 9] = byte(pts.Y[j] / 2);
    b[o + 10] = (byte((pts.T[j] / (2 * Math.PI) + 0.5) * 127, 127) << 1) | (pts.K[j] < 0.9 ? 1 : 0);
  }
  return `${KEYS}${n}.${b.toString("base64")}`;
}

/* the new photo's points by the pieces of their answers: for each piece and each of its 65,536 values, the points that have it */
function table(pts) {
  const n = Math.min(65535, pts.n);
  const A = new Uint32Array(n);
  const B = new Uint32Array(n);
  for (let i = 0; i < n; i += 1) {
    A[i] = lo(pts.D, i);
    B[i] = hi(pts.D, i);
  }
  const parts = [0, 1, 2, 3].map((p) => {
    const of = (i) => ((p < 2 ? A[i] : B[i]) >>> (p & 1 ? 16 : 0)) & 0xffff;
    const at = new Uint32Array(65537);
    for (let i = 0; i < n; i += 1) at[of(i) + 1] += 1;
    for (let v = 0; v < 65536; v += 1) at[v + 1] += at[v];
    const list = new Uint16Array(n);
    const next = at.slice(0, 65536);
    for (let i = 0; i < n; i += 1) {
      const v = of(i);
      list[next[v]] = i;
      next[v] += 1;
    }
    return { at, list };
  });
  return { A, B, parts };
}

export class KeyList {
  constructor() {
    this.blocks = [];
    this.names = [];
    this.surveys = [];
    this.at = new Map();
  }

  get size() {
    return this.names.length;
  }

  has(name) {
    return this.at.has(name);
  }

  /* -> false: not a code of this kind (none yet, or an older one) */
  put(name, survey, text) {
    const p = String(text || "").split(".");
    if (p.length !== 3 || `${p[0]}.` !== KEYS) return false;
    let i = this.at.get(name);
    if (i === undefined) {
      i = this.names.length;
      this.at.set(name, i);
      this.names.push(name);
      this.surveys.push(survey);
      if (i % BLOCK === 0) this.blocks.push({ n: new Uint8Array(BLOCK), A: new Uint32Array(BLOCK * K), B: new Uint32Array(BLOCK * K), G: new Uint32Array(BLOCK * K) });
    }
    const { n, A, B, G } = this.blocks[Math.floor(i / BLOCK)];
    const b = Buffer.from(p[2], "base64");
    const k = Math.min(K, Math.floor(b.length / SIZE));
    n[i % BLOCK] = k;
    for (let j = 0, to = (i % BLOCK) * K; j < k; j += 1, to += 1) {
      const o = j * SIZE;
      A[to] = b.readUInt32LE(o);
      B[to] = b.readUInt32LE(o + 4);
      G[to] = b[o + 8] | (b[o + 9] << 8) | (b[o + 10] << 16);
    }
    return true;
  }

  /* pts: pointsNow(…) · most: how many of all · survey, own: and how many of that one · breathe(): lets the server do its other work */
  async find(pts, { most = 300, survey = "", own = 100, breathe = null } = {}) {
    if (!pts?.n || !this.size) return [];
    const q = table(pts);
    const turns = Float32Array.from(pts.T, (t) => t / (2 * Math.PI) + 0.5);
    const [p0, p1, p2, p3] = q.parts;
    const met = new Uint8Array(this.size);
    /* how many points say each turn and place: 8 grids, each half a square further, so no edge parts those that agree */
    const says = new Uint8Array(1 << 15);
    const used = new Uint16Array(K * 8);
    let best = 0;
    let at = -1;
    const look = (part, v, a, b) => {
      for (let x = part.at[v], e = part.at[v + 1]; x < e; x += 1) {
        const j = part.list[x];
        const d = pop(a ^ q.A[j]) + pop(b ^ q.B[j]);
        if (d < best) {
          best = d;
          at = j;
        }
      }
    };
    for (let k = 0; k < this.blocks.length; k += 1) {
      const { n, A, B, G } = this.blocks[k];
      const last = Math.min(BLOCK, this.size - k * BLOCK);
      for (let i = 0; i < last; i += 1) {
        let u0 = 0;
        let top = 0;
        for (let p = i * K, e = p + n[i]; p < e; p += 1) {
          const a = A[p];
          const b = B[p];
          best = NEAR + 1;
          at = -1;
          look(p0, a & 0xffff, a, b);
          look(p1, a >>> 16, a, b);
          look(p2, b & 0xffff, a, b);
          look(p3, b >>> 16, a, b);
          if (at < 0) continue;
          const g = G[p];
          let t = turns[at] - (g >>> 17) / 127;
          t -= Math.floor(t);
          const s = ((g >>> 16) & 1 ? 0.7 : 1) / pts.K[at];
          const c = COS[(t * TURN) & (TURN - 1)] * s;
          const z = SIN[(t * TURN) & (TURN - 1)] * s;
          const dx = CX - (g & 255) * 2;
          const dy = CY - ((g >>> 8) & 255) * 2;
          const u = (pts.X[at] + c * dx - z * dy) / CELL + 4;
          const v = (pts.Y[at] + z * dx + c * dy) / CELL + 4;
          if (!(u >= 0 && v >= 0 && u < 15 && v < 15)) continue; /* (its middle far outside the photo: no such photo) */
          for (let m = 0; m < 8; m += 1) {
            const key = (m << 12) | ((Math.floor(t * 16 + (m & 1 ? 0.5 : 0)) & 15) << 8) | (Math.floor(u + (m & 2 ? 0.5 : 0)) << 4) | Math.floor(v + (m & 4 ? 0.5 : 0));
            if (!says[key]) {
              used[u0] = key;
              u0 += 1;
            }
            says[key] += 1;
            if (says[key] > top) top = says[key];
          }
        }
        for (let x = 0; x < u0; x += 1) says[used[x]] = 0;
        met[k * BLOCK + i] = top;
      }
      if (breathe) await breathe();
    }
    /* the most points first; the newest first among equals */
    const pick = (many, ok) => {
      const by = new Uint32Array(K + 2);
      for (let i = 0; i < met.length; i += 1) if (met[i] && ok(i)) by[met[i]] += 1;
      let min = K;
      let sum = by[K];
      while (min > 1 && sum < many) {
        min -= 1;
        sum += by[min];
      }
      const out = [];
      for (let i = met.length - 1; i >= 0; i -= 1) if (met[i] >= min && ok(i)) out.push(i);
      return out.sort((x, y) => met[y] - met[x] || y - x).slice(0, many);
    };
    const got = new Set(pick(most, () => true));
    if (survey && own) for (const i of pick(own, (x) => this.surveys[x] === survey)) got.add(i);
    return [...got].map((i) => ({ name: this.names[i], n: met[i] }));
  }
}
