/**
 * Build-time feature flags
 */

/**
 * Controls cloud sync of student 4-year plans to Firebase Realtime Database (`plans/$uid`).
 *
 * Disabled (`false`) by default for potential privacy compliance. No student course-plan
 * data is stored in the cloud and all plans remain strictly local in the
 * browser's `localStorage`.
 *
 * To re-enable cloud sync later:
 * 1. Set `ENABLE_PLAN_SYNC = true` via a reviewed PR.
 * 2. Re-enable non-admin sign-in / user account creation in the Firebase Console
 *    under Authentication -> Settings / User actions -> Enable create (sign-up)
 *    (and verify `plans/$uid` rules in `database.rules.json`):
 *    ```json
 *    ".read": "auth != null && auth.uid === $uid",
 *    ".write": "auth != null && auth.uid === $uid"
 *    ```
 */
export const ENABLE_PLAN_SYNC = false;

/**
 * Controls visibility of the "Install" PWA prompt button in the navigation bar.
 * Enabled (`true`) by default.
 */
export const ENABLE_PWA_INSTALL = true;
