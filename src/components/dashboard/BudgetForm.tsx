"use client";

import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import AmountInput from "@/components/AmountInput";
import { iconByName } from "@/lib/categories";
import type { Category } from "@/lib/model";
import { Field, ModalForm } from "./ui";

const inputClass = "w-full bg-muted border-none p-4 rounded-2xl font-bold focus:ring-2 ring-primary outline-none transition-all";

// Tambah budget (pilih kategori) atau edit limit budget yang ada (kategori tetap), untuk satu bulan saja
export default function BudgetForm({ editing, categories, monthLabel, onSubmit, onClose }: {
    editing: { category: Category | undefined; limit: number } | null;
    categories: readonly Category[]; // kategori pengeluaran aktif yang belum punya budget bulan ini (untuk tambah)
    monthLabel: string;
    onSubmit: (categoryId: string, limit: number) => void;
    onClose: () => void;
}) {
    const [categoryId, setCategoryId] = useState(editing?.category?.id ?? categories[0]?.id ?? "");
    const [limit, setLimit] = useState(editing ? String(editing.limit) : "");
    const [error, setError] = useState<string | null>(null);

    const submit = (e: React.SubmitEvent) => {
        e.preventDefault();
        const value = Number(limit);
        if (!categoryId) {
            setError("Pilih kategori.");
            return;
        }
        if (!limit || !Number.isSafeInteger(value) || value <= 0) {
            setError("Batas budget harus lebih dari 0.");
            return;
        }
        onSubmit(categoryId, value);
    };

    return (
        <ModalForm title={editing ? "Edit Budget" : "Tambah Budget"} submitLabel={editing ? "Simpan Perubahan" : "Simpan Budget"} onSubmit={submit} onClose={onClose} error={error}>
            {editing ? (
                <div className="flex items-center gap-3 p-4 bg-muted rounded-2xl">
                    <span className="text-xl"><FontAwesomeIcon icon={iconByName(editing.category?.icon)} /></span>
                    <span className="font-bold">{editing.category?.name ?? "Kategori (dihapus)"}</span>
                </div>
            ) : (
                <Field label="Kategori">
                    {(id) => (
                        <select id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={`${inputClass} appearance-none`}>
                            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    )}
                </Field>
            )}
            <Field label={`Batas ${monthLabel} (Rp)`}>
                {(id) => (
                    <>
                        <AmountInput id={id} autoFocus placeholder="2.000.000" value={limit} onChange={setLimit} className={inputClass} />
                        <p className="text-[11px] text-muted-foreground ml-1">
                            Hanya untuk {monthLabel}. Bulan berikutnya bisa disalin dari bulan ini.
                        </p>
                    </>
                )}
            </Field>
        </ModalForm>
    );
}
