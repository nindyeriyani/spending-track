import {
    faBolt, faBox, faBriefcase, faCartShopping, faFilm, faGift, faGraduationCap, faHandHoldingHeart, faHeartPulse,
    faMoneyBillWave, faMotorcycle, faPiggyBank, faSackDollar, faUtensils, faWallet, faWifi,
} from "@fortawesome/free-solid-svg-icons";
import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import type { AccountInput, CategoryInput } from "./model";

// Isi awal untuk akun baru, supaya bisa langsung mencatat.
// Tabungan tidak lagi berupa kategori, melainkan akun: menabung = transfer dari "Tunai" ke "Tabungan".

type Seed<T> = readonly (readonly [id: string, data: Omit<T, "createdAt">])[];

const DEFAULT_ACCOUNTS: Seed<AccountInput> = [
    ["default-cash", { name: "Tunai", type: "cash", icon: faWallet.iconName, openingBalance: 0, archived: false }],
    ["default-savings", { name: "Tabungan", type: "savings", icon: faPiggyBank.iconName, openingBalance: 0, archived: false }],
];

const expense = (name: string, icon: string): Omit<CategoryInput, "createdAt"> => ({ name, icon, type: "expense", archived: false });
const income = (name: string, icon: string): Omit<CategoryInput, "createdAt"> => ({ name, icon, type: "income", archived: false });

// Nama harus unik lintas jenis
const DEFAULT_CATEGORIES: Seed<CategoryInput> = [
    expense("Makan & Minum", faUtensils.iconName),
    expense("Transportasi", faMotorcycle.iconName),
    expense("Belanja", faCartShopping.iconName),
    expense("Tagihan & Listrik", faBolt.iconName),
    expense("Pulsa & Internet", faWifi.iconName),
    expense("Kesehatan", faHeartPulse.iconName),
    expense("Hiburan", faFilm.iconName),
    expense("Pendidikan", faGraduationCap.iconName),
    expense("Sedekah & Donasi", faHandHoldingHeart.iconName),
    expense("Lainnya", faBox.iconName),
    income("Gaji", faBriefcase.iconName),
    income("Bonus", faGift.iconName),
    income("Usaha", faSackDollar.iconName),
    income("Pemasukan Lain", faMoneyBillWave.iconName),
].map((data, i) => [`default-${String(i + 1).padStart(2, "0")}`, data] as const);

// ID dokumen tetap, jadi kalau terpanggil dua kali (mis. dua tab terbuka) isinya tidak dobel.
// Hanya dipanggil untuk akun yang belum punya kategori maupun akun, sehingga tidak menimpa buatan user.
export function seedNewUser(uid: string): Promise<void> {
    const batch = writeBatch(db);
    for (const [id, data] of DEFAULT_ACCOUNTS) {
        batch.set(doc(db, "users", uid, "accounts", id), { ...data, createdAt: serverTimestamp() });
    }
    for (const [id, data] of DEFAULT_CATEGORIES) {
        batch.set(doc(db, "users", uid, "categories", id), { ...data, createdAt: serverTimestamp() });
    }
    return batch.commit();
}
