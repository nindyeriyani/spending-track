"use client";

import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBoxArchive, faPen, faPlus, faRotateLeft } from "@fortawesome/free-solid-svg-icons";
import { CATEGORY_ICONS, DEFAULT_CATEGORY_ICON, iconByName } from "@/lib/categories";
import { categoryRemoval, nameError, type Removal } from "@/lib/manage";
import type { Budget, Category, CategoryInput, CategoryType, Transaction } from "@/lib/model";
import { ArchivedSection, IconPicker, ItemRow, ManagePanel, NameField, RemovalDialog, RowAction, Segmented, SubForm } from "./parts";

export type CategoryChanges = Pick<CategoryInput, "name" | "icon">;

const TYPE_LABELS: Record<CategoryType, string> = { expense: "Pengeluaran", income: "Pemasukan" };

type View =
    | { kind: "list" }
    | { kind: "form"; editing: Category | null; type: CategoryType }
    | { kind: "remove"; category: Category; removal: Removal };

// Daftar kategori pengeluaran dan pemasukan: tambah, edit, dan hapus/arsipkan.
// Menabung bukan kategori lagi, melainkan transfer ke akun tabungan.
export default function ManageCategories({ categories, transactions, budgets, onAdd, onUpdate, onSetArchived, onDelete, onClose }: {
    categories: readonly Category[];
    transactions: readonly Transaction[];
    budgets: readonly Budget[];
    onAdd: (category: Omit<CategoryInput, "archived" | "createdAt">) => void;
    onUpdate: (category: Category, changes: CategoryChanges) => void;
    onSetArchived: (category: Category, archived: boolean) => void;
    onDelete: (category: Category) => void;
    onClose: () => void;
}) {
    const [view, setView] = useState<View>({ kind: "list" });
    const backToList = () => setView({ kind: "list" });
    const archived = categories.filter((c) => c.archived);

    return (
        <ManagePanel title="Kategori" onClose={onClose}>
            {(["expense", "income"] as const).map((type) => {
                const list = categories.filter((c) => c.type === type && !c.archived);
                const label = TYPE_LABELS[type];
                return (
                    <div key={type} className="flex flex-col gap-2">
                        <div className="flex justify-between items-center px-1">
                            <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">
                                {label} <span className="font-medium">({list.length})</span>
                            </h3>
                            <button
                                type="button"
                                onClick={() => setView({ kind: "form", editing: null, type })}
                                aria-label={`Tambah kategori ${label.toLowerCase()}`}
                                className="text-xs font-bold text-primary flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-primary/10 transition-colors"
                            >
                                <FontAwesomeIcon icon={faPlus} /> Tambah
                            </button>
                        </div>
                        {list.length === 0 ? (
                            <p className="text-sm text-muted-foreground italic px-1">Belum ada kategori.</p>
                        ) : (
                            <div className="bg-muted/50 rounded-2xl p-1 flex flex-col">
                                {list.map((c) => (
                                    <ItemRow key={c.id} icon={iconByName(c.icon)} actions={<>
                                        <RowAction icon={faPen} label={`Edit kategori ${c.name}`} onClick={() => setView({ kind: "form", editing: c, type: c.type })} />
                                        <RowAction
                                            icon={faBoxArchive}
                                            label={`Hapus atau arsipkan kategori ${c.name}`}
                                            tone="destructive"
                                            onClick={() => setView({ kind: "remove", category: c, removal: categoryRemoval(c.id, { transactions, budgets }) })}
                                        />
                                    </>}>
                                        <p className="font-bold text-sm truncate">{c.name}</p>
                                    </ItemRow>
                                ))}
                            </div>
                        )}
                    </div>
                );
            })}

            <ArchivedSection count={archived.length}>
                {archived.map((c) => (
                    <ItemRow key={c.id} icon={iconByName(c.icon)} muted actions={
                        <RowAction icon={faRotateLeft} label={`Aktifkan lagi kategori ${c.name}`} onClick={() => onSetArchived(c, false)} />
                    }>
                        <p className="font-bold text-sm truncate text-muted-foreground">{c.name}</p>
                        <p className="text-xs text-muted-foreground">{TYPE_LABELS[c.type]}</p>
                    </ItemRow>
                ))}
            </ArchivedSection>

            {view.kind === "form" && (
                <CategoryForm
                    editing={view.editing}
                    initialType={view.type}
                    categories={categories}
                    onSubmit={(type, changes) => {
                        if (view.editing) onUpdate(view.editing, changes);
                        else onAdd({ ...changes, type });
                        backToList();
                    }}
                    onClose={backToList}
                />
            )}

            {view.kind === "remove" && (
                <RemovalDialog
                    removal={view.removal}
                    label="kategori"
                    name={view.category.name}
                    onDelete={() => { onDelete(view.category); backToList(); }}
                    onArchive={() => { onSetArchived(view.category, true); backToList(); }}
                    onClose={backToList}
                />
            )}
        </ManagePanel>
    );
}

function CategoryForm({ editing, initialType, categories, onSubmit, onClose }: {
    editing: Category | null;
    initialType: CategoryType;
    categories: readonly Category[];
    onSubmit: (type: CategoryType, changes: CategoryChanges) => void;
    onClose: () => void;
}) {
    const [type, setType] = useState(initialType);
    const [name, setName] = useState(editing?.name ?? "");
    const [icon, setIcon] = useState(editing?.icon ?? DEFAULT_CATEGORY_ICON);
    const [error, setError] = useState<string | null>(null);

    const submit = () => {
        const problem = nameError(categories, name, "kategori", editing?.id);
        if (problem) {
            setError(problem);
            return;
        }
        onSubmit(type, { name: name.trim(), icon });
    };

    return (
        <SubForm title={editing ? "Edit Kategori" : "Tambah Kategori"} onSubmit={submit} onClose={onClose} submitLabel={editing ? "Simpan" : "Tambah"} error={error}>
            {editing ? (
                // Jenis tidak bisa diubah: transaksi dan budget yang sudah ada bergantung pada jenisnya
                <p className="text-sm text-muted-foreground px-1">Kategori {TYPE_LABELS[editing.type].toLowerCase()}</p>
            ) : (
                <Segmented label="Jenis kategori" options={[{ value: "expense", label: "Pengeluaran" }, { value: "income", label: "Pemasukan" }]} value={type} onChange={setType} />
            )}
            <NameField icon={iconByName(icon)} value={name} onChange={setName} placeholder={type === "expense" ? "mis. Makan" : "mis. Gaji"} />
            <IconPicker icons={CATEGORY_ICONS} value={icon} onChange={setIcon} />
        </SubForm>
    );
}
