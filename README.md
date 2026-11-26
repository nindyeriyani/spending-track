# Spending Track

Aplikasi web untuk mencatat keuangan pribadi per akun (tunai, rekening, e-wallet, tabungan): pemasukan, pengeluaran, transfer antar akun, budget bulanan, dan target tabungan. Dibuat dengan Next.js dan Firebase (Authentication + Cloud Firestore), di-hosting di Vercel, dan bisa di-install ke layar utama HP (PWA).

## Fitur

- Login dengan email/password atau Google; akun baru langsung mendapat akun "Tunai" dan "Tabungan" serta kategori bawaan
- **Akun keuangan** (tunai, bank, e-wallet, tabungan) dengan saldo awal; saldo setiap akun dan total saldo selalu dihitung dari transaksinya
- Transaksi **pemasukan, pengeluaran, dan transfer** antar akun. Menabung adalah transfer ke akun tabungan, jadi tidak dihitung sebagai pengeluaran
- **Sesuaikan saldo**: cocokkan saldo di aplikasi dengan saldo asli; selisihnya dicatat sebagai koreksi yang tidak masuk laporan
- Ringkasan bulanan: pemasukan, pengeluaran, selisih, dan saldo akhir bulan untuk bulan yang sudah lewat
- Budget **per bulan** per kategori, dengan peringatan saat hampir habis atau terlampaui dan tombol salin dari bulan lalu
- Target tabungan yang terhubung ke akun tabungan, dengan tenggat opsional dan saran tabungan per bulan
- Kategori dan akun yang sudah dipakai diarsipkan, bukan dihapus, supaya riwayat tetap utuh
- Unduh laporan bulanan ke Excel (ringkasan, saldo per akun, transaksi, budget)
- Tetap bisa mencatat saat offline (tersinkron saat online lagi)
- Hapus akun beserta semua data, dan halaman [Kebijakan Privasi](src/app/privacy/page.tsx)

## Menjalankan secara lokal

Butuh Node.js 22.

```bash
npm install
cp .env.example .env.local   # lalu isi konfigurasi Firebase
npm run dev                  # http://localhost:3000
```

Nilai di `.env.local` ada di Firebase Console → Project Settings → General → Your apps (Web). Di Firebase Console, aktifkan juga **Authentication → Sign-in method → Email/Password** dan **Google**.

### Tanpa menyentuh data asli (emulator)

Untuk mencoba fitur tanpa memakai project Firebase asli, jalankan emulator lokal lalu arahkan app ke sana:

```bash
npm run emulators   # Auth di :9099, Firestore di :8080 (butuh Java 21 atau lebih baru)
NEXT_PUBLIC_FIREBASE_EMULATORS=true NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-spending-track npm run dev
```

Data emulator hilang saat emulator dimatikan.

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Server development |
| `npm run build` / `npm start` | Build dan jalankan versi produksi |
| `npm run lint` | ESLint |
| `npm run typecheck` | Pemeriksaan TypeScript |
| `npm test` | Unit test (Vitest) untuk logika di `src/lib` |
| `npm run test:rules` | Tes aturan Firestore dengan emulator (butuh Java 21) |
| `npm run emulators` | Emulator Auth + Firestore |

CI di GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) menjalankan lint, typecheck, unit test, build, dan tes aturan Firestore di setiap push ke `main` dan setiap pull request.

## Deploy

- **App**: Vercel men-deploy otomatis setiap push ke `main`. Variabel `NEXT_PUBLIC_FIREBASE_*` diisi di pengaturan project Vercel.
- **Aturan Firestore** ([firestore.rules](firestore.rules)) tidak ikut ter-deploy bersama app. Setelah mengubahnya, publish lewat Firebase Console (Firestore → Rules) atau `npx firebase deploy --only firestore:rules`. Publish aturan **sebelum** men-deploy kode yang menulis field baru, karena aturan menolak field yang tidak dikenal.

## Struktur

```
src/
  app/                  halaman (page.tsx: login atau dashboard), privacy/, manifest.ts
  components/           TransactionForm, AccountMenu, Auth, Dialog (pop up yang bisa dipakai dengan keyboard)
  components/manage/    kelola akun (termasuk sesuaikan saldo) dan kelola kategori
  components/dashboard/ dashboard: header, tab Ringkasan/Budget/Target, form budget dan target
  hooks/                useLedger (sinkronisasi Firestore), useAlert, useToday, useAuthUser
  lib/                  logika murni + unit test: model.ts (bentuk data), ledger.ts (saldo, laporan,
                        budget, target), transactionForm.ts, manage.ts, display.ts, exportExcel.ts
tests/rules/            tes aturan Firestore
firestore.rules         aturan keamanan database
```

## Catatan desain

- **Data per user**: semua dokumen ada di `users/{uid}/accounts|categories|transactions|budgets|goals`. Aturan Firestore memastikan setiap akun hanya bisa membaca dan menulis datanya sendiri, dan memeriksa bentuk setiap dokumen (lihat [src/lib/model.ts](src/lib/model.ts)).
- **Saldo tidak disimpan**: saldo akun = saldo awal + semua transaksi akun itu, dihitung di perangkat ([`accountBalances`](src/lib/ledger.ts)). Karena itu semua transaksi dimuat sekaligus, bukan per bulan. Untuk pemakaian pribadi ini ringan: setelah pemuatan pertama Firestore membaca dari cache perangkat dan hanya mengambil perubahan.
- **Empat jenis transaksi**: `income` dan `expense` (punya kategori), `transfer` (punya akun tujuan, tidak masuk pemasukan/pengeluaran), dan `adjustment` (koreksi saldo bertanda, juga tidak masuk laporan). Aturan Firestore memeriksa field yang wajib dan terlarang untuk tiap jenis.
- **Budget per bulan**: ID dokumen `<YYYY-MM>_<categoryId>`, jadi mengubah limit bulan ini tidak mengubah riwayat bulan lalu.
- **Target = saldo akun tabungan**: setiap target terhubung ke satu akun bertipe tabungan. Menarik dana cukup transfer balik, jadi riwayatnya tercatat.
- **Arsip, bukan hapus**: akun dan kategori yang sudah dipakai diberi `archived: true` dan disembunyikan dari pilihan, sehingga transaksi lama tetap punya nama dan ikon. Akun yang saldonya belum nol atau masih dipakai target tidak bisa diarsipkan.
- **Isi bawaan**: saat server mengonfirmasi user belum punya akun maupun kategori, `useLedger` membuat akun dan kategori bawaan dengan ID tetap, supaya tidak dobel walau dua tab terbuka.
- **Tulisan tidak ditunggu**: Firestore langsung menyimpan perubahan di perangkat (termasuk saat offline) lalu menyinkronkannya; kegagalan dari server dilaporkan belakangan lewat alert.
- **Tanggal transaksi** disimpan sebagai string `YYYY-MM-DD` waktu lokal, bukan timestamp, supaya tidak bergeser karena zona waktu.
