// Decrypts data/trip.enc.json (written by tools/build.py) with the family password.
// AES-256-GCM, key = PBKDF2-SHA256(password, salt). The derived key (not the password)
// can be remembered on the device so family members only type it once.

const KEY_SLOT = "wt.key.v1";

const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));

export async function loadEnvelope() {
  const res = await fetch("data/trip.enc.json", { cache: "no-cache" });
  if (!res.ok) throw new Error(`Couldn’t load the trip (HTTP ${res.status}).`);
  return res.json();
}

export function cryptoAvailable() {
  return !!(window.crypto && window.crypto.subtle);
}

export async function deriveKey(env, password) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: env.kdf.hash || "SHA-256", salt: fromB64(env.kdf.salt), iterations: env.kdf.iterations },
    base,
    { name: "AES-GCM", length: 256 },
    true,
    ["decrypt"],
  );
}

export async function decrypt(env, key) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(env.cipher.iv) }, key, fromB64(env.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function rememberKey(env, key, persist) {
  const raw = await crypto.subtle.exportKey("raw", key);
  const value = JSON.stringify({ salt: env.kdf.salt, k: toB64(raw) });
  try {
    (persist ? localStorage : sessionStorage).setItem(KEY_SLOT, value);
    if (persist) sessionStorage.removeItem(KEY_SLOT);
  } catch { /* storage blocked: they'll just type it again next time */ }
}

export async function recalledKey(env) {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY_SLOT) || sessionStorage.getItem(KEY_SLOT) || "null");
  } catch { saved = null; }
  if (!saved || saved.salt !== env.kdf.salt) return null;
  try {
    return await crypto.subtle.importKey("raw", fromB64(saved.k), "AES-GCM", false, ["decrypt"]);
  } catch {
    return null;
  }
}

export function forgetKey() {
  try { localStorage.removeItem(KEY_SLOT); } catch { /* ignore */ }
  try { sessionStorage.removeItem(KEY_SLOT); } catch { /* ignore */ }
}
