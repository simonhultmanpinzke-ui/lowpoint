// An analysis as a small JSON text: every table of numbers as 16-bit steps of its largest value, in base64, and lists of
// like objects as one table a field. A seventh of the plain JSON or less, and exact to a few hundredths of a pixel.
// Used for the sample swing (tools/sample writes it, src/ui/sample.js opens it).

const MISS = -32768, FULL = 32000;
const plain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x);

/** the shape of a table with numbers (or nothing) in every place, or null when it is not one */
function shapeOf(a) {
  if (!a.length) return null;
  for (let i = 0; i < a.length; i++) if (a[i] === undefined) return null; // a place never filled: every() below would skip it
  if (a.every((v) => typeof v === 'number' || v === null)) return a.some((v) => typeof v === 'number') ? [a.length] : null;
  if (!a.every(Array.isArray)) return null;
  const s = shapeOf(a[0]); if (!s) return null;
  for (const r of a) { const q = shapeOf(r); if (!q || q.length !== s.length || q.some((v, i) => v !== s[i])) return null; }
  return [a.length, ...s];
}

const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
const bytesOf = (d) => { const s = atob(d), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };

export function pack(x) {
  if (x === undefined || typeof x === 'function') return null;
  if (typeof x === 'number') return Number.isFinite(x) ? x : { '~': Number.isNaN(x) ? 'nan' : x > 0 ? 'inf' : '-inf' };
  if (x === null || typeof x !== 'object') return x;
  if (ArrayBuffer.isView(x)) x = Array.from(x);
  if (!Array.isArray(x)) return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && typeof v !== 'function').map(([k, v]) => [k, pack(v)]));
  x = Array.from(x, (v) => (v === undefined ? null : ArrayBuffer.isView(v) ? Array.from(v) : v)); // a place never filled is an empty one
  const s = shapeOf(x), size = s ? s.reduce((a, b) => a * b, 1) : 0;
  if (s && size >= 24) {
    const flat = x.flat(s.length - 1), ch = s.length > 1 && s[s.length - 1] <= 8 ? s[s.length - 1] : 1, k = new Array(ch).fill(0); let odd = false;
    flat.forEach((v, i) => { if (v === null) return; if (!Number.isFinite(v)) { if (!Number.isNaN(v)) odd = true; return; } k[i % ch] = Math.max(k[i % ch], Math.abs(v)); });
    if (!odd) {
      const whole = flat.every((v) => v === null || Number.isInteger(v)) && Math.max(...k) <= FULL, q = k.map((v) => (whole ? 1 : v / FULL || 1));
      const I = new Int16Array(flat.length); let gaps = false; flat.forEach((v, i) => { if (v === null || Number.isNaN(v)) { I[i] = MISS; gaps = gaps || v === null; } else I[i] = Math.round(v / q[i % ch]); });
      // empty places are read back as NaN, or as null where the table had any
      return { '~': 't', s, k: q.map((v) => +v.toPrecision(7)), ...(gaps ? { e: 1 } : {}), d: b64(new Uint8Array(I.buffer)) };
    }
  }
  if (x.length >= 8) {
    const none = []; x.forEach((v, i) => { if (v === null) none.push(i); });
    if (none.length && none.length < x.length) { const rest = x.filter((v) => v !== null); if (rest.every(plain) || shapeOf(rest)) return { '~': 'n', n: x.length, i: pack(none), v: pack(rest) }; }
    if (x.every(plain)) { const keys = [...new Set(x.flatMap((o) => Object.keys(o)))]; if (keys.length && keys.length <= 40) return { '~': 'o', n: x.length, c: Object.fromEntries(keys.map((k) => [k, pack(x.map((o) => o[k] ?? null))])) }; }
  }
  return x.map(pack);
}

export function unpack(p) {
  if (p === null || typeof p !== 'object') return p;
  if (Array.isArray(p)) return p.map(unpack);
  switch (p['~']) {
    case undefined: return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, unpack(v)]));
    case 'nan': return NaN; case 'inf': return Infinity; case '-inf': return -Infinity;
    case 't': {
      const I = new Int16Array(bytesOf(p.d).buffer), ch = p.k.length, last = p.s.length - 1; let at = 0;
      const read = (d) => { const n = p.s[d], out = new Array(n); for (let i = 0; i < n; i++) { if (d < last) out[i] = read(d + 1); else { const v = I[at]; out[i] = v === MISS ? (p.e ? null : NaN) : v * p.k[at % ch]; at++; } } return out; };
      return read(0);
    }
    case 'n': { const none = new Set(unpack(p.i)), v = unpack(p.v); let j = 0; return Array.from({ length: p.n }, (_, i) => (none.has(i) ? null : v[j++])); }
    case 'o': { const C = Object.entries(p.c).map(([k, v]) => [k, unpack(v)]); return Array.from({ length: p.n }, (_, i) => Object.fromEntries(C.map(([k, v]) => [k, v[i]]))); }
    default: throw new Error('unknown part');
  }
}
