import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBullseye, faCheck } from "@fortawesome/free-solid-svg-icons";
import { parseLocalDate } from "@/lib/date";
import { formatRupiah } from "@/lib/format";
import type { GoalRow } from "@/lib/ledger";
import { accountIcon } from "@/lib/manage";
import type { Account } from "@/lib/model";
import { CloseIcon, LoadingOverlay } from "./ui";

const formatDeadline = (date: string) => parseLocalDate(date).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

export default function GoalsTab({ goals, loading, accountById, onAdd, onEdit, onDelete }: {
    goals: readonly GoalRow[];
    loading: boolean;
    accountById: ReadonlyMap<string, Account>;
    onAdd: () => void;
    onEdit: (goal: GoalRow) => void;
    onDelete: (goal: GoalRow) => void;
}) {
    return (
        <div className="flex flex-col gap-8 animate-slide-up">
            <div className="flex flex-col gap-4">
                <div className="flex justify-between items-center px-1">
                    <h2 className="text-sm font-bold text-muted-foreground uppercase tracking-widest">Progres Tabungan</h2>
                    <button type="button" onClick={onAdd} className="text-xs font-bold text-primary hover:text-primary/80 transition-colors flex items-center gap-1.5 bg-primary/5 px-3 py-1.5 rounded-full border border-primary/10">
                        <span className="text-sm">+</span> Tambah Target
                    </button>
                </div>

                <div className="flex flex-col gap-4 relative min-h-25">
                    {loading && <LoadingOverlay />}
                    {goals.length === 0 ? (
                        <div className="text-center py-12 px-6 text-muted-foreground font-medium premium-card flex flex-col gap-2">
                            <span className="italic">Belum ada target</span>
                            <span className="text-xs">Buat target, hubungkan ke akun tabungan, lalu isi dengan transfer.</span>
                        </div>
                    ) : (
                        goals.map((goal) => {
                            const account = accountById.get(goal.accountId);
                            return (
                                <div key={goal.id} className="premium-card group relative hover:border-primary/30 transition-all has-[button:active]:scale-[0.98]">
                                    <button
                                        type="button"
                                        onClick={() => onDelete(goal)}
                                        aria-label={`Hapus target ${goal.name}`}
                                        // Di layar sentuh tidak ada hover, jadi tombol selalu terlihat; di desktop muncul saat hover
                                        className="absolute top-4 right-4 w-8 h-8 rounded-full bg-muted/50 flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-all pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 focus-visible:opacity-100 z-10"
                                    >
                                        <CloseIcon size={14} />
                                    </button>
                                    <button type="button" onClick={() => onEdit(goal)} className="w-full p-6 flex flex-col gap-4 text-left cursor-pointer rounded-[2.5rem]">
                                        <div className="flex justify-between items-center w-full gap-3">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="w-10 h-10 rounded-xl bg-primary/5 flex items-center justify-center text-lg shrink-0">
                                                    <FontAwesomeIcon icon={account ? accountIcon(account.icon) : faBullseye} />
                                                </div>
                                                <div className="flex flex-col min-w-0">
                                                    <span className="font-bold truncate">{goal.name}</span>
                                                    <span className="text-[10px] font-bold text-muted-foreground truncate">
                                                        Akun {account?.name ?? "(dihapus)"}{goal.deadline ? ` · sampai ${formatDeadline(goal.deadline)}` : ""}
                                                    </span>
                                                </div>
                                            </div>
                                            {goal.reached ? (
                                                <span className="text-xs font-black text-success-strong bg-success/10 px-2 py-1 rounded-full shrink-0 mr-8 pointer-fine:mr-0 flex items-center gap-1"><FontAwesomeIcon icon={faCheck} /> Tercapai</span>
                                            ) : (
                                                <span className="text-xs font-black text-primary bg-primary/10 px-2 py-1 rounded-full shrink-0 mr-8 pointer-fine:mr-0">{Math.round(goal.progress)}%</span>
                                            )}
                                        </div>
                                        <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden" aria-hidden="true">
                                            <div className={`h-full transition-all duration-700 ${goal.reached ? "bg-success" : "bg-primary"}`} style={{ width: `${goal.progress}%` }} />
                                        </div>
                                        <div className="flex justify-between text-[10px] font-bold text-muted-foreground uppercase w-full">
                                            <span>Terkumpul: {formatRupiah(goal.saved)}</span>
                                            <span>Target: {formatRupiah(goal.targetAmount)}</span>
                                        </div>
                                        {goal.monthlyNeeded !== null && (
                                            <p className="text-xs font-bold text-primary bg-primary/5 rounded-xl px-3 py-2 w-full">
                                                Nabung {formatRupiah(goal.monthlyNeeded)}/bulan supaya tercapai tepat waktu
                                            </p>
                                        )}
                                        {!goal.reached && goal.deadline && goal.monthlyNeeded === null && (
                                            <p className="text-xs font-bold text-destructive bg-destructive/5 rounded-xl px-3 py-2 w-full">Tenggat sudah lewat</p>
                                        )}
                                    </button>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </div>
    );
}
