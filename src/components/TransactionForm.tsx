"use client";

import { useId, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowsUpDown, faXmark } from "@fortawesome/free-solid-svg-icons";
import AmountInput from "@/components/AmountInput";
import Dialog from "@/components/Dialog";
import { formatRupiah } from "@/lib/format";
import type { Account, Category, TransactionInput } from "@/lib/model";
import { errorMessage } from "@/lib/errors";
import {
    changeFormType, selectableOptions, toTransactionInput, type FormType, type TransactionFormState,
} from "@/lib/transactionForm";

const TYPE_LABELS: Record<FormType, string> = { expense: "Pengeluaran", income: "Pemasukan", transfer: "Transfer" };

const SUBMIT_CLASSES: Record<FormType, string> = {
    expense: "bg-primary text-primary-foreground hover:bg-primary/90",
    income: "bg-success text-success-foreground hover:bg-success/90",
    transfer: "bg-foreground text-background hover:bg-foreground/90",
};

const inputClass = "w-full px-4 py-3 rounded-xl bg-background border border-border focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all disabled:opacity-50";

// Form tambah dan edit transaksi (pengeluaran, pemasukan, transfer) dalam pop up.
// Nilai awal dibuat pemanggil dengan newTransactionForm / editTransactionForm (src/lib/transactionForm.ts).
// Untuk edit, pemanggil menulis ulang seluruh dokumen (setDoc) dengan createdAt lama, supaya field
// jenis sebelumnya (mis. categoryId saat diubah menjadi transfer) ikut terhapus.
export default function TransactionForm({ initial, editing = false, accounts, categories, balances, onSubmit, onClose, onManageAccounts, onManageCategories }: {
    initial: TransactionFormState;
    editing?: boolean;
    accounts: readonly Account[];
    categories: readonly Category[];
    balances: ReadonlyMap<string, number>;
    onSubmit: (value: TransactionInput) => Promise<void> | void;
    onClose: () => void;
    onManageAccounts: () => void;
    onManageCategories: () => void;
}) {
    const titleId = useId();
    const [form, setForm] = useState(initial);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const set = (changes: Partial<TransactionFormState>) => setForm((prev) => ({ ...prev, ...changes }));

    const isTransfer = form.type === "transfer";
    const accountOptions = selectableOptions(accounts, form.accountId);
    const toAccountOptions = selectableOptions(accounts, form.toAccountId).filter((a) => a.id !== form.accountId);
    const categoryOptions = isTransfer ? [] : selectableOptions(categories, form.categoryId).filter((c) => c.type === form.type);

    const accountLabel = (a: Account) =>
        `${a.name} · ${formatRupiah(balances.get(a.id) ?? a.openingBalance)}${a.archived ? " (diarsipkan)" : ""}`;

    const handleSubmit = async (e: React.SubmitEvent) => {
        e.preventDefault();
        const result = toTransactionInput(form);
        if ("error" in result) {
            setError(result.error);
            return;
        }
        setError(null);
        setLoading(true);
        try {
            await onSubmit(result.value);
            onClose();
        } catch (err) {
            console.error("Failed to save transaction:", err);
            setError(errorMessage(err, "Gagal menyimpan transaksi."));
        } finally {
            setLoading(false);
        }
    };

    // Tombol pengganti dropdown saat belum ada pilihan sama sekali
    const createButton = (label: string, onClick: () => void) => (
        <button type="button" onClick={onClick} disabled={loading} className="w-full px-4 py-3 rounded-xl border border-dashed border-primary/40 text-primary text-sm font-bold hover:bg-primary/5 transition-all disabled:opacity-50">
            {label}
        </button>
    );

    const labelRow = (htmlFor: string, label: string, onNew?: () => void) => (
        <div className="flex justify-between items-center">
            <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">{label}</label>
            {onNew && (
                <button type="button" onClick={onNew} disabled={loading} className="text-xs font-bold text-primary hover:underline">
                    + Baru
                </button>
            )}
        </div>
    );

    const accountSelect = (id: string, value: string, options: readonly Account[], onChange: (id: string) => void) => (
        <select id={id} value={value} disabled={loading} onChange={(e) => onChange(e.target.value)} className={`${inputClass} appearance-none`}>
            {!options.some((a) => a.id === value) && <option value="">Pilih akun</option>}
            {options.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
        </select>
    );

    return (
        <Dialog labelledBy={titleId} onClose={loading ? undefined : onClose} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-[fade-in_0.2s_ease-out]">
            <div className="glass w-full max-w-md rounded-2xl p-6 shadow-2xl animate-[slide-up_0.3s_ease-out] max-h-[calc(100dvh-2rem)] overflow-y-auto">
                <div className="flex justify-between items-center mb-6">
                    <h2 id={titleId} className="text-xl font-bold text-foreground">{editing ? "Edit Transaksi" : "Tambah Transaksi"}</h2>
                    <button type="button" aria-label="Tutup" onClick={onClose} disabled={loading} className="text-muted-foreground hover:text-foreground transition-colors w-8 h-8 flex items-center justify-center rounded-full hover:bg-muted">
                        <FontAwesomeIcon icon={faXmark} />
                    </button>
                </div>

                {error && (
                    <div role="alert" className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm font-medium">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <div className="flex p-1 bg-muted rounded-xl" role="group" aria-label="Jenis transaksi">
                        {(Object.keys(TYPE_LABELS) as FormType[]).map((type) => (
                            <button
                                key={type}
                                type="button"
                                disabled={loading}
                                aria-pressed={form.type === type}
                                onClick={() => setForm((prev) => changeFormType(prev, type, accounts, categories))}
                                className={`flex-1 py-2 text-sm font-medium rounded-lg transition-all ${form.type === type ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                            >
                                {TYPE_LABELS[type]}
                            </button>
                        ))}
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${titleId}-amount`} className="text-sm font-medium text-foreground">Jumlah (Rp)</label>
                        <AmountInput
                            id={`${titleId}-amount`}
                            autoFocus={!editing}
                            required
                            disabled={loading}
                            placeholder="50.000"
                            value={form.amount}
                            onChange={(amount) => set({ amount })}
                            className={inputClass}
                        />
                    </div>

                    {isTransfer ? (
                        <div className="flex flex-col gap-2">
                            <div className="flex flex-col gap-1.5">
                                {labelRow(`${titleId}-from`, "Dari akun", onManageAccounts)}
                                {accountOptions.length === 0
                                    ? createButton("Buat akun", onManageAccounts)
                                    : accountSelect(`${titleId}-from`, form.accountId, accountOptions, (accountId) =>
                                        // Akun tujuan tidak boleh sama dengan akun asal; tukar kalau user memilih akun tujuan sebagai asal
                                        set(accountId === form.toAccountId ? { accountId, toAccountId: form.accountId } : { accountId }))}
                            </div>
                            <button
                                type="button"
                                aria-label="Tukar akun asal dan tujuan"
                                disabled={loading || !form.toAccountId}
                                onClick={() => set({ accountId: form.toAccountId, toAccountId: form.accountId })}
                                className="self-center w-9 h-9 rounded-full bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors disabled:opacity-50"
                            >
                                <FontAwesomeIcon icon={faArrowsUpDown} />
                            </button>
                            <div className="flex flex-col gap-1.5">
                                {labelRow(`${titleId}-to`, "Ke akun")}
                                {toAccountOptions.length === 0
                                    ? createButton("Buat akun kedua", onManageAccounts)
                                    : accountSelect(`${titleId}-to`, form.toAccountId, toAccountOptions, (toAccountId) => set({ toAccountId }))}
                            </div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-4">
                            <div className="flex flex-col gap-1.5 min-w-0">
                                {labelRow(`${titleId}-account`, "Akun", onManageAccounts)}
                                {accountOptions.length === 0
                                    ? createButton("Buat akun", onManageAccounts)
                                    : accountSelect(`${titleId}-account`, form.accountId, accountOptions, (accountId) => set({ accountId }))}
                            </div>
                            <div className="flex flex-col gap-1.5 min-w-0">
                                {labelRow(`${titleId}-category`, "Kategori", onManageCategories)}
                                {categoryOptions.length === 0 ? createButton("Buat kategori", onManageCategories) : (
                                    <select id={`${titleId}-category`} value={form.categoryId} disabled={loading} onChange={(e) => set({ categoryId: e.target.value })} className={`${inputClass} appearance-none`}>
                                        {!categoryOptions.some((c) => c.id === form.categoryId) && <option value="">Pilih kategori</option>}
                                        {categoryOptions.map((c) => (
                                            <option key={c.id} value={c.id}>{c.name}{c.archived ? " (diarsipkan)" : ""}</option>
                                        ))}
                                    </select>
                                )}
                            </div>
                        </div>
                    )}

                    <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${titleId}-date`} className="text-sm font-medium text-foreground">Tanggal</label>
                        <input id={`${titleId}-date`} type="date" required disabled={loading} value={form.date} onChange={(e) => set({ date: e.target.value })} className={inputClass} />
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${titleId}-note`} className="text-sm font-medium text-foreground">Catatan (opsional)</label>
                        <input
                            id={`${titleId}-note`}
                            type="text"
                            maxLength={500}
                            disabled={loading}
                            placeholder={isTransfer ? "Mis. nabung bulanan" : "Untuk apa?"}
                            value={form.note}
                            onChange={(e) => set({ note: e.target.value })}
                            className={inputClass}
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className={`w-full mt-4 font-semibold py-3.5 rounded-xl transition-all active:scale-[0.98] disabled:opacity-70 flex items-center justify-center gap-2 ${SUBMIT_CLASSES[form.type]}`}
                    >
                        {loading && <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />}
                        {loading ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Simpan Transaksi"}
                    </button>
                </form>
            </div>
        </Dialog>
    );
}
