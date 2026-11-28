// ⚠️ Isi GAS_URL dengan URL /exec dari Deploy → New deployment → Web app, SEBELUM push ke GitHub.
const GAS_URL = 'https://script.google.com/macros/s/AKfycbz7yVoqBSRRKoz_zPJUsoYrGSdvG2c73yjzaK5k-PLBJPZgpnh_mdM7eNv3ulucpT4/exec';

// Urutan kolom — harus sama dengan Kode.gs
const H = {
  KK: ['no_kk','kepala_keluarga','alamat','rt','rw','id_foto_kk','tgl_dibuat','tgl_diubah'],
  Warga: ['nik','no_kk','nama','jenis_kelamin','tempat_lahir','tanggal_lahir','hubungan_keluarga','nama_ayah','nama_ibu','nik_ayah','nik_ibu','no_hp','status_hamil','tgl_diubah'],
  Kehamilan: ['nik_ibu','hpht','usia_kehamilan','hpl','catatan','status'],
  Imunisasi: ['id','nik_anak','jenis_vaksin','dosis_ke','tanggal_diberikan','petugas']
};
// Jenis vaksin & jumlah dosis (sesuaikan dengan buku imunisasi asli)
const VAKSIN = { 'Hepatitis B':1, 'BCG':1, 'Polio':4, 'DPT-HB-Hib':3, 'IPV':2, 'PCV':3, 'Rotavirus':3, 'Campak/MR':2 };
const BATAS_IMUN_BLN = 60; // anak < 5 tahun masuk daftar imunisasi
