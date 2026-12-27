/* Salinan otomatis dari backend/SeedTemplate.gs. Ubah di sana lalu jalankan node alat/bangun.js */
/**
 * SeedTemplate.gs - enam template surat awal. Setup membuatnya sebagai Google Docs di folder Template, bebas diubah admin.
 * Penulisan: **tebal**, __garis bawah__, {{PLACEHOLDER}}. Disalin ke frontend/js/seed-template.js untuk mode demo.
 */
var SEED = (function () {
  var KOP = [
    { t: 'p', a: 'tengah', x: '{{LOGO}}' }, { t: 'p', a: 'tengah', u: 15, x: '**{{INSTITUSI_NAMA|kapital}}**' }, { t: 'p', a: 'tengah', u: 10, x: '{{INSTITUSI_ALAMAT}}' }, { t: 'p', a: 'tengah', u: 10, x: '{{INSTITUSI_KONTAK}}' }, { t: 'garis' }
  ];
  var P = function (x, a) { return { t: 'p', a: a || 'rata', x: x }; }, S = { t: 'p', a: '', x: '' };
  var TTD = { t: 'tabel', polos: true, w: [235, 235], baris: [['', ['{{INSTITUSI_KOTA}}, {{TANGGAL}}', '{{JABATAN_PEJABAT}},', '{{QR}}', '**__{{NAMA_PEJABAT}}__**', '{{?NIP_PEJABAT}}NIP {{NIP_PEJABAT}}{{/NIP_PEJABAT}}']]] };
  var TEMBUSAN = [S, P('{{?TEMBUSAN}}Tembusan:', ''), P('{{TEMBUSAN}}', ''), P('{{/TEMBUSAN}}', '')];
  var KEPALA = { t: 'tabel', polos: true, w: [70, 12, 388], baris: [['Nomor', ':', '{{NOMOR}}'], ['Lampiran', ':', '{{LAMPIRAN|bawaan:tidak ada}}'], ['Perihal', ':', '**{{PERIHAL}}**']] };
  function teks(k, l, t, x) { var o = { kunci: k, label: l, tipe: t || 'teks', wajib: true, bantu: '', opsi: [] }; Object.keys(x || {}).forEach(function (i) { o[i] = x[i]; }); return o; }
  var OPS = { wajib: false }, TEMB = teks('TEMBUSAN', 'Tembusan', 'area', { wajib: false, bantu: 'Satu penerima per baris. Kosongkan bila tidak ada.' }), LAMP = teks('LAMPIRAN', 'Lampiran', 'teks', { wajib: false, bantu: 'Contoh: 1 (satu) berkas' });
  var PH = teks('PERIHAL', 'Perihal'), TJ = teks('TUJUAN', 'Tujuan');
  var daftar = [
    { nama: 'Surat Undangan', jenis: 'UND', blok: KOP.concat([S, KEPALA, S, P('Yth. **{{TUJUAN}}**', ''), P('di tempat', ''), S, P('Assalamu\'alaikum warahmatullahi wabarakatuh,', ''), P('{{ISI}}'), { t: 'tabel', polos: true, w: [100, 12, 358], baris: [['Hari, tanggal', ':', '{{TANGGAL_ACARA|hari}}, {{TANGGAL_ACARA}}'], ['Waktu', ':', '{{WAKTU}}'], ['Tempat', ':', '{{TEMPAT}}'], ['Agenda', ':', '{{AGENDA}}']] }, P('Demikian undangan ini kami sampaikan. Atas perhatian dan kehadirannya, kami ucapkan terima kasih.'), P('Wassalamu\'alaikum warahmatullahi wabarakatuh.', ''), S, TTD], TEMBUSAN),
      bidang: [PH, TJ, LAMP, teks('ISI', 'Isi pembuka', 'naskah'), teks('TANGGAL_ACARA', 'Tanggal acara', 'tanggal'), teks('WAKTU', 'Waktu', 'teks', { bantu: 'Contoh: 09.00 WIB sampai selesai' }), teks('TEMPAT', 'Tempat'), teks('AGENDA', 'Agenda'), TEMB] },
    { nama: 'Surat Keputusan', jenis: 'SK', blok: KOP.concat([S, P('**SURAT KEPUTUSAN**', 'tengah'), P('Nomor: {{NOMOR}}', 'tengah'), P('tentang', 'tengah'), P('**{{PERIHAL|kapital}}**', 'tengah'), S, { t: 'tabel', polos: true, w: [82, 12, 376], baris: [['Menimbang', ':', '{{MENIMBANG}}'], ['Mengingat', ':', '{{MENGINGAT}}']] }, P('**MEMUTUSKAN**', 'tengah'), { t: 'tabel', polos: true, w: [82, 12, 376], baris: [['Menetapkan', ':', '{{MENETAPKAN}}']] }, P('Keputusan ini berlaku sejak {{TANGGAL_BERLAKU}}. Bila terdapat kekeliruan, akan diperbaiki sebagaimana mestinya.'), S, TTD], TEMBUSAN),
      bidang: [PH, TJ, teks('MENIMBANG', 'Menimbang', 'naskah'), teks('MENGINGAT', 'Mengingat', 'naskah'), teks('MENETAPKAN', 'Menetapkan', 'naskah'), teks('TANGGAL_BERLAKU', 'Berlaku sejak', 'tanggal'), TEMB] },
    { nama: 'Surat Keterangan', jenis: 'SKET', blok: KOP.concat([S, P('**__SURAT KETERANGAN__**', 'tengah'), P('Nomor: {{NOMOR}}', 'tengah'), S, P('Yang bertanda tangan di bawah ini, {{JABATAN_PEJABAT}} {{INSTITUSI_NAMA}}, menerangkan bahwa:'), { t: 'tabel', polos: true, w: [130, 12, 328], baris: [['Nama', ':', '**{{NAMA}}**'], ['Nomor induk', ':', '{{NOMOR_INDUK}}'], ['Unit', ':', '{{UNIT}}']] }, P('{{KETERANGAN}}'), P('Surat keterangan ini dibuat untuk {{KEPERLUAN}} dan dapat dipergunakan sebagaimana mestinya.'), S, TTD]),
      bidang: [PH, TJ, teks('NAMA', 'Nama lengkap'), teks('NOMOR_INDUK', 'Nomor induk'), teks('UNIT', 'Unit atau program studi'), teks('KETERANGAN', 'Keterangan', 'area'), teks('KEPERLUAN', 'Keperluan', 'teks', { bantu: 'Contoh: melengkapi berkas pengajuan beasiswa' })] },
    { nama: 'Surat Tugas', jenis: 'ST', blok: KOP.concat([S, P('**__SURAT TUGAS__**', 'tengah'), P('Nomor: {{NOMOR}}', 'tengah'), S, P('{{JABATAN_PEJABAT}} {{INSTITUSI_NAMA}} dengan ini menugaskan:'), { t: 'tabel', w: [32, 228, 210], baris: [['**No**', '**Nama**', '**Jabatan**'], ['{{#PETUGAS}}{{NO}}', '{{PETUGAS.NAMA}}', '{{PETUGAS.JABATAN}}']] }, P('Untuk {{TUGAS}} di {{LOKASI}} pada tanggal {{TANGGAL_MULAI}} sampai dengan {{TANGGAL_SELESAI}}.'), P('Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.'), S, TTD]),
      bidang: [PH, TJ, { kunci: 'PETUGAS', label: 'Petugas', tipe: 'daftar', wajib: true, bantu: '', opsi: [], kolom: [{ kunci: 'NAMA', label: 'Nama', tipe: 'teks' }, { kunci: 'JABATAN', label: 'Jabatan', tipe: 'teks' }] }, teks('TUGAS', 'Tugas', 'area'), teks('LOKASI', 'Lokasi'), teks('TANGGAL_MULAI', 'Tanggal mulai', 'tanggal'), teks('TANGGAL_SELESAI', 'Tanggal selesai', 'tanggal')] },
    { nama: 'Nota Dinas', jenis: 'ND', blok: KOP.concat([S, P('**__NOTA DINAS__**', 'tengah'), P('Nomor: {{NOMOR}}', 'tengah'), S, { t: 'tabel', polos: true, w: [70, 12, 388], baris: [['Kepada', ':', '{{TUJUAN}}'], ['Dari', ':', '{{UNIT_PENGIRIM}}'], ['Tanggal', ':', '{{TANGGAL}}'], ['Perihal', ':', '**{{PERIHAL}}**']] }, { t: 'garis' }, P('{{ISI}}'), S, TTD]),
      bidang: [TJ, teks('UNIT_PENGIRIM', 'Unit pengirim'), PH, teks('ISI', 'Isi nota', 'naskah')] },
    { nama: 'Surat Pengantar', jenis: 'SP', blok: KOP.concat([S, P('**__SURAT PENGANTAR__**', 'tengah'), P('Nomor: {{NOMOR}}', 'tengah'), S, P('Yth. **{{TUJUAN}}**', ''), P('Bersama ini kami sampaikan berkas berikut:'), { t: 'tabel', w: [32, 208, 80, 150], baris: [['**No**', '**Uraian**', '**Jumlah**', '**Keterangan**'], ['{{#BERKAS}}{{NO}}', '{{BERKAS.URAIAN}}', '{{BERKAS.BANYAK}}', '{{BERKAS.KETERANGAN}}']] }, P('Mohon diterima dan dipergunakan sebagaimana mestinya.'), S, TTD]),
      bidang: [TJ, PH, { kunci: 'BERKAS', label: 'Berkas yang dikirim', tipe: 'daftar', wajib: true, bantu: '', opsi: [], kolom: [{ kunci: 'URAIAN', label: 'Uraian', tipe: 'teks' }, { kunci: 'BANYAK', label: 'Jumlah', tipe: 'teks' }, { kunci: 'KETERANGAN', label: 'Keterangan', tipe: 'teks' }] }] }
  ];
  var NOMOR = [['UND', 'Surat Undangan'], ['SK', 'Surat Keputusan'], ['SKET', 'Surat Keterangan'], ['ST', 'Surat Tugas'], ['ND', 'Nota Dinas'], ['SP', 'Surat Pengantar']];
  /** "**a** __b__" menjadi potongan bergaya. */
  function runs(x) { var o = [], b = false, u = false; String(x).split(/(\*\*|__)/).forEach(function (s) { if (s === '**') b = !b; else if (s === '__') u = !u; else if (s) o.push({ t: s, b: b, u: u }); }); return o; }
  function html(blok) {
    function isi(x) { return runs(x).map(function (r) { var h = M.esc(r.t); if (r.u) h = '<u>' + h + '</u>'; if (r.b) h = '<b>' + h + '</b>'; return h; }).join(''); }
    function p(x, a) { return '<p' + (a ? ' class="' + a + '"' : '') + '>' + isi(x) + '</p>'; }
    return blok.map(function (b) {
      if (b.t === 'garis') return '<p><hr></p>'; if (b.t === 'p') return p(b.x, b.a);
      return '<table' + (b.polos ? ' class="polos"' : '') + '><tbody>' + b.baris.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td data-w="' + b.w[i] + '">' + [].concat(c).map(function (x) { return p(x, ''); }).join('') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
    }).join('');
  }
  function teksPolos(blok) { return blok.map(function (b) { return b.t === 'tabel' ? b.baris.map(function (r) { return r.map(function (c) { return [].concat(c).join('\n'); }).join('\t'); }).join('\n') : b.x || ''; }).join('\n'); }
  return { daftar: daftar, nomor: NOMOR, runs: runs, html: html, teks: teksPolos, format: '{nomor}/{kode}/{instansi}/{bulan_romawi}/{tahun}' };
})();
