import type { Account, Category, Transaction, TransactionInput } from "./model";

// Logika form tambah/edit transaksi, terpisah dari komponennya supaya bisa dites.
// Koreksi saldo (adjustment) tidak dibuat atau diedit lewat form ini, melainkan lewat "Sesuaikan saldo" di akun.

export type FormType = "expense" | "income" | "transfer";

// Angka disimpan sebagai string supaya field bisa dikosongkan saat mengetik
export interface TransactionFormState {
    type: FormType;
    amount: string;
    accountId: string;
    toAccountId: string; // hanya dipakai untuk transfer
    categoryId: string; // hanya dipakai untuk pemasukan/pengeluaran
    date: string;
    note: string;
}

const active = <T extends { archived: boolean }>(items: readonly T[]) => items.filter((i) => !i.archived);

// Akun yang paling terakhir dipakai (menurut waktu input, bukan tanggal transaksi) dan masih aktif.
// Kalau belum ada, akun aktif pertama yang bukan tabungan, karena belanja harian jarang dari tabungan.
export function lastUsedAccountId(transactions: readonly Transaction[], accounts: readonly Account[]): string {
    const usable = new Set(active(accounts).map((a) => a.id));
    let latest: Transaction | undefined;
    for (const tx of transactions) {
        if (tx.type === "adjustment" || !usable.has(tx.accountId) || !tx.createdAt) continue;
        if (!latest || tx.createdAt.toMillis() > latest.createdAt!.toMillis()) latest = tx;
    }
    if (latest) return latest.accountId;
    const list = active(accounts);
    return (list.find((a) => a.type !== "savings") ?? list[0])?.id ?? "";
}

// Akun tujuan bawaan untuk transfer: akun tabungan pertama selain akun asal; kalau tidak ada, akun aktif lain mana pun
export function defaultTransferTarget(accounts: readonly Account[], fromId: string): string {
    const others = active(accounts).filter((a) => a.id !== fromId);
    return (others.find((a) => a.type === "savings") ?? others[0])?.id ?? "";
}

function firstCategory(categories: readonly Category[], type: "income" | "expense"): string {
    return active(categories).find((c) => c.type === type)?.id ?? "";
}

export function newTransactionForm({ accounts, categories, transactions, today }: {
    accounts: readonly Account[]; categories: readonly Category[]; transactions: readonly Transaction[]; today: string;
}): TransactionFormState {
    const accountId = lastUsedAccountId(transactions, accounts);
    return {
        type: "expense",
        amount: "",
        accountId,
        toAccountId: defaultTransferTarget(accounts, accountId),
        categoryId: firstCategory(categories, "expense"),
        date: today,
        note: "",
    };
}

// Isi form edit dari transaksi yang ada. Field yang tidak dipakai jenis tersebut diisi bawaan,
// supaya kalau jenisnya diganti di form, pilihannya langsung masuk akal.
export function editTransactionForm(tx: Transaction, accounts: readonly Account[], categories: readonly Category[]): TransactionFormState {
    if (tx.type === "adjustment") throw new Error("Koreksi saldo tidak diedit lewat form transaksi.");
    return {
        type: tx.type,
        amount: String(tx.amount),
        accountId: tx.accountId,
        toAccountId: tx.type === "transfer" ? tx.toAccountId : defaultTransferTarget(accounts, tx.accountId),
        categoryId: tx.type === "transfer" ? firstCategory(categories, "expense") : tx.categoryId,
        date: tx.date,
        note: tx.note,
    };
}

// Ganti jenis transaksi. Kategori ikut diganti kalau tidak cocok dengan jenis yang baru.
export function changeFormType(
    form: TransactionFormState, type: FormType, accounts: readonly Account[], categories: readonly Category[],
): TransactionFormState {
    const next = { ...form, type };
    if (type !== "transfer") {
        const current = categories.find((c) => c.id === form.categoryId);
        if (current?.type !== type) next.categoryId = firstCategory(categories, type);
    } else if (!form.toAccountId || form.toAccountId === form.accountId) {
        next.toAccountId = defaultTransferTarget(accounts, form.accountId);
    }
    return next;
}

const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

// Dokumen yang ditulis ke Firestore (tanpa createdAt), atau pesan kesalahan untuk ditampilkan di form
export function toTransactionInput(form: TransactionFormState): { value: TransactionInput } | { error: string } {
    const amount = Number(form.amount);
    if (!form.amount || !Number.isSafeInteger(amount) || amount <= 0) return { error: "Jumlah harus lebih dari 0." };
    if (!form.accountId) return { error: "Buat akun dulu sebelum mencatat transaksi." };
    if (!DATE_PATTERN.test(form.date)) return { error: "Tanggal tidak valid." };
    const note = form.note.trim();
    if (note.length > 500) return { error: "Catatan maksimal 500 karakter." };

    const base = { amount, accountId: form.accountId, date: form.date, note };
    if (form.type === "transfer") {
        if (!form.toAccountId) return { error: "Pilih akun tujuan." };
        if (form.toAccountId === form.accountId) return { error: "Akun asal dan tujuan harus berbeda." };
        return { value: { ...base, type: "transfer", toAccountId: form.toAccountId } };
    }
    if (!form.categoryId) return { error: "Buat kategori dulu sebelum menyimpan transaksi." };
    return { value: { ...base, type: form.type, categoryId: form.categoryId } };
}

// Pilihan di dropdown: yang aktif, ditambah pilihan saat ini kalau sudah diarsipkan (saat mengedit transaksi lama)
export function selectableOptions<T extends { id: string; archived: boolean }>(items: readonly T[], selectedId: string): T[] {
    return items.filter((i) => !i.archived || i.id === selectedId);
}
