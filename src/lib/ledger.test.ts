import { describe, expect, it } from "vitest";
import {
    accountBalances, accountMonthFlows, adjustmentFor, budgetId, budgetNoteForExpense, budgetRows, budgetStatus, budgetsToCopy,
    compareByCreation, compareTransactions, goalRows,
    monthTotals, monthsUntil, netWorth, spentByCategory, summarizeBudgets, unbudgetedSpending,
} from "./ledger";
import type { Account, Budget, Category, Transaction } from "./model";

let seq = 0;
const base = (date: string, amount: number, accountId = "cash") => ({ id: `t${++seq}`, amount, date, note: "", accountId });
const income = (date: string, amount: number, categoryId = "gaji", accountId = "cash"): Transaction =>
    ({ ...base(date, amount, accountId), type: "income", categoryId });
const expense = (date: string, amount: number, categoryId = "makan", accountId = "cash"): Transaction =>
    ({ ...base(date, amount, accountId), type: "expense", categoryId });
const transfer = (date: string, amount: number, from = "cash", to = "savings"): Transaction =>
    ({ ...base(date, amount, from), type: "transfer", toAccountId: to });
const adjustment = (date: string, amount: number, accountId = "cash"): Transaction =>
    ({ ...base(date, amount, accountId), type: "adjustment" });

const account = (id: string, openingBalance = 0, archived = false): Account =>
    ({ id, name: id, type: id === "savings" ? "savings" : "cash", icon: "wallet", openingBalance, archived });
const accounts = [account("cash", 100_000), account("savings")];

const at = (millis: number) => ({ toMillis: () => millis }) as Transaction["createdAt"];

describe("compareTransactions", () => {
    it("tanggal terbaru dulu, lalu yang terakhir diinput", () => {
        const older = { ...expense("2026-11-01", 1), createdAt: at(300) };
        const sameDayFirst = { ...expense("2026-11-02", 2), createdAt: at(100) };
        const sameDayLast = { ...expense("2026-11-02", 3), createdAt: at(200) };
        expect([older, sameDayFirst, sameDayLast].sort(compareTransactions)).toEqual([sameDayLast, sameDayFirst, older]);
    });
});

describe("compareByCreation", () => {
    it("urut waktu dibuat, lalu ID kalau waktunya sama", () => {
        const items = [{ id: "default-02", createdAt: at(1) }, { id: "x", createdAt: at(5) }, { id: "default-01", createdAt: at(1) }];
        expect(items.sort(compareByCreation).map((i) => i.id)).toEqual(["default-01", "default-02", "x"]);
    });
});

describe("accountBalances", () => {
    const txs = [
        income("2026-10-01", 5_000_000),
        expense("2026-10-05", 1_000_000),
        transfer("2026-10-25", 1_500_000),
        expense("2026-11-02", 200_000),
        adjustment("2026-11-03", -50_000),
    ];

    it("saldo awal + pemasukan − pengeluaran ± transfer ± koreksi", () => {
        expect(accountBalances(accounts, txs)).toEqual(new Map([["cash", 2_350_000], ["savings", 1_500_000]]));
    });

    it("sisa bulan lalu terbawa: saldo akhir Oktober tetap ada di November", () => {
        expect(accountBalances(accounts, txs, "2026-10-31")).toEqual(new Map([["cash", 2_600_000], ["savings", 1_500_000]]));
    });

    it("transfer tidak mengubah total kekayaan", () => {
        const before = netWorth(accountBalances(accounts, []));
        const after = netWorth(accountBalances(accounts, [transfer("2026-10-01", 50_000)]));
        expect(after).toBe(before);
    });

    it("akun tanpa transaksi bernilai saldo awal", () => {
        expect(accountBalances([account("bank", 750_000)], []).get("bank")).toBe(750_000);
    });
});

describe("accountMonthFlows", () => {
    it("saldo awal bulan, uang masuk/keluar bulan itu, dan saldo akhir per akun", () => {
        const txs = [
            income("2026-10-01", 1_000_000),
            income("2026-11-01", 5_000_000),
            expense("2026-11-05", 200_000),
            transfer("2026-11-25", 1_500_000),
            adjustment("2026-11-26", -10_000),
            expense("2026-12-01", 999_999),
        ];
        expect(accountMonthFlows(accounts, txs, "2026-11")).toEqual([
            { accountId: "cash", opening: 1_100_000, inflow: 5_000_000, outflow: 1_710_000, closing: 4_390_000 },
            { accountId: "savings", opening: 0, inflow: 1_500_000, outflow: 0, closing: 1_500_000 },
        ]);
    });
});

describe("netWorth", () => {
    it("termasuk akun yang diarsipkan, karena uangnya masih ada", () => {
        const balances = accountBalances([account("cash", 100_000), account("lama", 25_000, true)], []);
        expect(netWorth(balances)).toBe(125_000);
    });
});

describe("adjustmentFor", () => {
    it("selisih antara saldo asli dan saldo di aplikasi", () => {
        expect(adjustmentFor(1_000_000, 950_000)).toBe(-50_000);
        expect(adjustmentFor(1_000_000, 1_020_000)).toBe(20_000);
        expect(adjustmentFor(1_000_000, 1_000_000)).toBeNull();
    });
});

describe("monthTotals", () => {
    it("hanya pemasukan dan pengeluaran bulan itu; transfer dan koreksi tidak dihitung", () => {
        const txs = [
            income("2026-11-01", 5_000_000),
            expense("2026-11-05", 1_000_000),
            transfer("2026-11-25", 1_500_000),
            adjustment("2026-11-26", -10_000),
            expense("2026-10-31", 999_999),
        ];
        expect(monthTotals(txs, "2026-11")).toEqual({ income: 5_000_000, expense: 1_000_000, net: 4_000_000 });
    });

    it("bulan tanpa transaksi bernilai nol", () => {
        expect(monthTotals([], "2026-11")).toEqual({ income: 0, expense: 0, net: 0 });
    });
});

describe("spentByCategory", () => {
    it("menjumlahkan pengeluaran per categoryId pada bulan itu saja", () => {
        const spent = spentByCategory([
            expense("2026-11-01", 10_000, "makan"),
            expense("2026-11-02", 5_000, "makan"),
            expense("2026-11-03", 7_000, "transport"),
            expense("2026-10-30", 99_000, "makan"),
            income("2026-11-01", 1_000_000),
        ], "2026-11");
        expect(spent).toEqual(new Map([["makan", 15_000], ["transport", 7_000]]));
    });
});

describe("budgetStatus", () => {
    it("aman di bawah 80%, hampir habis mulai 80%, terlampaui di atas batas", () => {
        expect(budgetStatus(79_999, 100_000)).toBe("safe");
        expect(budgetStatus(80_000, 100_000)).toBe("warning");
        expect(budgetStatus(100_000, 100_000)).toBe("warning");
        expect(budgetStatus(100_001, 100_000)).toBe("over");
    });
});

const category = (id: string): Category => ({ id, name: id, icon: "box", type: "expense", archived: false });
const categories = [category("makan"), category("transport")];
const budget = (month: string, categoryId: string, limit: number): Budget =>
    ({ id: budgetId(month, categoryId), month, categoryId, limit });
const budgets = [
    budget("2026-11", "lama", 100_000),
    budget("2026-11", "transport", 500_000),
    budget("2026-11", "makan", 1_000_000),
    budget("2026-10", "makan", 800_000),
];
const spent = new Map([["makan", 900_000], ["transport", 600_000], ["hiburan", 200_000], ["jajan", 50_000]]);

describe("budgetId", () => {
    it("bulan dan kategori digabung dengan garis bawah", () => {
        expect(budgetId("2026-11", "c1")).toBe("2026-11_c1");
    });
});

describe("budgetRows", () => {
    const rows = budgetRows(budgets, spent, categories, "2026-11");

    it("hanya budget bulan itu, urut sesuai daftar kategori, kategori yang tidak dikenal paling bawah", () => {
        expect(rows.map((r) => r.categoryId)).toEqual(["makan", "transport", "lama"]);
    });

    it("menghitung pemakaian dan status tiap budget", () => {
        expect(rows.map((r) => [r.spent, r.status])).toEqual([[900_000, "warning"], [600_000, "over"], [0, "safe"]]);
    });

    it("limit bulan lalu tidak ikut berubah", () => {
        expect(budgetRows(budgets, new Map(), categories, "2026-10").map((r) => r.limit)).toEqual([800_000]);
    });
});

describe("summarizeBudgets", () => {
    const rows = budgetRows(budgets, spent, categories, "2026-11");

    it("menjumlahkan limit dan pemakaian, dan menghitung budget yang perlu perhatian", () => {
        expect(summarizeBudgets(rows, 10)).toMatchObject({ totalLimit: 1_600_000, totalSpent: 1_500_000, remaining: 100_000, alertCount: 2 });
    });

    it("saran harian = sisa dibagi hari tersisa, dibulatkan ke bawah", () => {
        expect(summarizeBudgets(rows, 3).dailyAllowance).toBe(33_333);
    });

    it("tidak ada saran harian kalau budget sudah habis atau bukan bulan berjalan", () => {
        const over = budgetRows([budget("2026-11", "transport", 500_000)], spent, categories, "2026-11");
        expect(summarizeBudgets(over, 10).dailyAllowance).toBe(0);
        expect(summarizeBudgets(rows, 0).dailyAllowance).toBe(0);
    });
});

describe("unbudgetedSpending", () => {
    it("hanya kategori tanpa budget di bulan itu, dari yang terbesar", () => {
        expect(unbudgetedSpending(budgets, spent, "2026-11")).toEqual([["hiburan", 200_000], ["jajan", 50_000]]);
    });
});

describe("budgetsToCopy", () => {
    it("menyalin budget bulan lalu tanpa menimpa budget yang sudah ada", () => {
        const list = [budget("2026-10", "makan", 800_000), budget("2026-10", "transport", 300_000), budget("2026-11", "transport", 400_000)];
        expect(budgetsToCopy(list, "2026-10", "2026-11")).toEqual([{ month: "2026-11", categoryId: "makan", limit: 800_000 }]);
    });
});

describe("budgetNoteForExpense", () => {
    const note = { categoryName: "Makan", limit: 1_000_000, when: "bulan ini" };

    it("memperingatkan saat pemakaian pertama kali melewati 80%", () => {
        expect(budgetNoteForExpense({ ...note, spentBefore: 700_000, amount: 150_000 }))
            .toEqual({ message: "Budget Makan bulan ini sudah terpakai 85%. Sisa Rp 150.000.", isError: false });
    });

    it("tidak mengulang peringatan 80% kalau sebelumnya sudah lewat 80%", () => {
        expect(budgetNoteForExpense({ ...note, spentBefore: 850_000, amount: 50_000 })).toBeNull();
    });

    it("menandai error saat budget terlampaui", () => {
        expect(budgetNoteForExpense({ ...note, spentBefore: 950_000, amount: 100_000 }))
            .toEqual({ message: "Budget Makan bulan ini terlampaui Rp 50.000.", isError: true });
    });
});

describe("monthsUntil", () => {
    it("menghitung bulan berjalan dan bulan tenggat", () => {
        expect(monthsUntil("2026-11-26", "2026-11-30")).toBe(1);
        expect(monthsUntil("2026-11-26", "2027-04-01")).toBe(6);
    });

    it("0 kalau tenggat sudah lewat", () => {
        expect(monthsUntil("2026-11-26", "2026-11-25")).toBe(0);
    });
});

describe("goalRows", () => {
    const balances = new Map([["savings", 1_500_000], ["minus", -100_000]]);
    const today = "2026-11-26";

    it("progres = saldo akun tabungan dibanding target, dibatasi 0-100%", () => {
        const rows = goalRows([
            { id: "g1", name: "Darurat", targetAmount: 1_000_000, accountId: "savings" },
            { id: "g2", name: "Liburan", targetAmount: 3_000_000, accountId: "savings" },
            { id: "g3", name: "Minus", targetAmount: 1_000_000, accountId: "minus" },
        ], balances, today);
        expect(rows.map((g) => [g.saved, g.progress, g.reached])).toEqual([
            [1_500_000, 100, true], [1_500_000, 50, false], [-100_000, 0, false],
        ]);
    });

    it("menghitung tabungan per bulan yang dibutuhkan sampai tenggat", () => {
        const [row] = goalRows([{ id: "g", name: "Liburan", targetAmount: 3_000_000, accountId: "savings", deadline: "2027-01-15" }], balances, today);
        expect(row.monthlyNeeded).toBe(500_000); // sisa 1,5 juta dibagi Nov, Des, Jan
    });

    it("tanpa saran per bulan kalau tanpa tenggat, tenggat lewat, atau sudah tercapai", () => {
        const rows = goalRows([
            { id: "a", name: "A", targetAmount: 3_000_000, accountId: "savings" },
            { id: "b", name: "B", targetAmount: 3_000_000, accountId: "savings", deadline: "2026-01-01" },
            { id: "c", name: "C", targetAmount: 1_000_000, accountId: "savings", deadline: "2027-01-01" },
        ], balances, today);
        expect(rows.map((g) => g.monthlyNeeded)).toEqual([null, null, null]);
    });
});
