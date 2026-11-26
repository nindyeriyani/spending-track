"use client";

import { useId, type ReactNode } from "react";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Dialog from "@/components/Dialog";
import { CloseIcon } from "@/components/dashboard/ui";
import type { Removal } from "@/lib/manage";

// Bagian bersama untuk kelola akun dan kelola kategori

const closeButtonClass = "text-muted-foreground hover:text-foreground w-10 h-10 flex items-center justify-center rounded-full hover:bg-muted transition-colors";
export const fieldLabelClass = "text-[10px] font-bold text-muted-foreground uppercase ml-1";
export const inputClass = "w-full bg-muted border-none p-4 rounded-2xl font-bold focus:ring-2 ring-primary outline-none transition-all";

// Panel daftar (lapisan pertama)
export function ManagePanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
    const titleId = useId();
    return (
        <Dialog labelledBy={titleId} onClose={onClose} className="fixed inset-0 z-70 flex items-center justify-center p-6 bg-black/60 backdrop-blur-sm animate-[fade-in_0.2s_ease-out]">
            <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto premium-card p-8 flex flex-col gap-6 animate-[slide-up_0.3s_ease-out]">
                <div className="flex justify-between items-center">
                    <h2 id={titleId} className="text-xl font-bold">{title}</h2>
                    <button type="button" aria-label="Tutup" onClick={onClose} className={closeButtonClass}><CloseIcon /></button>
                </div>
                {children}
            </div>
        </Dialog>
    );
}

// Form pop up di atas panel (lapisan kedua). `submitLabel` null = tanpa tombol simpan (hanya tombol tutup).
export function SubForm({ title, onSubmit, onClose, submitLabel, cancelLabel = "Batal", danger = false, error, children }: {
    title: string;
    onSubmit: () => void;
    onClose: () => void;
    submitLabel: string | null;
    cancelLabel?: string;
    danger?: boolean;
    error?: string | null;
    children: ReactNode;
}) {
    const titleId = useId();
    return (
        <Dialog labelledBy={titleId} onClose={onClose} className="fixed inset-0 z-80 flex items-center justify-center p-6 bg-black/40 animate-[fade-in_0.2s_ease-out]">
            <form
                onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
                className="w-full max-w-sm max-h-[90vh] overflow-y-auto premium-card p-8 flex flex-col gap-4 animate-[slide-up_0.3s_ease-out]"
            >
                <div className="flex justify-between items-center">
                    <h2 id={titleId} className="text-xl font-bold">{title}</h2>
                    <button type="button" aria-label="Tutup" onClick={onClose} className={closeButtonClass}><CloseIcon /></button>
                </div>
                {error && (
                    <div role="alert" className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm font-medium">{error}</div>
                )}
                {children}
                <div className="flex gap-2">
                    <button type="button" onClick={onClose} className="flex-1 py-4 bg-muted font-bold rounded-2xl hover:opacity-80 transition-opacity active:scale-95">
                        {cancelLabel}
                    </button>
                    {submitLabel && (
                        <button type="submit" className={`flex-1 py-4 text-white font-bold rounded-2xl hover:opacity-90 transition-opacity active:scale-95 ${danger ? "bg-destructive" : "bg-primary"}`}>
                            {submitLabel}
                        </button>
                    )}
                </div>
            </form>
        </Dialog>
    );
}

// Konfirmasi hapus/arsipkan sesuai hasil accountRemoval / categoryRemoval
export function RemovalDialog({ removal, label, name, onDelete, onArchive, onClose }: {
    removal: Removal;
    label: string; // "akun" / "kategori"
    name: string;
    onDelete: () => void;
    onArchive: () => void;
    onClose: () => void;
}) {
    if (removal.kind === "blocked") {
        return (
            <SubForm title={`${label[0].toUpperCase()}${label.slice(1)} belum bisa dihapus`} onSubmit={onClose} onClose={onClose} submitLabel={null} cancelLabel="Mengerti">
                <p className="text-sm text-muted-foreground">{removal.reason}</p>
            </SubForm>
        );
    }
    if (removal.kind === "delete") {
        return (
            <SubForm title={`Hapus ${label}?`} onSubmit={onDelete} onClose={onClose} submitLabel="Hapus" danger>
                <p className="text-sm text-muted-foreground">{`"${name}" belum pernah dipakai, jadi bisa langsung dihapus.`}</p>
            </SubForm>
        );
    }
    return (
        <SubForm title={`Arsipkan ${label}?`} onSubmit={onArchive} onClose={onClose} submitLabel="Arsipkan">
            <p className="text-sm text-muted-foreground">
                {`"${name}" sudah dipakai, jadi tidak dihapus supaya riwayatnya tetap utuh. ${label[0].toUpperCase()}${label.slice(1)} yang diarsipkan tidak muncul lagi di pilihan saat mencatat, dan bisa diaktifkan lagi kapan saja.`}
            </p>
        </SubForm>
    );
}

export function IconPicker({ icons, value, onChange }: { icons: readonly IconDefinition[]; value: string; onChange: (iconName: string) => void }) {
    const labelId = useId();
    return (
        <div className="flex flex-col gap-1.5">
            <p id={labelId} className={fieldLabelClass}>Ikon</p>
            <div className="grid grid-cols-6 gap-1.5" role="group" aria-labelledby={labelId}>
                {icons.map((def) => (
                    <button
                        key={def.iconName}
                        type="button"
                        onClick={() => onChange(def.iconName)}
                        aria-label={`Pakai ikon ${def.iconName}`}
                        aria-pressed={value === def.iconName}
                        className={`aspect-square rounded-xl flex items-center justify-center transition-colors ${value === def.iconName ? "bg-primary text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}
                    >
                        <FontAwesomeIcon icon={def} />
                    </button>
                ))}
            </div>
        </div>
    );
}

// Input nama dengan ikon yang sedang dipilih di depannya
export function NameField({ icon, value, onChange, placeholder }: { icon: IconDefinition; value: string; onChange: (value: string) => void; placeholder: string }) {
    const id = useId();
    return (
        <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className={fieldLabelClass}>Nama</label>
            <div className="flex items-center gap-3 bg-muted rounded-2xl pl-4 focus-within:ring-2 ring-primary transition-all">
                <FontAwesomeIcon icon={icon} className="text-primary shrink-0" />
                <input id={id} type="text" maxLength={50} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className="w-full bg-transparent border-none py-4 pr-4 font-bold outline-none" />
            </div>
        </div>
    );
}

// Pilihan bersegmen (jenis akun, jenis kategori)
export function Segmented<T extends string>({ label, options, value, onChange }: {
    label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void;
}) {
    return (
        <div className="flex p-1 bg-muted rounded-2xl" role="group" aria-label={label}>
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    aria-pressed={value === o.value}
                    onClick={() => onChange(o.value)}
                    className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${value === o.value ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"}`}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

// Satu baris di daftar: ikon, isi, lalu tombol-tombol aksi
export function ItemRow({ icon, muted = false, children, actions }: { icon: IconDefinition; muted?: boolean; children: ReactNode; actions: ReactNode }) {
    return (
        <div className="flex items-center gap-3 p-2">
            <span className={`w-9 h-9 rounded-xl bg-background flex items-center justify-center shrink-0 ${muted ? "text-muted-foreground" : "text-primary"}`}>
                <FontAwesomeIcon icon={icon} />
            </span>
            <div className="flex-1 min-w-0">{children}</div>
            {actions}
        </div>
    );
}

export function RowAction({ icon, label, onClick, tone = "primary" }: { icon: IconDefinition; label: string; onClick: () => void; tone?: "primary" | "destructive" }) {
    const hover = tone === "destructive" ? "hover:bg-destructive/10 hover:text-destructive" : "hover:bg-primary/10 hover:text-primary";
    return (
        <button type="button" onClick={onClick} aria-label={label} title={label} className={`w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground transition-colors shrink-0 ${hover}`}>
            <FontAwesomeIcon icon={icon} className="text-xs" />
        </button>
    );
}

// Bagian "Diarsipkan (n)" yang bisa dibuka-tutup di bawah daftar
export function ArchivedSection({ count, children }: { count: number; children: ReactNode }) {
    if (count === 0) return null;
    return (
        <details className="group">
            <summary className="cursor-pointer text-xs font-bold text-muted-foreground uppercase tracking-widest px-1 py-2 list-none flex items-center gap-1">
                <span className="transition-transform group-open:rotate-90">›</span> Diarsipkan ({count})
            </summary>
            <div className="bg-muted/50 rounded-2xl p-1 flex flex-col mt-2">{children}</div>
        </details>
    );
}
