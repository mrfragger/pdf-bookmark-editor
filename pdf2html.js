// PDF -> single HTML with AVIF page images. Uses the same classic pdf.min.js (global pdfjsLib)
// as the bookmark editor, so it needs no extra pdf.js files.
(function () {
  const $ = (id) => document.getElementById(id);
  const pdfjs = window.pdfjsLib;
  if (!pdfjs) {
    $('status').textContent = 'pdf.min.js did not load. Keep pdf2html.html next to pdf.min.js and pdf.worker.min.js.';
    return;
  }
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.js', location.href).href;

  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
  const EFFORT = 6;              // encoder speed: lower = smaller files, much slower
  const MAX_PIXELS = 16_000_000; // guard against huge poster pages
  let busy = false, cancelled = false;

  // ZIP output is optional: only offered when jszip.min.js is present
  if (typeof JSZip === 'undefined') {
    const opt = $('format').querySelector('option[value="zip"]');
    if (opt) opt.remove();
  }

  // ---------- AVIF encoding: a small pool of avif-encoder.js workers ----------
  function createPool(size) {
    const spawn = () => new Worker('avif-encoder.js', { type: 'module' });
    const all = Array.from({ length: size }, spawn);
    const idle = [...all];
    const waiting = [];
    const acquire = () => idle.length ? Promise.resolve(idle.pop()) : new Promise((r) => waiting.push(r));
    const release = (w) => waiting.length ? waiting.shift()(w) : idle.push(w);
    return {
      acquire,
      encode(worker, job) {
        return new Promise((resolve, reject) => {
          worker.onmessage = (e) => { release(worker); e.data.error ? reject(new Error(e.data.error)) : resolve(e.data.blob); };
          worker.onerror = (e) => { release(worker); reject(new Error(e.message || 'encoder worker failed to load (check avif-encoder.js, avif_enc.js, avif_enc.wasm.gz)')); };
          worker.postMessage(job, [job.imageData.data.buffer]);
        });
      },
      close() { all.forEach((w) => w.terminate()); }, // busy ones too, so none pile up in a batch
    };
  }

  const toDataUrl = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

  // ---------- invisible text layer, so real-text PDFs stay searchable ----------
  const measure = document.createElement('canvas').getContext('2d');
  async function textLayer(page, view) {
    const { items } = await page.getTextContent();
    let out = '';
    for (const it of items) {
      if (!it.str) { if (it.hasEOL) out += '<br>'; continue; }
      const t = pdfjs.Util.transform(view.transform, it.transform);
      const size = Math.hypot(t[2], t[3]);
      if (!size) continue;
      const angle = Math.atan2(t[1], t[0]);
      measure.font = `${size}px sans-serif`;
      const natural = measure.measureText(it.str).width;
      const sx = natural ? it.width / natural : 1;
      const x = t[4] + size * 0.8 * Math.sin(angle);
      const y = t[5] - size * 0.8 * Math.cos(angle);
      out += `<span style="left:${(x / view.width * 100).toFixed(2)}%;top:${(y / view.height * 100).toFixed(2)}%;` +
        `font-size:${(size / view.width * 100).toFixed(3)}cqw;transform:rotate(${angle.toFixed(4)}rad) scaleX(${sx.toFixed(3)})">` +
        `${esc(it.str)}</span>${it.hasEOL ? '<br>' : ''}`;
    }
    return out;
  }

  // page number a link or bookmark points to, or null
  async function destPage(doc, raw) {
    try {
      const dest = typeof raw === 'string' ? await doc.getDestination(raw) : raw;
      return typeof dest[0] === 'object' ? await doc.getPageIndex(dest[0]) + 1 : dest[0] + 1;
    } catch { return null; }
  }

  // the PDF's bookmarks as a nested list; entries outside the chosen pages are left out
  async function outlineList(doc, items, included) {
    let out = '';
    for (const item of items || []) {
      const n = item.dest ? await destPage(doc, item.dest) : null;
      const children = await outlineList(doc, item.items, included);
      const title = esc(item.title);
      let entry = null;
      if (included.has(n)) entry = `<a href="#p${n}"><span>${title}</span><small>${n}</small></a>`;
      else if (/^(https?|mailto):/i.test(item.url || '')) entry = `<a href="${esc(item.url)}"><span>${title}</span></a>`;
      else if (children) entry = `<b>${title}</b>`;
      if (entry) out += `<li>${entry}${children}</li>`;
    }
    return out && `<ul>${out}</ul>`;
  }

  async function linkLayer(doc, page, view, included) {
    let out = '';
    for (const a of await page.getAnnotations()) {
      if (a.subtype !== 'Link') continue;
      let href = /^(https?|mailto):/i.test(a.url || '') ? a.url : null;
      if (!href && a.dest) {
        const n = await destPage(doc, a.dest);
        if (included.has(n)) href = '#p' + n;
      }
      if (!href) continue;
      const [x1, y1] = view.convertToViewportPoint(a.rect[0], a.rect[1]);
      const [x2, y2] = view.convertToViewportPoint(a.rect[2], a.rect[3]);
      out += `<a href="${esc(href)}" style="left:${Math.min(x1, x2) / view.width * 100}%;top:${Math.min(y1, y2) / view.height * 100}%;` +
        `width:${Math.abs(x2 - x1) / view.width * 100}%;height:${Math.abs(y2 - y1) / view.height * 100}%"></a>`;
    }
    return out;
  }

  function pageList(spec, total) {
    if (!spec.trim()) return Array.from({ length: total }, (_, i) => i + 1);
    const set = new Set();
    for (const part of spec.split(',')) {
      const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if (!m) throw new Error('Pages must look like 1-5 or 1,3,7');
      for (let n = +m[1]; n <= Math.min(+(m[2] || m[1]), total); n++) if (n >= 1) set.add(n);
    }
    if (!set.size) throw new Error(`No pages in that range (the PDF has ${total})`);
    return [...set].sort((a, b) => a - b);
  }

  const CSS = `body{margin:0;padding:8px;background:#525659}
.p{position:relative;container-type:inline-size;margin:0 auto 8px;background:#fff;overflow:hidden}
.p img{display:block;width:100%;height:100%}
.p span{position:absolute;color:transparent;white-space:pre;font-family:sans-serif;line-height:1;transform-origin:0 0}
.p br{user-select:none}.p a{position:absolute}
::selection{background:rgba(0,100,255,.3)}
nav{position:fixed;top:0;bottom:0;left:0;width:290px;box-sizing:border-box;overflow:auto;padding:52px 8px 16px;background:#2b2b2b;color:#fff;font:14px/1.35 system-ui,sans-serif}
nav ul{list-style:none;margin:0;padding:0}nav ul ul{padding-left:14px}
nav a,nav b{display:flex;justify-content:space-between;gap:12px;padding:7px 10px;border-radius:6px;color:inherit;text-decoration:none}
nav a:hover{background:#555}nav small{opacity:.7;font-size:inherit}
.tb{position:fixed;top:8px;left:8px;z-index:2;padding:5px 12px;border-radius:6px;background:#444;color:#fff;font:18px system-ui;cursor:pointer;user-select:none}
#toc{position:absolute;opacity:0}#toc:focus-visible+.tb{outline:2px solid #4ec9b0}
nav~main{margin-left:290px}#toc:checked~nav{display:none}#toc:checked~main{margin-left:0}
@media screen and (max-width:900px){nav{display:none;z-index:1}nav~main{margin-left:0}#toc:checked~nav{display:block}}
@media print{nav,.tb,#toc{display:none!important}main{margin:0!important}body{padding:0;background:#fff}.p{margin:0;width:100%!important;break-after:page}}`;

  // one PDF -> one download; returns { ok, message }. label is shown before progress in a batch
  async function convert(file, label) {
    const imageWidth = +$('width').value, quality = +$('quality').value;
    const zipped = $('format').value === 'zip';
    const bar = $('bar'), status = $('status');
    bar.value = 0;
    status.textContent = label + 'Opening ' + file.name + '…';
    let task, pool;
    try {
      task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
      const doc = await task.promise;
      const numbers = pageList($('range').value, doc.numPages);
      const included = new Set(numbers);
      const threads = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
      pool = createPool(threads);
      const sections = [], jobs = [], images = [];
      let done = 0, failure = null;

      for (let i = 0; i < numbers.length && !cancelled && !failure; i++) {
        const n = numbers[i];
        const worker = await pool.acquire(); // waits, so only a few bitmaps are in memory
        const page = await doc.getPage(n);
        const view = page.getViewport({ scale: 1 });
        const scale = Math.min(imageWidth / view.width, Math.sqrt(MAX_PIXELS / (view.width * view.height)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const shownWidth = 1200; // on-screen width in the saved HTML
        // 'print' intent keeps rendering while this tab is in the background
        await page.render({ canvasContext: ctx, viewport, intent: 'print' }).promise;
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        canvas.width = canvas.height = 0;
        const extras = await textLayer(page, view) + await linkLayer(doc, page, view, included);
        page.cleanup();

        jobs.push(pool.encode(worker, { imageData, quality, effort: EFFORT, subsample: 3 })
          .then(async (blob) => {
            let src;
            if (zipped) {
              src = `images/page-${String(n).padStart(3, '0')}.avif`;
              images.push([src, blob]);
            } else {
              src = await toDataUrl(blob);
            }
            sections[i] = `<div class="p" id="p${n}" style="width:min(100%,${shownWidth}px);aspect-ratio:${view.width}/${view.height}">` +
              `<img loading="lazy" decoding="async" alt="Page ${n}" src="${src}">${extras}</div>\n`;
            bar.value = ++done / numbers.length;
            status.textContent = `${label}${done} of ${numbers.length} pages encoded`;
          })
          .catch((e) => { failure = failure || e; }));
      }
      await Promise.all(jobs);
      if (failure) throw failure;
      if (cancelled) return { ok: false, message: 'Cancelled.' };

      const name = file.name.replace(/\.pdf$/i, '');
      const toc = await outlineList(doc, await doc.getOutline(), included);
      const menu = toc && `<input type="checkbox" id="toc" aria-label="Show or hide contents"><label class="tb" for="toc">☰</label><nav>${toc}</nav>\n`;
      const html = new Blob([
        `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
        `<title>${esc(name)}</title><style>${CSS}</style></head><body>\n`,
        menu, '<main>\n', ...sections, '</main></body></html>\n',
      ], { type: 'text/html' });
      let output = html, filename = name + '.html';
      if (zipped) {
        status.textContent = label + 'Zipping…';
        const zip = new JSZip();
        zip.file('index.html', html);
        // AVIF is already compressed, so store it as is
        for (const [path, blob] of images) zip.file(path, blob, { compression: 'STORE' });
        output = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
        filename = name + '.zip';
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(output);
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      const saved = (1 - output.size / file.size) * 100;
      const change = `${Math.abs(saved).toFixed(1)}% ${saved >= 0 ? 'less' : 'more'}`;
      return { ok: true, message: `Saved ${filename}: ${mb(output.size)} (PDF was ${mb(file.size)} ~${change}), ${numbers.length} pages.` };
    } catch (e) {
      console.error(e);
      return { ok: false, message: e.name === 'PasswordException' ? 'This PDF is password protected.' : 'Failed: ' + e.message };
    } finally {
      if (pool) pool.close();
      if (task) await task.destroy();
    }
  }

  // PDFs are converted one after another, so memory use stays that of a single file
  async function convertAll(files) {
    if (busy || !files.length) return;
    busy = true; cancelled = false;
    $('bar').hidden = false; $('cancel').hidden = false;
    const many = files.length > 1, results = [];
    let saved = 0;
    try {
      for (let i = 0; i < files.length && !cancelled; i++) {
        const { ok, message } = await convert(files[i], many ? `File ${i + 1} of ${files.length}: ` : '');
        if (ok) saved++;
        results.push(many && !ok ? `${files[i].name}: ${message}` : message);
      }
    } finally {
      busy = false; $('cancel').hidden = true;
      const head = many ? `${cancelled ? 'Cancelled' : 'Done'}. Saved ${saved} of ${files.length} files.\n` : '';
      $('status').textContent = head + results.join('\n');
    }
  }

  const drop = $('drop');
  window.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  window.addEventListener('dragleave', () => drop.classList.remove('over'));
  window.addEventListener('drop', (e) => {
    e.preventDefault(); drop.classList.remove('over');
    convertAll([...e.dataTransfer.files]);
  });
  $('file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; convertAll(files); });
  $('cancel').addEventListener('click', () => { cancelled = true; });
  $('status').textContent = 'Ready.';
})();
