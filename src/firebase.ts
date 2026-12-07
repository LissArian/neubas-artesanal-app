import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import firebaseConfig from "../firebase-applet-config.json";

export const DEFAULT_ADMIN_EMAIL = "alissaarian@gmail.com";

// Firebase is used strictly for Google Sign-In authentication.
// All store products, settings, customer profiles, orders, photos & 4K videos live in Neon Postgres.
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function checkIsFirebaseAdmin(user: User | null): boolean {
  if (!user || !user.emailVerified) return false;
  return user.email?.toLowerCase() === DEFAULT_ADMIN_EMAIL.toLowerCase();
}
