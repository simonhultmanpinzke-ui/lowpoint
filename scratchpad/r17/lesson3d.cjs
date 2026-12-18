// Round 17 checks of the fixed swing inside a two-camera lesson. Prints a function body for the live driver:
//   node lesson3d.cjs state | phone-click | cmp <you|both|fixed>
const q = `const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];`;
const state = `(() => { ${q}
  const st = window.__tl, ws = st.ws || {};
  const cmp = q('.fix3d .cmp') || q('.v3d .cmp');
  return {
    mode: st.result?.fused?.mode || st.R?.fused?.mode || null,
    focus: (st.diag?.focus || []).map((f) => f.id), tier: st.tier || null,
    cmpButtons: cmp ? qa('button', cmp).map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')) : null,
    legend: q('.v3d .legend')?.innerText.replace(/\\n/g, ' | ') || null,
    see3d: qa('.fr-3d').map((b) => b.getAttribute('aria-label')),
    fixNote: q('.fix3d') ? { hidden: q('.fix3d').hidden, text: q('.fix3d').innerText.slice(0, 600) } : null,
    view: ws.view, sel: ws.sel, compare: ws.compare,
    v3dHidden: q('.v3d')?.hidden ?? null, v3dBox: q('.v3d') ? (({ width, height, top }) => ({ width: Math.round(width), height: Math.round(height), top: Math.round(top) }))(q('.v3d').getBoundingClientRect()) : null,
    cmpBox: cmp ? (({ left, top, width, height }) => ({ left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) }))(cmp.getBoundingClientRect()) : null,
    camsBox: q('.v3d .cams') ? (({ left, top, width, height }) => ({ left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) }))(q('.v3d .cams').getBoundingClientRect()) : null,
    legendBox: q('.v3d .legend') ? (({ left, top, width, height }) => ({ left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) }))(q('.v3d .legend').getBoundingClientRect()) : null,
  };
})()`;
const click = `(() => { ${q}
  const row = qa('.fix-row').find((r) => q('.fr-3d', r));
  if (!row) return 'no fix row with See it in 3D';
  if (!row.isOpen?.()) q('.fr-head', row).click();
  q('.fr-3d', row).click();
  const p = q('#player'); p && p.scrollIntoView({ block: 'start' });
  return { clicked: q('.fr-3d', row).getAttribute('aria-label'), view: window.__tl.ws.view, sel: window.__tl.ws.sel, compare: window.__tl.ws.compare };
})()`;
const cmp = (id) => `(() => { ${q}
  const b = qa('.fix3d .cmp button, .v3d .cmp button').find((x) => x.textContent === ${JSON.stringify(id)});
  if (!b) return 'no ' + ${JSON.stringify(id)} + ' button';
  b.click();
  return { compare: window.__tl.ws.compare, legend: q('.v3d .legend')?.innerText.replace(/\\n/g, ' | '), note: q('.fix3d')?.hidden ? 'hidden' : q('.fix3d .fx-h')?.textContent };
})()`;
const a = process.argv[2];
process.stdout.write(a === 'state' ? state : a === 'phone-click' ? click : a === 'cmp' ? cmp(process.argv[3]) : '');
