// 22 Dec 2026 - CI_Wasm_59 diagnostic. Safari's GPU process dies during play while the page's own tally (PAGE GPU_MEM) stays
// near 163 MB, so this counts what that tally can't: compiled pipelines, shader code, bind groups and buffer turnover.
// One PAGE GPU_GROW line every 5 s while playing. It only counts; it changes nothing the game does. Remove when done.
(() => {
  if (typeof GPUDevice !== 'function') return;
  const c = { rp: 0, cp: 0, rpFail: 0, mod: 0, wgsl: 0, bg: 0, layout: 0, buf: 0, bufBytes: 0, bufDestroyed: 0, mapped: 0, tex: 0, texDestroyed: 0,
    enc: 0, submit: 0, write: 0, writeBytes: 0, sampler: 0, view: 0 };
  let prev = { ...c }, prevT = performance.now(), last = '', lines = 0;
  const wrap = (P, name, after) => {
    const f = P && P[name];
    if (typeof f !== 'function') return;
    P[name] = function (...a) { const r = f.apply(this, a); try { after(a, r, this); } catch (e) { /* never break the call */ } return r; };
  };
  const D = GPUDevice.prototype;
  const async = (key) => (a, r) => { if (r && r.then) r.then(() => { c[key]++; }, () => { c.rpFail++; }); else c[key]++; };
  wrap(D, 'createRenderPipeline', async('rp'));
  wrap(D, 'createRenderPipelineAsync', async('rp'));
  wrap(D, 'createComputePipeline', async('cp'));
  wrap(D, 'createComputePipelineAsync', async('cp'));
  wrap(D, 'createShaderModule', (a) => { c.mod++; c.wgsl += a[0] && a[0].code ? a[0].code.length : 0; });
  wrap(D, 'createBindGroup', () => { c.bg++; });
  wrap(D, 'createBindGroupLayout', () => { c.layout++; });
  wrap(D, 'createSampler', () => { c.sampler++; });
  // 24 Dec 2026: which buffers are made most (label, use, size), listed in PAGE GPU_BUFS lines
  const kinds = new Map();
  const use = (u) => [[1, 'mapread'], [2, 'mapwrite'], [4, 'copysrc'], [8, 'copydst'], [16, 'index'], [32, 'vertex'], [64, 'uniform'], [128, 'storage'], [256, 'indirect'], [512, 'query']].filter((x) => u & x[0]).map((x) => x[1]).join('+');
  const note = (d) => { const k = (d.label || 'no name') + ' ' + use(d.usage) + ' ' + d.size + ' B' + (d.mappedAtCreation ? ' mapped' : ''); if (kinds.size < 4000 || kinds.has(k)) kinds.set(k, (kinds.get(k) || 0) + 1); };
  wrap(D, 'createBuffer', (a) => { c.buf++; note(a[0]); c.bufBytes += Number(a[0].size) || 0; if (a[0].mappedAtCreation) c.mapped++; });
  wrap(D, 'createTexture', () => { c.tex++; });
  wrap(D, 'createCommandEncoder', () => { c.enc++; });
  wrap(GPUBuffer.prototype, 'destroy', () => { c.bufDestroyed++; });
  wrap(GPUTexture.prototype, 'destroy', () => { c.texDestroyed++; });
  wrap(GPUTexture.prototype, 'createView', () => { c.view++; });
  wrap(GPUQueue.prototype, 'submit', () => { c.submit++; });
  wrap(GPUQueue.prototype, 'writeBuffer', (a) => { c.write++; const d = a[2]; c.writeBytes += Number(a[4] !== undefined ? a[4] : d && d.byteLength) || 0; });
  const MB = (b) => (b / 1048576).toFixed(1);
  const report = (why) => {
    const t = performance.now(), s = Math.max(0.001, (t - prevT) / 1000), per = (k) => ((c[k] - prev[k]) / s).toFixed(0);
    last = why + ': pipelines render ' + c.rp + ' (+' + (c.rp - prev.rp) + ') compute ' + c.cp + ' (+' + (c.cp - prev.cp) + ') failed ' + c.rpFail
      + '; shaders ' + c.mod + ' (+' + (c.mod - prev.mod) + ') ' + MB(c.wgsl) + ' MB of code; bind groups ' + c.bg + ' (' + per('bg') + '/s) layouts ' + c.layout
      + '; buffers made ' + c.buf + ' (' + per('buf') + '/s, ' + MB((c.bufBytes - prev.bufBytes) / s) + ' MB/s) destroyed ' + c.bufDestroyed + ' mapped ' + c.mapped + ' (' + per('mapped') + '/s)'
      + '; textures made ' + c.tex + ' destroyed ' + c.texDestroyed + ' views ' + c.view + ' (' + per('view') + '/s)'
      + '; writes ' + per('write') + '/s ' + MB((c.writeBytes - prev.writeBytes) / s) + ' MB/s; submits ' + per('submit') + '/s; samplers ' + c.sampler
      + '; tally ' + (typeof gpuMem !== 'undefined' && gpuMem.summary ? gpuMem.summary() : 'n/a');
    console.log('PAGE GPU_GROW ' + last);
    const top = [...kinds].sort((x, y) => y[1] - x[1]).slice(0, 14).map((x) => (x[1] / s).toFixed(0) + '/s ' + x[0]);
    if (top.length) console.log('PAGE GPU_BUFS ' + kinds.size + ' kinds: ' + top.join('; '));
    kinds.clear();
    prev = { ...c }; prevT = t; lines++;
  };
  window.ueGpuGrow = { counts: c, report };
  const start = () => {
    report('at ready');
    const id = setInterval(() => { if (lines > 200) clearInterval(id); else report('at ' + (performance.now() / 1000).toFixed(0) + ' s'); }, 5000);
    window.addEventListener('ue-stop', () => clearInterval(id), { once: true });
  };
  window.addEventListener('ue-ready', start, { once: true });
})();
