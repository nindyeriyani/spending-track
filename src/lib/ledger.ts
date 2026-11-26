import { formatRupiah } from "./format";
import type { Account, Budget, BudgetInput, Category, Goal, Transaction } from "./model";

// Perhitungan keuangan untuk model berbasis akun. Fungsi murni, tanpa Firestore.

// ---------- Urutan ----------

// Terbaru dulu menurut tanggal transaksi; di tanggal yang sama, yang terakhir diinput di atas.
// Transaksi yang belum punya createdAt (belum pernah sampai ke server dan tanpa perkiraan) ditaruh di bawah.
export function compareTransactions(a: Transaction, b: Transaction): number {
    return b.date.localeCompare(a.date) || (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0);
}

// Akun, kategori, dan target: urut sesuai waktu dibuat. Isi bawaan dibuat bersamaan (waktunya sama),
// jadi diurutkan lagi menurut ID-nya ("default-01", "default-02", ...).
export function compareByCreation(a: { id: string; createdAt?: { toMillis(): number } }, b: { id: string; createdAt?: { toMillis(): number } }): number {
    return (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0) || a.id.localeCompare(b.id);
}

// ---------- Saldo ----------

// Perubahan saldo yang ditimbulkan satu transaksi, per akun
function balanceEffects(tx: Transaction): [accountId: string, delta: number][] {
    switch (tx.type) {
        case "income": return [[tx.accountId, tx.amount]];
        case "expense": return [[tx.accountId, -tx.amount]];
        case "transfer": return [[tx.accountId, -tx.amount], [tx.toAccountId, tx.amount]];
        case "adjustment": return [[tx.accountId, tx.amount]];
    }
}

// Saldo setiap akun = saldo awal + semua transaksi yang menyentuh akun itu.
// `txs` harus berisi SEMUA transaksi (bukan hanya bulan yang sedang dilihat).
// `untilDate` ("YYYY-MM-DD", opsional): hanya hitung transaksi sampai tanggal itu, mis. saldo akhir bulan lalu.
export function accountBalances(accounts: readonly Account[], txs: readonly Transaction[], untilDate?: string): Map<string, number> {
    const balances = new Map(accounts.map((a) => [a.id, a.openingBalance]));
    for (const tx of txs) {
        if (untilDate && tx.date > untilDate) continue;
        for (const [accountId, delta] of balanceEffects(tx)) {
            balances.set(accountId, (balances.get(accountId) ?? 0) + delta);
        }
    }
    return balances;
}

// Total kekayaan = jumlah saldo semua akun, termasuk yang diarsipkan: uangnya tetap ada
// sampai dipindahkan, jadi tidak boleh hilang dari total hanya karena akunnya disembunyikan.
export function netWorth(balances: ReadonlyMap<string, number>): number {
    let total = 0;
    for (const value of balances.values()) total += value;
    return total;
}

export interface AccountMonthFlow {
    accountId: string;
    opening: number; // saldo di awal bulan (sebelum tanggal 1)
    inflow: number; // pemasukan, transfer masuk, koreksi positif
    outflow: number; // pengeluaran, transfer keluar, koreksi negatif (positif)
    closing: number; // opening + inflow − outflow
}

// Arus uang per akun dalam satu bulan, untuk laporan. Urutan mengikuti `accounts`.
export function accountMonthFlows(accounts: readonly Account[], txs: readonly Transaction[], month: string): AccountMonthFlow[] {
    // "YYYY-MM-00" lebih kecil dari semua tanggal bulan itu, jadi menghasilkan saldo sebelum tanggal 1
    const opening = accountBalances(accounts, txs, `${month}-00`);
    const flows = new Map(accounts.map((a) => [a.id, { inflow: 0, outflow: 0 }]));
    for (const tx of txs) {
        if (!inMonth(tx, month)) continue;
        for (const [accountId, delta] of balanceEffects(tx)) {
            const flow = flows.get(accountId);
            if (!flow) continue;
            if (delta > 0) flow.inflow += delta;
            else flow.outflow -= delta;
        }
    }
    return accounts.map((a) => {
        const { inflow, outflow } = flows.get(a.id)!;
        const start = opening.get(a.id) ?? a.openingBalance;
        return { accountId: a.id, opening: start, inflow, outflow, closing: start + inflow - outflow };
    });
}

// Transaksi koreksi supaya saldo akun di aplikasi sama dengan saldo aslinya. null kalau sudah sama.
export function adjustmentFor(currentBalance: number, actualBalance: number): number | null {
    const diff = actualBalance - currentBalance;
    return diff === 0 ? null : diff;
}

// ---------- Laporan bulanan ----------

export function inMonth(tx: Transaction, month: string): boolean {
    return tx.date.startsWith(`${month}-`);
}

// Hanya pemasukan dan pengeluaran. Transfer (termasuk menabung) dan koreksi saldo tidak dihitung,
// karena tidak menambah atau mengurangi kekayaan.
export function monthTotals(txs: readonly Transaction[], month: string) {
    let income = 0;
    let expense = 0;
    for (const tx of txs) {
        if (!inMonth(tx, month)) continue;
        if (tx.type === "income") income += tx.amount;
        else if (tx.type === "expense") expense += tx.amount;
    }
    return { income, expense, net: income - expense };
}

// Total pengeluaran per categoryId di bulan tersebut
export function spentByCategory(txs: readonly Transaction[], month: string): Map<string, number> {
    const spent = new Map<string, number>();
    for (const tx of txs) {
        if (tx.type !== "expense" || !inMonth(tx, month)) continue;
        spent.set(tx.categoryId, (spent.get(tx.categoryId) ?? 0) + tx.amount);
    }
    return spent;
}

// ---------- Budget ----------

// Mulai dari persentase ini budget dianggap hampir habis
export const BUDGET_WARNING_RATIO = 0.8;

export type BudgetStatus = "safe" | "warning" | "over";

export function budgetStatus(spent: number, limit: number): BudgetStatus {
    if (spent > limit) return "over";
    if (spent >= limit * BUDGET_WARNING_RATIO) return "warning";
    return "safe";
}

// ID dokumen budget. Dicek juga oleh firestore.rules.
export function budgetId(month: string, categoryId: string): string {
    return `${month}_${categoryId}`;
}

export interface BudgetRow extends Budget {
    spent: number;
    status: BudgetStatus;
}

// Budget bulan `month`, urut sesuai daftar kategori; budget yang kategorinya tidak ada lagi di daftar ditaruh paling bawah
export function budgetRows(
    budgets: readonly Budget[], spent: ReadonlyMap<string, number>, categories: readonly Category[], month: string,
): BudgetRow[] {
    const order = new Map(categories.map((c, i) => [c.id, i]));
    return budgets
        .filter((b) => b.month === month)
        .map((b) => {
            const used = spent.get(b.categoryId) ?? 0;
            return { ...b, spent: used, status: budgetStatus(used, b.limit) };
        })
        .sort((a, b) => (order.get(a.categoryId) ?? Infinity) - (order.get(b.categoryId) ?? Infinity));
}

// `daysLeft` 0 untuk bulan selain bulan berjalan, karena saran harian hanya bermakna untuk bulan ini
export function summarizeBudgets(rows: readonly BudgetRow[], daysLeft: number) {
    const totalLimit = rows.reduce((sum, b) => sum + b.limit, 0);
    const totalSpent = rows.reduce((sum, b) => sum + b.spent, 0);
    const remaining = totalLimit - totalSpent;
    return {
        totalLimit,
        totalSpent,
        remaining,
        daysLeft,
        dailyAllowance: daysLeft > 0 && remaining > 0 ? Math.floor(remaining / daysLeft) : 0,
        alertCount: rows.filter((b) => b.status !== "safe").length,
    };
}

// Kategori yang ada pengeluarannya di bulan itu tapi belum diberi budget, dari yang terbesar
export function unbudgetedSpending(budgets: readonly Budget[], spent: ReadonlyMap<string, number>, month: string): [string, number][] {
    const budgeted = new Set(budgets.filter((b) => b.month === month).map((b) => b.categoryId));
    return [...spent.entries()]
        .filter(([categoryId]) => !budgeted.has(categoryId))
        .sort((a, b) => b[1] - a[1]);
}

// Budget bulan `toMonth` yang disalin dari `fromMonth`, untuk kategori yang belum punya budget di `toMonth`
export function budgetsToCopy(budgets: readonly Budget[], fromMonth: string, toMonth: string): BudgetInput[] {
    const existing = new Set(budgets.filter((b) => b.month === toMonth).map((b) => b.categoryId));
    return budgets
        .filter((b) => b.month === fromMonth && !existing.has(b.categoryId))
        .map((b) => ({ month: toMonth, categoryId: b.categoryId, limit: b.limit }));
}

// Pesan setelah mencatat pengeluaran kalau budget kategorinya baru saja melewati 80% atau terlampaui.
// `spentBefore` = pemakaian bulan itu sebelum transaksi ini; `when` mis. "bulan ini".
export function budgetNoteForExpense({ categoryName, amount, limit, spentBefore, when }: {
    categoryName: string; amount: number; limit: number; spentBefore: number; when: string;
}): { message: string; isError: boolean } | null {
    const after = spentBefore + amount;
    if (after > limit) {
        return { message: `Budget ${categoryName} ${when} terlampaui ${formatRupiah(after - limit)}.`, isError: true };
    }
    if (spentBefore < limit * BUDGET_WARNING_RATIO && after >= limit * BUDGET_WARNING_RATIO) {
        return {
            message: `Budget ${categoryName} ${when} sudah terpakai ${Math.round((after / limit) * 100)}%. Sisa ${formatRupiah(limit - after)}.`,
            isError: false,
        };
    }
    return null;
}

// ---------- Target ----------

// Jumlah bulan dari bulan `today` sampai bulan tenggat, termasuk keduanya. 0 kalau tenggat sudah lewat.
export function monthsUntil(today: string, deadline: string): number {
    if (deadline < today) return 0;
    const [ty, tm] = today.split("-").map(Number);
    const [dy, dm] = deadline.split("-").map(Number);
    return (dy - ty) * 12 + (dm - tm) + 1;
}

export interface GoalRow extends Goal {
    saved: number; // saldo akun tabungannya
    progress: number; // 0-100
    reached: boolean;
    // Perlu menabung berapa per bulan supaya tercapai tepat waktu; null kalau tanpa tenggat,
    // sudah tercapai, atau tenggat sudah lewat
    monthlyNeeded: number | null;
}

export function goalRows(goals: readonly Goal[], balances: ReadonlyMap<string, number>, today: string): GoalRow[] {
    return goals.map((g) => {
        const saved = balances.get(g.accountId) ?? 0;
        const reached = saved >= g.targetAmount;
        const progress = Math.min(Math.max((saved / g.targetAmount) * 100, 0), 100);
        const months = g.deadline ? monthsUntil(today, g.deadline) : 0;
        const monthlyNeeded = !reached && months > 0 ? Math.ceil((g.targetAmount - Math.max(saved, 0)) / months) : null;
        return { ...g, saved, progress, reached, monthlyNeeded };
    });
}
