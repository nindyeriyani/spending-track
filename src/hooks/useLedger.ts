"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { accountBalances, compareByCreation, compareTransactions, netWorth } from "@/lib/ledger";
import type { Account, Budget, Category, Goal, Transaction } from "@/lib/model";
import { seedNewUser } from "@/lib/seed";

// Sinkronisasi semua data user untuk model berbasis akun (lihat src/lib/model.ts).
//
// Semua transaksi dimuat sekaligus, bukan per bulan, karena saldo akun = saldo awal + SEMUA transaksi.
// Untuk pemakaian pribadi (ratusan sampai beberapa ribu transaksi) ini ringan: setelah pemuatan pertama
// Firestore membaca dari cache perangkat dan hanya mengambil perubahan, dan tetap jalan saat offline.

type OnError = (message: string, type: "error") => void;

type CollectionName = "accounts" | "categories" | "transactions" | "budgets" | "goals";

interface CollectionState<T> {
    items: T[];
    loaded: boolean; // sudah ada isi, walau baru dari cache perangkat
    synced: boolean; // sudah dikonfirmasi server setidaknya sekali
}

const FAIL_MESSAGES: Record<CollectionName, string> = {
    accounts: "Gagal memuat akun.",
    categories: "Gagal memuat kategori.",
    transactions: "Gagal memuat transaksi.",
    budgets: "Gagal memuat budget.",
    goals: "Gagal memuat target.",
};

function useUserCollection<T extends { id: string }>(
    uid: string, name: CollectionName, compare: ((a: T, b: T) => number) | null, onError: OnError,
): CollectionState<T> {
    const [state, setState] = useState<CollectionState<T>>({ items: [], loaded: false, synced: false });
    useEffect(() => {
        // includeMetadataChanges supaya ikut terpanggil saat data dari cache dikonfirmasi server
        return onSnapshot(collection(db, "users", uid, name), { includeMetadataChanges: true }, (snapshot) => {
            // "estimate": tulisan yang belum sampai server memakai perkiraan createdAt, bukan null
            const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }) as T);
            if (compare) items.sort(compare);
            setState((prev) => ({ items, loaded: true, synced: prev.synced || !snapshot.metadata.fromCache }));
        }, (err) => {
            console.error(`Failed to load ${name}:`, err);
            setState((prev) => ({ ...prev, loaded: true }));
            onError(FAIL_MESSAGES[name], "error");
        });
    }, [uid, name, compare, onError]);
    return state;
}

// Akun baru (atau yang datanya sudah dihapus) diberi akun dan kategori bawaan. Hanya kalau server sudah
// mengonfirmasi keduanya kosong, supaya cache perangkat yang belum terisi tidak dikira akun kosong.
// ID dokumen bawaan tetap, jadi kalau dua tab melakukannya bersamaan isinya tidak dobel.
function useSeedNewUser(uid: string, accounts: CollectionState<Account>, categories: CollectionState<Category>) {
    const seeded = useRef(false);
    const isEmpty = accounts.synced && categories.synced && accounts.items.length === 0 && categories.items.length === 0;
    useEffect(() => {
        if (!isEmpty || seeded.current) return;
        seeded.current = true;
        seedNewUser(uid).catch((err) => {
            console.error("Gagal membuat akun dan kategori bawaan:", err);
            seeded.current = false;
        });
    }, [uid, isEmpty]);
}

export function useLedger(uid: string, onError: OnError) {
    const accounts = useUserCollection<Account>(uid, "accounts", compareByCreation, onError);
    const categories = useUserCollection<Category>(uid, "categories", compareByCreation, onError);
    const transactions = useUserCollection<Transaction>(uid, "transactions", compareTransactions, onError);
    const budgets = useUserCollection<Budget>(uid, "budgets", null, onError);
    const goals = useUserCollection<Goal>(uid, "goals", compareByCreation, onError);
    useSeedNewUser(uid, accounts, categories);

    const balances = useMemo(() => accountBalances(accounts.items, transactions.items), [accounts.items, transactions.items]);
    const accountById = useMemo(() => new Map(accounts.items.map((a) => [a.id, a])), [accounts.items]);
    const categoryById = useMemo(() => new Map(categories.items.map((c) => [c.id, c])), [categories.items]);

    return {
        accounts: accounts.items,
        categories: categories.items,
        transactions: transactions.items,
        budgets: budgets.items,
        goals: goals.items,
        balances,
        netWorth: useMemo(() => netWorth(balances), [balances]),
        accountById,
        categoryById,
        // Saldo baru benar setelah akun dan transaksi termuat
        loading: {
            balances: !accounts.loaded || !transactions.loaded,
            budgets: !budgets.loaded,
            goals: !goals.loaded || !accounts.loaded || !transactions.loaded,
        },
    };
}
