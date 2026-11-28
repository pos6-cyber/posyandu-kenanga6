# Panduan Instalasi — Posyandu Kenanga 6

## A. Backend (Google Apps Script)
1. Buka https://script.google.com → **Proyek baru**.
2. Ganti isi `Code.gs` dengan isi **Kode.gs** (rename file jadi `Kode`). Ubah `RW_DEFAULT` di baris atas sesuai nomor RW Anda.
3. ⚙️ Project Settings → centang **Show "appsscript.json"** → ganti isinya dengan **appsscript.json** yang disediakan.
4. Pilih fungsi `setupAppEnvironment` → ▶ Run (**HANYA SEKALI**) → izinkan akses. Buka **Execution log**: catat **username `admin` + password awal**, dan pastikan folder Drive + file Sheets terbuat.
5. ⚙️ Project Settings → **Script Properties** → tambah:
   - `OCR_PROVIDER` = `gemini` (kunci gratis dari aistudio.google.com) atau `anthropic`
   - `OCR_KEY` = API key Anda
   - (opsional) `OCR_MODEL` = nama model bila ingin mengganti bawaan
6. **Deploy → New deployment → Web app** · Execute as: **Me** · Who has access: **Anyone** → Deploy → salin URL berakhiran `/exec`.
   Setiap kali Kode.gs diubah: Deploy → *Manage deployments* → edit → **New version**.

## B. Frontend (GitHub Pages)
1. Ekstrak ZIP. Buka `js/config.js`, ganti `GAS_URL` dengan URL `/exec` tadi. Simpan.
2. Folder yang di-`git init` adalah **folder hasil ekstrak itu sendiri** (`posyandu-kenanga-6`) — yang di dalamnya langsung terlihat `index.html`. Verifikasi dengan `dir` (Windows) / `ls` (Mac/Linux) sebelum `git init`.
3. Ikuti langkah Git → push → Settings → Pages (branch `main`, folder `/root`). Minta saya memandu langkah demi langkah di chat.
4. Buka `https://USERNAME.github.io/NAMA-REPO/`, login, lalu **Tambahkan ke layar utama** di Chrome/Safari.

## C. Uji cepat
Login → ganti password (menu Unduh) → unggah 1 KK → cek sheet `KK` & `Warga` terisi → unggah KK yang sama → pastikan tidak ada NIK ganda → catat imunisasi → unduh Excel.

## D. Pembaruan: kolom Agama
Jika database sudah dibuat dari versi sebelumnya: tempel Kode.gs baru → jalankan fungsi `migrasiAgama` **sekali** → Deploy → Manage deployments → ✏️ → **New version**. Lalu isi/ubah `OCR_MODEL` = `gemini-3.8-flash` di Script Properties bila belum.
