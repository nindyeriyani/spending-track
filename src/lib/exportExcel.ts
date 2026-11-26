import type { Borders, Cell, Row, Workbook, Worksheet } from "exceljs";
import { accountMonthFlows, inMonth, type BudgetRow, type BudgetStatus } from "./ledger";
import { accountTypeLabel } from "./manage";
import type { Account, Category, Transaction } from "./model";

// Laporan bulanan Excel: Ringkasan (termasuk saldo per akun), Transaksi, dan Budget.

type Kind = "Pemasukan" | "Pengeluaran" | "Transfer" | "Koreksi";

const COLOR = {
    brand: "FF4F46E5",
    brandSoft: "FFEEF2FF",
    text: "FF0F172A",
    muted: "FF64748B",
    border: "FFE2E8F0",
    zebra: "FFF8FAFC",
    green: "FF047857",
    greenSoft: "FFD1FAE5",
    amber: "FFB45309",
    amberSoft: "FFFEF3C7",
    red: "FFB91C1C",
    redSoft: "FFFEE2E2",
    indigoSoft: "FFE0E7FF",
};

// Angka negatif tampil merah; pemisah ribuan mengikuti pengaturan Excel pengguna
const RUPIAH = '"Rp"#,##0;[Red]-"Rp"#,##0';
const PERCENT = "0%";
const DATE = "dd mmm yyyy";

const KIND_COLOR: Record<Kind, string> = { Pemasukan: COLOR.green, Pengeluaran: COLOR.text, Transfer: COLOR.muted, Koreksi: COLOR.muted };

const STATUS_STYLE: Record<BudgetStatus, { label: string; color: string; fill: string }> = {
    safe: { label: "Aman", color: COLOR.green, fill: COLOR.greenSoft },
    warning: { label: "Hampir habis", color: COLOR.amber, fill: COLOR.amberSoft },
    over: { label: "Terlampaui", color: COLOR.red, fill: COLOR.redSoft },
};

const THIN = { style: "thin", color: { argb: COLOR.border } } as const;
const CELL_BORDER: Partial<Borders> = { top: THIN, left: THIN, bottom: THIN, right: THIN };

const KIND_OF: Record<Transaction["type"], Kind> = { income: "Pemasukan", expense: "Pengeluaran", transfer: "Transfer", adjustment: "Koreksi" };

function solid(argb: string) {
    return { type: "pattern", pattern: "solid", fgColor: { argb } } as const;
}

// exceljs menulis Date sebagai UTC; tanggal lokal dibuat di UTC supaya tidak mundur sehari
function excelDate(value: string): Date {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
}

// Judul laporan di tiga baris teratas; isi di bawahnya dimulai dari baris 5
function addTitle(ws: Worksheet, title: string, subtitle: string, note: string, lastCol: string) {
    for (const r of [1, 2, 3]) ws.mergeCells(`A${r}:${lastCol}${r}`);
    const t = ws.getCell("A1");
    t.value = title;
    t.font = { size: 16, bold: true, color: { argb: COLOR.brand } };
    ws.getRow(1).height = 26;
    ws.getCell("A2").value = subtitle;
    ws.getCell("A2").font = { size: 11, bold: true, color: { argb: COLOR.text } };
    ws.getCell("A3").value = note;
    ws.getCell("A3").font = { size: 9, italic: true, color: { argb: COLOR.muted } };
}

function styleHeader(row: Row) {
    row.height = 22;
    row.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = solid(COLOR.brand);
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        cell.border = CELL_BORDER;
    });
}

function styleBody(row: Row, index: number, colCount: number) {
    for (let c = 1; c <= colCount; c++) {
        const cell = row.getCell(c);
        cell.border = CELL_BORDER;
        cell.alignment = { vertical: "middle", ...cell.alignment };
        if (index % 2 === 1) cell.fill = solid(COLOR.zebra);
    }
}

function styleTotal(row: Row, colCount: number, emphasize = false) {
    for (let c = 1; c <= colCount; c++) {
        const cell = row.getCell(c);
        cell.font = { bold: true, color: { argb: COLOR.text } };
        cell.fill = solid(emphasize ? COLOR.indigoSoft : COLOR.brandSoft);
        cell.border = { ...CELL_BORDER, top: { style: "thin", color: { argb: COLOR.brand } } };
    }
}

function sectionTitle(ws: Worksheet, rowNumber: number, text: string, lastCol: string) {
    ws.mergeCells(`A${rowNumber}:${lastCol}${rowNumber}`);
    const cell = ws.getCell(`A${rowNumber}`);
    cell.value = text;
    cell.font = { size: 12, bold: true, color: { argb: COLOR.brand } };
    cell.border = { bottom: { style: "medium", color: { argb: COLOR.brand } } };
    ws.getRow(rowNumber).height = 20;
}

function noteRow(ws: Worksheet, rowNumber: number, text: string, lastCol: string) {
    ws.mergeCells(`A${rowNumber}:${lastCol}${rowNumber}`);
    const cell = ws.getCell(`A${rowNumber}`);
    cell.value = text;
    cell.font = { size: 9, italic: true, color: { argb: COLOR.muted } };
    cell.alignment = { wrapText: true };
}

function emptyRow(ws: Worksheet, rowNumber: number, text: string, lastCol: string) {
    ws.mergeCells(`A${rowNumber}:${lastCol}${rowNumber}`);
    const cell = ws.getCell(`A${rowNumber}`);
    cell.value = text;
    cell.font = { italic: true, color: { argb: COLOR.muted } };
    cell.alignment = { horizontal: "center" };
    cell.border = CELL_BORDER;
}

// Pengaturan cetak: A4, muat selebar halaman, header tabel diulang di tiap halaman
function setupPrint(ws: Worksheet, footer: string, orientation: "portrait" | "landscape", headerRow?: number) {
    ws.pageSetup = {
        paperSize: 9,
        orientation,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        horizontalCentered: true,
        margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.7, header: 0.3, footer: 0.3 },
        ...(headerRow ? { printTitlesRow: `${headerRow}:${headerRow}` } : {}),
    };
    ws.headerFooter = { oddFooter: `&L&8${footer}&R&8Halaman &P dari &N` };
}

function setFormula(cell: Cell, formula: string, result: number) {
    // `result` disimpan juga supaya nilainya terlihat di penampil yang tidak menghitung rumus (mis. preview di HP)
    cell.value = { formula, result };
}

function money(cell: Cell, value?: number) {
    if (value !== undefined) cell.value = value;
    cell.numFmt = RUPIAH;
}

export interface MonthlyReportInput {
    month: string; // "YYYY-MM"
    monthLabel: string; // mis. "November 2026"
    accounts: readonly Account[];
    categories: readonly Category[];
    transactions: readonly Transaction[]; // SEMUA transaksi (saldo awal bulan butuh riwayat sebelumnya)
    budgets: readonly BudgetRow[]; // budget bulan ini
    generatedAt?: Date;
}

export function buildMonthlyReport(ExcelJS: typeof import("exceljs"), input: MonthlyReportInput): Workbook {
    const { month, monthLabel, accounts, categories, transactions, budgets, generatedAt = new Date() } = input;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Spending Track";
    workbook.created = generatedAt;
    workbook.title = `Laporan Keuangan ${monthLabel}`;
    // Hitung ulang semua rumus saat dibuka (exceljs tidak menyimpan hasil rumus yang bernilai 0)
    workbook.calcProperties.fullCalcOnLoad = true;

    const period = `Periode: ${monthLabel}`;
    const generated = `Dibuat ${generatedAt.toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short" })} dengan Spending Track`;
    const footer = `Spending Track · Laporan Keuangan ${monthLabel}`;

    const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? "Akun (dihapus)";
    const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? "Kategori (dihapus)";

    const monthTxs = transactions.filter((tx) => inMonth(tx, month)).sort((a, b) => a.date.localeCompare(b.date));
    let income = 0;
    let expense = 0;
    const byCategory = new Map<string, { kind: "Pemasukan" | "Pengeluaran"; amount: number; count: number }>();
    for (const tx of monthTxs) {
        if (tx.type !== "income" && tx.type !== "expense") continue;
        if (tx.type === "income") income += tx.amount;
        else expense += tx.amount;
        const entry = byCategory.get(tx.categoryId) ?? { kind: KIND_OF[tx.type] as "Pemasukan" | "Pengeluaran", amount: 0, count: 0 };
        entry.amount += tx.amount;
        entry.count += 1;
        byCategory.set(tx.categoryId, entry);
    }

    // ---------- Sheet 1: Ringkasan ----------
    const summary = workbook.addWorksheet("Ringkasan", { views: [{ showGridLines: false }] });
    summary.columns = [{ width: 26 }, { width: 14 }, { width: 17 }, { width: 17 }, { width: 17 }, { width: 17 }];
    addTitle(summary, "Laporan Keuangan Bulanan", period, generated, "F");

    sectionTitle(summary, 5, "Pemasukan & Pengeluaran", "F");
    const summaryRows: [string, number, string][] = [["Total Pemasukan", income, COLOR.green], ["Total Pengeluaran", expense, COLOR.text]];
    summaryRows.forEach(([label, value, color], i) => {
        const r = 6 + i;
        const row = summary.getRow(r);
        row.getCell(1).value = label;
        summary.mergeCells(`B${r}:C${r}`);
        money(row.getCell(2), value);
        row.getCell(2).font = { bold: true, color: { argb: color } };
        styleBody(row, i, 3);
    });
    const netRow = summary.getRow(8);
    netRow.getCell(1).value = "Selisih (Pemasukan − Pengeluaran)";
    summary.mergeCells("B8:C8");
    setFormula(netRow.getCell(2), "B6-B7", income - expense);
    money(netRow.getCell(2));
    styleTotal(netRow, 3, true);
    noteRow(summary, 9, "Transfer antar akun (termasuk menabung) dan koreksi saldo tidak dihitung sebagai pemasukan atau pengeluaran.", "F");

    // Saldo per akun: akun aktif, ditambah akun arsip yang masih punya saldo atau aktivitas bulan ini
    sectionTitle(summary, 11, "Saldo per Akun", "F");
    const accHeader = summary.getRow(12);
    accHeader.values = ["Akun", "Jenis", "Saldo Awal", "Masuk", "Keluar", "Saldo Akhir"];
    styleHeader(accHeader);
    const flows = accountMonthFlows(accounts, transactions, month).filter((f) => {
        const account = accounts.find((a) => a.id === f.accountId)!;
        return !account.archived || f.opening !== 0 || f.inflow !== 0 || f.outflow !== 0;
    });
    const firstAcc = 13;
    flows.forEach((f, i) => {
        const r = firstAcc + i;
        const account = accounts.find((a) => a.id === f.accountId)!;
        const row = summary.getRow(r);
        row.values = [account.archived ? `${account.name} (diarsipkan)` : account.name, accountTypeLabel(account.type), f.opening, f.inflow, f.outflow];
        setFormula(row.getCell(6), `C${r}+D${r}-E${r}`, f.closing);
        for (const c of [3, 4, 5, 6]) money(row.getCell(c));
        styleBody(row, i, 6);
    });
    if (flows.length === 0) emptyRow(summary, firstAcc, "Belum ada akun", "F");
    const lastAcc = firstAcc + Math.max(flows.length, 1) - 1;
    const accTotal = summary.getRow(lastAcc + 1);
    accTotal.getCell(1).value = "Total";
    for (const [c, col, pick] of [[3, "C", "opening"], [4, "D", "inflow"], [5, "E", "outflow"], [6, "F", "closing"]] as const) {
        setFormula(accTotal.getCell(c), `SUM(${col}${firstAcc}:${col}${lastAcc})`, flows.reduce((s, f) => s + f[pick], 0));
        money(accTotal.getCell(c));
    }
    styleTotal(accTotal, 6, true);
    noteRow(summary, lastAcc + 2, "Masuk/Keluar per akun termasuk transfer antar akun dan koreksi saldo.", "F");

    const catSection = lastAcc + 4;
    sectionTitle(summary, catSection, "Rincian per Kategori", "F");
    const catHeader = summary.getRow(catSection + 1);
    catHeader.values = ["Kategori", "Jenis", "Jumlah", "Porsi", "Transaksi"];
    styleHeader(catHeader);
    const categoryRows = [...byCategory.entries()]
        .map(([id, v]) => ({ category: categoryName(id), ...v }))
        // Pemasukan dulu, lalu pengeluaran; masing-masing dari yang terbesar
        .sort((a, b) => Number(a.kind === "Pengeluaran") - Number(b.kind === "Pengeluaran") || b.amount - a.amount);
    const firstCat = catSection + 2;
    if (categoryRows.length === 0) emptyRow(summary, firstCat, "Tidak ada pemasukan atau pengeluaran di periode ini", "E");
    categoryRows.forEach((c, i) => {
        const row = summary.getRow(firstCat + i);
        const total = c.kind === "Pemasukan" ? income : expense;
        row.values = [c.category, c.kind, c.amount, total > 0 ? c.amount / total : 0, c.count];
        row.getCell(2).font = { color: { argb: KIND_COLOR[c.kind] } };
        money(row.getCell(3));
        row.getCell(4).numFmt = PERCENT;
        row.getCell(4).alignment = { horizontal: "right" };
        row.getCell(5).alignment = { horizontal: "center" };
        styleBody(row, i, 5);
    });
    noteRow(summary, firstCat + Math.max(categoryRows.length, 1) + 1, "Porsi = bagian kategori terhadap total jenisnya (pemasukan atau pengeluaran).", "F");
    setupPrint(summary, footer, "portrait");

    // ---------- Sheet 2: Transaksi ----------
    const txSheet = workbook.addWorksheet("Transaksi", { views: [{ state: "frozen", ySplit: 5, showGridLines: false }] });
    txSheet.columns = [{ width: 6 }, { width: 14 }, { width: 13 }, { width: 18 }, { width: 22 }, { width: 34 }, { width: 18 }];
    addTitle(txSheet, "Daftar Transaksi", period, generated, "G");
    const txHeader = txSheet.getRow(5);
    txHeader.values = ["No", "Tanggal", "Jenis", "Akun", "Kategori / Tujuan", "Catatan", "Jumlah"];
    styleHeader(txHeader);

    const firstTx = 6;
    monthTxs.forEach((tx, i) => {
        const kind = KIND_OF[tx.type];
        const detail = tx.type === "transfer" ? `→ ${accountName(tx.toAccountId)}` : tx.type === "adjustment" ? "Koreksi saldo" : categoryName(tx.categoryId);
        const row = txSheet.getRow(firstTx + i);
        row.values = [i + 1, excelDate(tx.date), kind, accountName(tx.accountId), detail, tx.note || "-", tx.amount];
        row.getCell(1).alignment = { horizontal: "center" };
        row.getCell(2).numFmt = DATE;
        row.getCell(2).alignment = { horizontal: "center" };
        row.getCell(3).font = { color: { argb: KIND_COLOR[kind] } };
        row.getCell(6).alignment = { wrapText: true };
        money(row.getCell(7));
        styleBody(row, i, 7);
    });
    if (monthTxs.length === 0) emptyRow(txSheet, firstTx, "Tidak ada transaksi di periode ini", "G");
    const lastTx = firstTx + Math.max(monthTxs.length, 1) - 1;
    if (monthTxs.length > 0) txSheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: lastTx, column: 7 } };

    // Total memakai rumus supaya ikut berubah kalau data di sheet ini diedit
    const totalCells: string[] = [];
    (["Pemasukan", "Pengeluaran"] as const).forEach((kind, i) => {
        const r = lastTx + 2 + i;
        const row = txSheet.getRow(r);
        txSheet.mergeCells(`A${r}:F${r}`);
        row.getCell(1).value = `Total ${kind}`;
        row.getCell(1).alignment = { horizontal: "right" };
        setFormula(row.getCell(7), `SUMIF(C${firstTx}:C${lastTx},"${kind}",G${firstTx}:G${lastTx})`, kind === "Pemasukan" ? income : expense);
        money(row.getCell(7));
        styleTotal(row, 7);
        totalCells.push(`G${r}`);
    });
    const netR = lastTx + 4;
    const txNet = txSheet.getRow(netR);
    txSheet.mergeCells(`A${netR}:F${netR}`);
    txNet.getCell(1).value = "Selisih";
    txNet.getCell(1).alignment = { horizontal: "right" };
    setFormula(txNet.getCell(7), `${totalCells[0]}-${totalCells[1]}`, income - expense);
    money(txNet.getCell(7));
    styleTotal(txNet, 7, true);
    noteRow(txSheet, netR + 1, "Transfer dan koreksi saldo tidak termasuk dalam total di atas.", "G");
    setupPrint(txSheet, footer, "landscape", 5);

    // ---------- Sheet 3: Budget ----------
    const budgetSheet = workbook.addWorksheet("Budget", { views: [{ state: "frozen", ySplit: 5, showGridLines: false }] });
    budgetSheet.columns = [{ width: 26 }, { width: 17 }, { width: 17 }, { width: 17 }, { width: 12 }, { width: 15 }];
    addTitle(budgetSheet, "Realisasi Budget", period, generated, "F");
    const budgetHeader = budgetSheet.getRow(5);
    budgetHeader.values = ["Kategori", "Rencana", "Realisasi", "Sisa", "Pemakaian", "Status"];
    styleHeader(budgetHeader);

    const firstBudget = 6;
    budgets.forEach((b, i) => {
        const r = firstBudget + i;
        const row = budgetSheet.getRow(r);
        row.values = [categoryName(b.categoryId), b.limit, b.spent];
        setFormula(row.getCell(4), `B${r}-C${r}`, b.limit - b.spent);
        setFormula(row.getCell(5), `IF(B${r}=0,0,C${r}/B${r})`, b.limit > 0 ? b.spent / b.limit : 0);
        for (const c of [2, 3, 4]) money(row.getCell(c));
        row.getCell(5).numFmt = PERCENT;
        row.getCell(5).alignment = { horizontal: "right" };
        styleBody(row, i, 6);
        const status = STATUS_STYLE[b.status];
        const statusCell = row.getCell(6);
        statusCell.value = status.label;
        statusCell.font = { bold: true, color: { argb: status.color } };
        statusCell.fill = solid(status.fill);
        statusCell.alignment = { horizontal: "center", vertical: "middle" };
    });
    if (budgets.length === 0) {
        emptyRow(budgetSheet, firstBudget, "Belum ada budget untuk bulan ini", "F");
    } else {
        const lastBudget = firstBudget + budgets.length - 1;
        const r = lastBudget + 2;
        const row = budgetSheet.getRow(r);
        row.getCell(1).value = "Total";
        const limit = budgets.reduce((s, b) => s + b.limit, 0);
        const spent = budgets.reduce((s, b) => s + b.spent, 0);
        setFormula(row.getCell(2), `SUM(B${firstBudget}:B${lastBudget})`, limit);
        setFormula(row.getCell(3), `SUM(C${firstBudget}:C${lastBudget})`, spent);
        setFormula(row.getCell(4), `B${r}-C${r}`, limit - spent);
        setFormula(row.getCell(5), `IF(B${r}=0,0,C${r}/B${r})`, limit > 0 ? spent / limit : 0);
        for (const c of [2, 3, 4]) money(row.getCell(c));
        row.getCell(5).numFmt = PERCENT;
        styleTotal(row, 6);
    }
    setupPrint(budgetSheet, footer, "landscape", 5);

    return workbook;
}

// exceljs cukup besar, jadi baru dimuat saat user menekan tombol export
export async function exportMonthToExcel(input: MonthlyReportInput) {
    const ExcelJS = await import("exceljs");
    const workbook = buildMonthlyReport(ExcelJS.default ?? ExcelJS, input);

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan_Keuangan_${input.monthLabel.replace(/ /g, "_")}.xlsx`;
    a.click();
    // Safari bisa membatalkan download kalau URL langsung dicabut setelah click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
