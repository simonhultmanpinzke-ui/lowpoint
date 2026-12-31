// Bytes and the hex they are written down in.
export const unhex = (h) => { const n = h.length >> 1, out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16); return out; };
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
/** numbers and arrays, one after the other */
export const join = (...parts) => { const out = []; for (const p of parts) if (typeof p === 'number') out.push(p); else out.push(...p); return Uint8Array.from(out); };
export const text = (b) => new TextDecoder().decode(b);
export const utf = (s) => new TextEncoder().encode(s);
/** little-endian */
export const le = (v, n) => Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) % 256);
export const u16 = (b, i) => b[i] | (b[i + 1] << 8);
export const i16 = (b, i) => (u16(b, i) << 16) >> 16;
