/* Salinan otomatis dari backend/Logika.gs. Ubah di sana lalu jalankan node alat/bangun.js */
/**
 * Logika.gs - aturan bisnis SuratKilat (hak akses, validasi, alur surat).
 * Murni: hanya memakai CC.env (basis data, waktu, kunci, berkas, dokumen). Server memasang adaptor Sheets/Drive di Kode.gs,
 * mode demo di peramban memasang adaptor memori di demo.js. Berkas ini disalin ke frontend/js/logika.js oleh alat/bangun.js.
 */
var CC = { A: {}, env: null };
(function () {
  var A = CC.A, BATAS = 1000;
  var SEMUA = ['ADMIN', 'PIMPINAN', 'STAF'], ADMIN = ['ADMIN'], PIMPINAN = ['PIMPINAN'], AP = ['ADMIN', 'PIMPINAN'];
  var ENUM = {
    role: SEMUA, kategori: ['UNDANGAN', 'PERMOHONAN', 'PEMBERITAHUAN', 'LAINNYA'], sifat: ['BIASA', 'PENTING', 'SEGERA', 'RAHASIA']
  };
  function env() { return CC.env; }
  function galat(kode, pesan, fields) { var e = new Error(pesan); e.code = kode; if (fields) e.fields = fields; return e; }
  CC.galat = galat;
  function teks(v, maks) { return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, maks || 300); }
  function urai(v, def) { if (v && typeof v === 'object') return v; try { return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function hariIni() { return env().now().slice(0, 10); }
  function periksa(f) { if (Object.keys(f).length) throw galat('VALIDATION', 'Periksa kembali isian yang ditandai.', f); }
  function petaPengguna() { var o = {}; env().db.all('Users').forEach(function (u) { o[u.id] = u; }); return o; }
  function nama(peta, id) { return peta[id] ? peta[id].nama : ''; }
  function atur(k, def) { var r = env().db.get('Pengaturan', k); return r && r.nilai !== '' && r.nilai !== undefined ? String(r.nilai) : (def === undefined ? '' : def); }
  CC.atur = atur;
  function log(ctx, aksi, target, ket) { env().log({ waktu: env().now(), user_id: ctx.u ? ctx.u.id : '', nama: ctx.u ? ctx.u.nama : '', aksi: aksi, target_id: target || '', keterangan: teks(ket, 250) }); }
  function idBaru(tabel, awalan, tahun) {
    var pola = new RegExp('^' + awalan + '-' + tahun + '-(\\d+)$'), n = 0;
    env().db.all(tabel).forEach(function (r) { var m = pola.exec(r.id); if (m && +m[1] > n) n = +m[1]; });
    return function () { n++; return { id: awalan + '-' + tahun + '-' + ('000' + n).slice(-Math.max(4, String(n).length)), urut: n }; };
  }

  // ======================================================= pintu masuk
  CC.pengguna = function (token, sesi) {
    var t = env().token.baca(token); if (!t) return null;
    var u = env().db.get('Users', t.uid);
    if (!u || !M.benar(u.aktif)) return null;
    if (sesi && t.perbarui) sesi.tokenBaru = env().token.buat(u.id);
    return u;
  };
  CC.handle = function (req) {
    var a = A[req.action], ctx = { u: null, token: req.token }, sesi = {};
    try {
      if (!a) throw galat('NOT_FOUND', 'Aksi tidak dikenal.');
      if (!a.publik) {
        ctx.u = CC.pengguna(req.token, sesi);
        if (!ctx.u) throw galat('AUTH_REQUIRED', 'Sesi berakhir. Silakan masuk lagi.');
        if (M.benar(ctx.u.wajib_ganti) && !a.awal) throw galat('MUST_CHANGE', 'Ganti kata sandi sementara Anda terlebih dahulu.');
        if (a.roles && a.roles.indexOf(ctx.u.role) < 0) throw galat('FORBIDDEN', 'Anda tidak memiliki akses untuk tindakan ini.');
      }
      var res = { ok: true, data: a.fn(ctx, req.payload || {}) };
      if (sesi.tokenBaru) res.tokenBaru = sesi.tokenBaru;
      return res;
    } catch (e) {
      if (!e.code && env().catatGalat) env().catatGalat(req.action, e);
      return { ok: false, error: { code: e.code || 'SERVER', message: e.code ? e.message : 'Terjadi kesalahan di server: ' + e.message, fields: e.fields || null } };
    }
  };

  // ======================================================= autentikasi
  A['auth.login'] = {
    publik: true, tulis: true, fn: function (ctx, p) {
      var email = teks(p.email, 120).toLowerCase(), c = env().cache, kg = 'gagal_' + email, gagal = +(c.get(kg) || 0);
      if (!email || !p.sandi) throw galat('VALIDATION', 'Isi email dan kata sandi.');
      if (gagal >= 5) throw galat('LOCKED', 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.');
      var u = env().db.all('Users').filter(function (x) { return String(x.email).toLowerCase() === email; })[0];
      var ok = u && env().sama(env().hash(String(p.sandi), u.password_salt), u.password_hash);
      if (!ok) { c.put(kg, String(gagal + 1), 900); throw galat('LOGIN_FAILED', 'Email atau kata sandi salah.'); }
      if (!M.benar(u.aktif)) throw galat('LOGIN_FAILED', 'Akun Anda dinonaktifkan. Hubungi admin.');
      c.remove(kg); ctx.u = u; log(ctx, 'MASUK', u.id, '');
      return { token: env().token.buat(u.id), me: aku(u) };
    }
  };
  function aku(u) { return { id: u.id, nama: u.nama, email: u.email, no_wa: u.no_wa, role: u.role, divisi: u.divisi, jabatan: u.jabatan, kepala_divisi: M.benar(u.kepala_divisi), punya_pin: !!u.pin_hash, wajib_ganti: M.benar(u.wajib_ganti) }; }
  A['auth.boot'] = {
    awal: true, fn: function (ctx) {
      var u = ctx.u, pn = env().db.all('Users').filter(function (x) { return M.benar(x.aktif); });
      return {
        me: aku(u), versiData: env().versiData(), lencana: lencana(u),
        instansi: { nama: atur('instansi_nama'), kode: atur('instansi_kode'), alamat: atur('instansi_alamat'), kontak: atur('instansi_kontak'), kota: atur('instansi_kota') },
        setelan: { url_app: atur('url_app'), wajib_pin: atur('wajib_pin') === 'ya', sla_hari: +atur('sla_hari', '2') || 2 },
        pengguna: pn.map(function (x) { return { id: x.id, nama: x.nama, role: x.role, divisi: x.divisi, jabatan: x.jabatan, nip: x.nip || '', kepala_divisi: M.benar(x.kepala_divisi) }; }),
        jenis: env().db.all('Penomoran').map(function (x) { return { jenis: x.jenis, nama: x.nama_jenis }; })
      };
    }
  };
  A['sys.cek'] = { fn: function (ctx) { return { versiData: env().versiData(), lencana: lencana(ctx.u) }; } };
  function cekSandiKuat(s) { if (String(s || '').length < 8 || !/[A-Za-z]/.test(s) || !/\d/.test(s)) throw galat('VALIDATION', 'Kata sandi minimal 8 karakter, berisi huruf dan angka.', { baru: 'Minimal 8 karakter, huruf dan angka.' }); }
  A['auth.gantiSandi'] = {
    awal: true, tulis: true, fn: function (ctx, p) {
      var u = ctx.u;
      if (!env().sama(env().hash(String(p.lama || ''), u.password_salt), u.password_hash)) throw galat('VALIDATION', 'Kata sandi lama salah.', { lama: 'Kata sandi lama salah.' });
      cekSandiKuat(p.baru);
      if (p.lama === p.baru) throw galat('VALIDATION', 'Kata sandi baru harus berbeda.', { baru: 'Harus berbeda dari kata sandi lama.' });
      return env().kunci(function () {
        var garam = env().uuid();
        env().db.update('Users', u.id, { password_salt: garam, password_hash: env().hash(String(p.baru), garam), wajib_ganti: false });
        env().cabutSesi(u.id); log(ctx, 'GANTI_SANDI', u.id, '');
        return { token: env().token.buat(u.id) };
      });
    }
  };
  A['auth.keluarSemua'] = { tulis: true, fn: function (ctx) { return env().kunci(function () { env().cabutSesi(ctx.u.id); log(ctx, 'KELUAR_SEMUA', ctx.u.id, ''); return { token: env().token.buat(ctx.u.id) }; }); } };
  A['auth.aturPin'] = {
    roles: PIMPINAN, tulis: true, fn: function (ctx, p) {
      if (!env().sama(env().hash(String(p.sandi || ''), ctx.u.password_salt), ctx.u.password_hash)) throw galat('VALIDATION', 'Kata sandi salah.', { sandi: 'Kata sandi salah.' });
      if (!/^\d{6}$/.test(String(p.pin || ''))) throw galat('VALIDATION', 'PIN harus 6 angka.', { pin: 'PIN harus 6 angka.' });
      return env().kunci(function () { env().db.update('Users', ctx.u.id, { pin_hash: env().hash(String(p.pin), 'pin' + ctx.u.id) }); log(ctx, 'ATUR_PIN', ctx.u.id, ''); return { ok: true }; });
    }
  };
  function cekPin(u, pin) {
    if (atur('wajib_pin') !== 'ya') return;
    if (!u.pin_hash) throw galat('PIN_BELUM', 'Buat PIN persetujuan dulu di halaman Profil.');
    var c = env().cache, k = 'pin_' + u.id, n = +(c.get(k) || 0);
    if (n >= 5) throw galat('LOCKED', 'PIN terkunci 15 menit karena 5 kali salah.');
    if (!env().sama(env().hash(String(pin || ''), 'pin' + u.id), u.pin_hash)) { c.put(k, String(n + 1), 900); throw galat('PIN_SALAH', 'PIN salah. Sisa ' + (4 - n) + ' percobaan.'); }
    c.remove(k);
  }

  // ======================================================= hak lihat
  function sasaran(d, u) { return d.kepada === u.id || d.kepada === 'DIV:' + u.divisi; }
  function disposisiTerlihat(u) {
    var semua = env().db.all('Disposisi');
    if (u.role !== 'STAF') return semua;
    var grup = {}; semua.forEach(function (d) { if (sasaran(d, u)) grup[d.id] = 1; });
    return semua.filter(function (d) { return grup[d.id] || d.dari_user_id === u.id || grup[d.induk_id]; });
  }
  function masukTerlihat(u) {
    var semua = env().db.all('SuratMasuk');
    if (u.role !== 'STAF') return semua;
    var ids = {}; disposisiTerlihat(u).forEach(function (d) { ids[d.surat_id] = 1; });
    return semua.filter(function (s) { return ids[s.id]; });
  }
  function keluarTerlihat(u, peta) {
    var semua = env().db.all('SuratKeluar').filter(function (s) { return s.status !== 'DIHAPUS'; });
    if (u.role === 'ADMIN') return semua;
    if (u.role === 'PIMPINAN') return semua.filter(function (s) { return s.status !== 'DRAF' || s.dibuat_oleh === u.id; });
    return semua.filter(function (s) { var b = peta[s.dibuat_oleh]; return (s.status === 'DISETUJUI' || s.status === 'DIBATALKAN') && b && b.divisi === u.divisi; });
  }
  function barisMasuk(s, peta) {
    return { id: s.id, arah: 'masuk', no_agenda: s.no_agenda, no_surat: s.no_surat, tgl: s.tgl_terima, tgl_surat: s.tgl_surat, tgl_terima: s.tgl_terima, pengirim: s.pengirim, pihak: s.pengirim, perihal: s.perihal, kategori: s.kategori, sifat: s.sifat, status: s.status, file_nama: s.file_id ? s.file_nama || 'berkas' : '', file_tipe: s.file_id ? s.file_tipe : '', pencatat: nama(peta, s.dicatat_oleh), dibuat_pada: s.dibuat_pada };
  }
  function giliran(ttd) { for (var i = 0; i < ttd.length; i++) if (ttd[i].status !== 'SETUJU') return ttd[i]; return null; }
  function barisKeluar(s, peta, u) {
    var ttd = urai(s.penandatangan, []), g = giliran(ttd);
    return {
      id: s.id, arah: 'keluar', no_surat: s.no_surat, jenis: s.jenis, template_id: s.template_id, tujuan: s.tujuan, pihak: s.tujuan, perihal: s.perihal, status: s.status, tgl: String(s.disetujui_pada || s.dibuat_pada).slice(0, 10),
      catatan: s.catatan_pimpinan, ttd: ttd.map(function (t) { return { slot: t.slot, id: t.user_id, nama: t.nama || nama(peta, t.user_id), jabatan: t.jabatan || (peta[t.user_id] || {}).jabatan || '', status: t.status || '', waktu: t.waktu || '' }; }),
      giliranSaya: s.status === 'MENUNGGU_ACC' && !!g && g.user_id === u.id, pembuat_id: s.dibuat_oleh, pembuat: nama(peta, s.dibuat_oleh), pdf: s.pdf_status, dibuat_pada: s.dibuat_pada, diajukan_pada: s.diajukan_pada, disetujui_pada: s.disetujui_pada, kode: s.kode_verifikasi, alasan_batal: s.alasan_batal || ''
    };
  }
  function kunciCari(r) { return [r.no_surat, r.no_agenda, r.perihal, r.pihak].join(' ').toLowerCase(); }
  /** Saring + urut terbaru + batasi. Bila lebih=true, peramban mengirim saringan ke server. */
  function halaman(rows, p, maks) {
    var pakai = p && Object.keys(p).some(function (k) { return p[k]; });
    if (pakai) { rows.forEach(function (r) { r.kunci = kunciCari(r); }); rows = M.saring(rows, p); }
    rows.sort(function (a, b) { return a.tgl < b.tgl ? 1 : a.tgl > b.tgl ? -1 : (a.dibuat_pada < b.dibuat_pada ? 1 : -1); });
    var potong = rows.slice(0, maks || BATAS); potong.forEach(function (r) { delete r.kunci; });
    return { rows: potong, total: rows.length, lebih: rows.length > potong.length };
  }

  // ======================================================= surat masuk
  A['suratMasuk.list'] = { fn: function (ctx, p) { var peta = petaPengguna(); return halaman(masukTerlihat(ctx.u).filter(function (s) { return !p.id || s.id === p.id; }).map(function (s) { return barisMasuk(s, peta); }), p); } };
  function isiMasuk(p) {
    var d = { no_surat: teks(p.no_surat, 120), tgl_surat: teks(p.tgl_surat, 10), tgl_terima: teks(p.tgl_terima, 10), pengirim: teks(p.pengirim, 200), perihal: teks(p.perihal, 300), kategori: teks(p.kategori, 20), sifat: teks(p.sifat, 20) }, f = {}, h = hariIni();
    ['no_surat', 'pengirim', 'perihal'].forEach(function (k) { if (!d[k]) f[k] = 'Wajib diisi.'; });
    if (!M.tglSah(d.tgl_surat)) f.tgl_surat = 'Pilih tanggal surat.'; else if (d.tgl_surat > h) f.tgl_surat = 'Tanggal surat tidak boleh melampaui hari ini.';
    if (!M.tglSah(d.tgl_terima)) f.tgl_terima = 'Pilih tanggal terima.'; else if (d.tgl_terima > h) f.tgl_terima = 'Tanggal terima tidak boleh melampaui hari ini.'; else if (!f.tgl_surat && d.tgl_terima < d.tgl_surat) f.tgl_terima = 'Tidak boleh mendahului tanggal surat.';
    if (ENUM.kategori.indexOf(d.kategori) < 0) f.kategori = 'Pilih kategori.';
    if (ENUM.sifat.indexOf(d.sifat) < 0) f.sifat = 'Pilih sifat surat.';
    periksa(f); return d;
  }
  A['suratMasuk.create'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      var d = isiMasuk(p);
      return env().kunci(function () {
        var now = env().now(), th = now.slice(0, 4), b = idBaru('SuratMasuk', 'SM', th)();
        d.id = b.id; d.no_agenda = 'AGD-' + th + '/' + b.id.split('-')[2]; d.status = 'BARU'; d.dicatat_oleh = ctx.u.id; d.dibuat_pada = now; d.file_id = ''; d.file_nama = ''; d.file_tipe = '';
        env().db.insert('SuratMasuk', [d]); log(ctx, 'CATAT_SURAT_MASUK', d.id, d.no_surat + ' dari ' + d.pengirim);
        beri(env().db.all('Users').filter(function (x) { return x.role === 'PIMPINAN' && M.benar(x.aktif) && (d.sifat === 'SEGERA' || d.sifat === 'PENTING'); }), 'Surat masuk ' + d.sifat.toLowerCase() + ': ' + d.perihal, 'Dari ' + d.pengirim + ' (' + d.no_surat + '). Menunggu disposisi Anda.', '#/masuk/' + d.id);
        return barisMasuk(d, petaPengguna());
      });
    }
  };
  function ambilMasuk(id) { var s = env().db.get('SuratMasuk', teks(id, 40)); if (!s) throw galat('NOT_FOUND', 'Surat masuk tidak ditemukan.'); return s; }
  A['suratMasuk.update'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      var d = isiMasuk(p);
      return env().kunci(function () { var s = ambilMasuk(p.id); if (s.status === 'SELESAI') throw galat('CONFLICT', 'Surat yang sudah selesai tidak dapat diubah.'); env().db.update('SuratMasuk', s.id, d); log(ctx, 'UBAH_SURAT_MASUK', s.id, d.no_surat); return barisMasuk(ambilMasuk(s.id), petaPengguna()); });
    }
  };
  A['suratMasuk.selesai'] = {
    roles: PIMPINAN, tulis: true, fn: function (ctx, p) {
      return env().kunci(function () { var s = ambilMasuk(p.id); if (s.status !== 'BARU') throw galat('CONFLICT', 'Hanya surat baru yang dapat diselesaikan tanpa disposisi.'); env().db.update('SuratMasuk', s.id, { status: 'SELESAI' }); log(ctx, 'SELESAI_TANPA_DISPOSISI', s.id, s.perihal); return { id: s.id, status: 'SELESAI' }; });
    }
  };
  var TIPE = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
  A['suratMasuk.upload'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      var s = ambilMasuk(p.id), tipe = String(p.tipe || ''), b64 = String(p.b64 || '');
      if (!TIPE[tipe]) throw galat('VALIDATION', 'Berkas harus PDF, JPG, atau PNG.');
      if (!b64 || b64.length > 14000000) throw galat('VALIDATION', 'Ukuran berkas maksimal 10 MB.');
      if (!/^(JVBER|\/9j\/|iVBORw0KGgo)/.test(b64)) throw galat('VALIDATION', 'Isi berkas tidak sesuai dengan jenisnya.');
      var nm = teks(p.nama, 120).replace(/[\\\/:*?"<>|]/g, '_') || ('surat.' + TIPE[tipe]), fid = env().berkas.simpan({ nama: s.id + ' - ' + nm, tipe: tipe, b64: b64, folder: 'MASUK' });
      return env().kunci(function () { env().db.update('SuratMasuk', s.id, { file_id: fid, file_nama: nm, file_tipe: tipe }); log(ctx, 'UNGGAH_BERKAS', s.id, nm); return { id: s.id, file_nama: nm, file_tipe: tipe }; });
    }
  };
  A['berkas.ambil'] = {
    fn: function (ctx, p) {
      var peta = petaPengguna(), id = teks(p.id, 40), s;
      if (p.jenis === 'masuk') { s = masukTerlihat(ctx.u).filter(function (x) { return x.id === id; })[0]; }
      else { s = keluarTerlihat(ctx.u, peta).filter(function (x) { return x.id === id; })[0]; }
      if (!s) throw galat('FORBIDDEN', 'Berkas tidak ditemukan atau bukan hak akses Anda.');
      if (!s.file_id) throw galat('NOT_FOUND', 'Berkas belum tersedia.');
      var f = env().berkas.baca(s.file_id);
      return { nama: p.jenis === 'masuk' ? s.file_nama : (String(s.no_surat).replace(/[\\\/]/g, '-') + '.pdf'), tipe: f.tipe, b64: f.b64 };
    }
  };

  // ======================================================= surat keluar
  A['suratKeluar.list'] = { roles: AP, fn: function (ctx, p) { var peta = petaPengguna(); return halaman(keluarTerlihat(ctx.u, peta).map(function (s) { return barisKeluar(s, peta, ctx.u); }), p); } };
  function ambilKeluar(id) { var s = env().db.get('SuratKeluar', teks(id, 40)); if (!s || s.status === 'DIHAPUS') throw galat('NOT_FOUND', 'Surat keluar tidak ditemukan.'); return s; }
  A['suratKeluar.get'] = {
    roles: AP, fn: function (ctx, p) {
      var peta = petaPengguna(), s = ambilKeluar(p.id);
      if (!keluarTerlihat(ctx.u, peta).some(function (x) { return x.id === s.id; })) throw galat('FORBIDDEN', 'Draf ini milik pengguna lain.');
      return { surat: barisKeluar(s, peta, ctx.u), isian: urai(env().db.berat('SuratKeluar', s.id, 'data_isian'), {}) };
    }
  };
  function siapkanKeluar(ctx, p, kirim) {
    var t = env().db.get('Template', teks(p.template_id, 40)); if (!t) throw galat('VALIDATION', 'Template tidak ditemukan.');
    if (!M.benar(t.aktif)) throw galat('VALIDATION', 'Template ini sudah dinonaktifkan. Pilih template lain.');
    var bidang = urai(t.daftar_placeholder, []), slot = urai(t.slot, [{ slot: 1, label: 'Penandatangan' }]), f = {}, isian = {}, masuk = p.isian || {};
    bidang.forEach(function (b) {
      if (b.kunci === 'PERIHAL' || b.kunci === 'TUJUAN') return;
      var v = masuk[b.kunci];
      if (v === undefined || v === null) return;
      if (b.tipe === 'daftar') { isian[b.kunci] = (Array.isArray(v) ? v : []).slice(0, 200).map(function (r) { var o = {}; b.kolom.forEach(function (k) { o[k.kunci] = teks((r || {})[k.kunci], 500); }); return o; }); }
      else if (b.tipe === 'naskah') isian[b.kunci] = M.bersihHtml(String(v).slice(0, 30000));
      else isian[b.kunci] = teks(v, b.tipe === 'area' ? 3000 : 500);
    });
    var d = { template_id: t.id, template_versi: t.versi, jenis: t.jenis, tujuan: teks(p.tujuan, 300), perihal: teks(p.perihal, 300) };
    var pilih = p.penandatangan || {}, ttd = slot.map(function (s) { var id = teks(pilih[s.slot], 40), u = id ? env().db.get('Users', id) : null; if (u && (u.role !== 'PIMPINAN' || !M.benar(u.aktif))) u = null; return { slot: s.slot, user_id: u ? u.id : '', status: '' }; });
    if (kirim) {
      if (!d.tujuan) f.TUJUAN = 'Wajib diisi.'; if (!d.perihal) f.PERIHAL = 'Wajib diisi.';
      M.belumTerisi(bidang, isian).forEach(function (b) { f[b.kunci] = 'Wajib diisi.'; });
      ttd.forEach(function (x) { if (!x.user_id) f['TTD_' + x.slot] = 'Pilih penandatangan.'; });
      periksa(f);
    } else if (!d.perihal) d.perihal = '(Tanpa perihal)';
    var js = JSON.stringify(isian); if (js.length > 49000) throw galat('VALIDATION', 'Isi surat terlalu panjang. Ringkas atau pindahkan sebagian ke lampiran.');
    d.data_isian = js; d.ttd = ttd; return d;
  }
  A['suratKeluar.saveDraft'] = {
    roles: AP, tulis: true, fn: function (ctx, p) {
      var d = siapkanKeluar(ctx, p, !!p.kirim), ttd = d.ttd; delete d.ttd;
      return env().kunci(function () {
        var now = env().now(), id = teks(p.id, 40);
        d.penandatangan = JSON.stringify(ttd); d.penandatangan_id = ttd[0] ? ttd[0].user_id : ''; d.catatan_pimpinan = ''; d.status = p.kirim ? 'MENUNGGU_ACC' : 'DRAF'; d.diajukan_pada = p.kirim ? now : '';
        if (id) {
          var s = ambilKeluar(id); bolehUbah(ctx.u, s); env().db.update('SuratKeluar', id, d);
        } else {
          id = idBaru('SuratKeluar', 'SK', now.slice(0, 4))().id;
          d.id = id; d.no_surat = ''; d.dibuat_oleh = ctx.u.id; d.dibuat_pada = now; d.file_id = ''; d.pdf_status = ''; d.kode_verifikasi = ''; d.hash_pdf = ''; d.disetujui_pada = ''; d.alasan_batal = '';
          env().db.insert('SuratKeluar', [d]);
        }
        log(ctx, p.kirim ? 'AJUKAN_SURAT' : 'SIMPAN_DRAF', id, d.perihal);
        if (p.kirim) beriTtd(ttd, d, id);
        return { id: id, status: d.status, baris: barisKeluar(ambilKeluar(id), petaPengguna(), ctx.u) };
      });
    }
  };
  function beriTtd(ttd, d, id) { var g = giliran(ttd), u = g && env().db.get('Users', g.user_id); if (u) beri([u], 'Menunggu persetujuan: ' + d.perihal, 'Surat keluar untuk ' + d.tujuan + ' menunggu persetujuan Anda.', '#/keluar/' + id); }
  function bolehUbah(u, s) {
    if (s.status !== 'DRAF' && s.status !== 'DITOLAK') throw galat('CONFLICT', 'Surat ini sudah diajukan atau terbit sehingga tidak dapat diubah.');
    if (s.dibuat_oleh !== u.id && u.role !== 'ADMIN') throw galat('FORBIDDEN', 'Draf ini milik pengguna lain.');
  }
  A['suratKeluar.submit'] = {
    roles: AP, tulis: true, fn: function (ctx, p) {
      var s = ambilKeluar(p.id), pilih = {}; bolehUbah(ctx.u, s);
      urai(s.penandatangan, []).forEach(function (x) { pilih[x.slot] = x.user_id; });
      return A['suratKeluar.saveDraft'].fn(ctx, { id: s.id, template_id: s.template_id, tujuan: s.tujuan, perihal: s.perihal, isian: urai(env().db.berat('SuratKeluar', s.id, 'data_isian'), {}), penandatangan: pilih, kirim: true });
    }
  };
  A['suratKeluar.tarik'] = {
    roles: AP, tulis: true, fn: function (ctx, p) {
      return env().kunci(function () {
        var s = ambilKeluar(p.id); if (s.status !== 'MENUNGGU_ACC') throw galat('CONFLICT', 'Hanya surat yang menunggu persetujuan yang dapat ditarik.');
        if (s.dibuat_oleh !== ctx.u.id && ctx.u.role !== 'ADMIN') throw galat('FORBIDDEN', 'Hanya pembuat surat yang dapat menariknya.');
        var ttd = urai(s.penandatangan, []).map(function (x) { return { slot: x.slot, user_id: x.user_id, status: '' }; });
        env().db.update('SuratKeluar', s.id, { status: 'DRAF', penandatangan: JSON.stringify(ttd), diajukan_pada: '' }); log(ctx, 'TARIK_SURAT', s.id, s.perihal); return { id: s.id, status: 'DRAF' };
      });
    }
  };
  A['suratKeluar.hapus'] = { roles: AP, tulis: true, fn: function (ctx, p) { return env().kunci(function () { var s = ambilKeluar(p.id); bolehUbah(ctx.u, s); env().db.update('SuratKeluar', s.id, { status: 'DIHAPUS' }); log(ctx, 'HAPUS_DRAF', s.id, s.perihal); return { id: s.id }; }); } };
  A['suratKeluar.reject'] = {
    roles: PIMPINAN, tulis: true, fn: function (ctx, p) {
      var cat = teks(p.catatan, 1000); if (cat.length < 3) throw galat('VALIDATION', 'Tulis alasan penolakan.', { catatan: 'Wajib diisi agar pembuat surat tahu apa yang harus diperbaiki.' });
      return env().kunci(function () {
        var s = ambilKeluar(p.id), ttd = urai(s.penandatangan, []), g = giliran(ttd);
        if (s.status !== 'MENUNGGU_ACC') throw galat('CONFLICT', 'Surat ini tidak sedang menunggu persetujuan.');
        if (!g || g.user_id !== ctx.u.id) throw galat('FORBIDDEN', 'Surat ini bukan giliran persetujuan Anda.');
        ttd = ttd.map(function (x) { return { slot: x.slot, user_id: x.user_id, status: '' }; });
        env().db.update('SuratKeluar', s.id, { status: 'DITOLAK', catatan_pimpinan: cat, penandatangan: JSON.stringify(ttd) }); log(ctx, 'TOLAK_SURAT', s.id, cat);
        beri([env().db.get('Users', s.dibuat_oleh)], 'Perlu revisi: ' + s.perihal, 'Ditolak oleh ' + ctx.u.nama + '. Catatan: ' + cat, '#/keluar/' + s.id);
        return { id: s.id, status: 'DITOLAK' };
      });
    }
  };
  A['suratKeluar.approve'] = {
    roles: PIMPINAN, tulis: true, fn: function (ctx, p) {
      cekPin(ctx.u, p.pin);
      if (!/^https?:\/\//.test(atur('url_app'))) throw galat('SETUP', 'Alamat aplikasi belum diisi. Minta admin membuka menu Pengaturan, tab Instansi.');
      return env().kunci(function () {
        var s = ambilKeluar(p.id), ttd = urai(s.penandatangan, []), g = giliran(ttd), now = env().now(), cat = teks(p.catatan, 1000);
        if (s.status !== 'MENUNGGU_ACC') throw galat('CONFLICT', s.status === 'DISETUJUI' ? 'Surat ini sudah disetujui.' : 'Surat ini tidak sedang menunggu persetujuan.');
        if (!g || g.user_id !== ctx.u.id) throw galat('FORBIDDEN', 'Surat ini bukan giliran persetujuan Anda.');
        g.status = 'SETUJU'; g.waktu = now; g.nama = ctx.u.nama; g.jabatan = ctx.u.jabatan; g.nip = ctx.u.nip || '';
        if (giliran(ttd)) {
          env().db.update('SuratKeluar', s.id, { penandatangan: JSON.stringify(ttd), catatan_pimpinan: cat || s.catatan_pimpinan }); log(ctx, 'SETUJUI_SURAT', s.id, 'Slot ' + g.slot); beriTtd(ttd, s, s.id);
          return { id: s.id, status: 'MENUNGGU_ACC', berikut: nama(petaPengguna(), giliran(ttd).user_id) };
        }
        var n = env().db.get('Penomoran', s.jenis); if (!n) throw galat('SETUP', 'Format nomor untuk jenis ' + s.jenis + ' belum diatur.');
        var th = +now.slice(0, 4), urut = (+n.tahun === th ? +n.nomor_terakhir || 0 : 0) + 1;
        var no = M.nomorSurat(n.format, { tanggal: now, urut: urut, kode: n.kode, instansi: atur('instansi_kode'), digit: n.digit });
        env().db.update('Penomoran', n.jenis, { tahun: th, nomor_terakhir: urut });
        var kode = (env().uuid() + env().uuid()).replace(/-/g, '').slice(0, 26);
        env().db.update('SuratKeluar', s.id, { status: 'DISETUJUI', no_surat: no, kode_verifikasi: kode, penandatangan: JSON.stringify(ttd), catatan_pimpinan: cat, disetujui_pada: now, pdf_status: 'ANTRE' });
        log(ctx, 'SETUJUI_SURAT', s.id, no);
        beri([env().db.get('Users', s.dibuat_oleh)], 'Disetujui: ' + s.perihal, 'Nomor surat ' + no + ' sudah terbit. PDF dapat diunduh di aplikasi.', '#/keluar/' + s.id);
        return { id: s.id, status: 'DISETUJUI', no_surat: no, kode: kode };
      });
    }
  };
  /** Membuat PDF di luar kunci dan di luar respons persetujuan. Dipanggil peramban sesaat setelah ACC, cadangannya pemicu berkala. */
  A['suratKeluar.render'] = {
    roles: AP, tulis: true, fn: function (ctx, p) { return CC.terbitkanPdf(teks(p.id, 40)); }
  };
  CC.terbitkanPdf = function (id) {
    var klaim = env().kunci(function () {
      var s = ambilKeluar(id); if (s.status !== 'DISETUJUI') throw galat('CONFLICT', 'Surat belum disetujui.');
      if (s.pdf_status === 'SIAP') return null;
      var m = /^PROSES\|(.+)$/.exec(s.pdf_status); if (m && M.milidetik(env().now()) - M.milidetik(m[1]) < 240000) return null;
      env().db.update('SuratKeluar', id, { pdf_status: 'PROSES|' + env().now() }); return 1;
    });
    if (!klaim) return { id: id, pdf: String(ambilKeluar(id).pdf_status).split('|')[0] };
    var hasil, er = null;
    try { hasil = env().dok.terbit(CC.paketDokumen(id)); } catch (e) { er = e; if (env().catatGalat) env().catatGalat('render ' + id, e); }
    env().kunci(function () { env().db.update('SuratKeluar', id, er ? { pdf_status: 'GAGAL' } : { pdf_status: 'SIAP', file_id: hasil.file_id, hash_pdf: hasil.hash }); });
    if (er) throw galat('PDF', 'PDF gagal dibuat: ' + er.message + ' Nomor surat tetap aman, coba buat ulang.');
    return { id: id, pdf: 'SIAP' };
  };
  CC.paketDokumen = function (id) {
    var s = ambilKeluar(id), t = env().db.get('Template', s.template_id), inst = {}, peta = petaPengguna();
    if (!t) throw galat('NOT_FOUND', 'Template surat ini sudah tidak ada.');
    ['nama', 'kode', 'alamat', 'kontak', 'kota'].forEach(function (k) { inst['instansi_' + k] = atur('instansi_' + k); });
    var url = atur('url_app').replace(/\/+$/, '') + '/verifikasi/?kode=' + s.kode_verifikasi;
    var isian = urai(env().db.berat('SuratKeluar', id, 'data_isian'), {}), bidang = urai(t.daftar_placeholder, []);
    var pejabat = urai(s.penandatangan, []).map(function (x) { var u = peta[x.user_id] || {}; return { slot: x.slot, nama: x.nama || u.nama, jabatan: x.jabatan || u.jabatan, nip: x.nip || u.nip }; });
    return { surat: s, template: t, bidang: bidang, url: url, logo: atur('logo'), data: M.dataLengkap({ surat: s, isian: isian, pejabat: pejabat, institusi: inst, tanggal: s.disetujui_pada, url: url }) };
  };
  A['suratKeluar.batalkan'] = {
    roles: PIMPINAN, tulis: true, fn: function (ctx, p) {
      var al = teks(p.alasan, 500); if (al.length < 5) throw galat('VALIDATION', 'Tulis alasan pembatalan.', { alasan: 'Minimal 5 karakter.' });
      return env().kunci(function () { var s = ambilKeluar(p.id); if (s.status !== 'DISETUJUI') throw galat('CONFLICT', 'Hanya surat yang sudah terbit yang dapat dibatalkan.'); env().db.update('SuratKeluar', s.id, { status: 'DIBATALKAN', alasan_batal: al }); log(ctx, 'BATALKAN_SURAT', s.id, s.no_surat + ': ' + al); beri([env().db.get('Users', s.dibuat_oleh)], 'Surat dibatalkan: ' + s.no_surat, al, '#/keluar/' + s.id); return { id: s.id, status: 'DIBATALKAN' }; });
    }
  };

  // ======================================================= disposisi
  function barisDisposisi(d, peta, surat, u) {
    var s = surat[d.surat_id] || {}, k = String(d.kepada), untuk = k.indexOf('DIV:') === 0 ? 'Divisi ' + k.slice(4) : nama(peta, k);
    return { id: d.id, grup: d.grup, induk_id: d.induk_id, surat_id: d.surat_id, perihal: s.perihal || '', no_surat: s.no_surat || '', pihak: s.pengirim || '', sifat: s.sifat || '', dari_id: d.dari_user_id, dari: nama(peta, d.dari_user_id), dari_jabatan: (peta[d.dari_user_id] || {}).jabatan || '', kepada: k, kepada_nama: untuk, instruksi: d.instruksi, batas_waktu: d.batas_waktu, status: d.status, catatan: d.catatan_tindak_lanjut, oleh: nama(peta, d.diproses_oleh), untukSaya: sasaran(d, u), dariSaya: d.dari_user_id === u.id, dibuat_pada: d.dibuat_pada, selesai_pada: d.selesai_pada, tgl: d.dibuat_pada };
  }
  A['disposisi.list'] = {
    fn: function (ctx, p) {
      var peta = petaPengguna(), surat = {}; env().db.all('SuratMasuk').forEach(function (s) { surat[s.id] = s; });
      var rows = disposisiTerlihat(ctx.u); if (p.surat_id) rows = rows.filter(function (d) { return d.surat_id === p.surat_id; }); if (p.id) rows = rows.filter(function (d) { return d.id === p.id; });
      return halaman(rows.map(function (d) { return barisDisposisi(d, peta, surat, ctx.u); }), { q: p.q });
    }
  };
  function siapkanDisposisi(p, bolehKepada) {
    var f = {}, ins = teks(p.instruksi, 1000), bw = teks(p.batas_waktu, 10), kp = (p.kepada || []).map(function (x) { return teks(x, 80); }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    if (!kp.length) f.kepada = 'Pilih minimal satu penerima.';
    if (!ins) f.instruksi = 'Tulis instruksi untuk penerima.';
    if (!M.tglSah(bw)) f.batas_waktu = 'Pilih batas waktu.'; else if (bw < hariIni()) f.batas_waktu = 'Batas waktu tidak boleh sudah lewat.';
    var aktif = env().db.all('Users').filter(function (u) { return M.benar(u.aktif); });
    kp.forEach(function (k) {
      var ada = k.indexOf('DIV:') === 0 ? aktif.some(function (u) { return u.divisi === k.slice(4); }) : aktif.some(function (u) { return u.id === k; });
      if (!ada || (bolehKepada && !bolehKepada(k))) f.kepada = 'Ada penerima yang tidak tersedia untuk Anda.';
    });
    periksa(f); return { instruksi: ins, batas_waktu: bw, kepada: kp };
  }
  function tulisDisposisi(ctx, s, d, induk) {
    var now = env().now(), buat = idBaru('Disposisi', 'DSP', now.slice(0, 4)), grup = env().uuid().slice(0, 8);
    var rows = d.kepada.map(function (k) { return { id: buat().id, grup: grup, surat_id: s.id, induk_id: induk || '', dari_user_id: ctx.u.id, kepada: k, instruksi: d.instruksi, batas_waktu: d.batas_waktu, status: 'TERKIRIM', catatan_tindak_lanjut: '', diproses_oleh: '', dibuat_pada: now, selesai_pada: '' }; });
    env().db.insert('Disposisi', rows); env().db.update('SuratMasuk', s.id, { status: 'DIDISPOSISI' });
    var aktif = env().db.all('Users').filter(function (u) { return M.benar(u.aktif); }), dapat = {};
    d.kepada.forEach(function (k) { aktif.forEach(function (u) { if ((u.id === k || 'DIV:' + u.divisi === k) && u.id !== ctx.u.id) dapat[u.id] = u; }); });
    beri(Object.keys(dapat).map(function (k) { return dapat[k]; }), 'Disposisi baru: ' + s.perihal, 'Dari ' + ctx.u.nama + '. Instruksi: ' + d.instruksi + '. Batas waktu ' + M.tglPanjang(d.batas_waktu) + '.', '#/disposisi/' + rows[0].id);
    return rows;
  }
  A['disposisi.create'] = {
    roles: PIMPINAN, tulis: true, fn: function (ctx, p) {
      var d = siapkanDisposisi(p, function (k) { return k !== ctx.u.id; });
      return env().kunci(function () { var s = ambilMasuk(p.surat_id), r = tulisDisposisi(ctx, s, d); log(ctx, 'BUAT_DISPOSISI', s.id, d.kepada.length + ' penerima'); return { surat_id: s.id, jumlah: r.length }; });
    }
  };
  A['disposisi.teruskan'] = {
    roles: ['PIMPINAN', 'STAF'], tulis: true, fn: function (ctx, p) {
      var u = ctx.u, ind = env().db.get('Disposisi', teks(p.id, 40)); if (!ind) throw galat('NOT_FOUND', 'Disposisi tidak ditemukan.');
      if (!sasaran(ind, u)) throw galat('FORBIDDEN', 'Disposisi ini bukan untuk Anda.');
      if (u.role === 'STAF' && !M.benar(u.kepala_divisi)) throw galat('FORBIDDEN', 'Hanya kepala divisi yang dapat meneruskan disposisi.');
      if (ind.status === 'SELESAI') throw galat('CONFLICT', 'Disposisi ini sudah selesai.');
      var d = siapkanDisposisi(p, function (k) { if (k === u.id) return false; if (u.role === 'PIMPINAN') return true; var t = env().db.get('Users', k); return !!t && t.divisi === u.divisi; });
      return env().kunci(function () { var s = ambilMasuk(ind.surat_id); tulisDisposisi(ctx, s, d, ind.id); if (ind.status !== 'DIKERJAKAN') env().db.update('Disposisi', ind.id, { status: 'DIKERJAKAN', diproses_oleh: u.id }); log(ctx, 'TERUSKAN_DISPOSISI', ind.id, d.kepada.length + ' penerima'); return { surat_id: s.id }; });
    }
  };
  var URUT = { TERKIRIM: 0, DIBACA: 1, DIKERJAKAN: 2, SELESAI: 3 };
  A['disposisi.update'] = {
    roles: ['PIMPINAN', 'STAF'], tulis: true, fn: function (ctx, p) {
      var st = String(p.status || ''), cat = teks(p.catatan, 1500);
      if (URUT[st] === undefined || st === 'TERKIRIM') throw galat('VALIDATION', 'Status tidak dikenal.');
      if (st === 'SELESAI' && cat.length < 3) throw galat('VALIDATION', 'Tulis catatan tindak lanjut.', { catatan: 'Jelaskan singkat apa yang sudah dilakukan.' });
      return env().kunci(function () {
        var d = env().db.get('Disposisi', teks(p.id, 40)); if (!d) throw galat('NOT_FOUND', 'Disposisi tidak ditemukan.');
        if (!sasaran(d, ctx.u)) throw galat('FORBIDDEN', 'Disposisi ini bukan untuk Anda.');
        if (URUT[st] <= URUT[d.status]) return { id: d.id, status: d.status, surat_id: d.surat_id };
        var ubah = { status: st, diproses_oleh: ctx.u.id }; if (st === 'SELESAI') { ubah.catatan_tindak_lanjut = cat; ubah.selesai_pada = env().now(); }
        env().db.update('Disposisi', d.id, ubah);
        if (st === 'SELESAI') {
          var sisa = env().db.all('Disposisi').some(function (x) { return x.surat_id === d.surat_id && x.status !== 'SELESAI'; });
          if (!sisa) env().db.update('SuratMasuk', d.surat_id, { status: 'SELESAI' });
          beri([env().db.get('Users', d.dari_user_id)], 'Disposisi selesai: ' + ambilMasuk(d.surat_id).perihal, ctx.u.nama + ': ' + cat, '#/masuk/' + d.surat_id);
        }
        if (st !== 'DIBACA') log(ctx, 'DISPOSISI_' + st, d.id, cat);
        return { id: d.id, status: st, surat_id: d.surat_id };
      });
    }
  };

  // ======================================================= template
  function barisTemplate(t, detail) { return { id: t.id, nama: t.nama, jenis: t.jenis, aktif: M.benar(t.aktif), versi: +t.versi || 1, bidang: urai(t.daftar_placeholder, []), slot: urai(t.slot, []), diperbarui_pada: t.diperbarui_pada, doc_id: detail ? t.doc_id : undefined }; }
  A['template.list'] = { roles: AP, fn: function (ctx) { return env().db.all('Template').map(function (t) { return barisTemplate(t, ctx.u.role === 'ADMIN'); }); } };
  A['template.get'] = { roles: AP, fn: function (ctx, p) { var t = env().db.get('Template', teks(p.id, 40)); if (!t) throw galat('NOT_FOUND', 'Template tidak ditemukan.'); return { id: t.id, html: env().db.berat('Template', t.id, 'pratinjau') }; } };
  function simpanTemplate(ctx, p, hasil) {
    var penanda = M.pindai(hasil.teks); if (!penanda.length) throw galat('VALIDATION', 'Tidak ada placeholder {{...}} di dokumen ini. Tulis misalnya {{NAMA}} di bagian yang ingin diisi.');
    return env().kunci(function () {
      var id = teks(p.id, 40), lama = id ? env().db.get('Template', id) : null, jenis = teks(p.jenis, 20) || (lama && lama.jenis);
      if (!env().db.get('Penomoran', jenis)) throw galat('VALIDATION', 'Pilih jenis surat.', { jenis: 'Pilih jenis surat.' });
      var nm = teks(p.nama, 120) || (lama && lama.nama); if (!nm) throw galat('VALIDATION', 'Isi nama template.', { nama: 'Wajib diisi.' });
      var sk = M.skema(penanda, lama ? { bidang: urai(lama.daftar_placeholder, []), slot: urai(lama.slot, []) } : null);
      var d = { nama: nm, jenis: jenis, doc_id: hasil.doc_id, versi: lama ? (+lama.versi || 1) + 1 : 1, slot: JSON.stringify(sk.slot), daftar_placeholder: JSON.stringify(sk.bidang), diperbarui_pada: env().now(), pratinjau: String(hasil.html || '').slice(0, 48000) };
      if (lama) env().db.update('Template', id, d);
      else { var n = 0; env().db.all('Template').forEach(function (t) { var m = /^TPL-(\d+)$/.exec(t.id); if (m && +m[1] > n) n = +m[1]; }); id = 'TPL-' + ('00' + (n + 1)).slice(-3); d.id = id; d.aktif = true; env().db.insert('Template', [d]); }
      log(ctx, 'PINDAI_TEMPLATE', id, nm + ', ' + sk.bidang.length + ' kolom');
      return { template: barisTemplate(env().db.get('Template', id), true), hilang: sk.hilang, jumlah: penanda.length };
    });
  }
  A['template.scan'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      var url = teks(p.url, 300); if (!url && p.id) { var t = env().db.get('Template', teks(p.id, 40)); url = t ? t.doc_id : ''; }
      return simpanTemplate(ctx, p, env().dok.pindai(url));
    }
  };
  A['template.unggah'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      if (!/^UEsD/.test(String(p.b64 || ''))) throw galat('VALIDATION', 'Berkas harus dokumen Word (.docx).');
      if (String(p.b64).length > 14000000) throw galat('VALIDATION', 'Ukuran berkas maksimal 10 MB.');
      return simpanTemplate(ctx, p, env().dok.unggah({ nama: teks(p.nama, 120) || 'Template', b64: p.b64 }));
    }
  };
  A['template.save'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      return env().kunci(function () {
        var t = env().db.get('Template', teks(p.id, 40)); if (!t) throw galat('NOT_FOUND', 'Template tidak ditemukan.');
        var d = {}, tipeOk = ['teks', 'area', 'naskah', 'tanggal', 'angka', 'pilihan'];
        if (p.nama !== undefined) { d.nama = teks(p.nama, 120); if (!d.nama) throw galat('VALIDATION', 'Isi nama template.', { nama: 'Wajib diisi.' }); }
        if (p.jenis !== undefined) { if (!env().db.get('Penomoran', p.jenis)) throw galat('VALIDATION', 'Jenis surat tidak dikenal.'); d.jenis = p.jenis; }
        if (p.aktif !== undefined) d.aktif = !!p.aktif;
        if (p.bidang) {
          var baru = {}; p.bidang.forEach(function (b) { baru[b.kunci] = b; });
          d.daftar_placeholder = JSON.stringify(urai(t.daftar_placeholder, []).map(function (b) {
            var n = baru[b.kunci]; if (!n) return b; b.label = teks(n.label, 80) || b.label; b.wajib = !!n.wajib; b.bantu = teks(n.bantu, 160);
            if (b.tipe !== 'daftar' && tipeOk.indexOf(n.tipe) >= 0) { b.tipe = n.tipe; b.opsi = n.tipe === 'pilihan' ? (n.opsi || []).map(function (o) { return teks(o, 100); }).filter(Boolean).slice(0, 40) : []; if (n.tipe === 'pilihan' && !b.opsi.length) throw galat('VALIDATION', 'Isi pilihan untuk kolom ' + b.label + '.'); }
            return b;
          }));
        }
        if (p.slot) { var ls = {}; p.slot.forEach(function (s) { ls[s.slot] = s; }); d.slot = JSON.stringify(urai(t.slot, []).map(function (s) { if (ls[s.slot]) s.label = teks(ls[s.slot].label, 60) || s.label; return s; })); }
        env().db.update('Template', t.id, d); log(ctx, 'UBAH_TEMPLATE', t.id, t.nama); return barisTemplate(env().db.get('Template', t.id), true);
      });
    }
  };

  // ======================================================= arsip
  function barisArsip(u) {
    var peta = petaPengguna(), jn = {}; env().db.all('Penomoran').forEach(function (n) { jn[n.jenis] = n.nama_jenis; });
    return masukTerlihat(u).map(function (s) { var r = barisMasuk(s, peta); r.jenis = r.kategori; return r; })
      .concat(keluarTerlihat(u, peta).filter(function (s) { return s.status === 'DISETUJUI' || s.status === 'DIBATALKAN'; }).map(function (s) { var r = barisKeluar(s, peta, u); return { id: r.id, arah: 'keluar', no_surat: r.no_surat, tgl: r.tgl, jenis: r.jenis, jenis_nama: jn[r.jenis] || r.jenis, perihal: r.perihal, pihak: r.tujuan, status: r.status, file_nama: r.pdf === 'SIAP' ? 'pdf' : '', dibuat_pada: r.dibuat_pada }; }));
  }
  A['arsip.search'] = { fn: function (ctx, p) { return halaman(barisArsip(ctx.u), p); } };
  A['arsip.export'] = { tulis: true, fn: function (ctx, p) { var h = halaman(barisArsip(ctx.u), p.saring || {}, 20000); env().kunci(function () { log(ctx, 'EKSPOR_ARSIP', '', h.total + ' surat, format ' + teks(p.format, 10)); }); return h; } };

  // ======================================================= dasbor, tindakan, notifikasi
  function tindakan(u) {
    var h = hariIni(), o = [];
    if (u.role === 'PIMPINAN') {
      env().db.all('SuratKeluar').forEach(function (s) { if (s.status !== 'MENUNGGU_ACC') return; var g = giliran(urai(s.penandatangan, [])); if (g && g.user_id === u.id) o.push({ label: 'Menunggu ACC', nada: 'kuning', judul: s.perihal, sub: 'Untuk ' + s.tujuan, waktu: s.diajukan_pada, rute: '#/keluar/' + s.id }); });
      env().db.all('SuratMasuk').forEach(function (s) { if (s.status === 'BARU') o.push({ label: s.sifat === 'SEGERA' ? 'Segera' : 'Perlu disposisi', nada: s.sifat === 'SEGERA' ? 'oranye' : 'biru', judul: s.perihal, sub: s.no_surat + ', ' + s.pengirim, waktu: s.dibuat_pada, rute: '#/masuk/' + s.id }); });
    }
    if (u.role === 'ADMIN') env().db.all('SuratKeluar').forEach(function (s) { if (s.status === 'DITOLAK') o.push({ label: 'Perlu revisi', nada: 'merah', judul: s.perihal, sub: s.catatan_pimpinan, waktu: s.diajukan_pada || s.dibuat_pada, rute: '#/keluar/' + s.id }); });
    var surat = {}; env().db.all('SuratMasuk').forEach(function (s) { surat[s.id] = s; });
    env().db.all('Disposisi').forEach(function (d) {
      if (d.status === 'SELESAI') return; var telat = d.batas_waktu < h, s = surat[d.surat_id] || {};
      if (sasaran(d, u)) o.push({ label: telat ? 'Terlambat' : d.status === 'DIKERJAKAN' ? 'Dikerjakan' : 'Disposisi baru', nada: telat ? 'merah' : 'biru', judul: s.perihal, sub: d.instruksi, waktu: d.dibuat_pada, rute: '#/disposisi/' + d.id, telat: telat });
      else if (u.role === 'ADMIN' && telat) o.push({ label: 'Terlambat', nada: 'merah', judul: s.perihal, sub: 'Batas ' + M.tglPendek(d.batas_waktu), waktu: d.dibuat_pada, rute: '#/masuk/' + d.surat_id, telat: true });
    });
    return o.sort(function (a, b) { return (b.telat ? 1 : 0) - (a.telat ? 1 : 0) || (a.waktu < b.waktu ? 1 : -1); });
  }
  function lencana(u) {
    var o = { keluar: 0, masuk: 0, disposisi: 0, tindakan: 0 };
    tindakan(u).forEach(function (t) { o.tindakan++; if (t.rute.indexOf('#/keluar') === 0) o.keluar++; else if (t.rute.indexOf('#/masuk') === 0) o.masuk++; else o.disposisi++; });
    return o;
  }
  A['dash.data'] = {
    fn: function (ctx) {
      var u = ctx.u, peta = petaPengguna(), h = hariIni(), bln = h.slice(0, 7), th = h.slice(0, 4), lalu = +h.slice(5, 7) === 1 ? (th - 1) + '-12' : th + '-' + ('0' + (+h.slice(5, 7) - 1)).slice(-2);
      var masuk = masukTerlihat(u), semuaKeluar = env().db.all('SuratKeluar').filter(function (s) { return s.status !== 'DIHAPUS' && (u.role !== 'STAF' || (peta[s.dibuat_oleh] || {}).divisi === u.divisi); });
      var terbit = semuaKeluar.filter(function (s) { return s.no_surat; }), disp = u.role === 'STAF' ? env().db.all('Disposisi').filter(function (d) { return sasaran(d, u); }) : env().db.all('Disposisi');
      var bulan = [], jenis = {}, kat = {}, i, nol = function () { return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; }, bm = nol(), bk = nol(), lama = nol(), nl = nol();
      function hitung(rows, k, b) { return rows.filter(function (s) { return String(s[k]).slice(0, 7) === b; }).length; }
      masuk.forEach(function (s) { if (String(s.tgl_terima).slice(0, 4) === th) { bm[+s.tgl_terima.slice(5, 7) - 1]++; kat[s.kategori] = (kat[s.kategori] || 0) + 1; } });
      terbit.forEach(function (s) {
        if (String(s.disetujui_pada).slice(0, 4) !== th) return; var b = +s.disetujui_pada.slice(5, 7) - 1; bk[b]++; jenis[s.jenis] = (jenis[s.jenis] || 0) + 1;
        if (s.diajukan_pada) { lama[b] += Math.max(0, (M.milidetik(s.disetujui_pada) - M.milidetik(s.diajukan_pada)) / 864e5); nl[b]++; }
      });
      var nj = {}; env().db.all('Penomoran').forEach(function (n) { nj[n.jenis] = n.nama_jenis; });
      for (i = 0; i < 12; i++) bulan.push({ masuk: bm[i], keluar: bk[i], hari: nl[i] ? Math.round(lama[i] / nl[i] * 10) / 10 : null });
      var belum = disp.filter(function (d) { return d.status !== 'SELESAI'; }), tn = tindakan(u);
      return {
        tahun: +th, bulanIni: +h.slice(5, 7) - 1,
        kpi: {
          masuk: hitung(masuk, 'tgl_terima', bln), masukLalu: hitung(masuk, 'tgl_terima', lalu), keluar: hitung(terbit, 'disetujui_pada', bln), keluarLalu: hitung(terbit, 'disetujui_pada', lalu),
          menunggu: semuaKeluar.filter(function (s) { if (s.status !== 'MENUNGGU_ACC') return false; if (u.role !== 'PIMPINAN') return true; var g = giliran(urai(s.penandatangan, [])); return g && g.user_id === u.id; }).length,
          disposisi: belum.length, terlambat: belum.filter(function (d) { return d.batas_waktu < h; }).length
        },
        bulan: bulan, jenis: Object.keys(jenis).map(function (k) { return { kode: k, nama: nj[k] || k, n: jenis[k] }; }).sort(function (a, b) { return b.n - a.n; }),
        kategori: Object.keys(kat).map(function (k) { return { kode: k, nama: k, n: kat[k] }; }).sort(function (a, b) { return b.n - a.n; }),
        perlu: tn.slice(0, 8), perluTotal: tn.length
      };
    }
  };
  A['notif.list'] = {
    fn: function (ctx) {
      var u = ctx.u, o = tindakan(u).map(function (t) { return { judul: t.judul, sub: t.label, nada: t.nada, waktu: t.waktu, rute: t.rute }; });
      env().db.all('SuratKeluar').forEach(function (s) { if (s.dibuat_oleh === u.id && (s.status === 'DISETUJUI' || s.status === 'DITOLAK') && u.role !== 'STAF') { var w = s.disetujui_pada || s.diajukan_pada; if (M.selisihHari(w, env().now()) <= 14 && !(u.role === 'ADMIN' && s.status === 'DITOLAK')) o.push({ judul: s.perihal, sub: s.status === 'DISETUJUI' ? 'Disetujui, nomor ' + s.no_surat : 'Perlu revisi', nada: s.status === 'DISETUJUI' ? 'hijau' : 'merah', waktu: w, rute: '#/keluar/' + s.id }); } });
      env().db.all('Disposisi').forEach(function (d) { if (d.dari_user_id === u.id && d.status === 'SELESAI' && M.selisihHari(d.selesai_pada, env().now()) <= 14) o.push({ judul: ambilMasuk(d.surat_id).perihal, sub: 'Disposisi selesai: ' + d.catatan_tindak_lanjut, nada: 'hijau', waktu: d.selesai_pada, rute: '#/masuk/' + d.surat_id }); });
      return o.sort(function (a, b) { return a.waktu < b.waktu ? 1 : -1; }).slice(0, 40);
    }
  };
  /** Masukkan notifikasi ke antrean. Pengiriman terjadi di luar respons pengguna. */
  function beri(orang, judul, isi, rute) {
    var wa = atur('notif_wa') === 'ya', em = atur('notif_email') === 'ya', url = atur('url_app').replace(/\/+$/, ''), now = env().now(), q = [];
    (orang || []).forEach(function (u) {
      if (!u || !M.benar(u.aktif)) return;
      var dasar = { judul: teks(judul, 200), isi: teks(isi, 1500), tautan: url ? url + '/' + rute : '', status: 'ANTRE', percobaan: 0, galat: '', dibuat_pada: now, dikirim_pada: '' };
      if (wa && u.no_wa) q.push(Object.assign({ id: env().uuid(), kanal: 'WA', tujuan: M.waNormal(u.no_wa) }, dasar));
      if (em && u.email) q.push(Object.assign({ id: env().uuid(), kanal: 'EMAIL', tujuan: u.email }, dasar));
    });
    if (q.length) env().antre(q);
  }
  /** Pengingat harian: disposisi yang jatuh tempo besok, hari ini, atau sudah lewat. */
  CC.pengingat = function () {
    return env().kunci(function () {
      var h = hariIni(), aktif = env().db.all('Users').filter(function (u) { return M.benar(u.aktif); }), n = 0;
      env().db.all('Disposisi').forEach(function (d) {
        if (d.status === 'SELESAI') return; var s = M.selisihHari(h, d.batas_waktu); if (s !== 1 && s !== 0 && s !== -1) return;
        var surat = env().db.get('SuratMasuk', d.surat_id) || {};
        beri(aktif.filter(function (u) { return sasaran(d, u); }), (s < 0 ? 'Terlambat: ' : s === 0 ? 'Batas waktu hari ini: ' : 'Batas waktu besok: ') + surat.perihal, 'Instruksi: ' + d.instruksi, '#/disposisi/' + d.id); n++;
      });
      return n;
    });
  };
  A['notif.kuras'] = { tulis: true, fn: function () { return env().kuras(8); } };

  // ======================================================= pengguna
  function barisUser(u) { return { id: u.id, nama: u.nama, email: u.email, no_wa: u.no_wa, role: u.role, divisi: u.divisi, jabatan: u.jabatan, nip: u.nip || '', kepala_divisi: M.benar(u.kepala_divisi), aktif: M.benar(u.aktif), wajib_ganti: M.benar(u.wajib_ganti) }; }
  A['users.list'] = { roles: ADMIN, fn: function () { return env().db.all('Users').map(barisUser); } };
  function adminTersisa(kecuali) { return env().db.all('Users').some(function (u) { return u.id !== kecuali && u.role === 'ADMIN' && M.benar(u.aktif); }); }
  A['users.save'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      var d = { nama: teks(p.nama, 120), email: teks(p.email, 120).toLowerCase(), no_wa: M.waNormal(p.no_wa), role: teks(p.role, 10), divisi: teks(p.divisi, 80).replace(/,/g, ' '), jabatan: teks(p.jabatan, 120), nip: teks(p.nip, 40), kepala_divisi: !!p.kepala_divisi }, f = {};
      if (!d.nama) f.nama = 'Wajib diisi.'; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) f.email = 'Tulis alamat email yang benar.';
      if (d.no_wa && !/^62\d{8,13}$/.test(d.no_wa)) f.no_wa = 'Nomor WhatsApp harus berawalan 62.'; if (ENUM.role.indexOf(d.role) < 0) f.role = 'Pilih peran.';
      if (!d.divisi) f.divisi = 'Wajib diisi.'; if (!d.jabatan) f.jabatan = 'Wajib diisi, dicetak pada surat.';
      periksa(f);
      return env().kunci(function () {
        var id = teks(p.id, 40), kembar = env().db.all('Users').some(function (u) { return u.email.toLowerCase() === d.email && u.id !== id; });
        if (kembar) periksa({ email: 'Email ini sudah dipakai pengguna lain.' });
        if (id) {
          var lama = env().db.get('Users', id); if (!lama) throw galat('NOT_FOUND', 'Pengguna tidak ditemukan.');
          if (lama.role === 'ADMIN' && d.role !== 'ADMIN' && !adminTersisa(id)) throw galat('CONFLICT', 'Harus ada minimal satu admin aktif.');
          env().db.update('Users', id, d); log(ctx, 'UBAH_PENGGUNA', id, d.nama); return { user: barisUser(env().db.get('Users', id)) };
        }
        var n = 0; env().db.all('Users').forEach(function (u) { var m = /^USR-(\d+)$/.exec(u.id); if (m && +m[1] > n) n = +m[1]; });
        var sandi = env().sandiAcak(), garam = env().uuid();
        d.id = 'USR-' + ('000' + (n + 1)).slice(-4); d.password_salt = garam; d.password_hash = env().hash(sandi, garam); d.wajib_ganti = true; d.aktif = true; d.pin_hash = ''; d.dibuat_pada = env().now();
        env().db.insert('Users', [d]); log(ctx, 'TAMBAH_PENGGUNA', d.id, d.nama); return { user: barisUser(d), sandi: sandi };
      });
    }
  };
  A['users.aktif'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      return env().kunci(function () {
        var u = env().db.get('Users', teks(p.id, 40)); if (!u) throw galat('NOT_FOUND', 'Pengguna tidak ditemukan.');
        if (!p.aktif && u.id === ctx.u.id) throw galat('CONFLICT', 'Anda tidak dapat menonaktifkan akun sendiri.');
        if (!p.aktif && u.role === 'ADMIN' && !adminTersisa(u.id)) throw galat('CONFLICT', 'Harus ada minimal satu admin aktif.');
        env().db.update('Users', u.id, { aktif: !!p.aktif }); if (!p.aktif) env().cabutSesi(u.id); log(ctx, p.aktif ? 'AKTIFKAN_PENGGUNA' : 'NONAKTIFKAN_PENGGUNA', u.id, u.nama); return barisUser(env().db.get('Users', u.id));
      });
    }
  };
  A['users.resetSandi'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      return env().kunci(function () {
        var u = env().db.get('Users', teks(p.id, 40)); if (!u) throw galat('NOT_FOUND', 'Pengguna tidak ditemukan.');
        var sandi = env().sandiAcak(), garam = env().uuid(); env().db.update('Users', u.id, { password_salt: garam, password_hash: env().hash(sandi, garam), wajib_ganti: true, pin_hash: '' }); env().cabutSesi(u.id); log(ctx, 'RESET_SANDI', u.id, u.nama);
        return { user: barisUser(env().db.get('Users', u.id)), sandi: sandi };
      });
    }
  };

  // ======================================================= penomoran & pengaturan
  function barisNomor(n) { var th = +hariIni().slice(0, 4); return { jenis: n.jenis, nama_jenis: n.nama_jenis, kode: n.kode, format: n.format, digit: +n.digit || 3, tahun: th, nomor_terakhir: +n.tahun === th ? +n.nomor_terakhir || 0 : 0 }; }
  A['penomoran.list'] = { roles: ADMIN, fn: function () { return env().db.all('Penomoran').map(barisNomor); } };
  A['penomoran.save'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      var d = { jenis: teks(p.jenis, 12).toUpperCase().replace(/[^A-Z0-9_]/g, ''), nama_jenis: teks(p.nama_jenis, 80), kode: teks(p.kode, 20), format: teks(p.format, 120), digit: Math.min(6, Math.max(1, +p.digit || 3)) }, f = {};
      if (!d.jenis) f.jenis = 'Isi kode singkat, misalnya SK.'; if (!d.nama_jenis) f.nama_jenis = 'Wajib diisi.'; if (!d.kode) f.kode = 'Wajib diisi.';
      if (d.format.indexOf('{nomor}') < 0) f.format = 'Format harus memuat {nomor}.'; else if (d.format.indexOf('{tahun}') < 0) f.format = 'Format harus memuat {tahun} karena nomor kembali ke 1 tiap tahun.';
      else { var asing = (d.format.match(/\{(\w+)\}/g) || []).filter(function (x) { return ['{nomor}', '{kode}', '{instansi}', '{bulan_romawi}', '{bulan}', '{tahun}'].indexOf(x) < 0; }); if (asing.length) f.format = 'Token ' + asing[0] + ' tidak dikenal.'; }
      periksa(f);
      return env().kunci(function () {
        var th = +hariIni().slice(0, 4), lama = env().db.get('Penomoran', d.jenis);
        env().db.all('Penomoran').forEach(function (n) { if (n.jenis !== d.jenis && n.kode === d.kode && n.format === d.format) throw galat('VALIDATION', 'Kode dan format sama persis dengan ' + n.nama_jenis + ', nomor bisa kembar.', { kode: 'Sudah dipakai ' + n.nama_jenis + '.' }); });
        if (p.baru && lama) throw galat('VALIDATION', 'Jenis ini sudah ada.', { jenis: 'Sudah dipakai.' });
        if (p.nomor_terakhir !== undefined && p.nomor_terakhir !== '') {
          var n = Math.floor(+p.nomor_terakhir), kini = lama && +lama.tahun === th ? +lama.nomor_terakhir || 0 : 0;
          if (!(n >= 0)) throw galat('VALIDATION', 'Nomor terakhir harus angka.', { nomor_terakhir: 'Harus angka.' });
          if (n < kini) throw galat('VALIDATION', 'Nomor terakhir tidak boleh mundur dari ' + kini + ' agar tidak ada nomor ganda.', { nomor_terakhir: 'Minimal ' + kini + '.' });
          d.nomor_terakhir = n; d.tahun = th;
        }
        if (lama) env().db.update('Penomoran', d.jenis, d); else { if (d.nomor_terakhir === undefined) { d.nomor_terakhir = 0; d.tahun = th; } env().db.insert('Penomoran', [d]); }
        log(ctx, 'ATUR_PENOMORAN', d.jenis, d.format); return barisNomor(env().db.get('Penomoran', d.jenis));
      });
    }
  };
  var SETEL = { instansi_nama: 160, instansi_kode: 30, instansi_alamat: 250, instansi_kontak: 200, instansi_kota: 60, url_app: 200, notif_wa: 5, notif_email: 5, wajib_pin: 5, sla_hari: 3, logo: 45000 };
  A['pengaturan.get'] = { roles: ADMIN, fn: function () { var o = {}; Object.keys(SETEL).forEach(function (k) { if (k !== 'logo') o[k] = atur(k); }); o.adaLogo = !!atur('logo'); o.fonnte = env().rahasia('FONNTE_TOKEN'); o.antrean = env().statusAntrean(); return o; } };
  A['pengaturan.logo'] = { fn: function () { return { logo: atur('logo') }; } };
  A['pengaturan.save'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      var d = {}, f = {}; Object.keys(p).forEach(function (k) { if (SETEL[k]) d[k] = teks(p[k], SETEL[k] + 1); });
      if (d.url_app !== undefined) { d.url_app = d.url_app.replace(/[#?].*$/, '').replace(/index\.html$/, '').replace(/\/+$/, ''); if (!/^https?:\/\/[^\s]+$/.test(d.url_app)) f.url_app = 'Alamat harus diawali https://'; }
      if (d.instansi_nama === '') f.instansi_nama = 'Wajib diisi.'; if (d.instansi_kode === '') f.instansi_kode = 'Wajib diisi.';
      if (d.logo && (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(d.logo) || d.logo.length > 45000)) f.logo = 'Logo harus PNG atau JPG berukuran kecil.';
      periksa(f);
      return env().kunci(function () { var baru = []; Object.keys(d).forEach(function (k) { if (env().db.get('Pengaturan', k)) env().db.update('Pengaturan', k, { nilai: d[k] }); else baru.push({ kunci: k, nilai: d[k] }); }); if (baru.length) env().db.insert('Pengaturan', baru); log(ctx, 'UBAH_PENGATURAN', '', Object.keys(d).join(', ')); return { ok: true }; });
    }
  };
  A['rahasia.simpan'] = {
    roles: ADMIN, tulis: true, fn: function (ctx, p) {
      if (p.kunci !== 'FONNTE_TOKEN') throw galat('FORBIDDEN', 'Kunci ini tidak dapat diubah dari aplikasi.');
      var v = teks(p.nilai, 200); if (!v) throw galat('VALIDATION', 'Isi token terlebih dahulu.');
      return env().kunci(function () { env().setRahasia('FONNTE_TOKEN', v === '__HAPUS__' ? '' : v); log(ctx, 'UBAH_RAHASIA', 'FONNTE_TOKEN', v === '__HAPUS__' ? 'dihapus' : 'diperbarui'); return env().rahasia('FONNTE_TOKEN'); });
    }
  };
  A['notif.uji'] = { roles: ADMIN, tulis: true, fn: function (ctx, p) { return env().ujiNotif(p.kanal === 'WA' ? 'WA' : 'EMAIL', p.kanal === 'WA' ? M.waNormal(p.tujuan || ctx.u.no_wa) : ctx.u.email); } };
  A['log.list'] = { roles: AP, fn: function (ctx, p) { return env().bacaLog(300); } };

  // ======================================================= verifikasi publik
  A['verifikasi'] = {
    publik: true, fn: function (ctx, p) {
      var k = teks(p.kode, 60).toLowerCase(); if (!/^[a-f0-9]{26}$/.test(k)) return { sah: false };
      var s = env().db.all('SuratKeluar').filter(function (x) { return x.kode_verifikasi === k; })[0]; if (!s) return { sah: false, instansi: atur('instansi_nama') };
      var n = env().db.get('Penomoran', s.jenis) || {};
      return { sah: s.status === 'DISETUJUI', dibatalkan: s.status === 'DIBATALKAN', no_surat: s.no_surat, jenis: n.nama_jenis || s.jenis, perihal: s.perihal, tanggal: String(s.disetujui_pada).slice(0, 10), penandatangan: urai(s.penandatangan, []).map(function (t) { return { nama: t.nama, jabatan: t.jabatan }; }), hash: s.hash_pdf || '', instansi: atur('instansi_nama') };
    }
  };
  /** Dampak tulis: data baca yang ikut dikirim kembali dalam respons yang sama. */
  CC.BACA_BERAT = { 'auth.boot': 1, 'sys.cek': 1, 'dash.data': 1, 'suratMasuk.list': 1, 'suratKeluar.list': 1, 'suratKeluar.get': 1, 'disposisi.list': 1, 'template.list': 1, 'template.get': 1, 'arsip.search': 1, 'notif.list': 1, 'users.list': 1, 'penomoran.list': 1, 'pengaturan.logo': 1, 'verifikasi': 1 };
})();
