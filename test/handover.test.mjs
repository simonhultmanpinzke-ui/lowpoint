// Handing a file over: what the golfer is told is what happened, in the app, in a browser and on the preview page.
import assert from 'node:assert/strict';
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok  ', name); };
const blob = new Blob(['x'], { type: 'image/jpeg' });
/** a world of its own: what the page offers, what the browser offers; clicks counts plain downloads */
const world = async ({ claude, share, canShare } = {}) => {
  const W = { clicks: 0 }; globalThis.window = { claude }; globalThis.window.parent = globalThis.window;
  Object.defineProperty(globalThis, 'navigator', { value: { share, canShare }, configurable: true }); globalThis.URL.createObjectURL = () => 'blob:x'; globalThis.URL.revokeObjectURL = () => {};
  globalThis.document = { createElement: () => ({ click: () => { W.clicks++; }, remove() {} }), body: { append() {} } };
  const m = await import(`../src/util/handover.js?${++world.n}`); return { ...m, W };
}; world.n = 0;
const page = (save) => ({ use: async (k) => (k === 'downloads' && save ? { save } : null) }), says = (code) => async () => { throw { code, message: code }; };

await ok('the phone shares', async () => { const { handOver, W } = await world({ canShare: () => true, share: async () => {} }); assert.equal(await handOver(blob, 'a.jpg'), 'shared'); assert.equal(W.clicks, 0); });
await ok('a share sheet put away says nothing', async () => { const { handOver, W } = await world({ canShare: () => true, share: async () => { throw Object.assign(new Error(), { name: 'AbortError' }); } }); assert.equal(await handOver(blob, 'a.jpg'), null); assert.equal(W.clicks, 0); });
await ok('a browser without a share sheet downloads', async () => { const { handOver, W } = await world(); assert.equal(await handOver(blob, 'a.jpg'), 'saved'); assert.equal(W.clicks, 1); });
await ok('the preview page saves by its own way, not by a share sheet it refuses', async () => { let got = null; const { handOver, W } = await world({ claude: page(async (r) => { got = r; return { status: 'saved' }; }), canShare: () => true, share: async () => { throw new Error('refused'); } }); assert.equal(await handOver(blob, 'a.jpg'), 'saved'); assert.equal(got.filename, 'a.jpg'); assert.equal(got.data, blob); assert.equal(W.clicks, 0); });
await ok('a no on the preview page is a no', async () => { const { handOver } = await world({ claude: page(says('declined')) }); assert.equal(await handOver(blob, 'a.jpg'), null); });
await ok('a preview page that cannot save says so and never says saved', async () => {
  for (const c of [page(null), page(says('unavailable')), page(says('host_unavailable')), { use: async () => { throw new Error('x'); } }]) { const { handOver, W } = await world({ claude: c }); await assert.rejects(handOver(blob, 'a.jpg'), /app/); assert.equal(W.clicks, 0); }
  const { handOver } = await world({ claude: page(says('rate_limited')) }); await assert.rejects(handOver(blob, 'a.jpg'), /again/);
});
await ok('inside the phone a computer shows, the page around it is asked', async () => { const { handOver, onPage } = await world(); globalThis.window.parent = { claude: page(async () => ({ status: 'saved' })) }; assert.equal(onPage(), true); assert.equal(await handOver(blob, 'a.jpg'), 'saved'); });
console.log(`${n} checks passed`);
