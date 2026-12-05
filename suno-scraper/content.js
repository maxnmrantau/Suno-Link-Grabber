const RE = /^https:\/\/(?:www\.)?suno\.com\/(?:s|song)\/[\w-]+(?:[?#][^\s]*)?$/i;
const TAG = '[SunoScraper]';
let running = false, stopFlag = false;

const log = (...a) => console.log(TAG, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getLinks() { return (await chrome.storage.local.get('links')).links || []; }
async function setStatus(s) { log(s); await chrome.storage.local.set({ status: s }); }
async function setProgress(done, fail) {
  await chrome.storage.local.set({ progress: { done, fail, total: document.querySelectorAll(ROW).length } });
}
async function addLink(url) {
  const links = await getLinks();
  if (!links.includes(url)) { links.push(url); await chrome.storage.local.set({ links }); }
}

function fire(el, types, opts) {
  for (const t of types) {
    const C = t.startsWith('pointer') ? PointerEvent : MouseEvent;
    el.dispatchEvent(new C(t, opts));
  }
}

function hover(el) {
  const r = el.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  fire(el, ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove'], o);
}

function realClick(el) {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const base = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  hover(el);
  fire(el, ['pointerdown', 'mousedown'], base);
  if (el.focus) try { el.focus({ preventScroll: true }); } catch (e) {}
  fire(el, ['pointerup', 'mouseup', 'click'], { ...base, buttons: 0 });
}

const ROW = '[data-testid="clip-row"],.clip-row';
const ACTION = 'button,[role="button"],[role="menuitem"],a';
const LAYER = '[role="dialog"],[aria-modal="true"],[role="menu"],[data-radix-popper-content-wrapper],dialog[open]';
const vis = el => el.isConnected && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
const norm = text => (text || '').replace(/\s+/g, ' ').trim().toLowerCase();

function* controls(scope, label, outsideRows = false, exclude = null) {
  const wanted = norm(label);
  const matches = el => [el.textContent, el.getAttribute('aria-label'), el.title].some(t => norm(t) === wanted);
  for (const el of scope.querySelectorAll(ACTION + ',span,div,p,label')) {
    if (!vis(el) || (outsideRows && el.closest(ROW)) || !matches(el)) continue;
    if (!el.matches(ACTION) && [...el.children].some(matches)) continue;
    const button = el.closest(ACTION) || el;
    if (exclude?.has(button) || button.matches(':disabled,[aria-disabled="true"]')) continue;
    yield button;
  }
}

function control(...args) { return controls(...args).next().value; }

function activeLayers() {
  return [...document.querySelectorAll(LAYER)].filter(vis).reverse();
}

function overlayControl(label, exclude) {
  for (const scope of [...activeLayers(), document.body]) {
    const button = control(scope, label, true, exclude);
    if (button) return button;
  }
}

async function waitStep(find, failure, timeout = 10000) {
  const end = Date.now() + timeout;
  do {
    if (stopFlag) throw Error('Dihentikan pengguna');
    const value = find();
    if (value) return value;
    await sleep(100);
  } while (Date.now() < end);
  throw Error(failure);
}

const PREMIUM_PREVIEW = Symbol('premium preview');

function hasUpgradeButton(row) {
  if (!row) return false;
  return [...row.querySelectorAll('button,a,[role="button"],[role="link"],[aria-label],[tabindex]')].some(el =>
    vis(el) && [el.textContent, el.getAttribute('aria-label'), el.title].some(label =>
      /^upgrade (?:for|to (?:get|unlock)) (?:the )?full song$/i.test(norm(label))));
}

function getRows() {
  return [...document.querySelectorAll(ROW)].map(row => {
    const href = row.querySelector('a[href*="/song/"]')?.href;
    const id = row.dataset.clipId || (href && new URL(href).pathname.match(/^\/song\/([^/]+)/)?.[1]);
    return { row, id: id || (hasUpgradeButton(row) && row) };
  }).filter(item => item.id);
}

// Keep the specific controls opened for this song. Suno also has permanent Share buttons.
function closeButton(scope) {
  const candidates = scope.querySelectorAll('button,[role="button"],[data-dismiss]');
  return [...candidates].find(el => {
    if (!vis(el)) return false;
    const tokens = [el.textContent, el.title, el.getAttribute('aria-label'), el.dataset.testid];
    return tokens.some(t => /^(close(?: (?:dialog|modal|window))?|dismiss|tutup|×|✕|✖|x)$/i.test((t || '').trim())) ||
      !!el.querySelector('svg.lucide-x,svg[data-icon="xmark"],svg[data-icon="x"],[class*="CloseIcon"],[data-testid="CloseIcon"]');
  });
}

function dialogFor(anchor) {
  const semantic = anchor.closest(LAYER);
  if (semantic) return semantic;
  // Custom cards sometimes have no dialog role. Stay inside the card subtree.
  for (let el = anchor.parentElement; el && el !== document.body && !el.querySelector(ROW); el = el.parentElement) {
    if (closeButton(el) || getComputedStyle(el).position === 'fixed') return el;
  }
  return anchor;
}

async function dismissSongDialogs(anchors) {
  for (const anchor of anchors) {
    if (!vis(anchor)) continue;
    // The anchor can disappear before the card's closing animation finishes.
    const card = dialogFor(anchor);
    const open = () => vis(anchor) && vis(card) && !card.closest('[aria-hidden="true"],[data-state="closed"]');
    for (let attempt = 0; attempt < 2 && open() && !stopFlag; attempt++) {
      const close = closeButton(card);
      if (close && attempt === 0) realClick(close);
      else anchor.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', code:'Escape', keyCode:27, bubbles:true }));
      for (let tick = 0; tick < 12 && open() && !stopFlag; tick++) await sleep(100);
    }
    if (open() && !stopFlag) {
      await setStatus('Link tersimpan. Klik × pada dialog Suno yang masih terbuka. Proses akan lanjut otomatis.');
      while (open() && !stopFlag) await sleep(250);
    }
    if (stopFlag) return;
  }
}

const delayOptions = [
  {key: 'buttonSeconds', label: 'Klik menu, Share, Copy link', initial: 1.5},
  {key: 'publishSeconds', label: 'Konfirmasi Publish', initial: 3},
  {key: 'songSeconds', label: 'Antarlagu', initial: 2},
];
let timing;
let pendingSave = Promise.resolve();
async function readTiming() {
  const stored = await chrome.storage.local.get(delayOptions.map(option => option.key));
  return Object.fromEntries(delayOptions.map(({key, initial}) => {
    const value = stored[key];
    return [key, Number.isInteger(value * 2) && typeof value === 'number' && value >= 0.5 && value <= 30 ? value : initial];
  }));
}
const PUBLISH_TIMEOUT = 45000;

async function readyForClick(find, message, delay = timing.buttonSeconds * 1000, timeout = 10000) {
  await setStatus(message);
  let previous, since;
  return waitStep(() => {
    const el = find();
    if (el === PREMIUM_PREVIEW) return el;
    if (!el || !vis(el) || el.closest(':disabled,[aria-disabled="true"],[aria-busy="true"],[inert]')) {
      previous = null;
      return;
    }
    if (previous !== el) {
      previous = el;
      since = performance.now();
    }
    if (performance.now() - since >= delay) return el;
  }, message + ' — tombol belum siap.', timeout + delay);
}

function hasPublished(scope) {
  if (!scope) return false;
  return [scope, ...scope.querySelectorAll('*')].some(el => vis(el) &&
    [el.getAttribute('aria-label'), el.title, ...[...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent)]
      .some(t => norm(t) === 'published'));
}

async function grab(item) {
  if (stopFlag) throw Error('Dihentikan pengguna');
  if (hasUpgradeButton(item.row)) return PREMIUM_PREVIEW;
  hover(item.row);
  const name = item.row.querySelector('a[href*="/song/"]')?.textContent.trim() || item.id;
  const currentRow = () => getRows().find(entry => entry.id === item.id)?.row;
  const rowShare = () => {
    const row = currentRow();
    return hasPublished(row) && (control(row, 'Share') || control(row, 'Share clip'));
  };
  let findShare = rowShare;
  if (!rowShare()) {
    const beforeMenu = new Set(controls(document.body, 'Share', true));
    const more = await readyForClick(() => {
      const row = currentRow();
      if (hasUpgradeButton(row)) return PREMIUM_PREVIEW;
      return row?.querySelector('button[aria-label*="more" i],button[title*="more" i],button[aria-haspopup="menu"],[data-testid*="more" i]');
    }, 'Membuka menu — ' + name);
    if (more === PREMIUM_PREVIEW) return more;
    realClick(more);
    if (hasPublished(currentRow())) {
      findShare = () => overlayControl('Share', beforeMenu);
    } else {
      const publish = await readyForClick(() => overlayControl('Publish'), 'Membuka pengaturan Publish — ' + name);
      realClick(publish);
      const menuItem = new Set([publish]);
      const confirm = await readyForClick(() => overlayControl('Publish', menuItem), 'Menunggu ' + timing.publishSeconds.toLocaleString('id-ID') + ' detik sebelum konfirmasi Publish — ' + name, timing.publishSeconds * 1000);
      const oldShare = new Set(controls(document.body, 'Share', true));
      realClick(confirm);
      findShare = () => {
        const share = overlayControl('Share', oldShare);
        if (share && hasPublished(dialogFor(share))) return share;
        if (!vis(confirm)) return rowShare();
      };
      await setStatus('Publish dikirim sekali. Menunggu tanda Published — ' + name);
      await waitStep(findShare, 'Suno belum menunjukkan Published dengan tombol Share untuk ' + name + '. Periksa status lagu sebelum mencoba lagi.', PUBLISH_TIMEOUT);
    }
  }
  const share = await readyForClick(findShare, 'Published terdeteksi. Membuka Share — ' + name);
  realClick(share);
  const copy = await readyForClick(() => overlayControl('Copy link'), 'Menyalin tautan — ' + name);
  let url;
  const receive = event => {
    if (typeof event.detail === 'string' && RE.test(event.detail)) url = event.detail;
  };
  window.addEventListener('__suno_copy', receive);
  window.dispatchEvent(new CustomEvent('__suno_watch', { detail: 'on' }));
  try {
    const tile = copy.matches(ACTION) ? copy : copy.parentElement;
    const icon = tile && norm(tile.textContent) === 'copy link' && tile.querySelector('button,[role=button],span.rounded-full');
    realClick(icon || copy);
    await waitStep(() => url, 'Copy link diklik, tetapi URL baru belum diterima');
    await addLink(url);
  } finally {
    window.dispatchEvent(new CustomEvent('__suno_watch', { detail: 'off' }));
    window.removeEventListener('__suno_copy', receive);
  }
  return share.closest(ROW) ? [copy] : [copy, share];
}
function scroller() {
  let el = document.querySelector(ROW)?.parentElement;
  while (el && el !== document.body) {
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight) return el;
    el = el.parentElement;
  }
  return document.querySelector('.clip-browser-list-scroller') || document.scrollingElement;
}

const allRows = () => [...document.querySelectorAll(ROW)];
const placeholders = () => allRows().filter((r) => !r.querySelector('a[href*="/song/"]') && !r.dataset.clipId && !hasUpgradeButton(r));

// Scroll agar placeholder / baris berikutnya ter-load
async function loadMore() {
  const ph = placeholders();
  if (ph.length) {
    ph[0].scrollIntoView({ block: 'center' });
  } else {
    const rows = allRows();
    if (rows.length) rows[rows.length - 1].scrollIntoView({ block: 'end' });
    const trig = document.querySelector('.intersection-trigger');
    if (trig) trig.scrollIntoView({ block: 'end' });
  }
  const s = scroller();
  s.scrollBy(0, Math.max(300, s.clientHeight * 0.5));
  await sleep(1500);
}

async function run(testOnly = false) {
  if (running || !confirm(testOnly ? 'Proses lagu pertama? Jika masih privat, lagu ini akan diterbitkan.' : 'Terbitkan lagu yang masih privat di daftar ini dan ambil semua link?')) return;
  running = true; stopFlag = false;
  const done = new Set();
  let tested = false;
  try {
    await pendingSave;
    timing = await readTiming();
    if (!getRows().length) throw Error('Tidak menemukan lagu. Buka My Songs dalam tampilan List.');
    if (activeLayers().length) throw Error('Tutup dialog atau menu Suno sebelum memulai.');
    let stall = 0, fail = 0, skipped = 0;
    let prevRows = -1, prevPh = -1, prevTop = -1, finished = false;
    await setProgress(0, 0);
    await setStatus(`Ditemukan ${getRows().length} lagu di layar`);
    await sleep(600);

    while (!stopFlag) {
      const items = getRows().filter((r) => !done.has(r.id));

      if (items.length) {
        stall = 0;
        for (const it of items) {
          if (stopFlag) break;
          done.add(it.id);
          it.row.scrollIntoView({ block: 'center' });
          await sleep(400);
          const fresh = getRows().find((r) => r.id === it.id);
          if (!fresh) { done.delete(it.id); continue; }
          const dialogs = await grab(fresh);
          if (dialogs === PREMIUM_PREVIEW) {
            skipped++;
            await setProgress(done.size, fail);
            await setStatus(`Dilewati: Upgrade for full song. Total ${skipped} lagu premium dilewati.`);
            continue;
          }
          await setProgress(done.size, fail);
          await dismissSongDialogs(dialogs);
          if (stopFlag) break;
          await setStatus(`Berjalan... ${done.size} lagu diproses, ${(await getLinks()).length} link, gagal ${fail}`);
          if (testOnly) { tested = true; break; }
          const resumeAt = performance.now() + timing.songSeconds * 1000;
          while (!stopFlag && performance.now() < resumeAt) await sleep(100);
        }
        if (tested) break;
        prevRows = -1; prevPh = -1; // paksa cek ulang setelah batch selesai
        continue;
      }

      // Tidak ada lagu baru: cek apakah daftar masih bertambah / masih memuat
      const rowsNow = allRows().length, phNow = placeholders().length;
      const top = scroller().scrollTop;
      const changed = rowsNow !== prevRows || phNow !== prevPh || top !== prevTop;
      prevTop = top;
      prevRows = rowsNow; prevPh = phNow;
      stall = changed ? 0 : stall + 1;

      const s = scroller();
      const atBottom = s.scrollTop + s.clientHeight >= s.scrollHeight - 8;
      // Selesai jika daftar tidak berubah beberapa kali berturut-turut
      if (!atBottom && stall >= 5) throw Error('Daftar tidak bergeser. Gulir ke lagu berikutnya lalu jalankan lagi.');
      if (atBottom && stall >= (phNow ? 4 : 2)) { finished = true; break; }

      await setProgress(done.size, fail);
      await setStatus(`Memeriksa lagu berikutnya... ${done.size} diproses, ${(await getLinks()).length} link, gagal ${fail}`);
      await loadMore();
    }

    const total = (await getLinks()).length;
    await setProgress(done.size, fail);
    if (tested) await setStatus(`Tes selesai. ${total} link tersimpan, ${skipped} premium dilewati.`);
    else if (finished) await setStatus(`\u2705 Selesai! ${done.size} lagu diproses, ${total} link tersimpan, ${skipped} premium dilewati, gagal ${fail}. Tekan Download TXT.`);
    else await setStatus(`Dihentikan. ${done.size} lagu diproses, ${total} link tersimpan, ${skipped} premium dilewati, gagal ${fail}.`);
  } catch (err) {
    await setProgress(done.size, stopFlag ? 0 : 1);
    await setStatus('Berhenti. ' + err.message);
  } finally {
    running = false;
    window.dispatchEvent(new Event('__suno_render'));
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.cmd === 'start') run(false);
  if (msg.cmd === 'test') run(true);
  if (msg.cmd === 'stop') stopFlag = true;
  if (msg.cmd === 'toggle' && window.__sunoPanel) window.__sunoPanel.toggle();
});
log('content script aktif');


// ====================== PANEL MELAYANG ======================
(function buildPanel() {
  if (document.getElementById('suno-grabber-host')) return;
  const host = document.createElement('div');
  host.id = 'suno-grabber-host';
  host.style.cssText = 'all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    :host{all:initial}
    .wrap{font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#ece9ff}
    .panel{width:330px;background:linear-gradient(180deg,#191433 0%,#0e0c1b 100%);border:1px solid #2f2a5c;border-radius:18px;
      box-shadow:0 24px 70px rgba(0,0,0,.6),0 0 0 1px rgba(139,92,246,.12),0 0 40px rgba(139,92,246,.12);overflow:hidden}
    .head{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 14px;cursor:grab;user-select:none;
      background:linear-gradient(135deg,rgba(124,58,237,.35),rgba(236,72,153,.22));border-bottom:1px solid #2f2a5c}
    .head:active{cursor:grabbing}
    .logo{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#6d28d9,#ec4899);display:grid;place-items:center;flex:none;box-shadow:0 4px 14px rgba(236,72,153,.35)}
    .ttl{flex:1;min-width:0}
    .ttl b{display:block;font-size:14px;letter-spacing:.2px}
    .ttl span{display:block;font-size:11px;color:#a49fd4}
    .ib{all:unset;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;cursor:pointer;color:#cfc9ff;font-size:15px;line-height:1}
    .ib:hover{background:rgba(255,255,255,.1)}
    .body{padding:14px;display:flex;flex-direction:column;gap:12px}
    .stats{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:8px}
    .stat{background:#17132c;border:1px solid #2a2650;border-radius:12px;padding:9px 10px}
    .stat em{display:block;font-style:normal;font-weight:800;font-size:20px;color:#fff}
    .stat.big em{font-size:26px;background:linear-gradient(135deg,#a78bfa,#f472b6);-webkit-background-clip:text;background-clip:text;color:transparent}
    .stat span{font-size:11px;color:#8f8ab8}
    .stat.err em{color:#fb7185}
    .bar{height:7px;background:#1d1838;border-radius:99px;overflow:hidden;border:1px solid #2a2650}
    .bar i{display:block;height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#8b5cf6,#ec4899);transition:width .4s ease}
    .bar.run i{background-size:200% 100%;animation:mv 1.4s linear infinite;background-image:linear-gradient(90deg,#8b5cf6,#ec4899,#8b5cf6)}
    @keyframes mv{to{background-position:-200% 0}}
    .status{font-size:12px;color:#b9b4e6;min-height:34px;background:#120f24;border:1px dashed #2f2a5c;border-radius:10px;padding:8px 10px;word-break:break-word}
    .row{display:flex;gap:8px}
    button.b{all:unset;box-sizing:border-box;flex:1;text-align:center;padding:9px 8px;border-radius:11px;font-weight:700;font-size:12.5px;cursor:pointer;
      border:1px solid transparent;transition:transform .08s,filter .15s,opacity .15s}
    button.b:hover{filter:brightness(1.12)}button.b:active{transform:scale(.97)}
    button.b[disabled]{opacity:.4;pointer-events:none}
    .primary{background:linear-gradient(135deg,#7c3aed,#ec4899);color:#fff;box-shadow:0 6px 18px rgba(236,72,153,.28)}
    .ghost{background:#1b1736;border-color:#2f2a5c;color:#d9d5ff}
    .danger{background:rgba(251,113,133,.14);border-color:rgba(251,113,133,.45);color:#fda4af}
    .ok{background:rgba(52,211,153,.14);border-color:rgba(52,211,153,.45);color:#6ee7b7}
    .list{max-height:140px;overflow:auto;background:#0b0918;border:1px solid #2a2650;border-radius:12px;padding:6px 4px;
      font:11.5px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#c4bfff}
    .list div{padding:0 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .list div:hover{background:rgba(139,92,246,.15)}
    .list .n{color:#6f69a3;margin-right:6px}
    .list .empty{color:#6f69a3;text-align:center;padding:12px}
    .list::-webkit-scrollbar{width:8px}.list::-webkit-scrollbar-thumb{background:#2f2a5c;border-radius:9px}
    details{background:#17132c;border-radius:10px;padding:8px 10px} summary{cursor:pointer;font-weight:650} details label{display:grid;grid-template-columns:1fr auto;margin-top:7px} details input{width:100%;grid-column:1/-1;accent-color:#bb86ff} details output{font-variant-numeric:tabular-nums}
    .note{font-size:10.5px;color:#7d78ad;text-align:center}
    .pill{display:none;align-items:center;gap:8px;cursor:pointer;padding:8px 14px 8px 8px;border-radius:99px;background:linear-gradient(135deg,#191433,#0e0c1b);
      border:1px solid #2f2a5c;box-shadow:0 12px 36px rgba(0,0,0,.55),0 0 24px rgba(139,92,246,.2);user-select:none}
    .pill b{font-size:13px}.pill .dot{width:8px;height:8px;border-radius:50%;background:#6f69a3}
    .pill.run .dot{background:#34d399;box-shadow:0 0 10px #34d399}
    .min .panel{display:none}.min .pill{display:flex}
  </style>
  <div class="wrap" id="wrap">
    <div class="panel">
      <div class="head" id="drag">
        <div class="logo"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07l1.1-1.1"/></svg></div>
        <div class="ttl"><b>Link Grabber</b><span>v3.4 · Publish → Share → Copy link</span></div>
        <button class="ib" id="min" title="Kecilkan">&#8211;</button>
        <button class="ib" id="hide" title="Sembunyikan (klik ikon ekstensi untuk menampilkan)">&#10005;</button>
      </div>
      <div class="body">
        <div class="stats">
          <div class="stat big"><em id="nLinks">0</em><span>Link tersimpan</span></div>
          <div class="stat"><em id="nDone">0</em><span>Diproses</span></div>
          <div class="stat err"><em id="nFail">0</em><span>Gagal</span></div>
        </div>
        <div class="bar" id="barWrap"><i id="bar"></i></div>
        <div class="status" id="status">Siap. Buka daftar lagu lalu tekan Mulai.</div>
        <div class="row">
          <button class="b primary" id="start">&#9654; Mulai</button>
          <button class="b ghost" id="test">Tes 1 lagu</button>
          <button class="b danger" id="stop">&#9632; Stop</button>
        </div>
        <div class="list" id="list"></div>
        <div class="row">
          <button class="b ok" id="dl">&#11015; Download TXT</button>
          <button class="b ghost" id="copy">Salin</button>
          <button class="b ghost" id="clear">Hapus</button>
        </div>
        <details><summary>Pengaturan jeda</summary>
          ${delayOptions.map(({key,label,initial}) => `<label for="${key}">${label}<output id="${key}Value" for="${key}">${initial} dtk</output><input type="range" id="${key}" min="0.5" max="30" step="0.5" value="${initial}" disabled></label>`).join('')}
          <small id="timingHint" aria-live="polite">Berlaku pada proses berikutnya.</small>
        </details>
        <div class="note">Tes menerbitkan 1 lagu bila perlu. Mulai menerbitkan lagu dalam daftar ini dan mengambil link.</div>
      </div>
    </div>
    <div class="pill" id="pill"><div class="logo" style="width:26px;height:26px"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07l1.1-1.1"/></svg></div><b id="pillTxt">0 link</b><span class="dot"></span></div>
  </div>`;
  document.documentElement.appendChild(host);
  const $ = (id) => root.getElementById(id);

  function showSeconds(key) {
    $(key + 'Value').textContent = Number($(key).value).toLocaleString('id-ID') + ' dtk';
  }
  async function initTiming() {
    const values = await readTiming();
    for (const {key} of delayOptions) {
      const input = $(key);
      input.value = values[key];
      showSeconds(key);
      input.disabled = false;
      input.oninput = () => showSeconds(key);
      input.onchange = () => {
        const value = Number(input.value);
        pendingSave = pendingSave.then(() => chrome.storage.local.set({[key]:value})).then(() => {
          $('timingHint').textContent = 'Tersimpan. Berlaku pada proses berikutnya.';
        }).catch(() => { $('timingHint').textContent = 'Gagal menyimpan jeda. Coba lagi.'; });
      };
    }
  }
  initTiming().catch(() => { $('timingHint').textContent = 'Pengaturan gagal dimuat. Muat ulang tab Suno.'; });

  async function render() {
    const { links = [], status, progress, ui } = await chrome.storage.local.get(['links', 'status', 'progress', 'ui']);
    $('nLinks').textContent = links.length;
    const p = progress || { done: 0, fail: 0, total: 0 };
    $('nDone').textContent = p.done;
    $('nFail').textContent = p.fail;
    $('status').textContent = status || 'Siap. Buka daftar lagu lalu tekan Mulai.';
    $('bar').style.width = (p.total ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0) + '%';
    $('barWrap').classList.toggle('run', running);
    $('clear').disabled = running; $('copy').disabled = running;
    $('start').disabled = running; $('test').disabled = running; $('stop').disabled = !running;
    const list = $('list');
    list.innerHTML = '';
    if (!links.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Belum ada link'; list.appendChild(e); }
    links.forEach((l, i) => {
      const d = document.createElement('div');
      d.innerHTML = '<span class="n"></span><span class="u"></span>';
      d.querySelector('.n').textContent = String(i + 1).padStart(2, '0');
      d.querySelector('.u').textContent = l;
      list.appendChild(d);
    });
    list.scrollTop = list.scrollHeight;
    $('pillTxt').textContent = links.length + ' link' + (running ? ' • berjalan' : '');
    $('pill').classList.toggle('run', running);
    $('wrap').classList.toggle('min', !!(ui && ui.min));
  }

  async function setUi(patch) {
    const { ui = {} } = await chrome.storage.local.get('ui');
    await chrome.storage.local.set({ ui: { ...ui, ...patch } });
  }

  $('start').onclick = () => { run(false); };
  $('test').onclick = () => { run(true); };
  $('stop').onclick = () => { stopFlag = true; chrome.storage.local.set({ status: 'Menghentikan...' }); };
  $('clear').onclick = async () => {
    await chrome.storage.local.set({ links: [], progress: { done: 0, fail: 0, total: 0 }, status: 'Daftar dihapus.' });
  };
  $('dl').onclick = async () => {
    const links = await getLinks();
    if (!links.length) { await setStatus('Belum ada link untuk di-download.'); return; }
    const blob = new Blob([links.join('\n') + '\n'], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'suno-share-links.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('copy').onclick = async () => {
    const links = await getLinks();
    try { await navigator.clipboard.writeText(links.join('\n')); await setStatus(`${links.length} link disalin ke clipboard.`); }
    catch (e) { await setStatus('Gagal menyalin ke clipboard.'); }
  };
  $('min').onclick = () => setUi({ min: true });
  $('pill').onclick = (e) => { if (!pillDragged) setUi({ min: false }); };
  $('hide').onclick = () => { host.style.display = 'none'; };

  // geser panel (header atau pill)
  let pillDragged = false;
  function makeDraggable(handle, ignoreButtons) {
    let sx, sy, ox, oy, moving = false;
    handle.addEventListener('pointerdown', (e) => {
      if (ignoreButtons && e.target.closest('button')) return;
      const r = host.getBoundingClientRect();
      sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; moving = true; pillDragged = false;
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!moving) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 4) pillDragged = true;
      host.style.right = 'auto'; host.style.bottom = 'auto';
      host.style.left = Math.max(0, Math.min(window.innerWidth - 60, ox + dx)) + 'px';
      host.style.top = Math.max(0, Math.min(window.innerHeight - 40, oy + dy)) + 'px';
    });
    handle.addEventListener('pointerup', () => { moving = false; setTimeout(() => { pillDragged = false; }, 50); });
  }
  makeDraggable($('drag'), true);
  makeDraggable($('pill'), false);

  window.addEventListener('__suno_render', render);
  chrome.storage.onChanged.addListener(render);
  render();

  window.__sunoPanel = {
    toggle() { host.style.display = host.style.display === 'none' ? '' : 'none'; }
  };
})();
