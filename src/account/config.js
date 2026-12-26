// The Firebase project that keeps the accounts. The values only name it and every visitor can
// read them; firestore.rules protects the data. They come from .env.local on a computer and from
// the environment variables of the site at Netlify (see .env.example).
export const CONFIG = {
  apiKey: import.meta.env?.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env?.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env?.VITE_FIREBASE_APP_ID,
}

/** Without these values the site shows no sign-in, and everything else works as always. */
export const HAS_ACCOUNTS = Object.values(CONFIG).every(Boolean)
