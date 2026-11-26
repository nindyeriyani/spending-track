import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight, faPlus, faRightLeft, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { parseLocalDate } from "@/lib/date";
import { describeTransaction, type Tone } from "@/lib/display";
import { formatNumber, formatRupiah } from "@/lib/format";
import type { monthTotals } from "@/lib/ledger";
import { accountIcon } from "@/lib/manage";
import type { Account, Category, Transaction } from "@/lib/model";
import { LoadingOverlay } from "./ui";

// Jumlah transaksi yang tampil sebelum tombol "Lihat semua"
const ACTIVITY_PREVIEW_COUNT = 10;

const TONE_ICON: Record<Tone, string> = {
    income: "bg-success/10 text-success-strong",
    expense: "bg-primary/5 text-primary",
    neutral: "bg-muted text-muted-foreground",
};
const TONE_AMOUNT: Record<Tone, string> = {
    income: "text-success-strong",
    expense: "text-destructive",
    neutral: "text-foreground",
};

export default function OverviewTab({
    balanceLabel, netWorth, accounts, balances, onManageAccounts,
    monthLabel, totals, budgetAlertCount, onShowBudget, onAddTransaction, onAddTransfer,
    transactions, loading, accountById, categoryById, expandedId, onExpandedChange, showAll, onShowAllChange, onEdit, onDelete,
    exporting, onExport,
}: {
    balanceLabel: string; // "Total Saldo" atau "Saldo Akhir <bulan>" untuk bulan yang sudah lewat
    netWorth: number;
    accounts: readonly Account[]; // akun aktif
    balances: ReadonlyMap<string, number>;
    onManageAccounts: () => void;
    monthLabel: string;
    totals: ReturnType<typeof monthTotals>;
    budgetAlertCount: number;
    onShowBudget: () => void;
    onAddTransaction: () => void;
    onAddTransfer: () => void;
    transactions: readonly Transaction[]; // transaksi bulan yang dilihat
    loading: boolean;
    accountById: ReadonlyMap<string, Account>;
    categoryById: ReadonlyMap<string, Category>;
    expandedId: string | null;
    onExpandedChange: (id: string | null) => void;
    showAll: boolean;
    onShowAllChange: (showAll: boolean) => void;
    onEdit: (tx: Transaction) => void;
    onDelete: (tx: Transaction) => void;
    exporting: boolean;
    onExport: () => void;
}) {
    return (
        <div className="flex flex-col gap-8 animate-slide-up">
            {/* Saldo semua akun */}
            <div className="gradient-card p-8 flex flex-col gap-6 relative overflow-hidden">
                <div className="absolute top-[-20%] right-[-10%] w-40 h-40 bg-white/10 rounded-full blur-3xl" />
                <div className="flex flex-col gap-1 relative">
                    <p className="text-white text-sm font-medium uppercase tracking-wider">{balanceLabel}</p>
                    <h2 className="text-4xl font-bold tracking-tight">{formatRupiah(netWorth)}</h2>
                </div>

                <div className="flex gap-2 overflow-x-auto -mx-2 px-2 pb-1 relative">
                    {accounts.map((a) => (
                        <button
                            key={a.id}
                            type="button"
                            onClick={onManageAccounts}
                            aria-label={`${a.name}: ${formatRupiah(balances.get(a.id) ?? a.openingBalance)}. Kelola akun`}
                            className="shrink-0 bg-white/10 hover:bg-white/20 transition-colors rounded-2xl px-3 py-2 flex items-center gap-2 text-left"
                        >
                            <FontAwesomeIcon icon={accountIcon(a.icon)} className="text-white/80" />
                            <span className="flex flex-col">
                                <span className="text-[10px] font-bold uppercase text-white/80 max-w-28 truncate">{a.name}</span>
                                <span className="text-sm font-bold">{formatNumber(balances.get(a.id) ?? a.openingBalance)}</span>
                            </span>
                        </button>
                    ))}
                    <button type="button" onClick={onManageAccounts} className="shrink-0 bg-white/10 hover:bg-white/20 transition-colors rounded-2xl px-3 py-2 text-xs font-bold flex items-center gap-1.5">
                        <FontAwesomeIcon icon={faPlus} /> Akun
                    </button>
                </div>

                <div className="border-t border-white/10 pt-5 flex flex-col gap-3 relative">
                    <p className="text-white text-[10px] font-bold uppercase tracking-wider">{monthLabel}</p>
                    <div className="grid grid-cols-3 gap-4">
                        {([["Pemasukan", totals.income], ["Pengeluaran", totals.expense], ["Selisih", totals.net]] as const).map(([label, value]) => (
                            <div key={label} className="flex flex-col gap-1 min-w-0">
                                <p className="text-white text-[10px] font-bold uppercase">{label}</p>
                                <p className="text-sm font-bold truncate">{label === "Selisih" && value > 0 ? "+" : ""}{formatNumber(value)}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {budgetAlertCount > 0 && (
                <button
                    onClick={onShowBudget}
                    className="premium-card p-4 flex items-center gap-3 text-left border-warning/40 hover:border-warning transition-colors"
                >
                    <FontAwesomeIcon icon={faTriangleExclamation} className="text-xl text-warning-strong" />
                    <span className="flex-1 text-sm font-bold">
                        {budgetAlertCount} kategori hampir habis atau melewati budget
                    </span>
                    <span className="text-xs font-bold text-primary flex items-center gap-1">Lihat <FontAwesomeIcon icon={faArrowRight} /></span>
                </button>
            )}

            <div className="grid grid-cols-2 gap-4">
                {([["Tambah Transaksi", faPlus, onAddTransaction], ["Transfer / Nabung", faRightLeft, onAddTransfer]] as const).map(([label, icon, onClick]) => (
                    <button key={label} type="button" onClick={onClick} className="action-tile w-full p-6 flex flex-col items-center justify-center gap-3 cursor-pointer group">
                        <div className="w-12 h-12 rounded-full bg-primary/5 flex items-center justify-center text-primary text-xl group-hover:bg-primary group-hover:text-white transition-colors">
                            <FontAwesomeIcon icon={icon} />
                        </div>
                        <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider text-center">{label}</span>
                    </button>
                ))}
            </div>

            <div className="flex flex-col gap-4">
                <div className="flex justify-between items-center px-1">
                    <h2 className="text-sm font-bold text-muted-foreground uppercase tracking-widest">
                        Aktivitas <span className="font-medium">({transactions.length})</span>
                    </h2>
                    <button onClick={onExport} disabled={exporting} className="text-xs font-bold text-primary hover:underline italic flex items-center gap-1.5 px-3 py-1 bg-primary/5 rounded-lg border border-primary/10 transition-colors">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                        {exporting ? "Mengunduh..." : "Unduh Excel"}
                    </button>
                </div>

                <div className="flex flex-col gap-4 relative min-h-25">
                    {loading && <LoadingOverlay size="large" />}
                    {transactions.length === 0 ? (
                        <div className="text-center py-12 text-muted-foreground font-medium italic premium-card">Belum ada transaksi di bulan ini</div>
                    ) : (
                        (showAll ? transactions : transactions.slice(0, ACTIVITY_PREVIEW_COUNT)).map((tx) => {
                            const isExpanded = expandedId === tx.id;
                            const view = describeTransaction(tx, accountById, categoryById);
                            return (
                                <div
                                    key={tx.id}
                                    className={`premium-card p-5 flex flex-col gap-4 hover:border-primary/20 transition-all relative group ${isExpanded ? "border-primary/30 ring-2 ring-primary/5" : ""}`}
                                >
                                    <button
                                        type="button"
                                        aria-expanded={isExpanded}
                                        onClick={() => onExpandedChange(isExpanded ? null : tx.id)}
                                        className="flex items-center gap-4 w-full text-left cursor-pointer rounded-2xl"
                                    >
                                        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl shrink-0 ${TONE_ICON[view.tone]}`}>
                                            <FontAwesomeIcon icon={view.icon} />
                                        </div>
                                        <div className="flex-1 flex flex-col min-w-0">
                                            <span className="font-bold text-sm tracking-tight truncate">{view.title}</span>
                                            <span className="text-[10px] font-bold text-muted-foreground uppercase truncate">{view.subtitle}</span>
                                        </div>
                                        <div className="flex flex-col items-end shrink-0">
                                            <span className={`font-black text-sm tracking-tighter ${TONE_AMOUNT[view.tone]}`}>{view.amount}</span>
                                            <span className="text-[10px] font-bold text-muted-foreground">{parseLocalDate(tx.date).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}</span>
                                        </div>
                                    </button>

                                    {isExpanded && (
                                        <div className="flex gap-2 pt-2 border-t border-muted border-dashed animate-[fade-in_0.2s_ease-out]">
                                            {/* Koreksi saldo tidak diedit; kalau salah, hapus lalu sesuaikan saldo lagi */}
                                            {tx.type !== "adjustment" && (
                                                <button
                                                    onClick={() => onEdit(tx)}
                                                    className="flex-1 py-2.5 rounded-xl bg-primary/5 text-primary font-bold text-xs hover:bg-primary/10 transition-colors flex items-center justify-center gap-2"
                                                >
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                                                    Edit
                                                </button>
                                            )}
                                            <button
                                                onClick={() => onDelete(tx)}
                                                className="flex-1 py-2.5 rounded-xl bg-destructive/5 text-destructive font-bold text-xs hover:bg-destructive/10 transition-colors flex items-center justify-center gap-2"
                                            >
                                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                                                Hapus
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
                {transactions.length > ACTIVITY_PREVIEW_COUNT && (
                    <button
                        onClick={() => onShowAllChange(!showAll)}
                        className="self-center text-xs font-bold text-primary bg-primary/5 px-4 py-2 rounded-full border border-primary/10 hover:bg-primary/10 transition-colors"
                    >
                        {showAll ? "Tampilkan lebih sedikit" : `Lihat semua (${transactions.length})`}
                    </button>
                )}
            </div>
        </div>
    );
}
