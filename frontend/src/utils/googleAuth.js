import newRequest from "./newRequest";
import { t } from "../i18n";

/** Google sign-in through Firebase; the API verifies the Firebase ID token. */
export async function signInWithGoogle() {
  const { app, firebaseEnabled } = await import("../firebase.js");
  if (!firebaseEnabled) throw new Error(t("Google sign-in is not configured on this server."));
  const { GoogleAuthProvider, signInWithPopup, getAuth } = await import("firebase/auth");
  const auth = getAuth(app);
  const res = await signInWithPopup(auth, new GoogleAuthProvider());
  const idToken = await res.user.getIdToken();
  const { data } = await newRequest.post("/auth/google", { idToken });
  return data;
}
