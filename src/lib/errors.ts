import { FirebaseError } from "firebase/app";

// Bentuk dokumen Firestore ada di ./model.ts. File ini hanya berisi pembantu pesan kesalahan.

export function errorMessage(err: unknown, fallback: string): string {
    return err instanceof Error && err.message ? err.message : fallback;
}

export function errorCode(err: unknown): string | undefined {
    return err instanceof FirebaseError ? err.code : undefined;
}
