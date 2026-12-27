/* inti.js - klien API, lapisan data (cache tampil dulu, segarkan di latar), sesi, router, dan alat antarmuka. */
var CFG = window.APP_CONFIG || {}, DEMO = !CFG.GAS_URL || /GANTI|XXXX/.test(CFG.GAS_URL), esc = M.esc;
const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const debounce = (fn, ms) => { let t; return function () { const a = arguments; clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); }; };
const jeda = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ik = (n, c) => `<svg class="ik${c ? ' ' + c : ''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
class ApiError extends Error { constructor(code, message, fields) { super(message || 'Terjadi kesalahan.'); this.code = code || 'SERVER'; this.fields = fields || null; } }

// ======================================================= API
const API = {
  token: '', panggilan: 0,
  panggil(action, payload, o) {
    o = o || {}; const req = { action, token: this.token, payload: Object.assign({}, payload || {}) }, baca = action === 'batch' || Data.BACA[action];
    if (o.sesudah && o.sesudah.length) req.payload._sesudah = o.sesudah;
    if (!o.diam) Muat.mulai(); this.panggilan++;
    return this._kirim(req, o, 0, baca).finally(() => { if (!o.diam) Muat.selesai(); }).then((res) => {
      if (res.tokenBaru) Sesi.simpanToken(res.tokenBaru);
      if (res.nq > 0) kuras();
      if (!res.ok) { const e = res.error || {}; if (e.code === 'AUTH_REQUIRED') Sesi.berakhir(e.message); if (e.code === 'MUST_CHANGE') location.hash = '#/ganti-sandi'; throw new ApiError(e.code, e.message, e.fields); }
      return o.lengkap ? res : res.data;
    });
  },
  async _kirim(req, o, coba, baca) {
    if (DEMO) return Demo.panggil(req);
    const c = new AbortController(), t = setTimeout(() => c.abort(), o.batas || 60000); let res;
    try {
      const r = await fetch(CFG.GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req), redirect: 'follow', signal: c.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status); const s = await r.text();
      try { res = JSON.parse(s); } catch (e) { throw new ApiError('JARINGAN', 'Server membalas tidak semestinya. Periksa URL /exec dan akses "Siapa saja" pada deployment.'); }
    } catch (e) {
      clearTimeout(t); if (e instanceof ApiError) throw e;
      if (baca && coba < 2 && navigator.onLine !== false) { await jeda(600 * (coba + 1)); return this._kirim(req, o, coba + 1, baca); }
      Luring.cek(true); throw new ApiError('JARINGAN', e.name === 'AbortError' ? 'Server terlalu lama merespons. Coba lagi.' : 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
    }
    clearTimeout(t); Luring.cek(false);
    if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 3) { await jeda(800 * (coba + 1)); return this._kirim(req, o, coba + 1, baca); }
    return res;
  },
  hangatkan() { if (DEMO) return; try { if (Date.now() - (+sessionStorage.getItem('hangat') || 0) < 240000) return; sessionStorage.setItem('hangat', Date.now()); fetch(CFG.GAS_URL + '?w=1', { mode: 'no-cors' }).catch(() => {}); } catch (e) { } }
};
const kuras = debounce(() => API.panggil('notif.kuras', {}, { diam: true }).catch(() => {}), 700);
const Muat = { n: 0, mulai() { this.n++; const b = $('.bilah'); if (b) b.classList.add('jalan'); }, selesai() { this.n = Math.max(0, this.n - 1); const b = $('.bilah'); if (!this.n && b) b.classList.remove('jalan'); } };
const Luring = { cek(putus) { const p = $('#pitaluring'); if (p) p.hidden = !(putus || navigator.onLine === false); } };
addEventListener('online', () => { Luring.cek(false); Data.semuaBasi(); Router.segarkanDiam(); }); addEventListener('offline', () => Luring.cek(true));

// ======================================================= lapisan data
const hashData = (d) => { const s = JSON.stringify(d) || ''; let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h; };
const Data = {
  BACA: {}, c: {}, inflight: {}, epoch: 0, dipakai: {}, antre: null, SEGAR: 30000, versi: '',
  k: (a, p) => a + '|' + JSON.stringify(p || {}),
  ambil(a, p, o) {
    o = o || {}; const k = this.k(a, p), e = this.c[k]; this.dipakai[k] = 1;
    if (e && !o.paksa && !e.tulis) { if (e.basi || Date.now() - e.t > (o.ttl || this.SEGAR)) this._net(a, p, k, true); return Promise.resolve(e.d); }
    return this._net(a, p, k, false, o.paksa);
  },
  intip(a, p) { const e = this.c[this.k(a, p)]; return e && !e.tulis ? e.d : null; },
  _net(a, p, k, latar, paksa) {
    if (this.inflight[k]) return this.inflight[k]; const ep = this.epoch;
    const pr = new Promise((ok, gagal) => { if (!this.antre) { this.antre = []; setTimeout(() => this._kirim(), 0); } this.antre.push({ a, p: paksa ? Object.assign({ _fresh: true }, p) : p || {}, ok, gagal, diam: latar }); }).then((d) => {
      delete this.inflight[k]; if (ep !== this.epoch && latar) return d;
      const lama = this.c[k], h = hashData(d); this.c[k] = { d, t: Date.now(), h }; this.simpan();
      if (latar && lama && lama.h !== h && this.dipakai[k]) Router.segarkanDiam(); return d;
    }, (e) => { delete this.inflight[k]; if (latar) return null; throw e; });
    return (this.inflight[k] = pr);
  },
  _kirim() {
    const q = this.antre; this.antre = null;
    while (q && q.length) {
      const paket = q.splice(0, 10);
      if (paket.length === 1) { const j = paket[0]; API.panggil(j.a, j.p, { diam: j.diam }).then(j.ok, j.gagal); continue; }
      API.panggil('batch', { calls: paket.map((j) => ({ action: j.a, payload: j.p })) }, { diam: paket.every((j) => j.diam) }).then((hasil) => paket.forEach((j, i) => {
        const r = hasil[i] || {}; if (r.tokenBaru) Sesi.simpanToken(r.tokenBaru); if (r.ok) return j.ok(r.data);
        const e = r.error || {}; if (e.code === 'AUTH_REQUIRED') Sesi.berakhir(e.message); if (e.code === 'MUST_CHANGE') location.hash = '#/ganti-sandi'; j.gagal(new ApiError(e.code, e.message, e.fields));
      }), (e) => paket.forEach((j) => j.gagal(e)));
    }
  },
  isi(a, p, d) { this.c[this.k(a, p)] = { d, t: Date.now(), h: hashData(d) }; if (a === 'sys.cek') this.versi = d.versiData; },
  /* Setelah menulis: data yang dikirim balik langsung mengisi cache, sisanya yang terdampak wajib diambil ulang. */
  setelahTulis(aksi, minta, hasil) {
    this.epoch++; const set = {}; (aksi || []).forEach((a) => { set[a] = 1; }); Object.keys(this.c).forEach((k) => { if (set[k.split('|')[0]]) this.c[k].tulis = true; });
    (hasil || []).forEach((r, i) => { if (r && r.ok && minta[i]) this.isi(minta[i][0], minta[i][1], r.data); }); this.simpan();
  },
  semuaBasi() { Object.values(this.c).forEach((e) => { e.basi = true; }); },
  hapus() { this.c = {}; this.inflight = {}; this.epoch++; this.versi = ''; try { Object.keys(sessionStorage).forEach((k) => { if (/^(swr|boot)_/.test(k)) sessionStorage.removeItem(k); }); } catch (e) { } },
  prefetch(daftar, segera) { const f = () => { if (!API.token) return; daftar.forEach(([a, p]) => { const k = this.k(a, p); if (!this.c[k] && !this.inflight[k]) this._net(a, p || {}, k, true); }); }; if (segera) f(); else (window.requestIdleCallback || ((g) => setTimeout(g, 600)))(f, { timeout: 2000 }); },
  simpan: debounce(() => { try { const o = {}; Object.keys(Data.c).filter((k) => !/^(template\.get|pengaturan\.logo)/.test(k)).sort((a, b) => Data.c[b].t - Data.c[a].t).slice(0, 14).forEach((k) => { o[k] = Data.c[k]; }); sessionStorage.setItem('swr_' + Sesi.uid(), JSON.stringify(o)); } catch (e) { try { sessionStorage.removeItem('swr_' + Sesi.uid()); } catch (x) { } } }, 1200),
  pulihkan() { try { const o = JSON.parse(sessionStorage.getItem('swr_' + Sesi.uid()) || '{}'); Object.keys(o).forEach((k) => { o[k].basi = true; this.c[k] = o[k]; }); } catch (e) { } }
};
'auth.boot sys.cek dash.data suratMasuk.list suratKeluar.list suratKeluar.get disposisi.list template.list template.get arsip.search notif.list users.list penomoran.list pengaturan.get pengaturan.logo log.list berkas.ambil'.split(' ').forEach((a) => { Data.BACA[a] = 1; });
const Q = (a, p, o) => Data.ambil(a, p, o);
const SURAT_M = ['suratMasuk.list', 'disposisi.list', 'dash.data', 'notif.list', 'arsip.search', 'sys.cek', 'log.list'], SURAT_K = ['suratKeluar.list', 'suratKeluar.get', 'dash.data', 'notif.list', 'arsip.search', 'sys.cek', 'log.list'], ORANG = ['users.list', 'auth.boot', 'sys.cek', 'log.list', 'dash.data'];
const DAMPAK = {
  'suratMasuk.create': SURAT_M, 'suratMasuk.update': SURAT_M, 'suratMasuk.selesai': SURAT_M, 'suratMasuk.upload': ['suratMasuk.list', 'arsip.search', 'sys.cek', 'log.list'],
  'disposisi.create': SURAT_M, 'disposisi.teruskan': SURAT_M, 'disposisi.update': SURAT_M,
  'suratKeluar.saveDraft': SURAT_K, 'suratKeluar.submit': SURAT_K, 'suratKeluar.tarik': SURAT_K, 'suratKeluar.hapus': SURAT_K, 'suratKeluar.reject': SURAT_K, 'suratKeluar.approve': SURAT_K.concat('penomoran.list'), 'suratKeluar.batalkan': SURAT_K, 'suratKeluar.render': ['suratKeluar.list', 'suratKeluar.get', 'arsip.search', 'sys.cek'],
  'template.scan': ['template.list', 'template.get', 'sys.cek', 'log.list'], 'template.unggah': ['template.list', 'template.get', 'sys.cek', 'log.list'], 'template.save': ['template.list', 'sys.cek', 'log.list'],
  'users.save': ORANG, 'users.aktif': ORANG, 'users.resetSandi': ['users.list', 'sys.cek', 'log.list'], 'penomoran.save': ['penomoran.list', 'auth.boot', 'sys.cek', 'log.list', 'arsip.search'], 'pengaturan.save': ['pengaturan.get', 'pengaturan.logo', 'auth.boot', 'sys.cek', 'log.list'], 'rahasia.simpan': ['pengaturan.get', 'log.list'], 'auth.aturPin': ['auth.boot', 'sys.cek'], 'arsip.export': ['log.list'], 'migrasi.jalankan': SURAT_M.concat(SURAT_K, ORANG, 'penomoran.list')
};
/* TULIS: 1 panggilan. Semua daftar terdampak yang sudah pernah dibuka ikut kembali dalam respons yang sama. */
function T(aksi, p, o) {
  o = o || {}; const kena = DAMPAK[aksi] || [], minta = kena.length ? [['sys.cek', {}]] : [];
  Object.keys(Data.c).forEach((k) => { const i = k.indexOf('|'), a = k.slice(0, i), pl = k.slice(i + 1); if (minta.length < 8 && a !== 'sys.cek' && a !== 'suratKeluar.get' && kena.indexOf(a) >= 0 && pl === '{}') minta.push([a, {}]); });
  (o.tambah || []).forEach((x) => { if (minta.length < 8 && !minta.some((m) => Data.k(m[0], m[1]) === Data.k(x[0], x[1]))) minta.push(x); });
  return API.panggil(aksi, p, { lengkap: true, sesudah: minta, diam: o.diam, batas: o.batas }).then((res) => {
    Data.setelahTulis(kena, minta, res.sesudah); const b = Data.intip('auth.boot', {}); if (kena.indexOf('auth.boot') >= 0 && b) Sesi.terapkanBoot(b); Shell.lencana(); return res.data;
  });
}

// ======================================================= sesi
const Sesi = {
  boot: null, uid() { return this.boot ? this.boot.me.id : ''; }, get me() { return this.boot ? this.boot.me : {}; }, peran(...r) { return r.indexOf(this.me.role) >= 0; },
  simpanToken(t) { API.token = t || ''; try { if (t) localStorage.setItem('sk_token', t); else localStorage.removeItem('sk_token'); } catch (e) { } },
  terapkanBoot(b) { this.boot = b; Data.isi('auth.boot', {}, b); if (b.lencana) { Data.isi('sys.cek', {}, { versiData: b.versiData, lencana: b.lencana }); } try { sessionStorage.setItem('boot_' + API.token.slice(0, 24), JSON.stringify(b)); } catch (e) { } },
  bootTersimpan() { try { return JSON.parse(sessionStorage.getItem('boot_' + API.token.slice(0, 24))); } catch (e) { return null; } },
  async masuk(email, sandi) {
    Data.hapus(); this.simpanToken('');
    const minta = [['auth.boot', {}], ['dash.data', {}], ['suratMasuk.list', {}], ['disposisi.list', {}], ['notif.list', {}], ['suratKeluar.list', {}], ['template.list', {}]];
    const res = await API.panggil('auth.login', { email, sandi }, { lengkap: true, sesudah: minta }); this.simpanToken(res.data.token);
    const s = res.sesudah || []; if (s[0] && s[0].ok) { s.forEach((r, i) => { if (r.ok) Data.isi(minta[i][0], minta[i][1], r.data); }); this.terapkanBoot(s[0].data); } else await this.muatBoot(); return res.data.me;
  },
  async muatBoot() { this.terapkanBoot(await API.panggil('auth.boot', {})); },
  keluar(pesan) { const u = this.uid(); this.simpanToken(''); Data.hapus(); this.boot = null; HST = {}; Berkas.kosongkan(); try { Object.keys(localStorage).forEach((k) => { if (k.indexOf('sk_draf_' + u) === 0) localStorage.removeItem(k); }); } catch (e) { } if (location.hash !== '#/login') location.hash = '#/login'; else Router.tampil(); if (pesan) toast(pesan, 'awas'); },
  berakhir(p) { if (!API.token) return; const h = location.hash; this.simpanToken(''); Data.hapus(); this.boot = null; if (!/^#\/(login|$)/.test(h)) try { sessionStorage.setItem('tujuan', h); } catch (e) { } location.hash = '#/login'; toast(p || 'Sesi berakhir. Silakan masuk lagi.', 'awas'); }
};

// ======================================================= alat antarmuka
function toast(teks, jenis, ms) { let w = $('.toasts'); if (!w) { w = document.createElement('div'); w.className = 'toasts'; w.setAttribute('role', 'status'); w.setAttribute('aria-live', 'polite'); document.body.appendChild(w); } if (w.showPopover) { w.popover = 'manual'; try { w.hidePopover(); } catch (e) { } try { w.showPopover(); } catch (e) { } } const t = document.createElement('div'); t.className = 'toast ' + (jenis || ''); t.innerHTML = ik(jenis === 'galat' ? 'awas' : jenis === 'awas' ? 'info' : jenis === 'ok' ? 'cekBulat' : 'info') + '<span></span>'; $('span', t).textContent = teks; w.appendChild(t); setTimeout(() => t.remove(), ms || (jenis === 'galat' ? 6500 : 3600)); }
const galat = (e) => { if (e && e.code !== 'AUTH_REQUIRED' && e.code !== 'MUST_CHANGE') toast(e.message, 'galat'); };
async function sibuk(btn, fn) { if (btn.disabled) return; const isi = btn.innerHTML, w = btn.offsetWidth; btn.disabled = true; btn.style.minWidth = w + 'px'; btn.innerHTML = '<span class="putar" aria-hidden="true"></span>' + esc(btn.dataset.sibuk || 'Memproses'); try { return await fn(); } finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = isi; btn.style.minWidth = ''; } } }
/* Dialog bawaan peramban: fokus terkurung dan tombol Escape sudah ditangani. */
function dialog(o) {
  const d = document.createElement('dialog'); if (o.lebar) d.className = 'lbr'; const id = 'dl' + Date.now(); d.setAttribute('aria-labelledby', id);
  d.innerHTML = `<form class="dl" novalidate><header><h2 id="${id}">${esc(o.judul)}</h2><button type="button" class="ikt polos" data-tutup aria-label="Tutup">${ik('tutup')}</button></header>${o.isi || ''}${o.kirim || o.batal !== false ? `<div class="kaki">${o.batal !== false ? `<button type="button" class="tb" data-tutup>${esc(o.batal || 'Batal')}</button>` : ''}${o.kirim ? `<button class="tb ${o.nada || 'utama'}" data-sibuk="${esc(o.sibuk || 'Menyimpan')}">${o.ikon ? ik(o.ikon) : ''}${esc(o.kirim)}</button>` : ''}</div>` : ''}</form>`;
  document.body.appendChild(d); const tutup = () => { if (d.open) d.close(); }; d.addEventListener('close', () => { d.remove(); if (o.tutup) o.tutup(); }); d.addEventListener('click', (e) => { if (e.target === d || (e.target.closest && e.target.closest('[data-tutup]'))) tutup(); });
  const f = $('form', d); f.addEventListener('submit', (e) => { e.preventDefault(); if (!o.saat) return; bersihGalat(f); sibuk($('.kaki .tb:last-child', f), async () => { try { const r = await o.saat(f, d); if (r !== false) tutup(); } catch (er) { if (er.fields) tampilGalat(f, er.fields); if (!er.fields || er.code !== 'VALIDATION' || !$('.salah', f)) galat(er); } }); });
  pasangIsian(d); d.showModal(); if (o.siap) o.siap(d, tutup); return { el: d, tutup };
}
const yakin = (judul, isi, kirim, nada, saat, ikon) => dialog({ judul, isi: `<p>${isi}</p>`, kirim, nada, saat, ikon, sibuk: 'Memproses' });
/* Satu isian lengkap: label, isian, bantuan, tempat galat. */
function bd(o) {
  const id = 'f_' + o.k, v = o.v === undefined || o.v === null ? '' : o.v, a = `id="${id}" name="${esc(o.k)}" aria-describedby="${id}_b"${o.w ? ' required' : ''}${o.ro ? ' readonly' : ''}${o.off ? ' disabled' : ''}${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.x || ''}`; let i;
  if (o.t === 'area') i = `<textarea class="in" rows="${o.brs || 3}" ${a}>${esc(v)}</textarea>`;
  else if (o.t === 'pilih') i = `<select class="in" ${a}>${o.ph !== false ? `<option value="">${esc(o.kosong || 'Pilih')}</option>` : ''}${(o.op || []).map((x) => { const [n, l] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(n)}"${String(n) === String(v) ? ' selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
  else if (o.t === 'sandi') i = `<div class="akhir"><input class="in" type="password" ${a} value="${esc(v)}" autocomplete="${o.ac || 'current-password'}"><button type="button" class="ikt polos" data-lihat aria-label="Tampilkan kata sandi">${ik('mata')}</button></div>`;
  else if (o.t === 'cek') return `<label class="cek${o.c ? ' ' + o.c : ''}"><input type="checkbox" id="${id}" name="${esc(o.k)}"${v ? ' checked' : ''}><span>${esc(o.l)}</span></label>`;
  else i = `<input class="in" type="${o.t || 'text'}" ${a} value="${esc(v)}"${o.ac ? ` autocomplete="${o.ac}"` : ''}>`;
  return `<div class="bd${o.c ? ' ' + o.c : ''}" data-bd="${esc(o.k)}"><label for="${id}">${esc(o.l)}${o.w ? ' <span class="w" aria-hidden="true">*</span>' : ''}</label>${i}<div id="${id}_b">${o.b ? `<span class="bt">${esc(o.b)}</span>` : ''}</div></div>`;
}
function tampilGalat(r, f) { let awal = null; Object.keys(f).forEach((k) => { const w = $(`[data-bd="${k}"]`, r); if (!w) return; w.classList.add('salah'); const b = w.querySelector('[id$="_b"]') || w, s = document.createElement('div'); s.className = 'er'; s.innerHTML = ik('awas') + '<span></span>'; $('span', s).textContent = f[k]; b.appendChild(s); const i = w.querySelector('input,select,textarea,[contenteditable]'); if (i) { i.setAttribute('aria-invalid', 'true'); awal = awal || i; } awal = awal || w; }); if (awal) { awal.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (awal.focus) awal.focus({ preventScroll: true }); } }
function bersihGalat(r) { $$('.salah', r).forEach((w) => { w.classList.remove('salah'); $$('.er', w).forEach((e) => e.remove()); $$('[aria-invalid]', w).forEach((e) => e.removeAttribute('aria-invalid')); }); }
function nilaiForm(r) { const o = {}; $$('input[name],select[name],textarea[name]', r).forEach((i) => { o[i.name] = i.type === 'checkbox' ? i.checked : i.value.trim(); }); return o; }
function pasangIsian(r) { r.addEventListener('click', (e) => { const b = e.target.closest('[data-lihat]'); if (b) { const i = b.previousElementSibling, buka = i.type === 'password'; i.type = buka ? 'text' : 'password'; b.innerHTML = ik(buka ? 'mataTutup' : 'mata'); b.setAttribute('aria-label', buka ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'); } }); r.addEventListener('input', (e) => { const w = e.target.closest('.salah'); if (w) { w.classList.remove('salah'); $$('.er', w).forEach((x) => x.remove()); } }); }
const STATUS = { BARU: ['Baru', 'biru'], DIDISPOSISI: ['Didisposisi', 'kuning'], SELESAI: ['Selesai', 'hijau'], DRAF: ['Draf', 'abu'], MENUNGGU_ACC: ['Menunggu ACC', 'kuning'], DISETUJUI: ['Disetujui', 'hijau'], DITOLAK: ['Perlu revisi', 'merah'], DIBATALKAN: ['Dibatalkan', 'merahmuda'], TERKIRIM: ['Belum dikerjakan', 'kuning'], DIBACA: ['Belum dikerjakan', 'kuning'], DIKERJAKAN: ['Dikerjakan', 'biru'] };
const SIFAT = { BIASA: ['Biasa', 'krem'], PENTING: ['Penting', 'kuning'], SEGERA: ['Segera', 'oranye'], RAHASIA: ['Rahasia', 'merah'] }, KATEGORI = { UNDANGAN: 'Undangan', PERMOHONAN: 'Permohonan', PEMBERITAHUAN: 'Pemberitahuan', LAINNYA: 'Lainnya' }, PERAN = { ADMIN: ['Admin', 'kuning'], PIMPINAN: ['Pimpinan', 'birutua'], STAF: ['Staf', 'biru'] };
const lc = (p, i) => `<span class="lc ${p[1]}">${i ? ik(i) : ''}${esc(p[0])}</span>`, lcS = (s) => lc(STATUS[s] || [s, 'krem']), lcF = (s) => lc(SIFAT[s] || [s, 'krem']);
const inisial = (n) => String(n || '?').replace(/\b(Dr|Drs|Prof|H|Hj|Ir)\.?\s/gi, '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') || '?', av = (n) => `<span class="av k${String(n).length % 4}" aria-hidden="true">${esc(inisial(n))}</span>`;
const hariIni = () => { const d = new Date(Date.now() + 7 * 36e5); return d.toISOString().slice(0, 10); }, sekarang = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 19).replace('T', ' ');
function lalu(w) { const m = Math.max(0, Math.round((M.milidetik(sekarang()) - M.milidetik(w)) / 6e4)); if (isNaN(m)) return ''; return m < 1 ? 'baru saja' : m < 60 ? m + ' menit lalu' : m < 1440 ? Math.floor(m / 60) + ' jam lalu' : m < 10080 ? Math.floor(m / 1440) + ' hari lalu' : M.tglPendek(w); }
const GB = { amplop: '<svg class="gb" viewBox="0 0 140 100" aria-hidden="true" stroke="#1A1A1A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><rect x="28" y="24" width="88" height="60" rx="8" fill="#1A1A1A"/><rect x="24" y="20" width="88" height="60" rx="8" fill="#fff"/><path d="m26 25 42 32 42-32" fill="none"/><circle cx="110" cy="24" r="13" fill="#F5C242"/><path d="M110 18v7l4 3" fill="none"/><path d="M8 40h10M4 54h14M10 68h8" stroke="#F2622E"/></svg>', santai: '<svg class="gb" viewBox="0 0 140 100" aria-hidden="true" stroke="#1A1A1A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M12 88h116"/><rect x="60" y="54" width="60" height="34" rx="5" fill="#DCE5FB"/><path d="M68 64h44M68 74h28"/><path d="M30 88V64c0-9 7-14 14-14s14 5 14 14v24" fill="#2B4ACB"/><circle cx="44" cy="34" r="12" fill="#FFDAC4"/><path d="M32 33c0-14 24-16 24-1-8 0-14-3-16-5-2 4-5 6-8 6Z" fill="#F2622E"/><path d="M40 37c2 3 6 3 8 0" fill="none"/><path d="M88 54V42h16v12M104 45h5a4 4 0 0 1 0 8h-5" fill="#F5C242"/></svg>', map: '<svg class="gb" viewBox="0 0 140 100" aria-hidden="true" stroke="#1A1A1A" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><path d="M26 26a5 5 0 0 1 5-5h24l9 10h42a5 5 0 0 1 5 5v44a5 5 0 0 1-5 5H31a5 5 0 0 1-5-5Z" fill="#F5C242"/><path d="M44 40h52v30H44z" fill="#fff"/><path d="M52 49h36M52 58h22"/><path d="M20 46h100l-9 35a5 5 0 0 1-5 4H31a5 5 0 0 1-5-4Z" fill="#FFE7AE"/></svg>' };
const kosong = (g, j, p, a) => `<div class="kosong">${GB[g]}<p class="j3">${esc(j)}</p><p>${esc(p)}</p>${a || ''}</div>`;
const kerangka = (j) => { const g = (n, h) => Array.from({ length: n }, () => `<div class="sk kotak" style="height:${h}px"></div>`).join(''); return `<div role="status"><span class="vh">Memuat</span><div class="sk" style="width:230px;height:36px;margin-bottom:24px"></div>${j === 'beranda' ? `<div class="kpi">${g(4, 128)}</div><div class="grafik">${g(3, 280)}</div>` : j === 'detail' ? `<div class="bagi">${g(2, 420)}</div>` : j === 'kartu' ? `<div class="galeri">${g(6, 210)}</div>` : g(1, 90) + '<div style="height:18px"></div>' + g(1, 420)}</div>`; };
/* Keterangan melayang untuk grafik */
(() => { let t; const buka = (e) => { const b = e.target.closest && e.target.closest('[data-tip]'); if (!b) { if (t) { t.remove(); t = null; } return; } if (!t) { t = document.createElement('div'); t.className = 'tip'; document.body.appendChild(t); } t.textContent = b.dataset.tip; const r = b.getBoundingClientRect(), w = t.offsetWidth; t.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; t.style.top = Math.max(8, r.top - 36) + 'px'; }; document.addEventListener('mouseover', buka); document.addEventListener('focusin', buka); document.addEventListener('scroll', () => { if (t) { t.remove(); t = null; } }, { passive: true, capture: true }); })();
function skripMalas(src) { skripMalas.c = skripMalas.c || {}; return skripMalas.c[src] || (skripMalas.c[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete skripMalas.c[src]; no(new Error('Gagal memuat ' + src)); }; document.head.appendChild(s); })); }
async function salinTeks(t) { try { await navigator.clipboard.writeText(t); toast('Tersalin.', 'ok'); } catch (e) { dialog({ judul: 'Salin manual', isi: `<textarea class="in" readonly rows="3">${esc(t)}</textarea>`, batal: 'Tutup', siap: (d) => $('textarea', d).select() }); } }

// ======================================================= berkas (diambil lewat server, tidak pernah publik)
const Berkas = {
  c: {}, kosongkan() { Object.values(this.c).forEach((x) => x.then && x.then((b) => URL.revokeObjectURL(b.url), () => {})); this.c = {}; },
  ambil(jenis, id) { const k = jenis + id; return this.c[k] || (this.c[k] = API.panggil('berkas.ambil', { jenis, id }, { diam: true, batas: 90000 }).then((r) => { const s = atob(r.b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return { nama: r.nama, tipe: r.tipe, url: URL.createObjectURL(new Blob([a], { type: r.tipe })) }; }).catch((e) => { delete this.c[k]; throw e; })); },
  lupakan(jenis, id) { delete this.c[jenis + id]; },
  async unduh(jenis, id) { const b = await this.ambil(jenis, id), a = document.createElement('a'); a.href = b.url; a.download = b.nama + (/\.\w{3,4}$/.test(b.nama) ? '' : b.tipe === 'application/pdf' ? '.pdf' : '.jpg'); document.body.appendChild(a); a.click(); a.remove(); },
  async buka(jenis, id) { const w = window.open('', '_blank'); if (w) w.document.write('<title>Memuat berkas</title><p style="font:16px sans-serif;padding:24px">Memuat berkas...</p>'); try { const b = await this.ambil(jenis, id); if (w) w.location = b.url; else this.unduh(jenis, id); } catch (e) { if (w) w.close(); galat(e); } },
  baca: (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(f); }),
  /* Foto besar dari kamera HP diperkecil dulu supaya unggah cepat. */
  async siapkan(f) { if (!/^image\//.test(f.type) || f.size < 900000) return { nama: f.name, tipe: f.type, b64: await this.baca(f) }; const g = await createImageBitmap(f), s = Math.min(1, 2000 / Math.max(g.width, g.height)), c = document.createElement('canvas'); c.width = g.width * s; c.height = g.height * s; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(g, 0, 0, c.width, c.height); return { nama: f.name.replace(/\.\w+$/, '') + '.jpg', tipe: 'image/jpeg', b64: c.toDataURL('image/jpeg', .85).split(',')[1] }; }
};

// ======================================================= router
var HST = {}, Halaman = {}; const HAL = (id) => (HST[id] = HST[id] || {});
const Router = {
  seq: 0, kini: null, urai() { const [j, q] = location.hash.replace(/^#\/?/, '').split('?'), s = j.split('/').filter(Boolean).map(decodeURIComponent), o = {}; new URLSearchParams(q || '').forEach((v, k) => { o[k] = v; }); let id = s[0] || 'beranda'; const p = s[1]; if (p && Halaman[id + '/' + p]) id += '/' + p; else if (p && Halaman[id + '/:id']) { o.id = p; id += '/:id'; } return { id, q: o }; },
  async tampil(diam) {
    const r = this.urai(), h = Halaman[r.id] || Halaman['404'], seq = ++this.seq; if (!diam) Data.dipakai = {};
    if (!h.bebas && !Sesi.boot) { if (!/^#?\/?$/.test(location.hash)) try { sessionStorage.setItem('tujuan', location.hash); } catch (e) { } location.replace('#/login'); return; }
    if (h.bebas && r.id === 'login' && Sesi.boot) { location.replace('#/beranda'); return; }
    if (Sesi.boot && Sesi.me.wajib_ganti && r.id !== 'ganti-sandi') { location.replace('#/ganti-sandi'); return; }
    if (!h.bebas) { if (h.peran && !Sesi.peran(...h.peran)) { location.replace('#/beranda'); return; } Shell.pasang(); Shell.tandai(r.id, h); }
    const wadah = h.bebas ? $('#app') : $('#isi'), ctx = { q: r.q, id: r.id, h, basi: () => seq !== this.seq, st: HAL(r.id), nanti: [] };
    let t = 0; if (!diam) { $$('dialog[open]').forEach((d) => d.close()); t = setTimeout(() => { if (seq === this.seq) { wadah.innerHTML = kerangka(h.kerangka); scrollTo(0, 0); } }, 90); }
    try {
      const html = await h.render(ctx); clearTimeout(t); if (ctx.basi() || html === false) return;
      const fk = document.activeElement, fid = diam && fk && fk.id, sel = fid && fk.selectionStart, y = scrollY, nilai = fid && fk.value;
      this.kini = { h, ctx, el: wadah }; wadah.innerHTML = `<div class="hal${diam ? '' : ' masuk-hal'}">${html}</div>`;
      if (diam) { scrollTo(0, y); if (fid) { const e = document.getElementById(fid); if (e) { if (nilai !== undefined && e.value !== nilai) e.value = nilai; e.focus({ preventScroll: true }); try { if (sel != null) e.setSelectionRange(sel, sel); } catch (x) { } } } } else { scrollTo(0, ctx.st._y && this.mundur ? ctx.st._y : 0); }
      this.mundur = false; if (!history.state || !history.state.n) history.replaceState({ n: seq }, ''); if (h.pasang) h.pasang(wadah, ctx); ctx.nanti.forEach((f) => f()); document.title = (h.judul || 'SuratKilat') + (h.bebas ? '' : ' | SuratKilat');
      if (!diam && !h.bebas && this.pernah) { const m = $('#isi'); m.focus({ preventScroll: true }); } this.pernah = true;
    } catch (e) {
      clearTimeout(t); if (ctx.basi() || e.code === 'AUTH_REQUIRED' || e.code === 'MUST_CHANGE') return; if (!e.code) console.error(e);
      if (diam) return; this.kini = { h, ctx, el: wadah }; wadah.innerHTML = `<div class="hal"><div class="kartu">${kosong('amplop', e.code === 'NOT_FOUND' ? 'Data tidak ditemukan' : 'Data belum dapat dimuat', e.message, `<button class="tb" data-aksi="ulangi">${ik('segarkan')}Coba lagi</button>`)}</div></div>`;
    }
  },
  /* Data berubah di latar: gambar ulang tanpa kedip. Ditunda bila pengguna sedang mengisi formulir atau dialog terbuka. */
  segarkanDiam: debounce(() => { const k = Router.kini; if (!k || k.h.tetap || k.h.bebas || $('dialog[open]')) return; if (k.h.segar) return k.h.segar(k.el, k.ctx); Router.tampil(true); }, 120),
  ulang() { return this.tampil(true); }, ke(h) { if (location.hash === h) this.tampil(); else location.hash = h; }
};
addEventListener('hashchange', () => { Router.tampil(); }); addEventListener('popstate', (e) => { Router.mundur = !!(e.state && e.state.n); }); addEventListener('scroll', debounce(() => { if (Router.kini) Router.kini.ctx.st._y = scrollY; }, 100), { passive: true });
const GLOBAL = {
  ulangi: () => Router.tampil(), segarkan: async (b) => { const k = Object.keys(Data.dipakai); await sibuk(b, async () => { await Promise.all(k.map((x) => { const i = x.indexOf('|'); return Q(x.slice(0, i), JSON.parse(x.slice(i + 1)), { paksa: true }); })).catch(galat); }); Router.ulang(); },
  keluar: () => yakin('Keluar dari aplikasi?', 'Draf yang belum disimpan di perangkat ini akan dihapus.', 'Keluar', 'merah', () => { setTimeout(() => Sesi.keluar(), 0); }, 'keluarApp'), menu: () => Shell.menu(), salin: (b) => salinTeks(b.dataset.teks), notif: () => { location.hash = '#/notifikasi'; }
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-aksi]'); if (!b || b.closest('dialog') || b.disabled) return; const k = Router.kini, f = (k && k.h.aksi && k.h.aksi[b.dataset.aksi]) || GLOBAL[b.dataset.aksi]; if (f) { if (b.tagName === 'A' && !b.dataset.lanjut) e.preventDefault(); Promise.resolve(f.call(k && k.h, b, k && k.ctx, e)).catch(galat); } });
/* Niat pengguna: kursor atau jari mendekati tautan, data halaman itu diambil lebih dulu. */
{ const niat = {}; ['mouseover', 'touchstart', 'focusin'].forEach((ev) => document.addEventListener(ev, (e) => { const a = e.target.closest && e.target.closest('a[href^="#/"]'); if (!a || !Sesi.boot) return; const h = a.getAttribute('href'); if (Date.now() - (niat[h] || 0) < 30000) return; niat[h] = Date.now(); const s = h.slice(2).split('?')[0].split('/'), d = Halaman[s.join('/')] || Halaman[s[0] + '/:id']; if (d && d.muat && (!d.peran || Sesi.peran(...d.peran))) Data.prefetch(d.muat({ id: s[1] }), true); }, { passive: true })); }

// ======================================================= kerangka aplikasi
const MENU = [
  { id: 'beranda', l: 'Beranda', i: 'beranda' }, { id: 'masuk', l: 'Surat Masuk', s: 'Masuk', i: 'masuk', n: 'masuk' }, { id: 'keluar', l: 'Surat Keluar', s: 'Keluar', i: 'keluar', n: 'keluar', r: ['ADMIN', 'PIMPINAN'] }, { id: 'disposisi', l: 'Disposisi', i: 'disposisi', n: 'disposisi' }, { id: 'arsip', l: 'Arsip', i: 'arsip' },
  { id: 'template', l: 'Kelola Template', i: 'template', r: ['ADMIN'], x: 1 }, { id: 'pengguna', l: 'Pengguna dan Penomoran', i: 'pengguna', r: ['ADMIN'], x: 1 }, { id: 'pengaturan', l: 'Pengaturan', i: 'pengaturan', r: ['ADMIN'], x: 1 }, { id: 'log', l: 'Log Aktivitas', i: 'log', r: ['ADMIN', 'PIMPINAN'], x: 1 }
];
const Shell = {
  siap: '', menuSaya: () => MENU.filter((m) => !m.r || Sesi.peran(...m.r)),
  pasang() {
    const k = Sesi.uid() + Sesi.me.role + Sesi.me.nama; if (this.siap === k && $('#isi')) return; this.siap = k; const m = this.menuSaya(), link = (x) => `<a href="#/${x.id}" data-menu="${x.id}">${ik(x.i)}<span>${esc(x.l)}</span>${x.n ? `<span class="angka" data-n="${x.n}" hidden></span>` : ''}</a>`;
    const mrk = `<a class="merek" href="#/beranda"><span class="kotak">${ik('logo')}</span><span>SuratKilat<small>E-SURAT</small></span></a>`, bawah = m.filter((x) => !x.x); if (bawah.length < 5) bawah.push({ id: 'profil', l: 'Profil', i: 'profil' });
    $('#app').innerHTML = `<a class="lewati" href="#isi" onclick="event.preventDefault();document.getElementById('isi').focus()">Lewati ke isi</a><div class="bilah"></div>${DEMO ? '<div class="pita" role="region" aria-label="Status aplikasi">Mode demo dengan data contoh</div>' : ''}<div class="pita" id="pitaluring" role="region" aria-label="Status koneksi" hidden>Tidak terhubung. Data terakhir tetap ditampilkan.</div><div class="badan"><aside class="sisi">${mrk}<nav aria-label="Menu utama">${m.map(link).join('')}</nav><div class="bwh"><a href="#/profil" data-menu="profil">${ik('profil')}<span class="potong1">${esc(Sesi.me.nama)}</span></a><button data-aksi="keluar">${ik('keluarApp')}<span>Keluar</span></button></div></aside><div><header class="atas">${mrk}<span class="isi1"></span><a class="ikt" href="#/notifikasi" aria-label="Notifikasi">${ik('lonceng')}<span class="angka" data-n="tindakan" hidden></span></a><button class="ikt" data-aksi="menu" aria-label="Menu lainnya">${ik('menu')}</button></header><main id="isi" tabindex="-1"></main></div></div><nav class="nav" aria-label="Navigasi bawah">${bawah.slice(0, 5).map((x) => `<a href="#/${x.id}" data-menu="${x.id}">${ik(x.i)}<span>${esc(x.s || x.l)}</span>${x.n ? `<span class="angka" data-n="${x.n}" hidden></span>` : ''}</a>`).join('')}</nav>`;
    this.lencana(); Luring.cek(false); const b = Object.keys(Halaman).filter((i) => m.some((x) => x.id === i && !x.x)).reduce((a, i) => a.concat(Halaman[i].muat ? Halaman[i].muat({}) : []), []); Data.prefetch(b);
  },
  tandai(id, h) { const m = h.menu || id.split('/')[0]; $$('[data-menu]').forEach((a) => { if (a.dataset.menu === m) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }); },
  lencana() { const d = Data.intip('sys.cek', {}); if (!d) return; $$('[data-n]').forEach((e) => { const n = d.lencana[e.dataset.n] || 0; e.hidden = !n; e.textContent = n > 99 ? '99+' : n; }); },
  menu() { const m = this.menuSaya().filter((x) => x.x).concat({ id: 'profil', l: 'Profil dan keamanan', i: 'profil' }); dialog({ judul: Sesi.me.nama, batal: false, isi: `<p class="samar">${esc(Sesi.me.jabatan)}, ${esc(Sesi.me.divisi)}</p><div class="menu-daftar">${m.map((x) => `<a href="#/${x.id}" data-tutup>${ik(x.i)}${esc(x.l)}</a>`).join('')}<button type="button" data-kl>${ik('keluarApp')}Keluar</button></div>`, siap: (d, tutup) => { $('[data-kl]', d).onclick = () => { tutup(); GLOBAL.keluar(); }; } }); }
};
/* Cek ringan: 1 menit saat aktif, 3 menit saat diam, berhenti saat tab tersembunyi. Data baru dari pengguna lain masuk tanpa kedip. */
{ let sentuh = Date.now(), cek = Date.now(); ['pointerdown', 'keydown'].forEach((e) => addEventListener(e, () => { sentuh = Date.now(); }, { passive: true }));
  const f = (paksa) => { if (!Sesi.boot || document.hidden || Sesi.me.wajib_ganti || navigator.onLine === false) return; const kini = Date.now(); if (!paksa && kini - cek < (kini - sentuh > 120000 ? 180000 : 60000)) return; cek = kini; const v = Data.versi; API.panggil('sys.cek', {}, { diam: true }).then((d) => { Data.isi('sys.cek', {}, d); Shell.lencana(); if (v && v !== d.versiData) { Data.semuaBasi(); Router.segarkanDiam(); } }).catch(() => {}); };
  setInterval(f, 10000); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - cek > 30000) f(true); }); }
