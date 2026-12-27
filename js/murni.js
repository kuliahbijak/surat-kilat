/* Salinan otomatis dari backend/Murni.gs. Ubah di sana lalu jalankan node alat/bangun.js */
/**
 * Murni.gs - fungsi murni yang dipakai bersama server dan peramban.
 * Tidak memanggil layanan Google apa pun. Disalin apa adanya ke frontend/js/murni.js oleh alat/bangun.js.
 */
var M = (function () {
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  // ---------- tanggal (selalu teks "yyyy-MM-dd" atau "yyyy-MM-dd HH:mm:ss") ----------
  function pecah(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? { t: +m[1], b: +m[2], h: +m[3] } : null; }
  function tglSah(v) { var p = pecah(v); if (!p) return false; var d = new Date(Date.UTC(p.t, p.b - 1, p.h)); return d.getUTCMonth() === p.b - 1 && d.getUTCDate() === p.h; }
  function tglPanjang(v) { var p = pecah(v); return p ? p.h + ' ' + BULAN[p.b - 1] + ' ' + p.t : String(v || ''); }
  function tglPendek(v) { var p = pecah(v); return p ? p.h + ' ' + BULAN[p.b - 1].slice(0, 3) + ' ' + p.t : String(v || ''); }
  function namaHari(v) { var p = pecah(v); return p ? HARI[new Date(Date.UTC(p.t, p.b - 1, p.h)).getUTCDay()] : ''; }
  function milidetik(v) { var m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(v || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : NaN; }
  function selisihHari(a, b) { return Math.round((milidetik(String(b).slice(0, 10)) - milidetik(String(a).slice(0, 10))) / 864e5); }

  // ---------- nomor surat ----------
  function nomorSurat(format, o) {
    var p = pecah(o.tanggal), lebar = +o.digit || 3, n = String(o.urut);
    while (n.length < lebar) n = '0' + n;
    var peta = { nomor: n, kode: o.kode, instansi: o.instansi, bulan_romawi: ROMAWI[p.b - 1], bulan: (p.b < 10 ? '0' : '') + p.b, tahun: String(p.t) };
    return String(format || '{nomor}/{kode}/{instansi}/{bulan_romawi}/{tahun}').replace(/\{(\w+)\}/g, function (m, k) { return peta[k] === undefined ? m : peta[k]; });
  }

  // ---------- saringan surat (dipakai server untuk data besar, peramban untuk data yang sudah dimuat) ----------
  function saring(rows, p) {
    p = p || {};
    var kata = String(p.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    return rows.filter(function (r) {
      if (p.kategori && r.kategori !== p.kategori) return false;
      if (p.sifat && r.sifat !== p.sifat) return false;
      if (p.status && r.status !== p.status) return false;
      if (p.jenis && r.jenis !== p.jenis) return false;
      if (p.arah && r.arah !== p.arah) return false;
      var t = String(r.tgl || '').slice(0, 10);
      if (p.dari && t < p.dari) return false;
      if (p.sampai && t > p.sampai) return false;
      if (kata.length) { var k = r.kunci || ''; for (var i = 0; i < kata.length; i++) if (k.indexOf(kata[i]) < 0) return false; }
      return true;
    });
  }

  // ---------- placeholder template ----------
  var POLA = /\{\{\s*([#?\/]?)\s*([A-Za-z][A-Za-z0-9_.]*)\s*(?:\|\s*([^}]*?))?\s*\}\}/g;
  var SISTEM = ['NOMOR', 'TANGGAL', 'TAHUN', 'BULAN', 'BULAN_ROMAWI', 'HARI'];
  var INSTITUSI = /^(INSTITUSI_[A-Z_]+|LOGO)$/;
  var VERIF = ['QR', 'KODE_VERIFIKASI', 'URL_VERIFIKASI'];
  var SLOT = /^(NAMA_PEJABAT|JABATAN|NIP|TTD|QR)_(\d)$/;
  var SLOT_SATU = /^(NAMA_PEJABAT|JABATAN_PEJABAT|NIP_PEJABAT|TTD)$/;
  var BAKU = { PERIHAL: 'Perihal', TUJUAN: 'Tujuan', ISI: 'Isi surat', LAMPIRAN: 'Lampiran', TEMBUSAN: 'Tembusan', SIFAT: 'Sifat', TENTANG: 'Tentang', MENIMBANG: 'Menimbang', MENGINGAT: 'Mengingat', MEMUTUSKAN: 'Memutuskan', MENETAPKAN: 'Menetapkan' };

  function pindai(teks) {
    var hasil = [], m; POLA.lastIndex = 0;
    while ((m = POLA.exec(String(teks || '')))) hasil.push({ jenis: m[1] || '', kunci: m[2].toUpperCase(), pengubah: (m[3] || '').trim(), mentah: m[0] });
    return hasil;
  }
  function kategori(k) {
    if (SISTEM.indexOf(k) >= 0) return 'sistem';
    if (INSTITUSI.test(k)) return 'institusi';
    if (VERIF.indexOf(k) >= 0) return 'verifikasi';
    if (SLOT.test(k) || SLOT_SATU.test(k)) return 'pejabat';
    return BAKU[k] ? 'baku' : 'kustom';
  }
  function tebakTipe(k) {
    if (/^(ISI|MENIMBANG|MENGINGAT|MEMUTUSKAN|MENETAPKAN)$/.test(k) || /_NASKAH$/.test(k)) return 'naskah';
    if (/^(TGL|TANGGAL)_/.test(k)) return 'tanggal';
    if (/^(JUMLAH|NOMINAL|TOTAL|BIAYA|HARGA)(_|$)/.test(k)) return 'angka';
    if (/(ALAMAT|KETERANGAN|CATATAN|TEMBUSAN)/.test(k)) return 'area';
    return 'teks';
  }
  function label(k) {
    if (BAKU[k]) return BAKU[k];
    var s = k.replace(/^(TGL|TANGGAL)_/, 'Tanggal ').replace(/_NASKAH$/, '').replace(/[_.]/g, ' ').toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  /** Daftar penanda menjadi { bidang, slot, hilang }, digabung dengan setelan admin sebelumnya. */
  function skema(penanda, lama) {
    lama = lama || { bidang: [], slot: [] };
    var petaLama = {}; (lama.bidang || []).forEach(function (b) { petaLama[b.kunci] = b; });
    var bidang = [], slotPeta = {}, lihat = {};
    penanda.forEach(function (p) {
      if (p.jenis === '/') return;
      if (p.jenis === '#') {
        if (!lihat[p.kunci]) { lihat[p.kunci] = 1; var a = petaLama[p.kunci]; bidang.push({ kunci: p.kunci, label: a ? a.label : label(p.kunci), tipe: 'daftar', kolom: [], wajib: a ? !!a.wajib : true, bantu: a ? a.bantu || '' : '', opsi: [] }); }
        return;
      }
      var titik = p.kunci.indexOf('.');
      if (titik > 0) {
        var induk = p.kunci.slice(0, titik), sub = p.kunci.slice(titik + 1), bk = bidang.filter(function (b) { return b.kunci === induk; })[0];
        if (!bk) { bk = { kunci: induk, label: label(induk), tipe: 'daftar', kolom: [], wajib: true, bantu: '', opsi: [] }; bidang.push(bk); lihat[induk] = 1; }
        if (!bk.kolom.some(function (k) { return k.kunci === sub; })) {
          var kl = ((petaLama[induk] || {}).kolom || []).filter(function (k) { return k.kunci === sub; })[0];
          bk.kolom.push(kl || { kunci: sub, label: label(sub), tipe: tebakTipe(sub) });
        }
        return;
      }
      if (p.kunci === 'NO') return;
      var kat = kategori(p.kunci);
      if (kat === 'pejabat' || p.kunci === 'QR') {
        var s = SLOT.exec(p.kunci), no = s ? +s[2] : 1;
        if (p.kunci === 'QR') return;
        slotPeta[no] = 1; return;
      }
      if (kat !== 'baku' && kat !== 'kustom') return;
      if (lihat[p.kunci]) return;
      lihat[p.kunci] = 1;
      var l = petaLama[p.kunci];
      bidang.push(l && l.tipe !== 'daftar' ? l : { kunci: p.kunci, label: label(p.kunci), tipe: tebakTipe(p.kunci), wajib: p.jenis !== '?' && !/bawaan:/.test(p.pengubah), bantu: '', opsi: [] });
    });
    var urut = (lama.bidang || []).map(function (b) { return b.kunci; });
    var pos = {}; bidang.forEach(function (b, i) { pos[b.kunci] = i; });
    bidang.sort(function (a, b) {
      var ia = urut.indexOf(a.kunci), ib = urut.indexOf(b.kunci);
      return (ia < 0 ? 1e4 + pos[a.kunci] : ia) - (ib < 0 ? 1e4 + pos[b.kunci] : ib);
    });
    if (!slotPeta[1]) slotPeta[1] = 1;
    var slotLama = {}; (lama.slot || []).forEach(function (s) { slotLama[s.slot] = s; });
    var slot = Object.keys(slotPeta).map(Number).sort().map(function (no) { return { slot: no, label: (slotLama[no] || {}).label || (no === 1 ? 'Penandatangan' : 'Penandatangan ' + no) }; });
    return { bidang: bidang, slot: slot, hilang: urut.filter(function (k) { return !lihat[k]; }) };
  }

  // ---------- pengubah nilai ----------
  function ribuan(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function terbilang(n) {
    n = Math.floor(Math.abs(Number(n) || 0));
    var s = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
    function t(x) {
      if (x < 12) return s[x];
      if (x < 20) return t(x - 10) + ' belas';
      if (x < 100) return t(Math.floor(x / 10)) + ' puluh ' + t(x % 10);
      if (x < 200) return 'seratus ' + t(x - 100);
      if (x < 1000) return t(Math.floor(x / 100)) + ' ratus ' + t(x % 100);
      if (x < 2000) return 'seribu ' + t(x - 1000);
      if (x < 1e6) return t(Math.floor(x / 1000)) + ' ribu ' + t(x % 1000);
      if (x < 1e9) return t(Math.floor(x / 1e6)) + ' juta ' + t(x % 1e6);
      if (x < 1e12) return t(Math.floor(x / 1e9)) + ' miliar ' + t(x % 1e9);
      return t(Math.floor(x / 1e12)) + ' triliun ' + t(x % 1e12);
    }
    return n === 0 ? 'nol' : t(n).replace(/\s+/g, ' ').trim();
  }
  function pengubah(nilai, aturan) {
    var v = nilai === undefined || nilai === null ? '' : nilai;
    String(aturan || '').split('|').forEach(function (p) {
      p = p.trim(); if (!p) return;
      var nama = p.split(':')[0].toLowerCase(), arg = p.slice(nama.length + 1);
      if (nama === 'bawaan') { if (String(v) === '') v = arg; }
      else if (String(v) === '') return;
      else if (nama === 'kapital') v = String(v).toUpperCase();
      else if (nama === 'kecil') v = String(v).toLowerCase();
      else if (nama === 'judul') v = String(v).toLowerCase().replace(/(^|\s)\S/g, function (h) { return h.toUpperCase(); });
      else if (nama === 'rupiah') v = 'Rp' + ribuan(v);
      else if (nama === 'ribuan') v = ribuan(v);
      else if (nama === 'terbilang') v = terbilang(v) + (arg === 'rupiah' ? ' rupiah' : '');
      else if (nama === 'hari') v = namaHari(v);
      else if (nama === 'tanggal') v = tglPanjang(v);
    });
    return String(v);
  }
  /** Nilai siap cetak menurut tipe kolom. */
  function nilaiCetak(b, v) {
    if (v === undefined || v === null) return '';
    if (b.tipe === 'tanggal') return tglPanjang(v);
    if (b.tipe === 'angka') return v === '' ? '' : ribuan(v);
    return String(v);
  }
  /** Peta KUNCI -> nilai mentah lengkap untuk satu surat. o: {surat, isian, pejabat:[{slot,nama,jabatan,nip}], institusi, tanggal, url} */
  function dataLengkap(o) {
    var t = o.tanggal, p = pecah(t) || pecah('2026-01-01'), i = o.institusi || {};
    var d = {
      NOMOR: o.surat.no_surat || '(nomor terbit saat disetujui)', TANGGAL: tglPanjang(t), TAHUN: String(p.t), BULAN: BULAN[p.b - 1], BULAN_ROMAWI: ROMAWI[p.b - 1], HARI: namaHari(t),
      KODE_VERIFIKASI: o.surat.kode_verifikasi || '', URL_VERIFIKASI: o.url || '',
      INSTITUSI_NAMA: i.instansi_nama || '', INSTITUSI_ALAMAT: i.instansi_alamat || '', INSTITUSI_KONTAK: i.instansi_kontak || '', INSTITUSI_KOTA: i.instansi_kota || '', INSTITUSI_KODE: i.instansi_kode || ''
    };
    (o.pejabat || []).forEach(function (x) {
      d['NAMA_PEJABAT_' + x.slot] = x.nama || ''; d['JABATAN_' + x.slot] = x.jabatan || ''; d['NIP_' + x.slot] = x.nip || '';
      if (x.slot === 1) { d.NAMA_PEJABAT = x.nama || ''; d.JABATAN_PEJABAT = x.jabatan || ''; d.NIP_PEJABAT = x.nip || ''; }
    });
    Object.keys(o.isian || {}).forEach(function (k) { var K = k.toUpperCase(); if (kategori(K) === 'baku' || kategori(K) === 'kustom') d[K] = o.isian[k]; });
    d.PERIHAL = o.surat.perihal || ''; d.TUJUAN = o.surat.tujuan || '';
    return d;
  }

  // ---------- naskah kaya: HTML editor -> blok -> HTML bersih ----------
  function lepasEntitas(t) { return t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&'); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function uraiHtml(html) {
    var blok = [], cur = null, gaya = { b: 0, i: 0, u: 0 }, tumpuk = [], daftar = null, lewati = 0;
    var token = String(html || '').replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').match(/<[^>]+>|[^<]+/g) || [];
    function baru(tipe) { cur = { tipe: tipe, runs: [] }; blok.push(cur); }
    token.forEach(function (tk) {
      if (tk.charAt(0) !== '<') {
        if (lewati) return;
        var t = lepasEntitas(tk);
        if (!t.replace(/\s/g, '') && !cur) return;
        if (!cur) baru(daftar || 'p');
        cur.runs.push({ t: t.replace(/\s+/g, ' '), b: gaya.b > 0, i: gaya.i > 0, u: gaya.u > 0 });
        return;
      }
      var tutup = tk.charAt(1) === '/', nama = ((tk.match(/^<\/?\s*([a-z0-9]+)/i) || [])[1] || '').toLowerCase();
      if (nama === 'script' || nama === 'style') { lewati = tutup ? 0 : 1; return; }
      var efek = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u' }[nama];
      if (efek) {
        if (!tutup) { var k = efek === 'b' && (/font-weight\s*:\s*(normal|400)/i.test(tk) || /docs-internal-guid/i.test(tk)) ? null : efek; tumpuk.push(k); if (k) gaya[k]++; }
        else { var kk = tumpuk.pop(); if (kk) gaya[kk]--; }
        return;
      }
      if (nama === 'ul' || nama === 'ol') { daftar = tutup ? null : nama; cur = null; return; }
      if (nama === 'li') { if (!tutup) baru(daftar || 'ul'); else cur = null; return; }
      if (nama === 'p' || nama === 'div' || /^h[1-6]$/.test(nama)) { if (daftar && cur) return; if (!tutup) baru('p'); else cur = null; return; }
      if (nama === 'br') cur = null;
    });
    return blok.filter(function (b) { return b.runs.some(function (r) { return r.t.trim(); }); }).map(function (b) {
      b.runs[0].t = b.runs[0].t.replace(/^\s+/, ''); var z = b.runs[b.runs.length - 1]; z.t = z.t.replace(/\s+$/, ''); return b;
    });
  }
  /** Susun ulang HTML hanya dari tag yang diizinkan (p, ul, ol, li, b, i, u). */
  function bersihHtml(html) {
    var o = '', buka = null;
    uraiHtml(html).forEach(function (b) {
      var isi = b.runs.map(function (r) { var t = esc(r.t); if (r.u) t = '<u>' + t + '</u>'; if (r.i) t = '<i>' + t + '</i>'; if (r.b) t = '<b>' + t + '</b>'; return t; }).join('');
      var d = b.tipe === 'p' ? null : b.tipe;
      if (buka !== d) { if (buka) o += '</' + buka + '>'; if (d) o += '<' + d + '>'; buka = d; }
      o += d ? '<li>' + isi + '</li>' : '<p>' + isi + '</p>';
    });
    return buka ? o + '</' + buka + '>' : o;
  }
  /** Kolom wajib yang masih kosong. */
  function belumTerisi(bidang, isian) {
    return (bidang || []).filter(function (b) {
      if (!b.wajib || b.kunci === 'PERIHAL' || b.kunci === 'TUJUAN') return false;
      var v = (isian || {})[b.kunci];
      if (b.tipe === 'daftar') return !v || !v.some(function (x) { return b.kolom.some(function (k) { return String(x[k.kunci] === undefined ? '' : x[k.kunci]).trim(); }); });
      if (b.tipe === 'naskah') return !uraiHtml(v).length;
      return String(v === undefined || v === null ? '' : v).trim() === '';
    });
  }
  function waNormal(v) { var s = String(v || '').replace(/\D/g, ''); if (!s) return ''; if (s.charAt(0) === '0') s = '62' + s.slice(1); else if (s.charAt(0) === '8') s = '62' + s; return s; }
  function benar(v) { return v === true || /^(true|ya|1|aktif)$/i.test(String(v)); }

  return {
    BULAN: BULAN, ROMAWI: ROMAWI, POLA: POLA, tglSah: tglSah, tglPanjang: tglPanjang, tglPendek: tglPendek, namaHari: namaHari, milidetik: milidetik, selisihHari: selisihHari,
    nomorSurat: nomorSurat, saring: saring, pindai: pindai, kategori: kategori, tebakTipe: tebakTipe, label: label, skema: skema, ribuan: ribuan, terbilang: terbilang, pengubah: pengubah,
    nilaiCetak: nilaiCetak, dataLengkap: dataLengkap, uraiHtml: uraiHtml, bersihHtml: bersihHtml, belumTerisi: belumTerisi, esc: esc, waNormal: waNormal, benar: benar
  };
})();
