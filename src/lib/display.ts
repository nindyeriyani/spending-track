import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { faRightLeft, faScaleBalanced } from "@fortawesome/free-solid-svg-icons";
import { iconByName } from "./categories";
import { formatNumber } from "./format";
import type { Account, Category, Transaction } from "./model";

// Teks dan ikon untuk satu baris transaksi di daftar aktivitas

export type Tone = "income" | "expense" | "neutral";

export interface TransactionDisplay {
    title: string;
    subtitle: string;
    icon: IconDefinition;
    tone: Tone; // warna jumlah dan ikon
    amount: string; // dengan tanda: "+50.000", "-50.000", atau tanpa tanda untuk transfer
}

const MISSING = "(dihapus)";

export function describeTransaction(
    tx: Transaction, accountById: ReadonlyMap<string, Account>, categoryById: ReadonlyMap<string, Category>,
): TransactionDisplay {
    const accountName = (id: string) => accountById.get(id)?.name ?? `Akun ${MISSING}`;
    const withNote = (text: string) => (tx.note ? `${text} · ${tx.note}` : text);

    switch (tx.type) {
        case "income":
        case "expense": {
            const category = categoryById.get(tx.categoryId);
            const income = tx.type === "income";
            return {
                title: category?.name ?? `Kategori ${MISSING}`,
                subtitle: withNote(accountName(tx.accountId)),
                icon: iconByName(category?.icon),
                tone: income ? "income" : "expense",
                amount: `${income ? "+" : "-"}${formatNumber(tx.amount)}`,
            };
        }
        case "transfer":
            return {
                title: "Transfer",
                subtitle: withNote(`${accountName(tx.accountId)} → ${accountName(tx.toAccountId)}`),
                icon: faRightLeft,
                tone: "neutral",
                amount: formatNumber(tx.amount),
            };
        case "adjustment":
            return {
                title: "Koreksi saldo",
                subtitle: withNote(accountName(tx.accountId)),
                icon: faScaleBalanced,
                tone: "neutral",
                amount: `${tx.amount > 0 ? "+" : "-"}${formatNumber(Math.abs(tx.amount))}`,
            };
    }
}
