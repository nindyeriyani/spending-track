"use client";

import { useCallback, useMemo, useState } from "react";
import { signOut, type User } from "firebase/auth";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import AccountMenu from "@/components/AccountMenu";
import TransactionForm from "@/components/TransactionForm";
import ManageAccounts, { type AccountChanges } from "@/components/manage/ManageAccounts";
import ManageCategories, { type CategoryChanges } from "@/components/manage/ManageCategories";
import { useAlert } from "@/hooks/useAlert";
import { useLedger } from "@/hooks/useLedger";
import { useToday } from "@/hooks/useToday";
import { dateKey, daysLeftInMonth, monthKey, parseLocalDate } from "@/lib/date";
import { exportMonthToExcel } from "@/lib/exportExcel";
import { auth, db } from "@/lib/firebase";
import { formatRupiah } from "@/lib/format";
import {
    accountBalances, budgetId, budgetNoteForExpense, budgetRows, budgetsToCopy, goalRows, inMonth, monthTotals,
    spentByCategory, summarizeBudgets, unbudgetedSpending, type BudgetRow,
} from "@/lib/ledger";
import type { Account, Category, CategoryInput, Goal, Transaction, TransactionInput } from "@/lib/model";
import { changeFormType, editTransactionForm, newTransactionForm, type TransactionFormState } from "@/lib/transactionForm";
import AlertDialog from "./AlertDialog";
import BottomNav from "./BottomNav";
import BudgetForm from "./BudgetForm";
import BudgetTab from "./BudgetTab";
import GoalForm, { type GoalChanges } from "./GoalForm";
import GoalsTab from "./GoalsTab";
import Header from "./Header";
import OverviewTab from "./OverviewTab";
import type { Tab } from "./types";

const TAB_TITLES: Record<Tab, string> = { overview: "Ringkasan Keuangan", budget: "Budget Bulanan", goals: "Target" };

const monthLabel = (date: Date) => date.toLocaleDateString("id-ID", { month: "long", year: "numeric" });

// Dirender dengan `key={user.uid}`, jadi semua state di sini otomatis kosong lagi saat ganti akun
export default function Dashboard({ user }: { user: User }) {
    const uid = user.uid;
    const [activeTab, setActiveTab] = useState<Tab>("overview");
    const [managingAccounts, setManagingAccounts] = useState(false);
    const [managingCategories, setManagingCategories] = useState(false);
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
    const [txForm, setTxForm] = useState<{ initial: TransactionFormState; editing: Transaction | null } | null>(null);
    const [budgetForm, setBudgetForm] = useState<{ editing: BudgetRow | null } | null>(null);
    const [goalForm, setGoalForm] = useState<{ editing: Goal | null } | null>(null);
    const [exporting, setExporting] = useState(false);
    const [expandedActivityId, setExpandedActivityId] = useState<string | null>(null);
    const [showAllActivity, setShowAllActivity] = useState(false);
    const { alert, showAlert, showConfirm, closeAlert } = useAlert();

    // `selectedMonth` null berarti ikut bulan berjalan; terisi kalau user sedang melihat bulan lain
    const today = useToday();
    const todayKey = dateKey(today);
    const [selectedMonth, setSelectedMonth] = useState<Date | null>(null);
    const currentMonth = selectedMonth ?? today;
    const isCurrentMonth = selectedMonth === null;
    const viewedMonthKey = monthKey(currentMonth);
    const todayMonthKey = monthKey(today);
    const formattedMonth = monthLabel(currentMonth);
    const previousMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
    const previousMonthKey = monthKey(previousMonth);

    const showMonth = (month: Date | null) => {
        setSelectedMonth(month && monthKey(month) !== todayMonthKey ? month : null);
        setExpandedActivityId(null);
        setShowAllActivity(false);
    };

    const { accounts, categories, transactions, budgets, goals, balances, netWorth, accountById, categoryById, loading } =
        useLedger(uid, showAlert);

    // Firestore langsung menerapkan tulisan di cache lokal (dan mengantrekannya saat offline),
    // tapi promise-nya baru selesai setelah server mengonfirmasi. Promise itu sengaja tidak ditunggu
    // supaya UI tidak menggantung saat offline; kegagalan (mis. ditolak rules) dilaporkan belakangan.
    const commit = useCallback((write: Promise<unknown>, failMessage: string) => {
        write.catch((err) => {
            console.error(failMessage, err);
            showAlert(failMessage, "error");
        });
    }, [showAlert]);

    const userDoc = (path: string, id: string) => doc(db, "users", uid, path, id);
    const userCollection = (path: string) => collection(db, "users", uid, path);

    // ---------- Turunan untuk tampilan ----------

    const activeAccounts = useMemo(() => accounts.filter((a) => !a.archived), [accounts]);
    const monthTransactions = useMemo(() => transactions.filter((tx) => inMonth(tx, viewedMonthKey)), [transactions, viewedMonthKey]);
    // Bulan yang sudah lewat menampilkan saldo per akhir bulan itu; "YYYY-MM-31" cukup sebagai batas atas string tanggal
    const viewedBalances = useMemo(
        () => (isCurrentMonth ? balances : accountBalances(accounts, transactions, `${viewedMonthKey}-31`)),
        [isCurrentMonth, balances, accounts, transactions, viewedMonthKey],
    );
    const viewedNetWorth = useMemo(() => [...viewedBalances.values()].reduce((sum, v) => sum + v, 0), [viewedBalances]);
    const totals = useMemo(() => monthTotals(transactions, viewedMonthKey), [transactions, viewedMonthKey]);
    const spent = useMemo(() => spentByCategory(transactions, viewedMonthKey), [transactions, viewedMonthKey]);
    const rows = useMemo(() => budgetRows(budgets, spent, categories, viewedMonthKey), [budgets, spent, categories, viewedMonthKey]);
    const budgetSummary = useMemo(
        () => summarizeBudgets(rows, isCurrentMonth ? daysLeftInMonth(today) : 0),
        [rows, isCurrentMonth, today],
    );
    const unbudgeted = useMemo(() => unbudgetedSpending(budgets, spent, viewedMonthKey), [budgets, spent, viewedMonthKey]);
    // Hanya ditawarkan saat bulan ini masih kosong, dan hanya untuk kategori yang masih aktif
    const copyableBudgets = rows.length > 0 ? [] : budgetsToCopy(budgets, previousMonthKey, viewedMonthKey)
        .filter((b) => categoryById.get(b.categoryId)?.archived === false);
    const budgetCategories = useMemo(
        () => categories.filter((c) => c.type === "expense" && !c.archived && !rows.some((b) => b.categoryId === c.id)),
        [categories, rows],
    );
    const goalList = useMemo(() => goalRows(goals, balances, todayKey), [goals, balances, todayKey]);
    // Satu akun tabungan untuk satu target, supaya saldonya tidak terhitung dua kali
    const goalAccountsFor = (exceptGoalId?: string) =>
        activeAccounts.filter((a) => a.type === "savings" && !goals.some((g) => g.id !== exceptGoalId && g.accountId === a.id));

    // ---------- Akun (user) ----------

    const handleLogout = () => {
        setAccountMenuOpen(false);
        showConfirm("Yakin ingin keluar dari akun?", async () => {
            closeAlert();
            try {
                await signOut(auth);
            } catch (e) {
                console.error("Sign out failed:", e);
                showAlert("Gagal keluar.", "error");
            }
        }, "Keluar");
    };

    const handleExportExcel = async () => {
        if (exporting) return;
        setExporting(true);
        try {
            const categoryName = (id: string) => categoryById.get(id)?.name ?? "Kategori (dihapus)";
            await exportMonthToExcel({
                monthLabel: formattedMonth,
                transactions: monthTransactions.flatMap((tx) => (tx.type === "income" || tx.type === "expense")
                    ? [{ type: tx.type, amount: tx.amount, category: categoryName(tx.categoryId), date: tx.date, note: tx.note }]
                    : []),
                budgets: rows.map((b) => ({ category: categoryName(b.categoryId), limit: b.limit, spent: b.spent, status: b.status, isSavings: false })),
                savingsCategories: new Set(),
            });
        } catch (err) {
            console.error("Failed to export Excel:", err);
            showAlert("Gagal membuat file Excel.", "error");
        } finally {
            setExporting(false);
        }
    };

    // ---------- Transaksi ----------

    const openNewTransaction = (transfer = false) => {
        const initial = newTransactionForm({ accounts, categories, transactions, today: todayKey });
        setTxForm({ initial: transfer ? changeFormType(initial, "transfer", accounts, categories) : initial, editing: null });
    };

    const handleSaveTransaction = (input: TransactionInput, editing: Transaction | null) => {
        if (editing) {
            // setDoc (bukan updateDoc) supaya field jenis sebelumnya ikut terhapus, mis. categoryId saat diubah menjadi transfer
            commit(setDoc(userDoc("transactions", editing.id), { ...input, createdAt: editing.createdAt ?? serverTimestamp() }), "Gagal memperbarui transaksi.");
        } else {
            commit(addDoc(userCollection("transactions"), { ...input, createdAt: serverTimestamp() }), "Gagal menyimpan transaksi.");
        }
        setExpandedActivityId(null);

        const notes: string[] = [];
        let isError = false;
        const txMonth = input.date.slice(0, 7);
        const txMonthLabel = monthLabel(parseLocalDate(input.date));
        // Daftar hanya menampilkan bulan yang sedang dilihat, jadi beri tahu kalau transaksinya tidak akan terlihat
        if (txMonth !== viewedMonthKey) {
            notes.push(`Transaksi tersimpan di ${txMonthLabel}, jadi tidak tampil di daftar ${formattedMonth}.`);
        } else if (editing) {
            notes.push("Transaksi berhasil diperbarui.");
        }

        const others = transactions.filter((tx) => tx.id !== editing?.id);
        // Peringatkan kalau pengeluaran ini membuat budget kategorinya hampir habis atau terlampaui
        if (input.type === "expense") {
            const budget = budgets.find((b) => b.month === txMonth && b.categoryId === input.categoryId);
            if (budget) {
                const note = budgetNoteForExpense({
                    categoryName: categoryById.get(input.categoryId)?.name ?? "kategori ini",
                    amount: input.amount,
                    limit: budget.limit,
                    spentBefore: spentByCategory(others, txMonth).get(input.categoryId) ?? 0,
                    when: txMonth === todayMonthKey ? "bulan ini" : `di ${txMonthLabel}`,
                });
                if (note) {
                    notes.push(note.message);
                    isError = note.isError;
                }
            }
        }
        // Rayakan kalau transaksi ini membuat target tercapai (mis. transfer ke akun tabungannya)
        const after = accountBalances(accounts, [...others, { ...input, id: "__pending" } as Transaction]);
        for (const goal of goalList) {
            if (!goal.reached && (after.get(goal.accountId) ?? 0) >= goal.targetAmount) {
                notes.unshift(`Selamat! Target "${goal.name}" tercapai (${formatRupiah(goal.targetAmount)}).`);
            }
        }
        if (!navigator.onLine) notes.push("Sedang offline: tersimpan di perangkat dan akan disinkronkan saat online.");
        if (notes.length > 0) showAlert(notes.join(" "), isError ? "error" : "success");
    };

    const handleDeleteTransaction = (tx: Transaction) => {
        const message = tx.type === "transfer" ? "Hapus transfer ini? Saldo kedua akun ikut kembali." : "Hapus transaksi ini?";
        showConfirm(message, () => {
            commit(deleteDoc(userDoc("transactions", tx.id)), "Gagal menghapus transaksi.");
            setExpandedActivityId(null);
            showAlert("Transaksi berhasil dihapus.");
        });
    };

    // ---------- Akun (dompet/rekening) ----------

    const handleAddAccount = (changes: AccountChanges) =>
        commit(addDoc(userCollection("accounts"), { ...changes, archived: false, createdAt: serverTimestamp() }), "Gagal menyimpan akun.");

    const handleUpdateAccount = (account: Account, changes: AccountChanges) =>
        commit(updateDoc(userDoc("accounts", account.id), { ...changes }), "Gagal memperbarui akun.");

    const handleArchiveAccount = (account: Account, archived: boolean) =>
        commit(updateDoc(userDoc("accounts", account.id), { archived }), archived ? "Gagal mengarsipkan akun." : "Gagal mengaktifkan akun.");

    const handleDeleteAccount = (account: Account) =>
        commit(deleteDoc(userDoc("accounts", account.id)), "Gagal menghapus akun.");

    const handleAdjustBalance = (account: Account, amount: number) => {
        const adjustment: TransactionInput = { type: "adjustment", amount, accountId: account.id, date: todayKey, note: "Penyesuaian saldo" };
        commit(addDoc(userCollection("transactions"), { ...adjustment, createdAt: serverTimestamp() }), "Gagal menyesuaikan saldo.");
        showAlert(`Saldo ${account.name} disesuaikan ${amount > 0 ? "+" : ""}${formatRupiah(amount)}.`);
    };

    // ---------- Kategori ----------

    const handleAddCategory = (category: Omit<CategoryInput, "archived" | "createdAt">) =>
        commit(addDoc(userCollection("categories"), { ...category, archived: false, createdAt: serverTimestamp() }), "Gagal menyimpan kategori.");

    // Data lain merujuk kategori lewat ID, jadi cukup dokumen kategorinya yang diubah
    const handleUpdateCategory = (category: Category, changes: CategoryChanges) =>
        commit(updateDoc(userDoc("categories", category.id), { ...changes }), "Gagal memperbarui kategori.");

    const handleArchiveCategory = (category: Category, archived: boolean) =>
        commit(updateDoc(userDoc("categories", category.id), { archived }), archived ? "Gagal mengarsipkan kategori." : "Gagal mengaktifkan kategori.");

    const handleDeleteCategory = (category: Category) =>
        commit(deleteDoc(userDoc("categories", category.id)), "Gagal menghapus kategori.");

    // ---------- Budget ----------

    // ID dokumen = bulan + kategori, jadi menyimpan budget yang sama dua kali hanya menimpa limitnya
    const handleSaveBudget = (categoryId: string, limit: number) => {
        commit(setDoc(userDoc("budgets", budgetId(viewedMonthKey, categoryId)), { month: viewedMonthKey, categoryId, limit }), "Gagal menyimpan budget.");
        setBudgetForm(null);
    };

    const handleCopyBudgets = () => {
        const batch = writeBatch(db);
        for (const b of copyableBudgets) batch.set(userDoc("budgets", budgetId(b.month, b.categoryId)), b);
        commit(batch.commit(), "Gagal menyalin budget.");
        showAlert(`${copyableBudgets.length} budget disalin dari ${monthLabel(previousMonth)}.`);
    };

    const handleDeleteBudget = (b: BudgetRow) => {
        const name = categoryById.get(b.categoryId)?.name ?? "ini";
        showConfirm(`Hapus budget "${name}" untuk ${formattedMonth}?`, () => {
            commit(deleteDoc(userDoc("budgets", b.id)), "Gagal menghapus budget.");
            showAlert("Budget berhasil dihapus.");
        });
    };

    // ---------- Target ----------

    const handleSaveGoal = (changes: GoalChanges, editing: Goal | null) => {
        if (editing) {
            // setDoc (bukan updateDoc) supaya tenggat yang dikosongkan ikut terhapus
            commit(setDoc(userDoc("goals", editing.id), { ...changes, ...(editing.createdAt ? { createdAt: editing.createdAt } : {}) }), "Gagal memperbarui target.");
        } else {
            commit(addDoc(userCollection("goals"), { ...changes, createdAt: serverTimestamp() }), "Gagal menyimpan target.");
        }
        setGoalForm(null);
        const wasReached = editing ? goalList.find((g) => g.id === editing.id)?.reached : false;
        if (!wasReached && (balances.get(changes.accountId) ?? 0) >= changes.targetAmount) {
            showAlert(`Selamat! Target "${changes.name}" sudah tercapai (${formatRupiah(changes.targetAmount)}).`);
        } else {
            showAlert(editing ? "Target berhasil diperbarui." : "Target berhasil dibuat.");
        }
    };

    const handleDeleteGoal = (goal: Goal) => {
        showConfirm(`Hapus target "${goal.name}"? Saldo akun tabungannya tidak berubah.`, () => {
            commit(deleteDoc(userDoc("goals", goal.id)), "Gagal menghapus target.");
            showAlert("Target berhasil dihapus.");
        });
    };

    const editingAnything = managingAccounts || managingCategories || !!txForm || !!budgetForm || !!goalForm;

    return (
        <div className="min-h-screen bg-background text-foreground flex flex-col items-center">
            <main className="w-full max-w-md min-h-screen flex flex-col p-6 pb-32 gap-8 animate-[fade-in_0.4s_ease-out]">
                <Header
                    title={TAB_TITLES[activeTab]}
                    monthLabel={formattedMonth}
                    isCurrentMonth={isCurrentMonth}
                    onShiftMonth={(delta) => showMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + delta, 1))}
                    onCurrentMonth={() => showMonth(null)}
                    onManageAccounts={() => setManagingAccounts(true)}
                    onManageCategories={() => setManagingCategories(true)}
                    onOpenAccount={() => setAccountMenuOpen(true)}
                    user={user}
                />

                {activeTab === "overview" && (
                    <OverviewTab
                        balanceLabel={isCurrentMonth ? "Total Saldo" : `Saldo Akhir ${formattedMonth}`}
                        netWorth={isCurrentMonth ? netWorth : viewedNetWorth}
                        accounts={activeAccounts}
                        balances={viewedBalances}
                        onManageAccounts={() => setManagingAccounts(true)}
                        monthLabel={isCurrentMonth ? "Bulan ini" : formattedMonth}
                        totals={totals}
                        budgetAlertCount={budgetSummary.alertCount}
                        onShowBudget={() => setActiveTab("budget")}
                        onAddTransaction={() => openNewTransaction()}
                        onAddTransfer={() => openNewTransaction(true)}
                        transactions={monthTransactions}
                        loading={loading.balances}
                        accountById={accountById}
                        categoryById={categoryById}
                        expandedId={expandedActivityId}
                        onExpandedChange={setExpandedActivityId}
                        showAll={showAllActivity}
                        onShowAllChange={setShowAllActivity}
                        onEdit={(tx) => setTxForm({ initial: editTransactionForm(tx, accounts, categories), editing: tx })}
                        onDelete={handleDeleteTransaction}
                        exporting={exporting}
                        onExport={handleExportExcel}
                    />
                )}

                {activeTab === "budget" && (
                    <BudgetTab
                        summary={budgetSummary}
                        isCurrentMonth={isCurrentMonth}
                        monthLabel={formattedMonth}
                        rows={rows}
                        unbudgeted={unbudgeted}
                        loading={loading.budgets}
                        categoryById={categoryById}
                        canAdd={budgetCategories.length > 0}
                        onAdd={() => setBudgetForm({ editing: null })}
                        onManageCategories={() => setManagingCategories(true)}
                        copyCount={copyableBudgets.length}
                        previousMonthLabel={monthLabel(previousMonth)}
                        onCopy={handleCopyBudgets}
                        onEdit={(b) => setBudgetForm({ editing: b })}
                        onDelete={handleDeleteBudget}
                    />
                )}

                {activeTab === "goals" && (
                    <GoalsTab
                        goals={goalList}
                        loading={loading.goals}
                        accountById={accountById}
                        onAdd={() => setGoalForm({ editing: null })}
                        onEdit={(goal) => setGoalForm({ editing: goal })}
                        onDelete={handleDeleteGoal}
                    />
                )}

                {!editingAnything && (
                    <BottomNav activeTab={activeTab} onChange={setActiveTab} budgetAlert={budgetSummary.alertCount > 0} />
                )}

                {txForm && (
                    <TransactionForm
                        initial={txForm.initial}
                        editing={!!txForm.editing}
                        accounts={accounts}
                        categories={categories}
                        balances={balances}
                        onSubmit={(input) => handleSaveTransaction(input, txForm.editing)}
                        onClose={() => setTxForm(null)}
                        onManageAccounts={() => setManagingAccounts(true)}
                        onManageCategories={() => setManagingCategories(true)}
                    />
                )}

                {budgetForm && (
                    <BudgetForm
                        editing={budgetForm.editing && { category: categoryById.get(budgetForm.editing.categoryId), limit: budgetForm.editing.limit }}
                        categories={budgetCategories}
                        monthLabel={formattedMonth}
                        onSubmit={handleSaveBudget}
                        onClose={() => setBudgetForm(null)}
                    />
                )}

                {goalForm && (
                    <GoalForm
                        editing={goalForm.editing}
                        accounts={goalAccountsFor(goalForm.editing?.id)}
                        balances={balances}
                        today={todayKey}
                        onSubmit={(changes) => handleSaveGoal(changes, goalForm.editing)}
                        onClose={() => setGoalForm(null)}
                        onManageAccounts={() => setManagingAccounts(true)}
                    />
                )}

                {/* Panel kelola dirender setelah form supaya bisa dibuka dari dalam form (tombol "+ Baru") */}
                {managingAccounts && (
                    <ManageAccounts
                        accounts={accounts}
                        balances={balances}
                        transactions={transactions}
                        goals={goals}
                        onAdd={handleAddAccount}
                        onUpdate={handleUpdateAccount}
                        onSetArchived={handleArchiveAccount}
                        onDelete={handleDeleteAccount}
                        onAdjust={handleAdjustBalance}
                        onClose={() => setManagingAccounts(false)}
                    />
                )}

                {managingCategories && (
                    <ManageCategories
                        categories={categories}
                        transactions={transactions}
                        budgets={budgets}
                        onAdd={handleAddCategory}
                        onUpdate={handleUpdateCategory}
                        onSetArchived={handleArchiveCategory}
                        onDelete={handleDeleteCategory}
                        onClose={() => setManagingCategories(false)}
                    />
                )}

                {accountMenuOpen && (
                    <AccountMenu user={user} onLogout={handleLogout} onClose={() => setAccountMenuOpen(false)} />
                )}

                {alert && <AlertDialog alert={alert} onClose={closeAlert} />}
            </main>
        </div>
    );
}
