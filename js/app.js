'use strict';
const VERSI = 'v6';
const AGAMA_LIST = ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'];
if (!H.Warga.includes('agama')) H.Warga.push('agama'); // aman bila config.js lama
// ================= UTIL =================
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { return null; } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const hariIni = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const umur = iso => { if (!/^\d{4}-\d\d-\d\d$/.test(iso || '')) return null; const [y, m, d] = iso.split('-').map(Number), t = new Date(); let b = (t.getFullYear() - y) * 12 + t.getMonth() + 1 - m; if (t.getDate() < d) b--; return Math.max(0, b); };
const fUmur = b => b == null ? '-' : b < 12 ? b + ' bln' : Math.floor(b / 12) + ' th ' + (b % 12) + ' bln';
const fTgl = iso => iso ? iso.split('-').reverse().join('-') : '-';
const addHari = (iso, n) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
const is16 = v => /^\d{16}$/.test(String(v || ''));
let tT; const toast = (m, e) => { const t = $('#toast'); t.textContent = m; t.className = 'show' + (e ? ' err' : ''); clearTimeout(tT); tT = setTimeout(() => t.className = '', e ? 8000 : 2600); };

// ================= STATE (cache lokal = tampil instan) =================
let S = { d: { KK: [], Warga: [], Kehamilan: [], Imunisasi: [] }, rev: -1, cfg: { nama: 'Posyandu Kenanga 6', rw: '' } };
let X = {}, token = ls('tk'), Q = JSON.parse(ls('pq') || '[]'), FOTO = {}, dirty = false, pumping = false;
try { const c = JSON.parse(ls('snap') || 'null'); if (c) S = c; } catch (e) {}
const simpan = () => ls('snap', JSON.stringify(S));
const rt = r => r.rt;

function muat(snap) {
  for (const n of Object.keys(H)) S.d[n] = snap[n].r.map(r => Object.fromEntries(H[n].map((h, i) => [h, String(r[i] ?? '')])));
  S.rev = snap.rev; S.cfg = snap.cfg; reindex(); simpan();
}
function reindex() {
  const W = S.d.Warga;
  X.w = new Map(W.map(w => [w.nik, w]));
  X.k = new Map(S.d.KK.map(k => [k.no_kk, k]));
  X.hamil = new Map(S.d.Kehamilan.filter(h => h.status === 'Aktif').map(h => [h.nik_ibu, h]));
  X.busui = new Set();
  W.forEach(w => { w.bln = umur(w.tanggal_lahir); if (w.bln != null && w.bln < 12 && w.nik_ibu) X.busui.add(w.nik_ibu); });
  W.forEach(w => {
    w.rt = (X.k.get(w.no_kk) || {}).rt || ''; w.cat = [];
    if (X.hamil.has(w.nik)) w.cat.push('hamil');
    if (X.busui.has(w.nik)) w.cat.push('busui');
    if (w.bln != null && w.bln < 24) w.cat.push('batita'); else if (w.bln != null && w.bln < 60) w.cat.push('balita');
  });
  X.imun = new Map();
  S.d.Imunisasi.forEach(i => { if (!X.imun.has(i.nik_anak)) X.imun.set(i.nik_anak, []); X.imun.get(i.nik_anak).push(i); });
}
reindex();

// ================= API + OUTBOX (Optimistic UI, sinkron latar belakang) =================
async function api(action, data, ms) {
  const ac = new AbortController(), tm = ms ? setTimeout(() => ac.abort(), ms) : 0;
  let j;
  try {
    const r = await fetch(GAS_URL, { method: 'POST', signal: ac.signal, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token, data }) });
    j = await r.json();
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'Waktu habis (>' + ms / 1000 + ' detik). Coba foto ulang atau cek model OCR.' : 'Gagal terhubung ke server: ' + e.message); } finally { clearTimeout(tm); }
  if (j.code === 'AUTH') { keLogin('Sesi berakhir, silakan masuk lagi.'); throw new Error('AUTH'); }
  return j;
}
function setSync(s) {
  const e = $('#sync'), n = Q.length;
  if (s === 'offline') { e.className = 'pill off'; e.textContent = 'Offline · ' + n + ' antre'; }
  else if (n || s === 'busy') { e.className = 'pill busy'; e.textContent = 'Menyinkron' + (n ? ' · ' + n : '…'); }
  else { e.className = 'pill ok'; e.textContent = 'Siaga'; }
}
function enqueue(action, data, foto) {
  const it = { id: uid(), action, data };
  if (foto) FOTO[it.id] = foto;
  Q.push(it); ls('pq', JSON.stringify(Q)); setSync(); pump();
}
async function pump() {
  if (pumping || !token) return; pumping = true;
  while (Q.length) {
    const it = Q[0];
    try {
      const r = await api(it.action, FOTO[it.id] ? { ...it.data, foto: FOTO[it.id] } : it.data);
      Q.shift(); delete FOTO[it.id]; ls('pq', JSON.stringify(Q));
      if (r.success) { S.rev = r.rev; simpan(); } else { toast(r.message || 'Gagal menyimpan', 1); dirty = true; }
      setSync();
    } catch (e) {
      if (e.message === 'AUTH') { pumping = false; return; }
      setSync('offline'); setTimeout(() => { pumping = false; pump(); }, 6000); return;
    }
  }
  pumping = false; setSync();
  if (dirty) { dirty = false; sinkron(); }
}
async function sinkron() {
  if (!token || Q.length || pumping) return;
  try {
    const r = await api('sync', { rev: S.rev });
    if (r.success && !r.same && !Q.length) { muat(r.snap); tampil(); }
  } catch (e) {}
}
window.addEventListener('online', () => { pump(); sinkron(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) sinkron(); });
setInterval(sinkron, 60000);
window.addEventListener('beforeunload', e => { if (Q.length) { e.preventDefault(); e.returnValue = ''; } });

// ================= APPLY LOKAL (instan) =================
const now = () => new Date().toISOString();
function aSaveKK(d) {
  const k = d.kk, ex = S.d.KK.findIndex(x => x.no_kk === k.no_kk);
  const row = { no_kk: k.no_kk, kepala_keluarga: k.kepala_keluarga, alamat: k.alamat, rt: String(k.rt), rw: S.cfg.rw, id_foto_kk: ex >= 0 ? S.d.KK[ex].id_foto_kk : '', tgl_dibuat: ex >= 0 ? S.d.KK[ex].tgl_dibuat : now(), tgl_diubah: now() };
  ex >= 0 ? S.d.KK[ex] = row : S.d.KK.push(row);
  d.anggota.forEach(a => {
    const i = S.d.Warga.findIndex(w => w.nik === a.nik), l = i >= 0 ? S.d.Warga[i] : {};
    const w = { nik: a.nik, no_kk: k.no_kk, nama: a.nama, jenis_kelamin: a.jenis_kelamin, tempat_lahir: a.tempat_lahir, tanggal_lahir: a.tanggal_lahir, hubungan_keluarga: a.hubungan_keluarga || l.hubungan_keluarga || '', agama: a.agama || l.agama || '', nama_ayah: a.nama_ayah || '', nama_ibu: a.nama_ibu || '', nik_ayah: a.nik_ayah || '', nik_ibu: a.nik_ibu || '', no_hp: l.no_hp || '', status_hamil: l.status_hamil || 'Tidak', tgl_diubah: now() };
    i >= 0 ? S.d.Warga[i] = w : S.d.Warga.push(w);
  });
}
function aHamil(d) {
  const w = X.w.get(d.nik); if (w) w.status_hamil = d.hamil ? 'Ya' : 'Tidak';
  const H_ = S.d.Kehamilan, j = H_.findIndex(h => h.nik_ibu === d.nik && h.status === 'Aktif');
  if (d.hamil) {
    const r = { nik_ibu: d.nik, hpht: d.hpht, usia_kehamilan: '', hpl: addHari(d.hpht, 280), catatan: d.catatan || '', status: 'Aktif' };
    j >= 0 ? H_[j] = r : H_.push(r);
  } else H_.forEach(h => { if (h.nik_ibu === d.nik && h.status === 'Aktif') h.status = 'Selesai'; });
}
function aEditWarga(d) {
  const n = d.data, lama = d.nik_lama, w = S.d.Warga.find(x => x.nik === lama); if (!w) return;
  const nm = (nikB, nikL, namaL) => { const t = S.d.Warga.find(x => x.nik === nikB); return t ? t.nama : (!nikB && nikL ? '' : namaL); };
  const ibuL = w.nik_ibu, ayahL = w.nik_ayah;
  Object.assign(w, { nik: n.nik, nama: n.nama, jenis_kelamin: n.jenis_kelamin, tempat_lahir: n.tempat_lahir, tanggal_lahir: n.tanggal_lahir, agama: n.agama, hubungan_keluarga: n.hubungan_keluarga, nik_ibu: n.nik_ibu, nik_ayah: n.nik_ayah, tgl_diubah: now() });
  w.nama_ibu = nm(n.nik_ibu, ibuL, w.nama_ibu); w.nama_ayah = nm(n.nik_ayah, ayahL, w.nama_ayah);
  S.d.Warga.forEach(x => {
    if (n.nik !== lama) { if (x.nik_ayah === lama) x.nik_ayah = n.nik; if (x.nik_ibu === lama) x.nik_ibu = n.nik; }
    if (x.nik_ayah === n.nik) x.nama_ayah = n.nama; if (x.nik_ibu === n.nik) x.nama_ibu = n.nama;
  });
  if (n.nik !== lama) { S.d.Kehamilan.forEach(h => { if (h.nik_ibu === lama) h.nik_ibu = n.nik; }); S.d.Imunisasi.forEach(i => { if (i.nik_anak === lama) i.nik_anak = n.nik; }); }
}
function aEditKK(d) {
  const k = S.d.KK.find(x => x.no_kk === d.no_kk_lama); if (!k) return;
  k.no_kk = d.no_kk; k.kepala_keluarga = d.kepala_keluarga; k.tgl_diubah = now();
  if (d.no_kk !== d.no_kk_lama) S.d.Warga.forEach(w => { if (w.no_kk === d.no_kk_lama) w.no_kk = d.no_kk; });
}
function terapkan(action, d) {
  if (action === 'editWarga') aEditWarga(d);
  else if (action === 'editKK') aEditKK(d);
  else if (action === 'saveKK') aSaveKK(d);
  else if (action === 'setRT') { const k = X.k.get(d.no_kk); if (k) k.rt = String(d.rt); }
  else if (action === 'setHP') { const w = X.w.get(d.nik); if (w) w.no_hp = d.no_hp; }
  else if (action === 'setHamil') aHamil(d);
  else if (action === 'addImun') S.d.Imunisasi.push({ id: d.id, nik_anak: d.nik_anak, jenis_vaksin: d.jenis_vaksin, dosis_ke: String(d.dosis_ke), tanggal_diberikan: d.tanggal_diberikan, petugas: d.petugas });
  else if (action === 'delImun') S.d.Imunisasi = S.d.Imunisasi.filter(i => i.id !== d.id);
  else if (action === 'delWarga') { S.d.Warga = S.d.Warga.filter(w => w.nik !== d.nik); S.d.Kehamilan = S.d.Kehamilan.filter(h => h.nik_ibu !== d.nik); S.d.Imunisasi = S.d.Imunisasi.filter(i => i.nik_anak !== d.nik); }
  reindex(); simpan();
}
function aksi(action, data, foto) { terapkan(action, data); enqueue(action, data, foto); tampil(); }

// ================= AUTH =================
function keLogin(msg) { token = null; ls('tk', null); $('#app').hidden = true; $('#p-login').hidden = false; $('#lerr').textContent = msg || ''; }
function keApp() { $('#p-login').hidden = true; $('#app').hidden = false; $('#hTitle').textContent = S.cfg.nama || 'Posyandu Kenanga 6'; navigasi(); }
async function doLogin() {
  const b = $('#btnLogin'); b.disabled = true; b.textContent = 'Memeriksa…';
  try {
    const r = await (await fetch(GAS_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'login', data: { username: $('#lu').value, password: $('#lp').value } }) })).json();
    if (!r.success) { $('#lerr').textContent = r.message; }
    else { token = r.token; ls('tk', token); if (!Q.length) muat(r.snap); $('#lp').value = ''; keApp(); pump(); }
  } catch (e) { $('#lerr').textContent = 'Tidak bisa terhubung. Periksa internet & GAS_URL.'; }
  b.disabled = false; b.textContent = 'Masuk';
}
async function doLogout() {
  if (Q.length && !confirm('Masih ada data yang belum tersinkron. Tetap keluar?')) return;
  try { await api('logout', {}); } catch (e) {}
  ['snap', 'pq'].forEach(k => ls(k, null)); Q = []; S.d = { KK: [], Warga: [], Kehamilan: [], Imunisasi: [] }; reindex(); keLogin('');
}

// ================= ROUTER (SPA, 0ms) =================
const PAGES = { beranda: 'Beranda', warga: 'Daftar Warga', detail: 'Detail Warga', unggah: 'Unggah KK', imun: 'Imunisasi', unduh: 'Unduh & Pengaturan' };
function navigasi() {
  const [p, a] = (location.hash.slice(1) || 'beranda').split('/');
  cur = PAGES[p] ? p : 'beranda'; arg = decodeURIComponent(a || '');
  tampil();
}
let cur = 'beranda', arg = '';
function tampil() {
  if ($('#app').hidden) return;
  document.querySelectorAll('main > section').forEach(s => s.hidden = s.id !== 'p-' + cur);
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.n === cur || (cur === 'detail' && a.dataset.n === 'warga')));
  $('#hSub').textContent = PAGES[cur] + ' · ' + VERSI;
  R[cur]($('#p-' + cur));
}
window.addEventListener('hashchange', navigasi);
const go = h => { location.hash = h; };

// ================= KOMPONEN =================
const TAG = { hamil: ['t-hamil', 'Hamil'], busui: ['t-busui', 'Busui'], batita: ['t-batita', 'Batita <2 th'], balita: ['t-balita', 'Balita'] };
const tags = w => w.cat.map(c => `<span class="tag ${TAG[c][0]}">${TAG[c][1]}</span>`).join('');
const nilai = (rtF) => { const W = S.d.Warga.filter(w => !rtF || w.rt === rtF), c = k => W.filter(w => w.cat.includes(k)).length; return { kk: S.d.KK.filter(k => !rtF || k.rt === rtF).length, w: W.length, hamil: c('hamil'), busui: c('busui'), batita: c('batita'), balita: c('balita') }; };

// ================= HALAMAN =================
const R = {};
R.beranda = el => {
  const t = nilai(''), st = (n, l, f) => `<button class="stat" data-a="filter" data-f="${f}"><b>${n}</b><span>${l}</span></button>`;
  el.innerHTML = `<div class="hero"><span class="pill busy">OCR AI Aktif</span><h2>Unggah Foto Kartu Keluarga</h2><p>Foto KK dari HP, data dibaca otomatis lalu Anda koreksi sebelum disimpan.</p><a href="#unggah" class="btn w">📷 Mulai Pindai KK Baru</a></div>
  <h3>Ringkasan Sasaran Warga</h3><div class="grid">${st(t.kk, 'Total KK', '')}${st(t.w, 'Total Penduduk', '')}${st(t.hamil, 'Ibu Hamil', 'hamil')}${st(t.busui, 'Ibu Menyusui', 'busui')}${st(t.batita, 'Batita <2 th', 'batita')}${st(t.balita, 'Balita 2–<5 th', 'balita')}</div>
  <div class="card"><b>Rekapitulasi RT</b><div class="tbl"><table><tr><th>WILAYAH</th><th>KK</th><th>WARGA</th><th>HAMIL</th><th>BUSUI</th><th>BATITA</th><th>BALITA</th></tr>
  ${['1', '2', '3', '4'].map(r => { const x = nilai(r); return `<tr><td>RT 0${r}</td><td>${x.kk}</td><td>${x.w}</td><td>${x.hamil}</td><td>${x.busui}</td><td>${x.batita}</td><td>${x.balita}</td></tr>`; }).join('')}
  <tr class="tot"><td>Total RW</td><td>${t.kk}</td><td>${t.w}</td><td>${t.hamil}</td><td>${t.busui}</td><td>${t.batita}</td><td>${t.balita}</td></tr></table></div></div>`;
};

let F = { q: '', kat: new Set(), rt: '', lim: 80 };
R.warga = el => {
  if (!el.dataset.init) {
    el.dataset.init = 1;
    el.innerHTML = `<input id="q" type="search" placeholder="🔍 Cari nama, NIK, atau No. KK"><div class="chips" id="fk"></div><div class="chips" id="fr"></div><div class="card" id="fl"></div>`;
    $('#q').oninput = e => { clearTimeout(R.dq); R.dq = setTimeout(() => { F.q = e.target.value.toLowerCase(); F.lim = 80; isiWarga(); }, 120); };
  }
  $('#q').value = F.q; isiWarga();
};
function isiWarga() {
  $('#fk').innerHTML = ['busui', 'balita', 'batita', 'hamil'].map(k => `<button class="chip ${F.kat.has(k) ? 'on' : ''}" data-a="kat" data-k="${k}">${TAG[k][1].replace(' <2 th', '')}</button>`).join('');
  $('#fr').innerHTML = ['', '1', '2', '3', '4'].map(r => `<button class="chip ${F.rt === r ? 'on' : ''}" data-a="frt" data-r="${r}">${r ? 'RT 0' + r : 'Semua RT'}</button>`).join('');
  const L = S.d.Warga.filter(w => (!F.rt || w.rt === F.rt) && (!F.kat.size || w.cat.some(c => F.kat.has(c))) && (!F.q || (w.nama + ' ' + w.nik + ' ' + w.no_kk).toLowerCase().includes(F.q)));
  $('#fl').innerHTML = (L.length ? L.slice(0, F.lim).map(w => `<div class="row" data-a="buka" data-n="${w.nik}"><div><b>${esc(w.nama)}</b><small>${w.nik} · RT 0${w.rt || '?'}</small>${tags(w)}</div><small style="text-align:right">${fUmur(w.bln)}<br>${w.jenis_kelamin === 'P' ? 'Perempuan' : 'Laki-laki'}</small></div>`).join('') : '<p class="muted">Tidak ada data.</p>') + (L.length > F.lim ? `<button class="btn o" data-a="lagi">Tampilkan lagi (${L.length - F.lim})</button>` : '');
}

R.detail = el => {
  const w = X.w.get(arg);
  if (!w) { el.innerHTML = '<div class="card">Data tidak ditemukan. <a href="#warga">Kembali</a></div>'; return; }
  const tab = R.tab || 'diri', ibu = w.jenis_kelamin === 'P' && (w.bln || 0) >= 180, anak = w.bln != null && w.bln < BATAS_IMUN_BLN;
  const k = X.k.get(w.no_kk) || {}, kel = S.d.Warga.filter(x => x.no_kk === w.no_kk);
  let isi = '';
  if (tab === 'diri' && R.edit === 'w') isi = formEditWarga(w);
  else if (tab === 'diri' && R.edit === 'k') isi = formEditKK(w, k);
  else if (tab === 'diri') isi = `<div class="card"><b>${esc(w.nama)}</b> ${tags(w)}<small>${fUmur(w.bln)} · ${w.jenis_kelamin === 'P' ? 'Perempuan' : 'Laki-laki'} · ${esc(w.agama || '-')}</small>
    <p class="f">NIK</p>${w.nik}<p class="f">No. KK</p>${w.no_kk}<p class="f">Tempat, tanggal lahir</p>${esc(w.tempat_lahir)}, ${fTgl(w.tanggal_lahir)}
    <p class="f">Agama</p>${esc(w.agama || '-')}<p class="f">Ayah / Ibu</p>${esc(w.nama_ayah || '-')} / ${esc(w.nama_ibu || '-')}
    <p class="f">No. HP</p><input id="hp" type="tel" value="${esc(w.no_hp)}" placeholder="08…"><button class="btn o s" data-a="hp">Simpan No. HP</button></div>
    <div class="card"><b>Koreksi data</b><br><br><button class="btn o s" data-a="editw">✏️ Edit data warga</button> <button class="btn o s" data-a="editk">✏️ Edit data KK</button></div>
    <div class="card"><p class="f">RT domisili</p><div class="chips">${['1', '2', '3', '4'].map(r => `<button class="chip ${k.rt === r ? 'on' : ''}" data-a="setrt" data-r="${r}">RT 0${r}</button>`).join('')}</div></div>
    <div class="card"><b>Anggota KK (${kel.length})</b>${kel.map(x => `<div class="row" data-a="buka" data-n="${x.nik}"><div>${esc(x.nama)}<small>${esc(x.hubungan_keluarga || '')}</small></div>${tags(x)}</div>`).join('')}</div>
    <button class="btn d" data-a="delw">Hapus warga ini</button>`;
  else if (tab === 'imun') isi = imunForm(w);
  else { const h = X.hamil.get(w.nik); isi = `<div class="card">${h ? `<b>🤰 Sedang hamil</b><p class="f">HPHT</p>${fTgl(h.hpht)}<p class="f">Usia kehamilan</p>${Math.floor((new Date(hariIni()) - new Date(h.hpht)) / (7 * 864e5))} minggu<p class="f">Perkiraan lahir (HPL)</p>${fTgl(h.hpl)}<br><br><button class="btn d" data-a="selesaiHamil">Kehamilan selesai</button>`
    : `<b>Tandai hamil</b><p class="f">HPHT (Hari Pertama Haid Terakhir)</p><input id="hpht" type="date" max="${hariIni()}"><button class="btn" data-a="hamil">Simpan kehamilan</button>`}</div>`; }
  el.innerHTML = `<a href="#warga" class="muted">← Daftar warga</a><div class="tabs" style="margin-top:8px"><button class="${tab === 'diri' ? 'on' : ''}" data-a="tab" data-t="diri">Data Diri</button>${anak ? `<button class="${tab === 'imun' ? 'on' : ''}" data-a="tab" data-t="imun">Imunisasi</button>` : ''}${ibu ? `<button class="${tab === 'hamil' ? 'on' : ''}" data-a="tab" data-t="hamil">Kehamilan</button>` : ''}</div>${isi}`;
};
function formEditWarga(w) {
  const kel = S.d.Warga.filter(x => x.no_kk === w.no_kk && x.nik !== w.nik);
  const op = (jk, v) => '<option value="">— tidak ada —</option>' + kel.filter(x => x.jenis_kelamin === jk).map(x => `<option value="${x.nik}" ${x.nik === v ? 'selected' : ''}>${esc(x.nama)}</option>`).join('');
  const ag = (AGAMA_LIST.includes(w.agama) || !w.agama ? AGAMA_LIST : [...AGAMA_LIST, w.agama]).map(x => `<option ${x === w.agama ? 'selected' : ''}>${esc(x)}</option>`).join('');
  return `<div class="card"><b>Edit data warga</b>
  <p class="f">Nama lengkap</p><input id="e_nama" value="${esc(w.nama)}">
  <p class="f">NIK (16 digit)</p><input id="e_nik" inputmode="numeric" value="${esc(w.nik)}">
  <p class="f">Jenis kelamin</p><select id="e_jk"><option ${w.jenis_kelamin === 'L' ? 'selected' : ''}>L</option><option ${w.jenis_kelamin === 'P' ? 'selected' : ''}>P</option></select>
  <p class="f">Tempat lahir</p><input id="e_tl" value="${esc(w.tempat_lahir)}">
  <p class="f">Tanggal lahir</p><input id="e_tgl" type="date" value="${esc(w.tanggal_lahir)}">
  <p class="f">Agama</p><select id="e_ag"><option value="">— pilih —</option>${ag}</select>
  <p class="f">Hubungan keluarga</p><input id="e_hub" value="${esc(w.hubungan_keluarga)}">
  <p class="f">Ibu (anggota KK yang sama)</p><select id="e_ibu">${op('P', w.nik_ibu)}</select>
  <p class="f">Ayah (anggota KK yang sama)</p><select id="e_ayah">${op('L', w.nik_ayah)}</select>
  <button class="btn" data-a="simpanw">Simpan perubahan</button><br><button class="btn o" data-a="batale">Batal</button></div>`;
}
function formEditKK(w, k) {
  return `<div class="card"><b>Edit data KK</b><p class="f">Nomor KK (16 digit)</p><input id="k_no" inputmode="numeric" value="${esc(w.no_kk)}">
  <p class="f">Nama kepala keluarga</p><input id="k_kep" value="${esc((k || {}).kepala_keluarga || '')}">
  <button class="btn" data-a="simpank">Simpan perubahan</button><br><button class="btn o" data-a="batale">Batal</button></div>`;
}
function imunForm(w) {
  const rec = (X.imun.get(w.nik) || []).sort((a, b) => a.tanggal_diberikan.localeCompare(b.tanggal_diberikan));
  const tot = Object.values(VAKSIN).reduce((a, b) => a + b, 0), pct = Math.round(rec.length / tot * 100);
  return `<div class="card"><b>Kartu Imunisasi</b> <small>${rec.length} dari ${tot} dosis · ${pct}%</small><div class="bar"><i style="width:${Math.min(100, pct)}%"></i></div>
  ${Object.keys(VAKSIN).map(v => { const r = rec.filter(x => x.jenis_vaksin === v); return `<div class="row" style="cursor:default"><div><b>${v}</b>${r.map(x => `<small>Dosis ${x.dosis_ke} · ${fTgl(x.tanggal_diberikan)} <a data-a="delimun" data-i="${x.id}" style="color:var(--r)">hapus</a></small>`).join('')}</div><span class="tag ${r.length >= VAKSIN[v] ? 't-balita' : 't-batita'}">${r.length}/${VAKSIN[v]}</span></div>`; }).join('')}</div>
  <div class="card"><b>Catat imunisasi baru</b><p class="f">Jenis vaksin</p><select id="iv">${Object.keys(VAKSIN).map(v => `<option>${v}</option>`).join('')}</select>
  <p class="f">Dosis ke-</p><select id="id">${[1, 2, 3, 4].map(n => `<option>${n}</option>`).join('')}</select><p class="f">Tanggal diberikan</p><input id="it" type="date" value="${hariIni()}" max="${hariIni()}">
  <p class="f">Petugas / Faskes</p><input id="ip" value="${esc(S.cfg.nama || '')}"><button class="btn" data-a="addimun">Simpan dosis</button></div>`;
}

R.imun = el => {
  const A = S.d.Warga.filter(w => w.bln != null && w.bln < BATAS_IMUN_BLN).sort((a, b) => a.bln - b.bln), tot = Object.values(VAKSIN).reduce((a, b) => a + b, 0);
  el.innerHTML = `<div class="card"><b>Anak sasaran imunisasi (${A.length})</b>${A.map(w => `<div class="row" data-a="bukaimun" data-n="${w.nik}"><div><b>${esc(w.nama)}</b><small>${fUmur(w.bln)} · RT 0${w.rt || '?'}</small></div><span class="tag t-upd">${(X.imun.get(w.nik) || []).length}/${tot}</span></div>`).join('') || '<p class="muted">Belum ada anak.</p>'}</div>`;
};

// ---- Unggah KK ----
let U = { step: 0, img: null, d: null };
R.unggah = el => {
  if (U.step === 0) el.innerHTML = `<div class="card"><b>Langkah 1 — Foto Kartu Keluarga</b><p class="muted">Pastikan KK terlihat utuh, terang, dan tidak miring.</p><button class="btn" data-a="cam">📷 Ambil Foto</button><br><button class="btn o" data-a="gal">🖼️ Pilih dari Galeri</button></div>`;
  else if (U.step === 1) el.innerHTML = `<div class="card"><img class="prev" src="data:image/jpeg;base64,${U.img}"><br><button class="btn" data-a="baca">✨ Baca Otomatis</button><br><button class="btn o" data-a="ulang">Ulangi Foto</button></div>`;
  else if (U.step === 2) el.innerHTML = `<div class="skel"></div><div class="skel"></div><div class="skel"></div><p class="muted" style="text-align:center">Membaca KK… biasanya 5–15 detik<br><b id="el">0</b> detik berlalu</p>`;
  else if (U.step === 3) formKK(el); else ringkas(el);
};
function formKK(el) {
  const d = U.d, bad = (v, t) => t === 'n' ? !is16(v) : t === 'd' ? !/^\d{4}-\d\d-\d\d$/.test(v) : !String(v).trim(), c = (v, t) => bad(v, t) ? 'bad' : '';
  const ada = X.k.get(d.kk.no_kk), dws = a => (umur(a.tanggal_lahir) || 0) >= 180;
  const ibu = d.anggota.filter(a => a.jenis_kelamin === 'P' && dws(a)), ayah = d.anggota.filter(a => a.jenis_kelamin === 'L' && dws(a));
  const opsi = (L, v) => '<option value="">— pilih —</option>' + L.filter(x => is16(x.nik)).map(x => `<option value="${x.nik}" ${x.nik === v ? 'selected' : ''}>${esc(x.nama)}</option>`).join('');
  const agm = v => (AGAMA_LIST.includes(v) || !v ? AGAMA_LIST : [...AGAMA_LIST, v]).map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  el.innerHTML = `${ada ? `<div class="card" style="background:var(--b2)"><b>KK sudah terdaftar</b><small>Anggota baru akan ditambahkan tanpa duplikasi NIK. Data lama (HPHT, imunisasi) tetap aman.</small></div>` : ''}
  <div class="card"><b>Informasi dokumen</b><p class="f ${c(d.kk.no_kk, 'n')}">Nomor KK (16 digit)</p><input class="${c(d.kk.no_kk, 'n')}" inputmode="numeric" data-k="no_kk" value="${esc(d.kk.no_kk)}">
  <p class="f">Kepala keluarga</p><input data-k="kepala_keluarga" value="${esc(d.kk.kepala_keluarga)}">
  <p class="f ${d.kk.rt ? '' : 'bad'}">Pilih RT domisili * (wajib, tidak dibaca dari foto)</p><div class="rt">${['1', '2', '3', '4'].map(r => `<button class="chip ${d.kk.rt === r ? 'on' : ''}" data-a="urt" data-r="${r}">RT 0${r}</button>`).join('')}</div></div>
  <h3>Anggota keluarga (${d.anggota.length})</h3>
  ${d.anggota.map((a, i) => { const b = umur(a.tanggal_lahir), anak = b != null && b < 180; return `<div class="card"><div style="display:flex;justify-content:space-between"><b>#${i + 1}</b><a data-a="hapusa" data-i="${i}" style="color:var(--r)">Hapus</a></div>
  <p class="f ${c(a.nama)}">Nama lengkap</p><input class="${c(a.nama)}" data-i="${i}" data-k="nama" value="${esc(a.nama)}"><p class="f ${c(a.nik, 'n')}">NIK (16 digit)</p><input class="${c(a.nik, 'n')}" inputmode="numeric" data-i="${i}" data-k="nik" value="${esc(a.nik)}">
  <p class="f">Jenis kelamin</p><select data-i="${i}" data-k="jenis_kelamin"><option ${a.jenis_kelamin === 'L' ? 'selected' : ''}>L</option><option ${a.jenis_kelamin === 'P' ? 'selected' : ''}>P</option></select>
  <p class="f">Tempat lahir</p><input data-i="${i}" data-k="tempat_lahir" value="${esc(a.tempat_lahir)}"><p class="f ${c(a.tanggal_lahir, 'd')}">Tanggal lahir</p><input type="date" class="${c(a.tanggal_lahir, 'd')}" data-i="${i}" data-k="tanggal_lahir" value="${esc(a.tanggal_lahir)}">
  <p class="f">Agama</p><select data-i="${i}" data-k="agama"><option value="">— pilih —</option>${agm(a.agama)}</select>
  ${anak ? `<p class="f ${b < 12 && !a.nik_ibu ? 'bad' : ''}">Ibu (agar status Busui terdeteksi)</p><select data-i="${i}" data-k="nik_ibu">${opsi(ibu, a.nik_ibu)}</select><p class="f">Ayah</p><select data-i="${i}" data-k="nik_ayah">${opsi(ayah, a.nik_ayah)}</select>` : ''}</div>`; }).join('')}
  <button class="btn o" data-a="tambaha">+ Tambah anggota manual</button><br><button class="btn" data-a="tinjau">Tinjau & Simpan →</button>`;
}
const normAgama = s => { const t = String(s || '').trim(), l = t.toLowerCase(); return AGAMA_LIST.find(x => l.startsWith(x.toLowerCase())) || t; };
function autoOrtu(A) {
  const dws = a => (umur(a.tanggal_lahir) || 0) >= 180, ibu = A.filter(a => a.jenis_kelamin === 'P' && dws(a)), ayah = A.filter(a => a.jenis_kelamin === 'L' && dws(a));
  const kepala = A.find(a => a.hubungan_keluarga === 'KEPALA KELUARGA');
  A.forEach(a => {
    const b = umur(a.tanggal_lahir); if (b == null || b >= 180) return;
    if (!a.nik_ibu && ibu.length === 1) a.nik_ibu = ibu[0].nik;
    if (!a.nik_ayah) { if (kepala && kepala.jenis_kelamin === 'L' && dws(kepala)) a.nik_ayah = kepala.nik; else if (ayah.length === 1) a.nik_ayah = ayah[0].nik; }
  });
}
function diff() {
  const r = { baru: 0, upd: 0, tetap: 0 };
  U.d.anggota.forEach(a => {
    const w = X.w.get(a.nik);
    if (!w) r.baru++; else if (['nama', 'jenis_kelamin', 'tempat_lahir', 'tanggal_lahir', 'agama'].some(f => w[f] !== a[f])) r.upd++; else r.tetap++;
  });
  return r;
}
function ringkas(el) {
  const r = diff(), tanpa = U.d.anggota.filter(a => { const b = umur(a.tanggal_lahir); return b != null && b < 12 && !a.nik_ibu; }).length;
  el.innerHTML = `<div class="card"><b>Ringkasan perubahan</b><p><span class="tag t-baru">${r.baru} baru</span><span class="tag t-upd">${r.upd} diperbarui</span><span class="tag t-tetap">${r.tetap} tidak berubah</span></p><p class="muted">KK ${U.d.kk.no_kk} · RT 0${U.d.kk.rt} · ${U.d.anggota.length} jiwa. Anggota yang tidak ada di foto tidak dihapus.</p>${tanpa ? `<p class="err">⚠️ ${tanpa} bayi (&lt;1 th) belum dipilih ibunya, jadi status Busui tidak terdeteksi. Kembali ke formulir untuk memilih.</p>` : ''}</div>
  <button class="btn" data-a="simpankk">💾 Simpan</button><br><button class="btn o" data-a="kembali">← Kembali ke formulir</button>`;
}
function compress(f) {
  return new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => { const s = Math.min(1, 1600 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * s; c.height = i.height * s; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .82).split(',')[1]); };
    i.onerror = no; i.src = URL.createObjectURL(f);
  });
}
['fCam', 'fGal'].forEach(id => $('#' + id).onchange = async e => { const f = e.target.files[0]; if (!f) return; e.target.value = ''; try { U.img = await compress(f); U.step = 1; tampil(); } catch (x) { toast('Foto tidak bisa dibuka', 1); } });
document.addEventListener('input', e => {
  const t = e.target; if (cur !== 'unggah' || U.step !== 3 || !t.dataset.k) return;
  if (t.dataset.i !== undefined) U.d.anggota[+t.dataset.i][t.dataset.k] = t.value; else U.d.kk[t.dataset.k] = t.value;
});

// ---- Unduh ----
let D = { fmt: 'penerima', rt: '', kat: '' };
R.unduh = el => {
  const L = dataUnduh();
  el.innerHTML = `<h3>1. Pilih format (.xlsx)</h3><div class="card"><div class="chips"><button class="chip ${D.fmt === 'penerima' ? 'on' : ''}" data-a="dfmt" data-v="penerima">Data Penerima Manfaat</button><button class="chip ${D.fmt === 'imun' ? 'on' : ''}" data-a="dfmt" data-v="imun">Pendataan Imunisasi</button></div>
  <h3 style="margin-top:0">2. Filter</h3><div class="chips">${['', '1', '2', '3', '4'].map(r => `<button class="chip ${D.rt === r ? 'on' : ''}" data-a="drt" data-v="${r}">${r ? 'RT 0' + r : 'Semua RT'}</button>`).join('')}</div>
  ${D.fmt === 'penerima' ? `<div class="chips">${[['', 'Semua Kategori'], ['anak', 'Balita & Batita'], ['hamil', 'Ibu Hamil'], ['busui', 'Ibu Menyusui']].map(k => `<button class="chip ${D.kat === k[0] ? 'on' : ''}" data-a="dkat" data-v="${k[0]}">${k[1]}</button>`).join('')}</div>` : ''}
  <p class="muted">${L.length} baris terpilih · NIK tetap 16 digit (format teks)</p><button class="btn" data-a="unduh">⬇️ Unduh Berkas Excel (.xlsx)</button></div>
  <h3>3. Akun & pengaturan</h3><div class="card"><b>Ganti kata sandi</b><input id="pl" type="password" placeholder="Password lama"><input id="pb" type="password" placeholder="Password baru (min. 6)"><button class="btn o" data-a="gantipw">Simpan password</button></div>
  <div class="card"><b>${esc(S.cfg.nama)}</b><small>RW ${esc(S.cfg.rw)} · cakupan 4 RT · ${S.d.KK.length} KK</small></div><button class="btn d" data-a="logout">Keluar dari aplikasi</button>`;
};
function dataUnduh() {
  if (D.fmt === 'imun') return S.d.Warga.filter(w => w.bln != null && w.bln < BATAS_IMUN_BLN && (!D.rt || w.rt === D.rt));
  return S.d.Warga.filter(w => (!D.rt || w.rt === D.rt) && (D.kat === '' ? w.cat.length : D.kat === 'anak' ? w.cat.some(c => c === 'batita' || c === 'balita') : w.cat.includes(D.kat)));
}
function bangunXlsx() {
  const L = dataUnduh(), nm = n => (X.w.get(n) || {}).nama || '', aoa = [];
  if (D.fmt === 'penerima') {
    aoa.push(['NO', 'NAMA', 'TGL LAHIR', 'GENDER', 'NIK', 'HPHT', 'NAMA ANAK', 'NIK ANAK', 'TGL LAHIR ANAK', 'NAMA IBU', 'NIK IBU']);
    L.forEach((w, i) => {
      const h = X.hamil.get(w.nik), bayi = w.cat.includes('busui') ? S.d.Warga.find(x => x.nik_ibu === w.nik && x.bln != null && x.bln < 12) : null;
      aoa.push([i + 1, w.nama, fTgl(w.tanggal_lahir), w.jenis_kelamin, w.nik, h ? fTgl(h.hpht) : '', bayi ? bayi.nama : '', bayi ? bayi.nik : '', bayi ? fTgl(bayi.tanggal_lahir) : '', w.nik_ibu ? nm(w.nik_ibu) || w.nama_ibu : w.nama_ibu, w.nik_ibu]);
    });
  } else {
    const kol = []; Object.entries(VAKSIN).forEach(([v, n]) => { for (let i = 1; i <= n; i++) kol.push([v, i]); });
    aoa.push(['NIK ANAK', 'NAMA', 'JK', 'TEMPAT LAHIR', 'TGL LAHIR', 'NAMA IBU', 'NIK IBU', 'NAMA AYAH', 'NIK AYAH', 'RT', 'RW', 'NO HP', ...kol.map(k => k[0] + ' ' + k[1])]);
    L.forEach(w => { const m = X.imun.get(w.nik) || []; aoa.push([w.nik, w.nama, w.jenis_kelamin, w.tempat_lahir, fTgl(w.tanggal_lahir), w.nama_ibu, w.nik_ibu, w.nama_ayah, w.nik_ayah, 'RT ' + w.rt, S.cfg.rw, w.no_hp, ...kol.map(k => { const r = m.find(x => x.jenis_vaksin === k[0] && +x.dosis_ke === k[1]); return r ? fTgl(r.tanggal_diberikan) : ''; })]); });
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa), wb = XLSX.utils.book_new();
  ws['!cols'] = aoa[0].map((_, i) => ({ wch: Math.min(32, Math.max(10, ...aoa.slice(0, 60).map(r => String(r[i] ?? '').length + 2))) }));
  XLSX.utils.book_append_sheet(wb, ws, D.fmt === 'penerima' ? 'Penerima Manfaat' : 'Imunisasi');
  XLSX.writeFile(wb, `Posyandu_RW${S.cfg.rw}_${D.fmt === 'penerima' ? 'PenerimaManfaat' : 'Imunisasi'}${D.rt ? '_RT0' + D.rt : ''}.xlsx`);
}
function muatXlsx() {
  return new Promise((ok, no) => { if (window.XLSX) return ok(); const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
}

// ================= EVENT (delegasi) =================
const A = {
  login: doLogin, logout: doLogout,
  filter: b => { F = { q: '', kat: new Set(b.dataset.f ? [b.dataset.f] : []), rt: '', lim: 80 }; go('warga'); },
  kat: b => { F.kat.has(b.dataset.k) ? F.kat.delete(b.dataset.k) : F.kat.add(b.dataset.k); F.lim = 80; isiWarga(); },
  frt: b => { F.rt = b.dataset.r; F.lim = 80; isiWarga(); },
  lagi: () => { F.lim += 80; isiWarga(); },
  buka: b => { R.tab = 'diri'; R.edit = ''; go('detail/' + b.dataset.n); },
  bukaimun: b => { R.tab = 'imun'; R.edit = ''; go('detail/' + b.dataset.n); },
  tab: b => { R.tab = b.dataset.t; R.edit = ''; tampil(); },
  editw: () => { R.edit = 'w'; tampil(); }, editk: () => { R.edit = 'k'; tampil(); }, batale: () => { R.edit = ''; tampil(); },
  simpanw: () => {
    const w = X.w.get(arg), v = id => $('#' + id).value.trim();
    const n = { nik: v('e_nik').replace(/\D/g, ''), nama: v('e_nama'), jenis_kelamin: $('#e_jk').value, tempat_lahir: v('e_tl'), tanggal_lahir: $('#e_tgl').value, agama: $('#e_ag').value, hubungan_keluarga: v('e_hub'), nik_ibu: $('#e_ibu').value, nik_ayah: $('#e_ayah').value };
    if (!is16(n.nik)) return toast('NIK harus 16 digit', 1);
    if (!n.nama) return toast('Nama wajib diisi', 1);
    if (n.nik !== w.nik && X.w.has(n.nik)) return toast('NIK sudah dipakai warga lain', 1);
    const lama = arg; arg = n.nik; if (n.nik !== lama) history.replaceState(null, '', '#detail/' + n.nik);
    R.edit = ''; aksi('editWarga', { nik_lama: lama, data: n }); toast('Data diperbarui');
  },
  simpank: () => {
    const w = X.w.get(arg), k = X.k.get(w.no_kk), no = $('#k_no').value.replace(/\D/g, ''), kep = $('#k_kep').value.trim();
    if (!k) return toast('KK tidak ditemukan', 1);
    if (!is16(no)) return toast('Nomor KK harus 16 digit', 1);
    if (no !== w.no_kk && X.k.has(no)) return toast('Nomor KK sudah terdaftar', 1);
    R.edit = ''; aksi('editKK', { no_kk_lama: w.no_kk, no_kk: no, kepala_keluarga: kep }); toast('Data KK diperbarui');
  },
  hp: () => { aksi('setHP', { nik: arg, no_hp: $('#hp').value.trim() }); toast('No. HP disimpan'); },
  setrt: b => aksi('setRT', { no_kk: X.w.get(arg).no_kk, rt: b.dataset.r }),
  delw: () => { if (confirm('Hapus warga ini beserta riwayat imunisasi & kehamilannya?')) { const n = arg; go('warga'); aksi('delWarga', { nik: n }); toast('Warga dihapus'); } },
  hamil: () => { const v = $('#hpht').value; if (!v) return toast('Isi HPHT dulu', 1); aksi('setHamil', { nik: arg, hamil: true, hpht: v }); toast('Kehamilan dicatat'); },
  selesaiHamil: () => { if (confirm('Tandai kehamilan selesai?')) aksi('setHamil', { nik: arg, hamil: false }); },
  addimun: () => { aksi('addImun', { id: uid(), nik_anak: arg, jenis_vaksin: $('#iv').value, dosis_ke: $('#id').value, tanggal_diberikan: $('#it').value, petugas: $('#ip').value }); toast('Dosis dicatat'); },
  delimun: b => { if (confirm('Hapus catatan dosis ini?')) aksi('delImun', { id: b.dataset.i }); },
  cam: () => $('#fCam').click(), gal: () => $('#fGal').click(),
  ulang: () => { U = { step: 0, img: null, d: null }; tampil(); },
  baca: async () => {
    U.step = 2; tampil();
    const t0 = Date.now(), iv = setInterval(() => { const e = $('#el'); if (e) e.textContent = Math.round((Date.now() - t0) / 1000); }, 1000);
    try {
      const r = await api('ocr', { img: U.img }, 120000); if (!r.success) throw new Error(r.message);
      const h = r.hasil, t = x => String(x || '').trim(), nk = String(h.no_kk || '').replace(/\D/g, ''), kk = X.k.get(nk), kepala = t(h.kepala_keluarga);
      const ang = (h.anggota || []).map(a => { const nik = String(a.nik || '').replace(/\D/g, ''), l = X.w.get(nik) || {}; return { nik, nama: t(a.nama), jenis_kelamin: a.jenis_kelamin === 'P' ? 'P' : 'L', tempat_lahir: t(a.tempat_lahir), tanggal_lahir: t(a.tanggal_lahir), agama: normAgama(a.agama), hubungan_keluarga: l.hubungan_keluarga || '', nama_ayah: l.nama_ayah || '', nama_ibu: l.nama_ibu || '', nik_ayah: l.nik_ayah || '', nik_ibu: l.nik_ibu || '' }; });
      ang.forEach(a => { if (!a.hubungan_keluarga && kepala && a.nama.toUpperCase() === kepala.toUpperCase()) a.hubungan_keluarga = 'KEPALA KELUARGA'; });
      autoOrtu(ang);
      U.d = { kk: { no_kk: nk, kepala_keluarga: kepala, alamat: kk ? kk.alamat : '', rt: kk ? kk.rt : '' }, anggota: ang };
      U.step = 3;
    } catch (e) { if (e.message !== 'AUTH') { toast('Gagal membaca: ' + e.message, 1); U.step = 1; } }
    clearInterval(iv); tampil();
  },
  urt: b => { U.d.kk.rt = b.dataset.r; tampil(); },
  hapusa: b => { U.d.anggota.splice(+b.dataset.i, 1); tampil(); },
  tambaha: () => { U.d.anggota.push({ nik: '', nama: '', jenis_kelamin: 'L', tempat_lahir: '', tanggal_lahir: '', hubungan_keluarga: '', agama: '', nama_ayah: '', nama_ibu: '', nik_ayah: '', nik_ibu: '' }); tampil(); },
  tinjau: () => {
    const d = U.d; if (!is16(d.kk.no_kk)) return toast('Nomor KK harus 16 digit', 1); if (!d.kk.rt) return toast('Pilih RT dulu', 1);
    if (!d.anggota.length) return toast('Belum ada anggota', 1);
    if (d.anggota.some(a => !is16(a.nik) || !a.nama.trim())) return toast('Periksa kolom merah (NIK 16 digit & nama)', 1);
    if (new Set(d.anggota.map(a => a.nik)).size !== d.anggota.length) return toast('Ada NIK ganda dalam KK ini', 1);
    d.anggota.forEach(a => { const m = d.anggota.find(x => x.nik === a.nik_ibu), f = d.anggota.find(x => x.nik === a.nik_ayah); a.nama_ibu = m ? m.nama : a.nama_ibu; a.nama_ayah = f ? f.nama : a.nama_ayah; }); U.step = 4; tampil();
  },
  kembali: () => { U.step = 3; tampil(); },
  simpankk: () => { aksi('saveKK', { kk: U.d.kk, anggota: U.d.anggota }, U.img); U = { step: 0, img: null, d: null }; toast('Tersimpan · menyinkron di latar belakang'); go('warga'); },
  dfmt: b => { D.fmt = b.dataset.v; tampil(); }, drt: b => { D.rt = b.dataset.v; tampil(); }, dkat: b => { D.kat = b.dataset.v; tampil(); },
  unduh: async b => { b.disabled = true; try { await muatXlsx(); bangunXlsx(); toast('Berkas terunduh'); } catch (e) { toast('Gagal membuat Excel (cek internet)', 1); } b.disabled = false; },
  gantipw: async () => {
    try { const r = await api('password', { lama: $('#pl').value, baru: $('#pb').value }); toast(r.message, !r.success); if (r.success) { $('#pl').value = ''; $('#pb').value = ''; } } catch (e) {}
  }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) { e.preventDefault(); A[b.dataset.a](b); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && !$('#p-login').hidden) doLogin(); });

// ================= START =================
if (token) { keApp(); pump(); sinkron(); } else keLogin('');
