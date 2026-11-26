import { describe, expect, it } from "vitest";
import type { Account, Category, Transaction } from "./model";
import {
    changeFormType, defaultTransferTarget, editTransactionForm, lastUsedAccountId, newTransactionForm, selectableOptions,
    toTransactionInput, type TransactionFormState,
} from "./transactionForm";

const account = (id: string, type: Account["type"] = "cash", archived = false): Account =>
    ({ id, name: id, type, icon: "wallet", openingBalance: 0, archived });
const category = (id: string, type: Category["type"], archived = false): Category =>
    ({ id, name: id, icon: "box", type, archived });
const at = (millis: number) => ({ toMillis: () => millis }) as Transaction["createdAt"];
const expense = (id: string, accountId: string, createdAt: number, date = "2026-11-01"): Transaction =>
    ({ id, type: "expense", amount: 1, date, note: "", accountId, categoryId: "makan", createdAt: at(createdAt) });

const accounts = [account("savings", "savings"), account("cash"), account("bca", "bank"), account("lama", "cash", true)];
const categories = [category("gaji", "income"), category("arsip", "expense", true), category("makan", "expense"), category("transport", "expense")];

describe("lastUsedAccountId", () => {
    it("akun dari transaksi yang paling terakhir diinput, bukan yang tanggalnya paling baru", () => {
        const txs = [expense("a", "cash", 100, "2026-11-30"), expense("b", "bca", 200, "2026-11-01")];
        expect(lastUsedAccountId(txs, accounts)).toBe("bca");
    });

    it("mengabaikan akun yang sudah diarsipkan", () => {
        expect(lastUsedAccountId([expense("a", "bca", 100), expense("b", "lama", 200)], accounts)).toBe("bca");
    });

    it("tanpa riwayat: akun aktif pertama yang bukan tabungan", () => {
        expect(lastUsedAccountId([], accounts)).toBe("cash");
        expect(lastUsedAccountId([], [account("savings", "savings")])).toBe("savings");
        expect(lastUsedAccountId([], [])).toBe("");
    });
});

describe("defaultTransferTarget", () => {
    it("akun tabungan dulu, lalu akun lain selain akun asal", () => {
        expect(defaultTransferTarget(accounts, "cash")).toBe("savings");
        expect(defaultTransferTarget(accounts, "savings")).toBe("cash");
        expect(defaultTransferTarget([account("cash")], "cash")).toBe("");
    });
});

describe("newTransactionForm", () => {
    it("pengeluaran hari ini dari akun terakhir, kategori aktif pertama, transfer ke tabungan", () => {
        expect(newTransactionForm({ accounts, categories, transactions: [], today: "2026-11-26" })).toEqual({
            type: "expense", amount: "", accountId: "cash", toAccountId: "savings", categoryId: "makan", date: "2026-11-26", note: "",
        });
    });
});

describe("editTransactionForm", () => {
    it("mengisi field dari transaksi, dan memberi nilai bawaan untuk field jenis lain", () => {
        const tx: Transaction = { id: "t", type: "transfer", amount: 500_000, date: "2026-11-25", note: "nabung", accountId: "cash", toAccountId: "savings" };
        expect(editTransactionForm(tx, accounts, categories)).toEqual({
            type: "transfer", amount: "500000", accountId: "cash", toAccountId: "savings", categoryId: "makan", date: "2026-11-25", note: "nabung",
        });
    });

    it("koreksi saldo tidak bisa diedit lewat form ini", () => {
        const tx: Transaction = { id: "t", type: "adjustment", amount: -1, date: "2026-11-25", note: "", accountId: "cash" };
        expect(() => editTransactionForm(tx, accounts, categories)).toThrow();
    });
});

describe("changeFormType", () => {
    const form: TransactionFormState = {
        type: "expense", amount: "1000", accountId: "cash", toAccountId: "", categoryId: "makan", date: "2026-11-26", note: "",
    };

    it("kategori diganti kalau tidak cocok dengan jenis baru", () => {
        expect(changeFormType(form, "income", accounts, categories).categoryId).toBe("gaji");
        expect(changeFormType({ ...form, type: "income", categoryId: "gaji" }, "expense", accounts, categories).categoryId).toBe("makan");
    });

    it("kategori dipertahankan kalau masih cocok", () => {
        expect(changeFormType({ ...form, categoryId: "transport" }, "expense", accounts, categories).categoryId).toBe("transport");
    });

    it("pindah ke transfer mengisi akun tujuan yang berbeda dari akun asal", () => {
        expect(changeFormType(form, "transfer", accounts, categories).toAccountId).toBe("savings");
        expect(changeFormType({ ...form, toAccountId: "cash" }, "transfer", accounts, categories).toAccountId).toBe("savings");
        expect(changeFormType({ ...form, toAccountId: "bca" }, "transfer", accounts, categories).toAccountId).toBe("bca");
    });
});

describe("toTransactionInput", () => {
    const base: TransactionFormState = {
        type: "expense", amount: "25000", accountId: "cash", toAccountId: "savings", categoryId: "makan", date: "2026-11-26", note: "  bakso ",
    };

    it("pengeluaran/pemasukan menyimpan kategori tanpa akun tujuan, catatan dirapikan", () => {
        expect(toTransactionInput(base)).toEqual({
            value: { type: "expense", amount: 25_000, accountId: "cash", categoryId: "makan", date: "2026-11-26", note: "bakso" },
        });
    });

    it("transfer menyimpan akun tujuan tanpa kategori", () => {
        expect(toTransactionInput({ ...base, type: "transfer" })).toEqual({
            value: { type: "transfer", amount: 25_000, accountId: "cash", toAccountId: "savings", date: "2026-11-26", note: "bakso" },
        });
    });

    it("menolak isian yang tidak valid dengan pesan yang jelas", () => {
        const error = (changes: Partial<TransactionFormState>) => {
            const result = toTransactionInput({ ...base, ...changes });
            return "error" in result ? result.error : null;
        };
        expect(error({ amount: "" })).toBe("Jumlah harus lebih dari 0.");
        expect(error({ amount: "0" })).toBe("Jumlah harus lebih dari 0.");
        expect(error({ accountId: "" })).toBe("Buat akun dulu sebelum mencatat transaksi.");
        expect(error({ date: "2026-13-01" })).toBe("Tanggal tidak valid.");
        expect(error({ note: "x".repeat(501) })).toBe("Catatan maksimal 500 karakter.");
        expect(error({ categoryId: "" })).toBe("Buat kategori dulu sebelum menyimpan transaksi.");
        expect(error({ type: "transfer", toAccountId: "" })).toBe("Pilih akun tujuan.");
        expect(error({ type: "transfer", toAccountId: "cash" })).toBe("Akun asal dan tujuan harus berbeda.");
    });
});

describe("selectableOptions", () => {
    it("yang aktif, ditambah pilihan saat ini walau sudah diarsipkan", () => {
        expect(selectableOptions(categories, "makan").map((c) => c.id)).toEqual(["gaji", "makan", "transport"]);
        expect(selectableOptions(categories, "arsip").map((c) => c.id)).toEqual(["gaji", "arsip", "makan", "transport"]);
    });
});
