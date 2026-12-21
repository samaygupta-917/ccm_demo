# File structure

```
ccm_demo/
├─ README.md                        overview, setup, demo logins
├─ FILESTRUCTURE.md                 this file
├─ ceph-crm-database (1).docx       explains every table, column and query
├─ database/
│  └─ schema.sql                    PostgreSQL schema: 39 tables, 1 view (run on an empty DB)
│
├─ app/                             Next.js routes (App Router)
│  ├─ (auth)/login/page.js          /login
│  ├─ (dashboard)/
│  │  ├─ rep/page.js                /rep
│  │  ├─ admin/page.js              /admin
│  │  └─ ceo/page.js                /ceo
│  ├─ api/health/route.js           /api/health liveness check
│  ├─ globals.css                   all styles: base, components, gradient themes, Ask AI
│  ├─ layout.js                     root layout, fonts, viewport, Tailwind CDN
│  └─ page.js                       /
│
├─ components/
│  ├─ layout/CrmShell.js            header, nav and #app mount; loads public/ceph-crm.js
│  └─ shared/Overlays.js            #modal and #toast mounts
│
├─ modules/                         app source, one folder per area
│  ├─ manifest.json                 load order (later files wrap earlier ones, do not reorder)
│  ├─ core/                         helpers, state, seed (demo data), render, sync (between tabs),
│  │                                branding (logo, letterhead, e-signature), fab-hook (Back to top)
│  ├─ auth/                         roles, login, role-picker, portal-nav, portal-render
│  ├─ users/                        users (create accounts), admin
│  ├─ leads/                        leads, status
│  ├─ accounts/                     account-info
│  ├─ contacts/                     mobile, primary, edit
│  ├─ opportunities/                board (Kanban), list-lanes (list as draggable stage boxes),
│  │                                ownership (list/board views), fields (currency, etc.), detail,
│  │                                record-page, tabs, modals, new-opportunity, permissions,
│  │                                portal-views, attachments, files-upload, slack (chatter)
│  ├─ products/                     products, catalogue-view, price-book (tiers, bundles, min/max)
│  ├─ quotations/                   quote-base, records, builder, cart, list-view, status,
│  │                                discount-policy, quote-flow, quote-record,
│  │                                send-quote (email/WhatsApp, customer link #cq/, accept/decline),
│  │                                signature-sync (client e-signature)
│  ├─ approvals/                    approvals-view, approval-flow, others-select, popups
│  ├─ invoices/                     create, submit-and-send, payment,
│  │                                billing (GST invoice, part payments, overdue, Closed Won prompt),
│  │                                online-pay (client payment page #pay/<token>)
│  ├─ header/                       panels (notifications, favorites), launcher (App Launcher),
│  │                                render-hook
│  ├─ settings/                     settings (profile, appearance, company, price book, …),
│  │                                theme (light/dark and gradient colour themes)
│  ├─ teams/                        teams, home-board, rep-detail
│  ├─ data/
│  │  ├─ sheet-files.js            read/write .xlsx and .csv in the browser (no libraries)
│  │  └─ import-export.js          Import & export page: accounts, contacts, leads
│  └─ ai/
│     └─ assistant.js               Ask AI demo: side panel, fixed questions, answers from
│                                   live CRM data. Loaded last.
│
├─ public/ceph-crm.js               GENERATED from modules/ — do not edit
├─ public/samples/                  demo Excel files with made-up data, for trying Import:
│                                   demo-accounts.xlsx, demo-contacts.xlsx, demo-leads.xlsx
├─ scripts/build-runtime.js         joins modules/ (manifest order) into public/ceph-crm.js
│
├─ package.json                     scripts and dependencies (Next 14, React 18)
├─ package-lock.json
├─ next.config.js
├─ jsconfig.json
├─ .gitignore                       node_modules, .next, out
├─ .prettierignore
└─ .prettierrc.json
```

## Where to change things

| To change…                         | Edit                                                             |
| ---------------------------------- | ---------------------------------------------------------------- |
| Colours, gradients, spacing        | `app/globals.css` (theme palettes are at the end)                |
| Demo data                          | `modules/core/seed.js`                                           |
| Roles and what each role can see   | `modules/auth/roles.js`, `modules/opportunities/permissions.js`  |
| Ask AI questions and answers       | `modules/ai/assistant.js` (`AI_QUESTIONS`, `AI_ANSWERS`)         |
| Import & export columns and checks | `modules/data/import-export.js` (`DX`)                           |
| Header and navigation              | `components/layout/CrmShell.js`, `modules/auth/portal-render.js` |

After editing anything in `modules/`, run `npm run build:runtime`.
