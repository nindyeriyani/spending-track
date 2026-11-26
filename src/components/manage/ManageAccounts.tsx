"use client";

import { useId, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBoxArchive, faPen, faPlus, faRotateLeft, faScaleBalanced } from "@fortawesome/free-solid-svg-icons";
import AmountInput from "@/components/AmountInput";
import { formatRupiah } from "@/lib/format";
import { adjustmentFor, netWorth } from "@/lib/ledger";
import { ACCOUNT_ICONS, ACCOUNT_TYPES, accountIcon, accountRemoval, accountTypeLabel, nameError, type Removal } from "@/lib/manage";
import type { Account, AccountInput, AccountType, Goal, Transaction } from "@/lib/model";
import {
    ArchivedSection, IconPicker, ItemRow, ManagePanel, NameField, RemovalDialog, RowAction, Segmented, SubForm,
    fieldLabelClass, inputClass,
} from "./parts";

export type AccountChanges = Omit<AccountInput, "archived" | "createdAt">;

type View =
    | { kind: "list" }
    | { kind: "form"; editing: Account | null }
    | { kind: "adjust"; account: Account }
    | { kind: "remove"; account: Account; removal: Removal };

// Daftar akun dengan saldonya: tambah, edit, sesuaikan saldo, dan hapus/arsipkan.
// Semua tulisan dilakukan pemanggil lewat callback; `onAdjust` menerima selisih yang dicatat sebagai koreksi saldo.
export default function ManageAccounts({ accounts, balances, transactions, goals, onAdd, onUpdate, onSetArchived, onDelete, onAdjust, onClose }: {
    accounts: readonly Account[];
    balances: ReadonlyMap<string, number>;
    transactions: readonly Transaction[];
    goals: readonly Goal[];
    onAdd: (account: AccountChanges) => void;
    onUpdate: (account: Account, changes: AccountChanges) => void;
    onSetArchived: (account: Account, archived: boolean) => void;
    onDelete: (account: Account) => void;
    onAdjust: (account: Account, amount: number) => void;
    onClose: () => void;
}) {
    const [view, setView] = useState<View>({ kind: "list" });
    const backToList = () => setView({ kind: "list" });
    const balanceOf = (a: Account) => balances.get(a.id) ?? a.openingBalance;

    const activeAccounts = accounts.filter((a) => !a.archived);
    const archivedAccounts = accounts.filter((a) => a.archived);

    const askRemove = (account: Account) =>
        setView({ kind: "remove", account, removal: accountRemoval(account, { transactions, goals, balance: balanceOf(account) }) });

    return (
        <ManagePanel title="Akun" onClose={onClose}>
            <div className="bg-primary/5 rounded-2xl p-4">
                <p className={fieldLabelClass}>Total saldo semua akun</p>
                <p className="text-2xl font-bold tracking-tight">{formatRupiah(netWorth(balances))}</p>
            </div>

            <div className="flex flex-col gap-2">
                <div className="flex justify-between items-center px-1">
                    <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">
                        Aktif <span className="font-medium">({activeAccounts.length})</span>
                    </h3>
                    <button type="button" onClick={() => setView({ kind: "form", editing: null })} className="text-xs font-bold text-primary flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-primary/10 transition-colors">
                        <FontAwesomeIcon icon={faPlus} /> Tambah
                    </button>
                </div>
                {activeAccounts.length === 0 ? (
                    <p className="text-sm text-muted-foreground italic px-1">Belum ada akun. Tambahkan dompet, rekening, atau e-wallet yang Anda pakai.</p>
                ) : (
                    <div className="bg-muted/50 rounded-2xl p-1 flex flex-col">
                        {activeAccounts.map((a) => (
                            <ItemRow
                                key={a.id}
                                icon={accountIcon(a.icon)}
                                actions={<>
                                    <RowAction icon={faScaleBalanced} label={`Sesuaikan saldo ${a.name}`} onClick={() => setView({ kind: "adjust", account: a })} />
                                    <RowAction icon={faPen} label={`Edit akun ${a.name}`} onClick={() => setView({ kind: "form", editing: a })} />
                                    <RowAction icon={faBoxArchive} label={`Hapus atau arsipkan akun ${a.name}`} onClick={() => askRemove(a)} tone="destructive" />
                                </>}
                            >
                                <p className="font-bold text-sm truncate" title={accountTypeLabel(a.type)}>{a.name}</p>
                                {/* Saldo tanpa label jenis supaya tidak terpotong di samping tiga tombol aksi; ikon sudah menunjukkan jenisnya */}
                                <p className={`text-xs font-bold whitespace-nowrap ${balanceOf(a) < 0 ? "text-destructive" : "text-muted-foreground"}`}>{formatRupiah(balanceOf(a))}</p>
                            </ItemRow>
                        ))}
                    </div>
                )}
            </div>

            <ArchivedSection count={archivedAccounts.length}>
                {archivedAccounts.map((a) => (
                    <ItemRow key={a.id} icon={accountIcon(a.icon)} muted actions={
                        <RowAction icon={faRotateLeft} label={`Aktifkan lagi akun ${a.name}`} onClick={() => onSetArchived(a, false)} />
                    }>
                        <p className="font-bold text-sm truncate text-muted-foreground">{a.name}</p>
                        <p className="text-xs text-muted-foreground whitespace-nowrap">{formatRupiah(balanceOf(a))}</p>
                    </ItemRow>
                ))}
            </ArchivedSection>

            {view.kind === "form" && (
                <AccountForm
                    editing={view.editing}
                    accounts={accounts}
                    onSubmit={(changes) => {
                        if (view.editing) onUpdate(view.editing, changes);
                        else onAdd(changes);
                        backToList();
                    }}
                    onClose={backToList}
                />
            )}

            {view.kind === "adjust" && (
                <AdjustBalanceForm
                    account={view.account}
                    balance={balanceOf(view.account)}
                    onSubmit={(amount) => {
                        onAdjust(view.account, amount);
                        backToList();
                    }}
                    onClose={backToList}
                />
            )}

            {view.kind === "remove" && (
                <RemovalDialog
                    removal={view.removal}
                    label="akun"
                    name={view.account.name}
                    onDelete={() => { onDelete(view.account); backToList(); }}
                    onArchive={() => { onSetArchived(view.account, true); backToList(); }}
                    onClose={backToList}
                />
            )}
        </ManagePanel>
    );
}

const defaultIconFor = (type: AccountType) => ACCOUNT_TYPES.find((t) => t.type === type)!.icon.iconName;

function AccountForm({ editing, accounts, onSubmit, onClose }: {
    editing: Account | null;
    accounts: readonly Account[];
    onSubmit: (changes: AccountChanges) => void;
    onClose: () => void;
}) {
    const id = useId();
    const [type, setType] = useState<AccountType>(editing?.type ?? "bank");
    const [name, setName] = useState(editing?.name ?? "");
    const [icon, setIcon] = useState(editing?.icon ?? defaultIconFor("bank"));
    const [openingBalance, setOpeningBalance] = useState(editing ? String(editing.openingBalance) : "");
    const [error, setError] = useState<string | null>(null);

    const changeType = (next: AccountType) => {
        // Ikon ikut berganti selama user belum memilih ikon sendiri
        if (icon === defaultIconFor(type)) setIcon(defaultIconFor(next));
        setType(next);
    };

    const submit = () => {
        const problem = nameError(accounts, name, "akun", editing?.id);
        if (problem) {
            setError(problem);
            return;
        }
        // Kosong dianggap 0. AmountInput hanya menerima angka, jadi tidak pernah negatif di sini.
        const opening = openingBalance === "" ? 0 : Number(openingBalance);
        if (!Number.isSafeInteger(opening)) {
            setError("Saldo awal tidak valid.");
            return;
        }
        onSubmit({ name: name.trim(), type, icon, openingBalance: opening });
    };

    return (
        <SubForm title={editing ? "Edit Akun" : "Tambah Akun"} onSubmit={submit} onClose={onClose} submitLabel={editing ? "Simpan" : "Tambah"} error={error}>
            <Segmented label="Jenis akun" options={ACCOUNT_TYPES.map((t) => ({ value: t.type, label: t.label }))} value={type} onChange={changeType} />
            {type === "savings" && <p className="text-xs text-muted-foreground px-1">Akun tabungan bisa dihubungkan ke target. Isi dengan transfer dari akun lain.</p>}
            <NameField icon={accountIcon(icon)} value={name} onChange={setName} placeholder={type === "bank" ? "mis. BCA" : type === "ewallet" ? "mis. GoPay" : type === "savings" ? "mis. Dana Darurat" : "mis. Dompet"} />
            <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-opening`} className={fieldLabelClass}>Saldo awal (Rp)</label>
                <AmountInput id={`${id}-opening`} placeholder="0" value={openingBalance} onChange={setOpeningBalance} className={inputClass} />
                <p className="text-xs text-muted-foreground px-1">
                    {editing
                        ? "Mengubah saldo awal mengubah saldo di semua bulan. Untuk mencocokkan saldo hari ini dengan saldo asli, pakai Sesuaikan Saldo."
                        : "Isi dengan saldo akun ini sekarang, sebelum transaksi pertama dicatat."}
                </p>
            </div>
            <IconPicker icons={ACCOUNT_ICONS} value={icon} onChange={setIcon} />
        </SubForm>
    );
}

// Rekonsiliasi: user mengisi saldo asli (dari aplikasi bank/e-wallet atau uang di dompet),
// selisihnya dicatat sebagai koreksi saldo hari ini
function AdjustBalanceForm({ account, balance, onSubmit, onClose }: {
    account: Account;
    balance: number;
    onSubmit: (amount: number) => void;
    onClose: () => void;
}) {
    const id = useId();
    const [actual, setActual] = useState("");
    const [error, setError] = useState<string | null>(null);
    const diff = actual === "" ? null : adjustmentFor(balance, Number(actual));

    const submit = () => {
        if (actual === "") {
            setError("Isi saldo sebenarnya.");
            return;
        }
        if (diff === null) {
            setError("Saldo sudah sama, tidak ada yang perlu disesuaikan.");
            return;
        }
        onSubmit(diff);
    };

    return (
        <SubForm title={`Sesuaikan Saldo ${account.name}`} onSubmit={submit} onClose={onClose} submitLabel="Sesuaikan" error={error}>
            <div className="bg-muted/50 rounded-2xl p-4">
                <p className={fieldLabelClass}>Saldo di aplikasi</p>
                <p className="text-lg font-bold">{formatRupiah(balance)}</p>
            </div>
            <div className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-actual`} className={fieldLabelClass}>Saldo sebenarnya (Rp)</label>
                <AmountInput id={`${id}-actual`} autoFocus placeholder={String(Math.max(balance, 0))} value={actual} onChange={(v) => { setActual(v); setError(null); }} className={inputClass} />
            </div>
            <p className="text-xs text-muted-foreground px-1" aria-live="polite">
                {diff === null
                    ? "Cek saldo asli di aplikasi bank/e-wallet atau hitung uang di dompet. Selisihnya dicatat sebagai koreksi saldo hari ini, tidak masuk laporan pemasukan atau pengeluaran."
                    : `Akan dicatat koreksi ${diff > 0 ? "+" : ""}${formatRupiah(diff)} hari ini. Tidak masuk laporan pemasukan atau pengeluaran.`}
            </p>
        </SubForm>
    );
}
