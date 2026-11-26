"use client";

import { useState } from "react";
import AmountInput from "@/components/AmountInput";
import { formatRupiah } from "@/lib/format";
import type { Account, Goal, GoalInput } from "@/lib/model";
import { Field, ModalForm } from "./ui";

const inputClass = "w-full bg-muted border-none p-4 rounded-2xl font-bold focus:ring-2 ring-primary outline-none transition-all";

export type GoalChanges = Omit<GoalInput, "createdAt">;

// Tambah/edit target. Progres target = saldo akun tabungan yang dipilih, jadi tidak ada lagi isian "terkumpul".
export default function GoalForm({ editing, accounts, balances, today, onSubmit, onClose, onManageAccounts }: {
    editing: Goal | null;
    accounts: readonly Account[]; // akun tabungan yang bisa dipilih (belum dipakai target lain)
    balances: ReadonlyMap<string, number>;
    today: string;
    onSubmit: (goal: GoalChanges) => void;
    onClose: () => void;
    onManageAccounts: () => void;
}) {
    const [name, setName] = useState(editing?.name ?? "");
    const [targetAmount, setTargetAmount] = useState(editing ? String(editing.targetAmount) : "");
    const [accountId, setAccountId] = useState(editing?.accountId ?? accounts[0]?.id ?? "");
    const [deadline, setDeadline] = useState(editing?.deadline ?? "");
    const [error, setError] = useState<string | null>(null);

    // Akun yang dipilih bisa saja baru dibuat lewat "Buat akun tabungan", atau yang lama sudah tidak ada
    const selected = accounts.some((a) => a.id === accountId) ? accountId : accounts[0]?.id ?? "";

    const submit = (e: React.SubmitEvent) => {
        e.preventDefault();
        const trimmed = name.trim();
        const target = Number(targetAmount);
        if (!trimmed) return setError("Nama target tidak boleh kosong.");
        if (trimmed.length > 100) return setError("Nama target maksimal 100 karakter.");
        if (!targetAmount || !Number.isSafeInteger(target) || target <= 0) return setError("Jumlah target harus lebih dari 0.");
        if (!selected) return setError("Pilih akun tabungan untuk target ini.");
        // Target lama yang tenggatnya sudah lewat tetap bisa diedit selama tenggatnya tidak diubah
        if (deadline && deadline < today && deadline !== editing?.deadline) return setError("Tenggat tidak boleh sebelum hari ini.");
        // Firestore menolak field bernilai undefined, jadi `deadline` hanya dikirim kalau diisi
        onSubmit({ name: trimmed, targetAmount: target, accountId: selected, ...(deadline ? { deadline } : {}) });
    };

    return (
        <ModalForm title={editing ? "Edit Target" : "Target Baru"} submitLabel={editing ? "Simpan Perubahan" : "Simpan Target"} onSubmit={submit} onClose={onClose} error={error}>
            <Field label="Nama Target">
                {(id) => <input id={id} type="text" maxLength={100} autoFocus={!editing} placeholder="mis. Dana Darurat, Liburan" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />}
            </Field>
            <Field label="Jumlah Target (Rp)">
                {(id) => <AmountInput id={id} placeholder="10.000.000" value={targetAmount} onChange={setTargetAmount} className={inputClass} />}
            </Field>
            <Field label="Akun Tabungan">
                {(id) => accounts.length === 0 ? (
                    <>
                        <button type="button" onClick={onManageAccounts} className="w-full p-4 rounded-2xl border border-dashed border-primary/40 text-primary text-sm font-bold hover:bg-primary/5 transition-all">
                            Buat akun tabungan
                        </button>
                        <p className="text-[11px] text-muted-foreground ml-1">Setiap target memakai satu akun bertipe Tabungan.</p>
                    </>
                ) : (
                    <>
                        <select id={id} value={selected} onChange={(e) => setAccountId(e.target.value)} className={`${inputClass} appearance-none`}>
                            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {formatRupiah(balances.get(a.id) ?? a.openingBalance)}</option>)}
                        </select>
                        <p className="text-[11px] text-muted-foreground ml-1">Progres = saldo akun ini. Isi dengan transfer ke akun ini; menarik dana cukup transfer balik.</p>
                    </>
                )}
            </Field>
            <Field label="Tenggat (opsional)">
                {(id) => (
                    <div className="flex gap-2">
                        <input id={id} type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={inputClass} />
                        {deadline && (
                            <button type="button" onClick={() => setDeadline("")} className="px-4 rounded-2xl bg-muted text-xs font-bold text-muted-foreground hover:text-foreground shrink-0">
                                Hapus
                            </button>
                        )}
                    </div>
                )}
            </Field>
        </ModalForm>
    );
}
