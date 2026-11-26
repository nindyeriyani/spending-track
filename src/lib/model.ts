import type { Timestamp } from "firebase/firestore";

// Model data baru (berbasis akun). Semua dokumen ada di users/{uid}/..., bentuknya diperiksa oleh firestore.rules.
// Selama UI belum pindah, model lama di ./types.ts masih dipakai; file itu dihapus setelah semuanya memakai file ini.

// users/{uid}/accounts/{id}: tempat uang berada (dompet, rekening, e-wallet, tabungan).
// Saldo tidak disimpan: saldo = openingBalance + semua transaksi akun itu (lihat accountBalances di ./ledger.ts).
export type AccountType = "cash" | "bank" | "ewallet" | "savings";

export interface AccountInput {
    name: string;
    type: AccountType;
    icon: string; // nama ikon Font Awesome, mis. "wallet"
    openingBalance: number; // saldo saat akun mulai dicatat
    archived: boolean; // akun yang sudah tidak dipakai; riwayatnya tetap ada
    createdAt?: Timestamp;
}

export interface Account extends AccountInput {
    id: string;
}

// users/{uid}/categories/{id}. Kategori yang sudah dipakai transaksi tidak dihapus, hanya diarsipkan,
// supaya transaksi lama tetap punya nama dan ikon.
export type CategoryType = "income" | "expense";

export interface CategoryInput {
    name: string;
    icon: string;
    type: CategoryType;
    archived: boolean;
    createdAt?: Timestamp;
}

export interface Category extends CategoryInput {
    id: string;
}

// users/{uid}/transactions/{id}
interface TransactionBase {
    amount: number;
    date: string; // "YYYY-MM-DD", tanggal lokal
    note: string;
    accountId: string; // akun sumber (untuk pemasukan: akun yang menerima)
    createdAt?: Timestamp; // waktu input, untuk urutan tampilan
}

// - income / expense: uang masuk/keluar dari akun, punya kategori. amount > 0.
// - transfer: uang pindah dari accountId ke toAccountId (mis. menabung). Tidak dihitung sebagai pemasukan
//   atau pengeluaran. amount > 0.
// - adjustment: koreksi saldo supaya sama dengan saldo asli (rekonsiliasi). amount bertanda: positif
//   menambah saldo, negatif mengurangi. Tidak masuk laporan pemasukan/pengeluaran.
export type TransactionInput =
    | (TransactionBase & { type: "income" | "expense"; categoryId: string })
    | (TransactionBase & { type: "transfer"; toAccountId: string })
    | (TransactionBase & { type: "adjustment" });

export type TransactionType = TransactionInput["type"];

export type Transaction = TransactionInput & { id: string };

// users/{uid}/budgets/{month}_{categoryId} (lihat budgetId di ./ledger.ts).
// Satu dokumen per bulan per kategori, jadi mengubah limit bulan ini tidak mengubah riwayat bulan lalu.
export interface BudgetInput {
    month: string; // "YYYY-MM"
    categoryId: string; // kategori pengeluaran
    limit: number;
}

export interface Budget extends BudgetInput {
    id: string;
}

// users/{uid}/goals/{id}. Progres = saldo akun tabungan yang terhubung.
export interface GoalInput {
    name: string;
    targetAmount: number;
    accountId: string;
    deadline?: string; // "YYYY-MM-DD"
    createdAt?: Timestamp;
}

export interface Goal extends GoalInput {
    id: string;
}
