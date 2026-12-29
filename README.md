# Linn-Mar Magnify

> A Single Platform for All the Courses

Magnify is a web application for browsing and planning courses from the Linn-Mar High School Program of Studies. It was the winner of the 2023 US Congressional App Challenge in Iowa's 2nd District.

## Features

- **Course Catalog**: Instant fuzzy search, department/program tag filtering, course ID sorting, deep-linkable `#COURSEID` URLs, and bundled course previews.
- **4-Year Planner**: Drag-and-drop schedule builder supporting `Early`, `Flex AM`, `B1–B4` (`P1–P8`), and `Flex PM` across `Q1–Q4` (`S1` and `S2`), `.xlsx` export with merged cells and department colors, `.ics` calendar export with real bell times and days off, Image / Print / PDF export, and Firebase account sync.
- **Embedded PDF Viewer**: View the board-approved Program of Studies PDF directly inside the app.
- **Catalog Studio (`Manage`)**: Admin workspace for AI-assisted PDF catalog imports with diff review, individual course editing, department tag management, backup snapshots, and email-based admin access.

## Local Development

```bash
npm install
npm start
```

Copy `.env.example` to `.env.local` and set `REACT_APP_RECAPTCHA_ENTERPRISE_SITE_KEY` if testing Firebase App Check locally. For administrative and Firebase setup details, see [HANDOFF.md](./HANDOFF.md).

## Feature Flags & Privacy (FERPA)

Feature flags live in [`src/config/features.ts`](./src/config/features.ts):

- `ENABLE_PLAN_SYNC` (`false` by default): Disables cloud syncing of 4-year plans to Firebase Realtime Database (`plans/$uid`) so no student plan data is stored in the cloud. Plans remain local in `localStorage`.
  - To re-enable student plan sync, set `ENABLE_PLAN_SYNC = true` in a reviewed PR **and** re-enable non-admin user sign-in / account creation in the Firebase Console (`Authentication` -> `Settings` / `User actions` -> `Enable create (sign-up)`) and verify `plans/$uid` rules in [`database.rules.json`](./database.rules.json) are set to:
    ```json
    ".read": "auth != null && auth.uid === $uid",
    ".write": "auth != null && auth.uid === $uid"
    ```
- `ENABLE_PWA_INSTALL` (`true` by default): Controls visibility of the **Install** PWA button in the navigation bar.

## Contributing

If you would like to help improve this project, please feel free to create a pull request and review our [code of conduct](./CODE_OF_CONDUCT.md) as well as the [contributing](./CONTRIBUTING.md) guidelines.

Developed by [Varun Pradeep](https://github.com/Ascent817) (Linn-Mar Class of 2025) and [Erich Nguyen](https://github.com/GoogolGenius) (Linn-Mar Class of 2026).
