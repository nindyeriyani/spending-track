import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
    faBriefcase, faBuildingColumns, faCoins, faCreditCard, faLandmark, faMobileScreen, faMoneyBillWave, faPiggyBank,
    faSackDollar, faStar, faVault, faWallet,
} from "@fortawesome/free-solid-svg-icons";
import { formatRupiah } from "./format";
import type { Account, AccountType, Budget, Goal, Transaction } from "./model";

// Logika kelola akun dan kategori (tambah, ganti nama, hapus/arsipkan), terpisah dari komponennya supaya bisa dites.

// ---------- Jenis dan ikon akun ----------

export const ACCOUNT_TYPES: readonly { type: AccountType; label: string; icon: IconDefinition }[] = [
    { type: "cash", label: "Tunai", icon: faWallet },
    { type: "bank", label: "Bank", icon: faBuildingColumns },
    { type: "ewallet", label: "E-Wallet", icon: faMobileScreen },
    { type: "savings", label: "Tabungan", icon: faPiggyBank },
];

export const ACCOUNT_ICONS: readonly IconDefinition[] = [
    faWallet, faBuildingColumns, faLandmark, faMobileScreen, faCreditCard, faPiggyBank, faVault, faCoins,
    faMoneyBillWave, faSackDollar, faBriefcase, faStar,
];

const ACCOUNT_ICONS_BY_NAME = new Map<string, IconDefinition>(ACCOUNT_ICONS.map((icon) => [icon.iconName, icon]));

export function accountIcon(name: string): IconDefinition {
    return ACCOUNT_ICONS_BY_NAME.get(name) ?? faWallet;
}

export function accountTypeLabel(type: AccountType): string {
    return ACCOUNT_TYPES.find((t) => t.type === type)?.label ?? type;
}

// ---------- Nama ----------

// Nama akun/kategori harus unik (tidak peka huruf besar/kecil), termasuk terhadap yang diarsipkan,
// supaya riwayat lama tidak tertukar dengan yang baru. Mengembalikan pesan kesalahan atau null.
export function nameError(items: readonly { id: string; name: string }[], name: string, label: string, exceptId?: string): string | null {
    const trimmed = name.trim();
    if (!trimmed) return `Nama ${label} tidak boleh kosong.`;
    if (trimmed.length > 50) return `Nama ${label} maksimal 50 karakter.`;
    const taken = items.find((i) => i.id !== exceptId && i.name.trim().toLowerCase() === trimmed.toLowerCase());
    return taken ? `Nama "${trimmed}" sudah dipakai.` : null;
}

// ---------- Hapus atau arsipkan ----------

// Yang belum pernah dipakai dihapus. Yang sudah dipakai diarsipkan, supaya riwayat transaksinya tetap
// punya nama dan ikon. "blocked" berarti harus dibereskan dulu, dengan alasan yang bisa ditampilkan.
export type Removal = { kind: "delete" } | { kind: "archive" } | { kind: "blocked"; reason: string };

export function accountRemoval(account: Account, { transactions, goals, balance }: {
    transactions: readonly Transaction[]; goals: readonly Goal[]; balance: number;
}): Removal {
    const goal = goals.find((g) => g.accountId === account.id);
    if (goal) return { kind: "blocked", reason: `Akun ini dipakai target "${goal.name}". Pindahkan target ke akun lain atau hapus targetnya dulu.` };
    // Saldo akun yang diarsipkan tetap masuk total kekayaan, tapi tidak terlihat lagi di daftar akun,
    // jadi saldonya harus dikosongkan dulu supaya tidak ada uang yang "tersembunyi"
    if (balance !== 0) {
        return { kind: "blocked", reason: `Saldo akun ini masih ${formatRupiah(balance)}. Pindahkan saldonya ke akun lain dengan transfer, atau sesuaikan saldonya ke 0 dulu.` };
    }
    const used = transactions.some((tx) => tx.accountId === account.id || (tx.type === "transfer" && tx.toAccountId === account.id));
    return { kind: used ? "archive" : "delete" };
}

export function categoryRemoval(categoryId: string, { transactions, budgets }: {
    transactions: readonly Transaction[]; budgets: readonly Budget[];
}): Removal {
    const used = transactions.some((tx) => (tx.type === "income" || tx.type === "expense") && tx.categoryId === categoryId)
        || budgets.some((b) => b.categoryId === categoryId);
    return { kind: used ? "archive" : "delete" };
}
