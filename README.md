# Leave & Attendance Management System

An Arabic-first (RTL) web application for tracking daily leave, permits, and operations staff. It is designed mobile-first and produces A4 print/PDF output. Initial data was imported from `نظام متابعة الإجازات.xlsx`; daily work continues in the app with backups and exports.

> The application UI is Arabic and RTL by design. This README is in English; the Arabic version is available at [README.ar.md](README.ar.md).

- **Firebase project:** `sh2on-66204`
- **Live app:** `https://sh2on-66204.web.app`
- **Repository:** `https://github.com/AqramJR/sh2on-app` (**private**)
- **Cloud database:** a single Firestore document at `apps/leave-system/state/main`
- **Access:** only accounts listed in the Firestore `admins` collection can read or write data.

## Tech stack

- React 19 + TypeScript
- Vite 8 + `vite-plugin-pwa`
- Firebase Authentication and Cloud Firestore
- `oxlint` for linting
- Node.js 22.12 or newer

## Features

- **Dashboard:** total staff, present, on leave, out today, returning today, and service distribution.
- **Daily attendance:** browse by date, with 3 A4 batch pages plus support-service pages (5 pages currently).
- **Daily snapshot:** approve and archive a fixed picture of attendance, leave, coverage, and exceptions, with a warning when data changes after approval.
- **Quick daily exception:** mark one person as present or on leave for one date without changing the work/leave cycle or permits. The exception appears on the dashboard, daily sheet, calendar, CSV, and printouts.
- **Service coverage alerts:** configurable minimum present count per service, shown on the dashboard, daily sheet, calendar, and WhatsApp summary.
- **WhatsApp summary:** share a selected day through the system share sheet, with automatic text copy as a fallback.
- **Monthly calendar:** attendance, leave, alerts, and approved snapshots, with a day-details panel and snapshot archive.
- **Audit log with undo:** track additions, edits, approvals, and exceptions; undo actions that are reversible.
- **Employee management:** add, edit, delete, reorder, set a manual permit, and manage each person's work/leave cycle.
- **Permit log:** permit status is calculated automatically from the return date, with manual cancellation when needed.
- **Permit types:** editable default duration per type (0–120 days). New permits inherit the selected type's default; existing permits keep the duration recorded when they were created. `0` means the duration is entered manually.
- **Display options:** optional Arabic-Indic numerals, and light/dark/system theme. The mobile bottom navigation follows the selected theme.
- **Print/PDF:** dashboard, daily attendance, employee list, and permit log.
- **Read sync from Google Sheets:** read the **`الأفراد`** tab directly into the app.
- **Optional writeback to Google Sheets:** write to two new tabs through an Apps Script Web App, with a connection test and automatic or manual sending after approval.
- **Backups:** JSON backup, plus CSV export for employees and permits.
- **PWA:** installable app that keeps a local copy when the network is unavailable.
- **Full local mode:** works without Firebase, and can be connected to Firebase later.

## Local development

```bash
cd leave-app
npm install
npm run dev
```

Vite normally opens the app at `http://127.0.0.1:5173`.

Helper commands:

```bash
npm run build     # Type-check with TypeScript, then build production assets in dist
npm run preview   # Preview the production build
npm run lint      # Lint the code
```

Important print routes (hash-based SPA routing):

```text
#/print/documents?template=permits&date=2026-10-29
#/print/documents?template=ops&date=2026-10-29
#/print/documents?template=recruits&date=2026-10-29
#/print/dashboard?date=2026-10-25
#/print/employees?date=2026-10-25
#/print/permits
```

`#/print/daily?date=...` remains as an alias for the operations sheet.
```

Additional operational routes:

```text
#/calendar          Monthly calendar and snapshot archive
#/audit             Audit log and undo
#/daily?date=...    Daily sheet for a specific date, including exceptions
```

## GitHub

> **This public repository contains no personal data.** `src/data/seed.json` is
> empty, and the Google Sheets id is supplied through environment variables
> instead of being stored in the repository. Do not add names, staff data, or
> real exports to the repository or to the bundled Excel file.

**Requirements:** Git and Node.js 22.12 or newer.

This repository is already initialized. Clone it with SSH (the current remote) or
HTTPS:

```bash
git clone git@github.com:AqramJR/sh2on-app.git
# or: git clone https://github.com/AqramJR/sh2on-app.git
cd sh2on-app
npm ci
npm run dev
```

To recreate the repository from scratch:

```bash
git init
git add .
git commit -m "Initial commit: leave and attendance management app"
git branch -M main
git remote add origin git@github.com:AqramJR/sh2on-app.git
git push -u origin main
```

Before the first commit, check what will be tracked:

```bash
git status --short
```

None of the following should appear: `.env.local`, `artifacts/`, `dist/`,
`node_modules/`, `install-*.png`, `*.xlsx`, `*.xls`, `*.csv`, `*.pdf`,
`backups/`, or `.clasp.json`. They are all excluded by `.gitignore`;
`artifacts/` and spreadsheet/PDF exports may contain real staff data.

### Continuous integration

`.github/workflows/ci.yml` runs `npm ci`, `npm run lint`, and `npm run build`
on every push or pull request to `main`, and needs no secrets.

Automatic Firebase deployment is optional and requires a `FIREBASE_TOKEN`
(or a service account) in **Settings → Secrets and variables → Actions**.
Never commit Firebase keys or the Apps Script token to the repository.

Before deleting or moving the project to another machine, follow the checklist
in [`docs/BACKUP_AND_HANDOFF.md`](docs/BACKUP_AND_HANDOFF.md) (Arabic).

## PWA installation

The app is built as a **PWA** and works as a full app after installation:
home-screen icon, full-screen display without the browser bar, and automatic
updates.

- **Android (Chrome):** open `https://sh2on-66204.web.app`, then **⋮ → Install app**.
  An in-app install button also appears on the dashboard and in Settings when
  the browser supports it.
- **iPhone (Safari only):** **Share → Add to Home Screen**. iOS does not allow
  opening an install prompt from inside the page.
- **Desktop (Chrome/Edge):** use the install icon ⊕ in the address bar.

The app opens from cache when the network is down and syncs through Firebase
when the connection returns.

### Store publishing

- **Google Play:** package the same PWA as an `AAB` with
  [PWABuilder](https://www.pwabuilder.com) or Bubblewrap, then upload it with a
  Play Console account. You also need to host
  `/.well-known/assetlinks.json` with the SHA-256 fingerprint of the signing key.
- **App Store:** requires a **Capacitor** project with native features
  (notifications, camera, etc.) and a paid Apple account; Apple rejects empty
  web wrappers. In practice, iPhone users can use **Add to Home Screen**.

## Local mode

When Firebase settings are not available, the app runs locally on the device:

- Data is stored in `localStorage` under the key `sh2on.leave.state.v1`.
- **Settings** lets you import a JSON backup, export data, or restore the
  default (empty) seed data.
- The **Continue locally** button on the sign-in screen enables local mode even
  when Firebase settings exist.
- Local mode is suitable for a single device, but it does not sync between
  devices.

## Firebase setup

### 1. Create a web app

In the Firebase Console, open the `sh2on-66204` project, then:

1. **Project settings** → **Your apps** → the web icon `</>`.
2. Register an app with a clear name such as `leave-app`.
3. Copy the displayed `firebaseConfig` object.

### 2. Provide the configuration to the app

Choose one of the two options.

**Recommended: environment variables**

Copy `.env.example` to `.env.local` and fill in the values:

```bash
cp .env.example .env.local
# Windows PowerShell: Copy-Item .env.example .env.local
```

```dotenv
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=sh2on-66204.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=sh2on-66204
VITE_FIREBASE_STORAGE_BUCKET=sh2on-66204.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

Then rebuild:

```bash
npm run build
```

These keys are public by design and are not secrets; the real protection comes
from Firebase Authentication and Firestore rules.

**Alternative: from inside the app**

1. Open the app and choose **Continue locally**.
2. Go to **Settings** → **Connect Firebase**.
3. Paste the `firebaseConfig` object as-is and save.
4. The app reloads the page and opens the sign-in screen.

Settings saved this way apply only to the current browser. For multiple
devices, use environment variables.

> If a web app is registered and Hosting is deployed, the app may pick up the
> configuration automatically from `/__/firebase/init.json`. A 404 means the
> web app is not registered yet; use environment variables or manual settings.

### 3. Enable sign-in

In the Firebase Console:

1. **Authentication** → **Get started**.
2. **Sign-in method** → **Email/Password** → **Enable** → **Save**.
3. **Users** → **Add user** to create the owner account, then the second user.
4. Copy the **UID** of each account from the user list.

The app does not need public sign-up. An account without a document in
`admins` can technically sign in, but it cannot read or write any data.

### 4. Create Firestore and deploy the rules

1. **Firestore Database** → **Create database**.
2. Choose **Production mode** and the nearest region.
3. From the project folder, run:

```bash
npm install -g firebase-tools
firebase login
firebase use sh2on-66204
firebase deploy --only firestore:rules
```

Alternatively, paste the contents of `firestore.rules` into the **Rules** tab
in Firestore and click **Publish**.

The rules deny all access except to accounts in the `admins` collection, and
the app itself cannot write to `admins`.

### 5. Add the owner and second user to `admins`

In the Firestore Console:

1. **Start collection** named `admins`.
2. **Document ID** = the owner's UID.
3. Add an optional `email` field of type `string` with the owner's email, then save.
4. Repeat for the second user.

The required document shape:

```text
admins/{UID}
  email: "owner@example.com"   (optional)
```

Without these documents, syncing shows `Missing or insufficient permissions`.

### 6. Deploy the site

```bash
npm run deploy
```

Or manually:

```bash
npm run build
firebase deploy --only hosting,firestore:rules
```

After deployment, open:

```text
https://sh2on-66204.web.app
```

### 7. First sign-in

Before the first cloud sign-in, make sure the local data is the correct copy:

- The public build starts with an empty data set; add employees in the app or
  import an Excel file.
- **Settings** lets you **Restore default data** or import a JSON backup.

On the owner's first sign-in:

1. The app reads the cloud state document.
2. If it is empty, the app uploads the local data to it.
3. Wait for **Saved to cloud** at the top of the screen.
4. After that, the second user can sign in and receive the same data.

> Sync uses the latest `updatedAt` (last write wins). Do not edit from two
> devices at the same moment; wait for the save to finish before opening
> another device.

## Approvals, exceptions, and audit

### Daily snapshot approval

- From the **Dashboard** or **Daily attendance**, click **Approve** in the daily
  status bar.
- The app stores a compact snapshot containing attendance and leave totals,
  coverage distribution, leave names, service distribution, coverage alerts,
  and the exception count — not a full copy of every person.
- After approval, the date shows a ✓ in the calendar, and the snapshot is added
  to the **Snapshot archive**.
- If data changes later (an employee, an exception, or settings), a
  **"Data changed after approval"** warning appears with a button to refresh
  the approval.
- A snapshot can be deleted from the archive; the deletion can be undone from
  the audit log.
- Only the latest **90** snapshots are kept; older ones are dropped
  automatically to keep the Firestore document below 1 MB.

### Quick daily exception

- Use **Quick exception** on the dashboard or daily attendance, or the ⚡ button
  next to any person.
- Options: **Mark present** (works despite a calculated leave) or **Mark on
  leave** (absent despite a calculated presence), with an optional reason.
- The exception applies to **one person and one date** only. It does not change
  the work/leave cycle or manual permits.
- It appears immediately on the daily sheet, dashboard totals, calendar, CSV
  report, and printouts.
- Only the latest **400** exceptions are kept; older ones are dropped when the
  limit is exceeded.

### Service coverage alerts

- In **Settings → Service coverage alerts**, enable alerts and set the minimum
  number of present staff for each service.
- `0` disables the alert for that service; the default is at least one present.
- The alert does not block approval. It appears as a banner on the dashboard,
  daily sheet, and calendar, and is recorded in the approved snapshot and the
  WhatsApp summary.

### WhatsApp summary

- The **WhatsApp summary** button on the dashboard, daily sheet, or calendar
  opens the system share sheet when supported (Android/iOS); otherwise it opens
  `wa.me` and copies the text automatically.
- The summary includes the date, totals, notable absences, coverage alerts, and
  exceptions.

### Audit log and undo

- The **#/audit** page groups actions by day, with filters (all / undoable /
  undone) and search.
- You can undo adding, editing, or deleting an employee, permit, exception,
  snapshot approval, or archive deletion.
- Deleting an employee keeps their related permits, and undo restores them
  together.
- Sheet sync, backup import, and restoring original data are **not undoable**
  because they are bulk changes.
- The latest **160** actions are kept with compact undo data; an undo is itself
  recorded as a new action.

## Data and backups

- Cloud path: `apps/leave-system/state/main`.
- Local copy: `localStorage` → `sh2on.leave.state.v1`.
- **Sheet sync:** read the Employees tab from Google Sheets and apply it to the
  app without deleting local employees or permits.
- **JSON backup:** includes employees, permits, settings, exceptions, approved
  snapshots, and the audit log; it can be imported later.
- **CSV export:** employee list and permit log (with calculated status).
- **Restore default data:** restores the empty seed (no employees or permits).
- **Retention limits:** 90 approved snapshots, 160 audit actions, and 400 daily
  exceptions — keeping one Firestore document below 1 MB.

Take a JSON backup before any major change and after every important data update.

## Printing and PDF

- Use Chrome or Edge, choose **A4**, **Margins: None**, **Scale: 100%**, and
  enable **Background graphics**.
- The main print workspace has three black-and-white A4 documents that mirror
  the official Word sheets:
  - **Permits:** batch pages plus the service permit tables (the page count
    follows the current data).
  - **Operations:** two batch pages plus the support-services and officers page
    (3 pages).
  - **Recruits:** the daily summary, service tables, gates, inquiries, and the
    external-mission table (4 pages).
- The page count is computed from the data, so it grows automatically with the
  number of services and staff. Empty service groups are skipped rather than
  printed blank.
- Mission permits (`إذن مأمورية`) always count as present. They never create a
  leave period or a return date, and they are listed in the separate
  `مأموريات خارجية` table instead of the regular service tables.
- Daily exceptions print with the adjusted status while column and batch
  formatting stays the same.
- The dashboard prints on one page, the employee list is split across pages
  according to its size, and the permit log prints on one page.
- Save as PDF from the same print dialog (`Save as PDF` / `Microsoft Print to PDF`).
- Verified with Chromium PDF rendering: A4 sizing, page direction, and no blank
  pages for empty data sets.

## Google Sheets and sync

The repository does not contain a sheet URL or tab id. To enable sync, add the
following to `.env.local`:

```bash
VITE_GOOGLE_SHEET_ID=your-sheet-id
VITE_GOOGLE_SHEET_EMPLOYEES_GID=your-employees-tab-gid
```

Take the sheet id from the Google Sheets URL and the tab id from `gid` in the
URL. When these values are empty, the sync button stays disabled and Settings
shows a configuration note.

The primary sync is **read-only: sheet → app**. The **Sync from sheet** button
in Settings reads the **`الأفراد`** tab directly from Google.
Writing **app → sheet** is optional and limited to two new tabs; it never touches
the Employees tab.

### Sync rules

- Match by name after trimming both ends (exact match).
- Existing employee: update data from the sheet while keeping the `id` and
  manual permits.
- New name: add as a new employee; add the service to the service list
  automatically if it is missing.
- Employees that exist only in the app are **not deleted**.
- A manual permit is updated only when the **manual permit type**, **manual
  permit start**, and **manual permit return** columns are all complete.
  Leaving them blank does not clear an existing permit in the app.
- Read columns: name, service, batch, cycle start date, start status, work
  duration, leave duration, permit type, notes, and the manual permit columns.
- Column `م` (column A) is not used for ordering; sheet row order is the
  insertion order.
- The sheet must stay shared as **Anyone with the link (Viewer)** or published
  to the web. If it becomes private, reads fail with an error in the app.
- CSV export from the app does not write to the sheet; it is a download-only copy.

### Writing from the app to the sheet

Writeback is optional and requires an **Apps Script Web App** bound to the
sheet. Do not put OAuth keys or service-account credentials in the frontend.
Full setup instructions are in [`apps-script/README.md`](apps-script/README.md)
(Arabic).

**What is written?**

| Tab | Content | Upsert behavior |
| --- | --- | --- |
| `سجل الحضور اليومي` | One row per person after daily approval: status, leave, exception, source | Replaces all rows for the same date when sent again |
| `الكشوف المعتمدة` | One row per approved day: totals, attendance percentage, services, leaves, coverage | Updates the row for the same date |

- The script never touches the `الأفراد` tab or its computed columns or
  formulas.
- In **Settings → Google Sheets writeback**, paste the `/exec` URL and token,
  then click **Test connection**. The test creates the two tabs if they do not
  exist.
- Automatic writeback after approval can be enabled per tab or for both, or
  disabled in favor of the **Send to sheet** button in the approval dialog.
  Manual send always sends both tabs; the two toggles control automatic sending
  only.
- If the day's data changes after approval, manual send is disabled and
  **Update approval first** appears instead of the button. This prevents mixing
  the current day's log with an old snapshot; the send logic also rejects a
  stale snapshot with `STALE_SNAPSHOT` as an extra safeguard.
- The URL and token are stored only on the device in
  `sh2on.sheet.writeback.v1`; they are never included in Firestore or a JSON
  backup.
- Sending is idempotent: each request replaces the rows for the same date, so
  retrying after a network error does not duplicate rows.
- Writeback is append/update only: deleting a snapshot or undoing an approval
  in the app **does not delete** rows already written to the sheet. Remove them
  manually from the two tabs if needed.
- Failure to reach Apps Script **does not block approval**; the result is shown
  as a warning and work continues in the app.
- If writeback is enabled and the sheet becomes unavailable, retest the
  connection or clear the settings on the device. Unpublishing the Apps Script
  deployment also stops writes.

**Security:** a random token is stored in Script Properties, validated by the
script before writing, and sent in the HTTPS request body. The script locks
execution during writes and sanitizes text to prevent Sheets formula injection.
Anyone with the `/exec` URL and token can write only to those two tabs. Rotate
the token with `rotateWritebackToken` or archive the deployment.

## Security

- Do not share Firebase Console access or the owner's Google account.
- Use strong passwords and enable two-step verification on the Google account.
- The current rules deny all access to anyone not listed in `admins`.
- The Apps Script URL and write token belong to the device and are not stored
  in Firestore or JSON backups. If the token leaks, rotate it in Apps Script
  and update the devices.
- Do not share the Apps Script project or Google account permissions with
  users who do not need them.
- Never make `admins` writable from the app or any client; add members from the
  Console only.
- To add a third user, create an Auth account and add an `admins/{UID}` document.
- If an Auth account is deleted, it can no longer sign in, and its `admins`
  document can be removed.
- **GitHub:** this public repository contains no staff data. Never upload
  `.env.local`, a JSON backup, or files from `artifacts/`; they may contain
  operational data or local secrets.
- The Apps Script token (`WRITE_TOKEN`) is stored in Script Properties and on
  the devices that use writeback only. It must not be placed in GitHub,
  Firestore, or backups.

## Project structure

```text
leave-app/
  src/
    components/       Forms, app shell, UI primitives, approval and exception dialogs
    data/seed.json    Seed data: empty in the public build
    lib/              Calculations, dates, storage, Firebase, sheet sync, export, approval/audit operations
    pages/            Dashboard, daily attendance, calendar, audit log, employees, permits, settings, print
    styles/           Screen styles, A4 print styles, and operations UI styles
  public/             Icons, fonts, and PWA assets
  apps-script/        Apps Script Web App for optional Google Sheets writeback
  docs/               Safe deletion and backup checklist
  .github/workflows/  Lint and build on every push
  .github/dependabot.yml  Monthly dependency updates
  firebase.json       Hosting and Firestore configuration
  firestore.rules     Access rules
  .firebaserc         Project binding for sh2on-66204
  .env.example        Firebase configuration template (copy to .env.local)
  .env.local          Local Firebase configuration — ignored by Git
  artifacts/          Local review output (screenshots/PDFs) — ignored by Git
```

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Missing or insufficient permissions` | Make sure `admins/{UID}` exists for the correct UID and that `firestore.rules` is deployed. |
| `Firebase غير مهيأ على هذا الجهاز` (Firebase is not configured on this device) | Firebase settings were not loaded; check `.env.local`, rebuild, or paste the settings in Settings. |
| `auth/operation-not-allowed` | Enable **Email/Password** in Firebase Authentication. |
| `auth/unauthorized-domain` | Add the site domain in **Authentication → Settings → Authorized domains**. |
| `تعذر قراءة شيت «الأفراد»` (Could not read the Employees sheet) | Make sure the sheet is still shared as **Anyone with the link (Viewer)** and that the `الأفراد` tab was not deleted or renamed. |
| Google Sheets writeback test failed | See `apps-script/README.md`: the URL must end with `/exec`, the deployment must be a Web app with `Anyone` access, and the token must match `WRITE_TOKEN`. |
| Apps Script changes do not appear | Create a new deployment version from **Manage deployments** after editing the code. |
| `/__/firebase/init.json` returns 404 | Register a web app in Firebase, or use environment variables/manual settings. |
| The page shows an old version | Hard-refresh, clear site data, then reopen the app. |
| An extra blank print page | Use Chrome/Edge, A4, no margins, and enable background graphics. |
| Deployment fails | Run `firebase login` with an account that has access to `sh2on-66204`. |

## Notes

- The app does not use Cloud Functions or Storage; hosting and runtime stay
  close to zero on the free tier.
- After changing rules, employees, or settings, deploy only what changed:
  - Rules: `firebase deploy --only firestore:rules`
  - Frontend: `npm run build && firebase deploy --only hosting`
- The original Excel file remains the import/export reference, while daily work
  happens in the app.

## Offline Excel workbook

- `public/excel/leave-system-full.xlsx` is a self-contained snapshot of the app:
  dashboard, employees, permits, daily sheet, settings, usage guide, and the
  recruits/permits/ops print sheets. It is downloadable from
  **Settings → نسخة Excel كاملة** and included in the offline precache.
- The shipped file is dated **2026-12-01** and is generated from
  `src/data/seed.json` with `python scripts/build_full_workbook.py` (requires
  `openpyxl`). Re-run the script after changing seed data, then rebuild so the
  file is copied to `dist/excel/` and into the service-worker precache.
- All sheets are already set to A4, fit-to-width, and repeating print headers,
  so exporting the workbook to PDF from Excel yields the review document
  directly.
