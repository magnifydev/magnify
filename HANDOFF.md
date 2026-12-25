# Linn-Mar Magnify Maintainer Reference

This document describes administrative workflows and Firebase configuration for Linn-Mar Magnify. All catalog, tag, admin, and configuration updates are performed through the web interface.

## Catalog Studio (`Manage`)

Sign in with an authorized Google account (`level: 5` in `/adminEmails`) and select **Manage** in the navigation bar.

### 1. Import PDF

1. Drop or select the board-approved Program of Studies PDF (maximum size: 20 MB).
2. Optionally enter the **School Year** (e.g. `2027-2028`) and **Official PDF URL**.
3. Click **Parse with AI**. The parser extracts selectable text per page via `pdfjs-dist` in the browser and sends department batches to Gemini via Firebase AI Logic. Image-only PDFs fall back to `pdf-lib` visual slicing.
4. Review the **Added**, **Changed**, and **Removed** tabs in the diff view. Uncheck any unwanted changes. All three tabs must be visited before **Publish Changes** is enabled.
5. Click **Publish Changes**. Magnify saves an automatic backup snapshot under `/backups`, writes the updated catalog to `/courses`, and updates `/config` if a school year or PDF URL was provided.

### 2. Manage Courses

- Search by course name or ID, click **Add Course** to create a course, click the edit icon to open the slide-over editor (`Cmd/Ctrl + Enter` saves), or click the delete icon to remove a course.
- Clearing an optional field in the editor removes it from the course object in Firebase.

### 3. Backups

- Up to 10 snapshots are retained automatically under `/backups` before every publish or restore.
- Click **Restore** on any snapshot to revert `/courses` (a backup of the current state is saved first).

### 4. Admins

- Admins are authorized by verified Google email under `/adminEmails/<encodedEmail>` (dots in the email are replaced with commas, e.g. `teacher@linnmar,k12,ia,us`).
- Add an admin by entering their Google email address in **Manage → Admins**. No Firebase Auth UID is required.
- Self-removal is disabled; removing another admin requires confirmation.

### 5. Settings

- **Displayed School Year**: Updates the document title, TopBar year badge, Info page, and PDF viewer header (`/config/schoolYear`).
- **Official Program of Studies PDF URL**: Updates the embedded PDF viewer and Info page links (`/config/programOfStudiesPDF`).
- **Department & Filter Tags**: Stored under `/config/tags`. Supports adding, editing, reordering, removing (with confirmation), undoing unsaved edits, and resetting to bundled defaults. Each tag has:

  - **Course Prefix / Code**: Used during PDF import to auto-tag matching course IDs.
  - **Filter Bar Label**: Displayed in the top filter bar and Planner department dropdown.
  - **Course Card Tag Name**: Canonical value stored in each course's `tags` array.

- **Planner calendar export**: Import the district's school calendar PDF each year and the high school's daily class schedule PDF when bell times change.
  1. Click **Import PDF**. Gemini reads the file through Firebase AI Logic.
  2. Compare the dates or times with the PDF and fix any mistakes. For calendars, Magnify counts the student days and warns you if the count differs from the total printed on the PDF.
  3. Click **Save**. Calendars are stored under `/config/schoolCalendars/<schoolYear>` and bell times under `/config/bellSchedule`. Importing the same school year again replaces it.

## 4-Year Planner (`Planner`)

- Signed-out users save plans in `localStorage`.
- Signed-in users sync plans to `/plans/$uid` in Firebase Realtime Database using a single `get()` on sign-in and a debounced `set()` (`1.2s`) after edits.
- Supports `Early`, `Flex AM`, `B1–B4` (`P1–P8`), and `Flex PM` rows across `Q1–Q4` (`S1` and `S2`), `.xlsx` export with merged cells and department fills, `.ics` calendar export, and Print / PDF export.
- The `.ics` export needs a school calendar and a bell schedule. Import them in **Manage → Settings** (see above). Until both are saved, students see a message that the export is not ready.
- Graduation requirements are in `src/data/gradRequirements.ts`, with links to the Program of Studies and board policy. Check them against each new Program of Studies. They use course IDs, so update them when an ID changes.

## Firebase Console Setup

1. **Firebase AI Logic**

   ```bash
   npx -y firebase-tools@latest init ailogic
   ```

   Select the **Gemini Developer API** backend.

2. **Firebase App Check**

   - In **Firebase Console → App Check**, register the web app with **reCAPTCHA Enterprise**.
   - Set `REACT_APP_RECAPTCHA_ENTERPRISE_SITE_KEY` in `.env.local` and deployment secrets (see `.env.example`).
   - For local development, copy the App Check debug token from the browser console and register it under **App Check → Apps → Manage debug tokens**.

3. **Firebase Remote Config**

   - Create parameter `gemini_model_name` with default value `gemini-3.5-flash-lite`.
   - Changing this value in Firebase Console switches the active Gemini model without redeploying the app.

4. **Realtime Database Security Rules**

   - Paste `database.rules.json` into **Firebase Console → Realtime Database → Rules** and click **Publish** (or run `firebase deploy --only database`).
   - `/courses` and `/config` are publicly readable.
   - `/backups` and `/adminEmails` are restricted to verified admins (`auth.token.email_verified == true` and `/adminEmails/<encodedEmail>/level === 5`).
   - Non-admin users can read only their own `/adminEmails/<encodedEmail>` entry and read/write only their own `/plans/$uid` node.
   - Ensure the initial admin email exists under `/adminEmails` before publishing the rules.

5. **Billing and Quota Alerts** (optional)
   - Configure a monthly budget alert in Google Cloud / Firebase Console to monitor API usage.
