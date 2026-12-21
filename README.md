# Ceph CRM

A sales CRM prototype for an Indian B2B business: leads → opportunities → quotes → approval → GST invoice → payment, with a built-in demo AI assistant.

Built with Next.js (App Router). The app itself is plain browser JavaScript, kept in small modules under `modules/` and joined into one runtime file. All data lives in the browser (localStorage), so there is no backend or database yet.

> **Prototype.** Logins, roles and payments run in the browser only. Don't use it with real customer data until a backend with server-side authentication is added.

## Features

| Area                          | What it does                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Roles**                     | CEO, Admin, Senior Rep and Rep, each with their own portal. Reps see only their own deals.                                                                                                                                                                                                                                                         |
| **Leads, accounts, contacts** | Capture leads, convert them, keep account and contact records.                                                                                                                                                                                                                                                                                     |
| **Import & export**           | Admin and CEO can import accounts, contacts and leads from Excel (.xlsx) or CSV, with automatic column matching, a preview that flags problems (missing fields, bad email or GSTIN, duplicates), update-or-skip for existing records and a download of rows to fix. Every list can also be exported to Excel or CSV. Runs entirely in the browser. |
| **Opportunities**             | List view as stage boxes (drag a deal into another stage), Board (Kanban) view, priority, close dates, rep assignment, files, activity.                                                                                                                                                                                                            |
| **Quotes**                    | Quote builder with the price book (tiers, bundles, min/max prices), discount rules and approvals, T&C change requests, expiry.                                                                                                                                                                                                                     |
| **Sending quotes**            | Email / WhatsApp links and a customer page where the client accepts and e-signs. Acceptance shows on the Quotes list, the opportunity and as a pop-up.                                                                                                                                                                                             |
| **Invoices & payments**       | GST invoices (state codes, GSTIN check, amount in words), part payments, overdue reminders, client payment page (UPI, card, net banking, wallet in test mode).                                                                                                                                                                                     |
| **Ask AI (demo)**             | A side panel with fixed questions: pipeline summary, today's focus, deals closing this month, deals needing attention, biggest deals, quotes waiting, a follow-up email draft and, for Admin/CEO, quarter forecast, rep targets and overdue invoices. Answers are worked out from the CRM data each user can see. No AI service is connected.      |
| **Appearance**                | Light / Dark / System mode and professional colour themes with subtle gradients: Navy (default), Indigo, Teal, Wine and Classic blue.                                                                                                                                                                                                              |

## Getting started

Requires **Node.js 18.17 or newer**.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

### Demo accounts

| Role  | Username | Password   |
| ----- | -------- | ---------- |
| CEO   | `ceo`    | `ceo123`   |
| Admin | `admin`  | `admin123` |
| Rep   | `rep`    | `rep123`   |

Click **Ask AI** in the header to try the assistant.

To try importing, open **Import & export** (App Launcher, or the button on Accounts, Contacts or Leads) and click **Load demo file**. The demo files with made-up names are in `public/samples/`.

To start over with the demo data, sign in as CEO and use **Settings → Workspace & data → Reset demo data**.

## Scripts

| Command                 | What it does                                   |
| ----------------------- | ---------------------------------------------- |
| `npm run dev`           | Builds the runtime, then starts the dev server |
| `npm run build`         | Builds the runtime, then a production build    |
| `npm start`             | Serves the production build                    |
| `npm run build:runtime` | Rebuilds `public/ceph-crm.js` from `modules/`  |
| `npm run format`        | Formats the code with Prettier                 |

## How the code is organised

- **`modules/`** is the app's source code, one folder per area (quotations, invoices, ai and so on).
- **`scripts/build-runtime.js`** joins those files, in the order given in `modules/manifest.json`, into **`public/ceph-crm.js`**.
- **`components/layout/CrmShell.js`** is the page shell (header, nav and the `#app` mount). It loads that runtime.
- Later modules extend earlier ones by wrapping their functions, so **the order in `manifest.json` matters**. Add new files at the right place in the list instead of reordering it.

After editing anything in `modules/`, run `npm run build:runtime`, or restart `npm run dev`. Don't edit `public/ceph-crm.js` by hand, because the next build overwrites it.

See [FILESTRUCTURE.md](FILESTRUCTURE.md) for every folder and file.

## Database design

**`database/schema.sql`** is the ready-to-run PostgreSQL schema (PostgreSQL 14+): 39 tables, 1 view (GST per invoice line), 3 enum types, plus starting rows for the pipeline stages, price-book tiers and default settings. Run it on an empty database:

```bash
createdb ceph_crm
psql -d ceph_crm -v ON_ERROR_STOP=1 -f database/schema.sql
```

It runs in one transaction, so nothing is created if any statement fails. `ceph-crm-database (1).docx` explains every table and column and lists the queries the app needs.

The app does not use the database yet: it still keeps its data in the browser. Connecting the two needs a backend.

## Known limitations

- **No server.** Data is stored per browser. Customer quote links (`#cq/…`) and payment links (`#pay/…`) only work in the same browser as the CRM.
- **Client-side security only.** Passwords are stored in plain text in localStorage, and role checks can be bypassed from the browser console.
- **Test-mode payments.** No payment gateway is connected.
- **Tailwind from CDN.** Styling loads Tailwind from `cdn.tailwindcss.com`, which needs an internet connection and isn't meant for production.
