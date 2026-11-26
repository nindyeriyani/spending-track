import { describe, expect, it } from "vitest";
import { describeTransaction } from "./display";
import type { Account, Category, Transaction } from "./model";

const accounts = new Map<string, Account>([
    ["cash", { id: "cash", name: "Tunai", type: "cash", icon: "wallet", openingBalance: 0, archived: false }],
    ["savings", { id: "savings", name: "Tabungan", type: "savings", icon: "piggy-bank", openingBalance: 0, archived: false }],
]);
const categories = new Map<string, Category>([
    ["makan", { id: "makan", name: "Makan", icon: "utensils", type: "expense", archived: false }],
    ["gaji", { id: "gaji", name: "Gaji", icon: "briefcase", type: "income", archived: false }],
]);
const base = { id: "t", date: "2026-11-01", note: "", accountId: "cash" };
const pick = (tx: Transaction) => {
    const { title, subtitle, tone, amount, icon } = describeTransaction(tx, accounts, categories);
    return { title, subtitle, tone, amount, icon: icon.iconName };
};

describe("describeTransaction", () => {
    it("pengeluaran dan pemasukan: kategori, akun, catatan, dan tanda jumlah", () => {
        expect(pick({ ...base, type: "expense", amount: 25_000, categoryId: "makan", note: "bakso" }))
            .toEqual({ title: "Makan", subtitle: "Tunai · bakso", tone: "expense", amount: "-25.000", icon: "utensils" });
        expect(pick({ ...base, type: "income", amount: 5_000_000, categoryId: "gaji" }))
            .toEqual({ title: "Gaji", subtitle: "Tunai", tone: "income", amount: "+5.000.000", icon: "briefcase" });
    });

    it("transfer: akun asal ke tujuan, tanpa tanda karena kekayaan tidak berubah", () => {
        expect(pick({ ...base, type: "transfer", amount: 1_000_000, toAccountId: "savings" }))
            .toEqual({ title: "Transfer", subtitle: "Tunai → Tabungan", tone: "neutral", amount: "1.000.000", icon: "right-left" });
    });

    it("koreksi saldo memakai tanda sesuai arah koreksi", () => {
        expect(pick({ ...base, type: "adjustment", amount: -15_000 }).amount).toBe("-15.000");
        expect(pick({ ...base, type: "adjustment", amount: 15_000 }).amount).toBe("+15.000");
    });

    it("akun atau kategori yang sudah dihapus tetap punya label", () => {
        const tx: Transaction = { ...base, type: "expense", amount: 1, categoryId: "hilang", accountId: "hilang" };
        expect(pick(tx)).toMatchObject({ title: "Kategori (dihapus)", subtitle: "Akun (dihapus)", icon: "wallet" });
    });
});
