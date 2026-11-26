import { describe, expect, it } from "vitest";
import { accountIcon, accountRemoval, accountTypeLabel, categoryRemoval, nameError } from "./manage";
import type { Account, Budget, Goal, Transaction } from "./model";

const account: Account = { id: "bca", name: "BCA", type: "bank", icon: "building-columns", openingBalance: 0, archived: false };
const base = { amount: 1_000, date: "2026-11-01", note: "" };
const expense: Transaction = { ...base, id: "t1", type: "expense", accountId: "bca", categoryId: "makan" };
const transferIn: Transaction = { ...base, id: "t2", type: "transfer", accountId: "cash", toAccountId: "bca" };
const goal: Goal = { id: "g1", name: "Dana darurat", targetAmount: 1_000_000, accountId: "bca" };
const budget: Budget = { id: "2026-11_transport", month: "2026-11", categoryId: "transport", limit: 100_000 };

describe("nameError", () => {
    const items = [{ id: "a", name: "Tunai" }, { id: "b", name: "BCA" }];

    it("menolak nama kosong, terlalu panjang, atau sudah dipakai (tidak peka huruf besar/kecil)", () => {
        expect(nameError(items, "  ", "akun")).toBe("Nama akun tidak boleh kosong.");
        expect(nameError(items, "x".repeat(51), "akun")).toBe("Nama akun maksimal 50 karakter.");
        expect(nameError(items, " bca ", "akun")).toBe('Nama "bca" sudah dipakai.');
    });

    it("nama sendiri boleh dipakai lagi saat mengedit", () => {
        expect(nameError(items, "BCA", "akun", "b")).toBeNull();
        expect(nameError(items, "GoPay", "akun")).toBeNull();
    });
});

describe("accountRemoval", () => {
    it("akun yang belum pernah dipakai dihapus", () => {
        expect(accountRemoval(account, { transactions: [], goals: [], balance: 0 })).toEqual({ kind: "delete" });
    });

    it("akun yang pernah dipakai (termasuk sebagai tujuan transfer) diarsipkan", () => {
        expect(accountRemoval(account, { transactions: [expense], goals: [], balance: 0 })).toEqual({ kind: "archive" });
        expect(accountRemoval(account, { transactions: [transferIn], goals: [], balance: 0 })).toEqual({ kind: "archive" });
    });

    it("ditahan kalau saldonya belum nol atau masih dipakai target", () => {
        expect(accountRemoval(account, { transactions: [], goals: [], balance: 5_000 }))
            .toEqual({ kind: "blocked", reason: "Saldo akun ini masih Rp 5.000. Pindahkan saldonya ke akun lain dengan transfer, atau sesuaikan saldonya ke 0 dulu." });
        expect(accountRemoval(account, { transactions: [], goals: [goal], balance: 0 }).kind).toBe("blocked");
    });
});

describe("categoryRemoval", () => {
    it("dihapus kalau belum dipakai, diarsipkan kalau dipakai transaksi atau budget", () => {
        expect(categoryRemoval("hiburan", { transactions: [expense], budgets: [budget] })).toEqual({ kind: "delete" });
        expect(categoryRemoval("makan", { transactions: [expense], budgets: [] })).toEqual({ kind: "archive" });
        expect(categoryRemoval("transport", { transactions: [], budgets: [budget] })).toEqual({ kind: "archive" });
    });
});

describe("ikon dan label akun", () => {
    it("nama ikon yang tidak dikenal memakai ikon dompet", () => {
        expect(accountIcon("piggy-bank").iconName).toBe("piggy-bank");
        expect(accountIcon("tidak-ada").iconName).toBe("wallet");
        expect(accountTypeLabel("ewallet")).toBe("E-Wallet");
    });
});
