/* pratinjau.js - menampilkan isi surat dari HTML template, terisi langsung saat formulir diketik. */
const Pratinjau = {
  /** o: { html, data, bidang, logo, kode, sorot } -> elemen .surat */
  susun(o) {
    const el = document.createElement('div'), t = document.createElement('template'); el.className = 'surat'; t.innerHTML = this.aman(o.html || ''); el.appendChild(t.content); const d = o.data, tipe = {}, lbl = {};
    o.bidang.forEach((b) => { tipe[b.kunci] = b.tipe; lbl[b.kunci] = b.label; (b.kolom || []).forEach((k) => { tipe[b.kunci + '.' + k.kunci] = k.tipe; lbl[b.kunci + '.' + k.kunci] = k.label; }); });
    $$('tr', el).forEach((tr) => { const w = $$('td', tr).map((c) => +c.dataset.w || 0), j = w.reduce((a, b) => a + b, 0); if (j && tr === tr.parentNode.firstElementChild) $$('td', tr).forEach((c, i) => { c.style.width = (w[i] / j * 100).toFixed(1) + '%'; }); });
    this.syarat(el, d, tipe, !!o.logo);
    o.bidang.filter((b) => b.tipe === 'daftar').forEach((b) => $$('tr', el).forEach((tr) => { if (!new RegExp('\\{\\{\\s*#\\s*' + b.kunci + '\\s*\\}\\}', 'i').test(tr.textContent)) return; const isi = d[b.kunci] && d[b.kunci].length ? d[b.kunci] : [{}]; isi.forEach((r, i) => { const n = tr.cloneNode(true), x = Object.assign({}, d, { NO: String(i + 1) }); b.kolom.forEach((k) => { x[b.kunci + '.' + k.kunci] = r[k.kunci] || ''; }); this.teks(n, x, tipe, lbl, o); tr.parentNode.insertBefore(n, tr); }); tr.remove(); }));
    o.bidang.filter((b) => b.tipe === 'naskah').forEach((b) => $$('p,li', el).forEach((p) => { if (!new RegExp('\\{\\{\\s*' + b.kunci + '\\s*(\\|[^}]*)?\\}\\}', 'i').test(p.textContent)) return; const h = M.bersihHtml(d[b.kunci] || ''); if (!h) return; const w = document.createElement('div'); w.innerHTML = h; $$('p', w).forEach((x) => { x.className = 'rata'; }); if (o.sorot) $$('p,li', w).forEach((x) => { x.innerHTML = '<mark>' + x.innerHTML + '</mark>'; }); p.replaceWith(...w.childNodes); }));
    this.teks(el, d, tipe, lbl, o); return el;
  },
  aman(h) { return h.replace(/<(?!\/?(p|b|i|u|br|hr|ul|ol|li|table|tbody|tr|td)\b)[^>]*>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ''); },
  ada(k, d, tipe, logo) { const v = d[k]; return k === 'LOGO' ? logo : Array.isArray(v) ? v.length > 0 : tipe[k] === 'naskah' ? M.uraiHtml(v).length > 0 : String(v === undefined || v === null ? '' : v).trim() !== ''; },
  syarat(el, d, tipe, logo) {
    const B = /\{\{\s*\?\s*([\w.]+)\s*\}\}/, jln = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n = []; while (jln.nextNode()) n.push(jln.currentNode);
    n.forEach((x) => { x.data = x.data.replace(/\{\{\s*\?\s*([\w.]+)\s*\}\}([\s\S]*?)\{\{\s*\/\s*\1\s*\}\}/gi, (m, k, isi) => (this.ada(k.toUpperCase(), d, tipe, logo) ? isi : '')); });
    for (let j = 0; j < 40; j++) { const ps = $$('p,li', el), a = ps.findIndex((p) => B.test(p.textContent)); if (a < 0) break; const k = B.exec(ps[a].textContent)[1].toUpperCase(), z = new RegExp('\\{\\{\\s*\\/\\s*' + k + '\\s*\\}\\}', 'i'), b = ps.findIndex((p, i) => i >= a && z.test(p.textContent)), ada = this.ada(k, d, tipe, logo); if (!ada && b > a) { for (let i = a; i <= b; i++) ps[i].remove(); continue; } [ps[a], ps[b < 0 ? a : b]].forEach((p) => { const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); while (w.nextNode()) w.currentNode.data = w.currentNode.data.replace(/\{\{\s*[?\/]\s*[\w.]+\s*\}\}/g, ''); if (b > a && !p.textContent.trim()) p.remove(); }); }
  },
  teks(el, d, tipe, lbl, o) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n = []; while (w.nextNode()) if (w.currentNode.data.indexOf('{{') >= 0) n.push(w.currentNode);
    n.forEach((x) => { const f = document.createDocumentFragment(); let i = 0; M.pindai(x.data).forEach((p) => { const a = x.data.indexOf(p.mentah, i); f.append(x.data.slice(i, a)); i = a + p.mentah.length; if (!p.jenis) this.nilai(f, p, d, tipe, lbl, o); }); f.append(x.data.slice(i)); x.replaceWith(f); });
  },
  nilai(f, p, d, tipe, lbl, o) {
    const k = p.kunci; if (k === 'LOGO') { if (o.logo) { const g = new Image(); g.src = o.logo; g.alt = 'Logo instansi'; f.append(g); } return; }
    if (/^(QR|TTD)(_\d)?$/.test(k)) { const s = document.createElement('span'); s.className = 'qr'; if (o.kode && window.qrcode) { s.classList.add('jadi'); s.innerHTML = Pratinjau.qr(o.kode); } else s.textContent = 'QR terbit saat ACC'; f.append(s); return; }
    let v = d[k]; if (!/tanggal|hari|rupiah|ribuan|terbilang/.test(p.pengubah)) v = M.nilaiCetak({ tipe: tipe[k] || 'teks' }, v); v = M.pengubah(v, p.pengubah);
    if (!v && o.sorot && /^(NAMA_PEJABAT|JABATAN)/.test(k)) lbl = Object.assign({}, lbl, { [k]: /^NAMA/.test(k) ? 'Nama penandatangan' : 'Jabatan penandatangan' }); const milik = lbl[k] !== undefined; if (!v && !milik) return; if (!o.sorot || !milik) { if (v) String(v).split('\n').forEach((s, i) => { if (i) f.append(document.createElement('br')); f.append(s); }); return; }
    const m = document.createElement('mark'); if (v) String(v).split('\n').forEach((s, i) => { if (i) m.append(document.createElement('br')); m.append(s); }); else { m.className = 'kos'; m.textContent = lbl[k]; } f.append(m);
  },
  qr(teks) { const q = qrcode(0, 'M'); q.addData(teks); q.make(); return q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); },
  data(o) { return M.dataLengkap({ surat: o.surat, isian: o.isian, pejabat: o.pejabat, tanggal: o.tanggal || hariIni(), url: o.url, institusi: Object.fromEntries(Object.entries(Sesi.boot.instansi).map(([k, v]) => ['instansi_' + k, v])) }); }
};
