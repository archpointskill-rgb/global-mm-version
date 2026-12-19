/**
 * Central switch for Google Sign-In / Sign-Up and live Firebase Firestore sync.
 *
 * Set to `false` while working without authentication (uses local browser storage
 * plus live public Google Sheet sync and all server-side calculation engines).
 * Flip to `true` whenever you are ready to reconnect Google Auth & Firestore.
 */
export const AUTH_ENABLED = false;
