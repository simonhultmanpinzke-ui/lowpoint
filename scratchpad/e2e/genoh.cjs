// Synthetic overhead putting clip with a known stroke: path -2.9° (out-to-in), face +1.5° open at impact.
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent('<canvas id=c width=1280 height=720></canvas>');
  const b64 = await p.evaluate(async () => {
    const c = document.getElementById('c'), g = c.getContext('2d');
    const W = 1280, H = 720, S = 128 / 0.105; // px per metre
    const ball0 = [0.5 * W, 0.45 * H], face0 = [0.5 * W, 0.55 * H];
    const R = 0.021335 * S;
    // static green texture
    const tex = document.createElement('canvas'); tex.width = W; tex.height = H;
    const tg = tex.getContext('2d'); tg.fillStyle = '#3f7d3a'; tg.fillRect(0, 0, W, H);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26000; i++) { tg.fillStyle = `rgba(${rnd() < 0.5 ? '20,60,20' : '120,170,100'},${0.25 + 0.3 * rnd()})`; tg.fillRect(rnd() * W, rnd() * H, 2, 2); }
    const D = Math.PI / 180;
    // along-target position a (m, + toward target = up in image) and timing
    const along = (t) => {
      if (t < 0.6) return 0;
      if (t < 1.2) { const u = (t - 0.6) / 0.6; return -0.15 * (1 - Math.cos(Math.PI * u)) / 2; }
      if (t < 1.65) { const v = (t - 1.2) / 0.45; return -0.15 + 0.33 * (1 - Math.cos(Math.PI * v)) / 2; }
      return 0.18;
    };
    const gap = (0.55 - 0.45) * H / S - 0.021335; // face to ball edge
    // square at address, opens 2.4° by the top, closes to 1.5° open at impact (continuous)
    const faceAt = (a, fwd) => (!fwd ? -16 * a : 2.4 + (1.5 - 2.4) * (a + 0.15) / (0.15 + gap));
    let tImpact = null;
    const draw = (t) => {
      g.drawImage(tex, 0, 0);
      const a = along(t), fwd = t >= 1.2;
      const lat = -0.05 * a; // + toward toe (+x image)
      const cx = face0[0] + lat * S, cy = face0[1] - a * S;
      const fa = faceAt(a, fwd) * D;
      // ball
      if (tImpact == null && a >= gap) tImpact = t;
      let bx = ball0[0], by = ball0[1];
      if (tImpact != null) { const d = 1.6 * (t - tImpact) * S, sl = 0.8 * D; bx += Math.sin(sl) * d; by -= Math.cos(sl) * d; }
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.arc(bx + 4, by + 5, R, 0, 7); g.fill();
      g.fillStyle = '#f7f7f2'; g.beginPath(); g.arc(bx, by, R, 0, 7); g.fill();
      // putter: face line through (cx,cy), head extends behind (+y), shaft toward the golfer (-x, +y)
      g.save(); g.translate(cx, cy); g.rotate(fa);
      g.fillStyle = '#1e1e22'; g.fillRect(-64, 0, 128, 34);
      g.fillStyle = '#d9d9de'; g.fillRect(-64, 0, 128, 4);
      g.fillStyle = '#ffffff'; g.fillRect(-1.5, 8, 3, 22);
      g.strokeStyle = '#9a9aa2'; g.lineWidth = 9; g.beginPath(); g.moveTo(-40, 18); g.lineTo(-420, 260); g.stroke();
      g.restore();
    };
    const stream = c.captureStream(60);
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 8e6 });
    const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
    draw(0); rec.start();
    const t0 = performance.now();
    await new Promise((res) => { const loop = () => { const t = (performance.now() - t0) / 1000; draw(t); if (t < 2.6) requestAnimationFrame(loop); else res(); }; loop(); });
    await new Promise((res) => { rec.onstop = res; rec.stop(); });
    const blob = new Blob(chunks, { type: 'video/webm' });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  fs.writeFileSync(__dirname + '/oh_synth.webm', Buffer.from(b64, 'base64'));
  console.log('bytes', fs.statSync(__dirname + '/oh_synth.webm').size);
  await b.close();
})();
