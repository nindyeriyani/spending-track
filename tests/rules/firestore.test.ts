import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";

let env: RulesTestEnvironment;

beforeAll(async () => {
    // Host dan port emulator dibaca dari FIRESTORE_EMULATOR_HOST yang diisi `firebase emulators:exec`
    env = await initializeTestEnvironment({
        projectId: "demo-spending-track",
        firestore: { rules: readFileSync("firestore.rules", "utf8") },
    });
});

beforeEach(() => env.clearFirestore());
afterAll(() => env.cleanup());

const alice = () => env.authenticatedContext("alice").firestore();
const bob = () => env.authenticatedContext("bob").firestore();
const guest = () => env.unauthenticatedContext().firestore();

const txBase = { amount: 25_000, date: "2026-11-15", note: "", accountId: "cash" };
const validExpense = { ...txBase, type: "expense", categoryId: "c1" };
const validTransfer = { ...txBase, type: "transfer", toAccountId: "savings" };
const validAdjustment = { ...txBase, type: "adjustment", amount: -5_000 };
const validAccount = { name: "Tunai", type: "cash", icon: "wallet", openingBalance: 0, archived: false };
const validCategory = { name: "Makan", icon: "utensils", type: "expense", archived: false };
const validBudget = { month: "2026-11", categoryId: "c1", limit: 500_000 };
const validGoal = { name: "Dana darurat", targetAmount: 5_000_000, accountId: "savings" };

// Isi data langsung tanpa melewati rules
async function seed(path: string, data: Record<string, unknown>) {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), path), data));
}

// Buang satu field dari objek
function without(data: Record<string, unknown>, key: string) {
    const copy = { ...data };
    delete copy[key];
    return copy;
}

describe("akses antar akun", () => {
    it("pemilik bisa membaca datanya sendiri", async () => {
        await seed("users/alice/transactions/t1", validExpense);
        await assertSucceeds(getDoc(doc(alice(), "users/alice/transactions/t1")));
    });

    it("akun lain dan tamu tidak bisa membaca atau menghapus", async () => {
        await seed("users/alice/accounts/cash", validAccount);
        await assertFails(getDoc(doc(bob(), "users/alice/accounts/cash")));
        await assertFails(getDoc(doc(guest(), "users/alice/accounts/cash")));
        await assertFails(deleteDoc(doc(bob(), "users/alice/accounts/cash")));
    });

    it("akun lain tidak bisa menulis ke data pemilik", async () => {
        await assertFails(setDoc(doc(bob(), "users/alice/transactions/t1"), validExpense));
        await assertFails(setDoc(doc(bob(), "users/alice/accounts/cash"), validAccount));
    });

    it("pemilik bisa menghapus datanya (dipakai saat hapus akun)", async () => {
        for (const path of ["transactions/t1", "accounts/a1", "categories/c1", "budgets/2026-11_c1", "goals/g1"]) {
            await seed(`users/alice/${path}`, { x: 1 });
            await assertSucceeds(deleteDoc(doc(alice(), `users/alice/${path}`)));
        }
    });

    it("path di luar users/{uid}/... ditolak", async () => {
        await assertFails(setDoc(doc(alice(), "users/alice"), { name: "Alice" }));
        await assertFails(setDoc(doc(alice(), "users/alice/lainnya/x"), { a: 1 }));
        await assertFails(getDoc(doc(alice(), "config/app")));
    });
});

describe("akun", () => {
    const save = (data: Record<string, unknown>) => setDoc(doc(alice(), "users/alice/accounts/a1"), data);

    it("menerima semua jenis akun, saldo awal boleh nol atau negatif", async () => {
        for (const type of ["cash", "bank", "ewallet", "savings"]) {
            await assertSucceeds(save({ ...validAccount, type, createdAt: serverTimestamp() }));
        }
        await assertSucceeds(save({ ...validAccount, openingBalance: -250_000 }));
    });

    it("menolak jenis tidak dikenal, field kurang, dan field tambahan", async () => {
        await assertFails(save({ ...validAccount, type: "credit" }));
        await assertFails(save(without(validAccount, "archived")));
        await assertFails(save({ ...validAccount, openingBalance: "0" }));
        await assertFails(save({ ...validAccount, balance: 0 }));
        await assertFails(save({ ...validAccount, name: "" }));
        await assertFails(save({ ...validAccount, icon: "<script>" }));
    });
});

describe("kategori", () => {
    const save = (data: Record<string, unknown>) => setDoc(doc(alice(), "users/alice/categories/c1"), data);

    it("menerima kategori valid dan bisa diarsipkan", async () => {
        await assertSucceeds(save({ ...validCategory, createdAt: serverTimestamp() }));
        await assertSucceeds(updateDoc(doc(alice(), "users/alice/categories/c1"), { archived: true }));
    });

    it("menolak field `savings` lama, nama kosong/terlalu panjang, dan ikon yang bukan nama ikon", async () => {
        await assertFails(save({ ...validCategory, savings: true }));
        await assertFails(save({ ...validCategory, name: "" }));
        await assertFails(save({ ...validCategory, name: "x".repeat(51) }));
        await assertFails(save({ ...validCategory, icon: "<script>" }));
        await assertFails(save({ ...validCategory, type: "transfer" }));
    });
});

describe("transaksi", () => {
    const save = (data: Record<string, unknown>) => setDoc(doc(alice(), "users/alice/transactions/t1"), data);

    it("menerima pemasukan, pengeluaran, transfer, dan koreksi saldo", async () => {
        await assertSucceeds(save({ ...validExpense, createdAt: serverTimestamp() }));
        await assertSucceeds(save({ ...validExpense, type: "income" }));
        await assertSucceeds(save(validTransfer));
        await assertSucceeds(save(validAdjustment));
        await assertSucceeds(save({ ...validAdjustment, amount: 5_000 }));
    });

    it("pemasukan dan pengeluaran wajib berkategori dan tidak boleh punya akun tujuan", async () => {
        await assertFails(save(without(validExpense, "categoryId")));
        await assertFails(save({ ...validExpense, toAccountId: "savings" }));
        await assertFails(save({ ...validExpense, categoryId: "../c1" }));
    });

    it("transfer wajib punya akun tujuan yang berbeda dan tanpa kategori", async () => {
        await assertFails(save(without(validTransfer, "toAccountId")));
        await assertFails(save({ ...validTransfer, toAccountId: "cash" }));
        await assertFails(save({ ...validTransfer, categoryId: "c1" }));
        await assertFails(save({ ...validTransfer, amount: -1 }));
    });

    it("koreksi saldo tidak boleh nol, berkategori, atau punya akun tujuan", async () => {
        await assertFails(save({ ...validAdjustment, amount: 0 }));
        await assertFails(save({ ...validAdjustment, categoryId: "c1" }));
        await assertFails(save({ ...validAdjustment, toAccountId: "savings" }));
    });

    it("menolak jumlah nol/negatif/bukan angka, tanggal salah, akun kosong, dan field tambahan", async () => {
        await assertFails(save({ ...validExpense, amount: 0 }));
        await assertFails(save({ ...validExpense, amount: -1 }));
        await assertFails(save({ ...validExpense, amount: "25000" }));
        await assertFails(save({ ...validExpense, date: "15/11/2026" }));
        await assertFails(save({ ...validExpense, date: "2026-13-01" }));
        await assertFails(save(without(validExpense, "accountId")));
        await assertFails(save({ ...validExpense, accountId: "" }));
        await assertFails(save({ ...validExpense, category: "Makan" }));
        await assertFails(save({ ...validExpense, type: "lainnya" }));
    });
});

describe("budget", () => {
    const save = (id: string, data: Record<string, unknown>) => setDoc(doc(alice(), `users/alice/budgets/${id}`), data);

    it("menerima budget yang ID-nya = bulan_categoryId", async () => {
        await assertSucceeds(save("2026-11_c1", validBudget));
    });

    it("menolak ID yang tidak cocok dengan isinya", async () => {
        await assertFails(save("c1", validBudget));
        await assertFails(save("2026-10_c1", validBudget));
        await assertFails(save("2026-11_c2", validBudget));
    });

    it("menolak bulan salah format, limit nol, dan field tambahan", async () => {
        await assertFails(save("2026-13_c1", { ...validBudget, month: "2026-13" }));
        await assertFails(save("2026-11_c1", { ...validBudget, limit: 0 }));
        await assertFails(save("2026-11_c1", { ...validBudget, spent: 0 }));
    });
});

describe("target", () => {
    const save = (data: Record<string, unknown>) => setDoc(doc(alice(), "users/alice/goals/g1"), data);

    it("menerima target dengan atau tanpa tenggat", async () => {
        await assertSucceeds(save({ ...validGoal, createdAt: serverTimestamp() }));
        await assertSucceeds(save({ ...validGoal, deadline: "2027-06-30" }));
    });

    it("menolak target nol, tanpa akun, tenggat salah format, dan field lama", async () => {
        await assertFails(save({ ...validGoal, targetAmount: 0 }));
        await assertFails(save(without(validGoal, "accountId")));
        await assertFails(save({ ...validGoal, deadline: "Juni 2027" }));
        await assertFails(save({ ...validGoal, currentAmount: 0 }));
    });
});
