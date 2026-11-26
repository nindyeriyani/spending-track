import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildMonthlyReport } from "./exportExcel";
import { budgetRows, spentByCategory } from "./ledger";
import type { Account, Budget, Category, Transaction } from "./model";

const accounts: Account[] = [
    { id: "cash", name: "Tunai", type: "cash", icon: "wallet", openingBalance: 100_000, archived: false },
    { id: "savings", name: "Tabungan", type: "savings", icon: "piggy-bank", openingBalance: 0, archived: false },
    { id: "lama", name: "Dompet Lama", type: "cash", icon: "wallet", openingBalance: 0, archived: true },
];
const categories: Category[] = [
    { id: "makan", name: "Makan", icon: "utensils", type: "expense", archived: false },
    { id: "gaji", name: "Gaji", icon: "briefcase", type: "income", archived: false },
];
const base = { note: "", accountId: "cash" };
const transactions: Transaction[] = [
    { ...base, id: "t0", type: "income", amount: 400_000, date: "2026-10-20", categoryId: "gaji" },
    { ...base, id: "t1", type: "income", amount: 5_000_000, date: "2026-11-01", categoryId: "gaji" },
    { ...base, id: "t2", type: "expense", amount: 250_000, date: "2026-11-03", categoryId: "makan", note: "bakso" },
    { ...base, id: "t3", type: "transfer", amount: 1_000_000, date: "2026-11-25", toAccountId: "savings" },
    { ...base, id: "t4", type: "adjustment", amount: -50_000, date: "2026-11-26" },
];
const budgets: Budget[] = [{ id: "2026-11_makan", month: "2026-11", categoryId: "makan", limit: 1_000_000 }];

function build() {
    const rows = budgetRows(budgets, spentByCategory(transactions, "2026-11"), categories, "2026-11");
    return buildMonthlyReport(ExcelJS, {
        month: "2026-11", monthLabel: "November 2026", accounts, categories, transactions, budgets: rows,
        generatedAt: new Date(2026, 10, 26),
    });
}

// Nilai sel; untuk rumus, hasil yang disimpan
const value = (cell: ExcelJS.Cell) => (typeof cell.value === "object" && cell.value && "result" in cell.value ? cell.value.result : cell.value);
const rowValues = (ws: ExcelJS.Worksheet, r: number, cols: number) => Array.from({ length: cols }, (_, i) => value(ws.getRow(r).getCell(i + 1)));
const findRow = (ws: ExcelJS.Worksheet, firstCell: string) => {
    for (let r = 1; r <= ws.rowCount; r++) if (ws.getRow(r).getCell(1).value === firstCell) return r;
    throw new Error(`Baris "${firstCell}" tidak ditemukan`);
};

describe("buildMonthlyReport", () => {
    const workbook = build();

    it("membuat tiga sheet", () => {
        expect(workbook.worksheets.map((ws) => ws.name)).toEqual(["Ringkasan", "Transaksi", "Budget"]);
    });

    it("ringkasan hanya menghitung pemasukan dan pengeluaran bulan itu", () => {
        const ws = workbook.getWorksheet("Ringkasan")!;
        expect(rowValues(ws, 6, 2)).toEqual(["Total Pemasukan", 5_000_000]);
        expect(rowValues(ws, 7, 2)).toEqual(["Total Pengeluaran", 250_000]);
        expect(value(ws.getCell("B8"))).toBe(4_750_000);
    });

    it("saldo per akun: awal bulan, masuk, keluar, akhir; akun arsip tanpa saldo tidak ditampilkan", () => {
        const ws = workbook.getWorksheet("Ringkasan")!;
        const r = findRow(ws, "Tunai");
        expect(rowValues(ws, r, 6)).toEqual(["Tunai", "Tunai", 500_000, 5_000_000, 1_300_000, 4_200_000]);
        expect(rowValues(ws, r + 1, 6)).toEqual(["Tabungan", "Tabungan", 0, 1_000_000, 0, 1_000_000]);
        expect(rowValues(ws, r + 2, 6)).toEqual(["Total", null, 500_000, 6_000_000, 1_300_000, 5_200_000]);
        expect(ws.getCell(`F${r}`).value).toMatchObject({ formula: `C${r}+D${r}-E${r}` });
    });

    it("transaksi mencantumkan jenis, akun, dan kategori atau akun tujuan", () => {
        const ws = workbook.getWorksheet("Transaksi")!;
        const pick = (r: number) => [3, 4, 5, 6, 7].map((c) => value(ws.getRow(r).getCell(c)));
        expect(pick(6)).toEqual(["Pemasukan", "Tunai", "Gaji", "-", 5_000_000]);
        expect(pick(7)).toEqual(["Pengeluaran", "Tunai", "Makan", "bakso", 250_000]);
        expect(pick(8)).toEqual(["Transfer", "Tunai", "→ Tabungan", "-", 1_000_000]);
        expect(pick(9)).toEqual(["Koreksi", "Tunai", "Koreksi saldo", "-", -50_000]);
        expect(value(ws.getRow(10).getCell(1))).toBeNull(); // transaksi Oktober tidak ikut
    });

    it("total transaksi memakai SUMIF dan tidak menghitung transfer/koreksi", () => {
        const ws = workbook.getWorksheet("Transaksi")!;
        const r = findRow(ws, "Total Pemasukan");
        expect(ws.getRow(r).getCell(7).value).toEqual({ formula: 'SUMIF(C6:C9,"Pemasukan",G6:G9)', result: 5_000_000 });
        expect(value(ws.getRow(r + 2).getCell(7))).toBe(4_750_000);
    });

    it("budget: rencana, realisasi, sisa, dan status", () => {
        const ws = workbook.getWorksheet("Budget")!;
        expect(rowValues(ws, 6, 6)).toEqual(["Makan", 1_000_000, 250_000, 750_000, 0.25, "Aman"]);
    });
});
