-- ============================================================================
--  Ceph CRM — PostgreSQL database schema
--  Database: PostgreSQL 14 or newer
--  Matches the app on branch v3 (Ask AI demo, colour themes; no Stock section).
--
--  39 tables, 1 view, 3 enum types, starting rows for pipeline stages,
--  price-book tiers and default settings.
--
--  How to run (on an EMPTY database):
--      createdb ceph_crm
--      psql -d ceph_crm -v ON_ERROR_STOP=1 -f ceph_crm_schema.sql
--
--  Notes
--  * Everything runs in one transaction: if any statement fails, nothing is created.
--  * Passwords are stored as hashes (users.password_hash), e.g. bcrypt/argon2
--    from the application. Never store plain-text passwords.
--  * Uploaded files (attachments, company logo, signatures) go to object storage;
--    the database keeps only their key or URL.
--  * Ask AI is a demo that reads existing CRM data, so it needs no tables.
-- ============================================================================

BEGIN;

-- ======================================================================
-- Types
-- ======================================================================
CREATE TYPE user_role      AS ENUM ('rep', 'admin', 'ceo');
CREATE TYPE quote_status   AS ENUM ('Draft', 'Pending Admin Approval', 'Pending CEO Approval',
                                    'Approved', 'Rejected', 'Sent to client', 'Paid', 'Expired');
CREATE TYPE invoice_status AS ENUM ('Ready to submit', 'Submitted to client', 'Partially paid', 'Paid');

-- ======================================================================
-- Users, teams and settings
-- ======================================================================
CREATE TABLE teams (
  id    text PRIMARY KEY,
  name  varchar(40) NOT NULL
);
CREATE UNIQUE INDEX teams_name_uq ON teams (lower(name));
CREATE TABLE users (
  id            text PRIMARY KEY,
  name          varchar(80) NOT NULL,
  username      varchar(40) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          user_role NOT NULL,
  owner_code    varchar(8) NOT NULL UNIQUE,
  team_id       text REFERENCES teams(id) ON DELETE SET NULL,
  target        numeric(14,2) NOT NULL DEFAULT 0,
  active        boolean NOT NULL DEFAULT true,
  is_senior boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE user_prefs (
  user_id          text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  notify_approvals boolean NOT NULL DEFAULT true,
  notify_deals     boolean NOT NULL DEFAULT true,
  notify_invoices  boolean NOT NULL DEFAULT true,
  notify_rank      boolean NOT NULL DEFAULT true,
  notify_weekly    boolean NOT NULL DEFAULT false,
  default_view     text NOT NULL DEFAULT 'list',
  theme            text NOT NULL DEFAULT 'system'
);
CREATE TABLE app_settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

-- ======================================================================
-- Accounts, contacts and pipeline stages
-- ======================================================================
CREATE TABLE accounts (
  id    bigserial PRIMARY KEY,
  name  varchar(120) NOT NULL UNIQUE,
  state varchar(60),
  address text,
  shipping_address text,
  gstin varchar(15) CHECK (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  address_updated_by text REFERENCES users(id),
  address_updated_at timestamptz
);
CREATE TABLE contacts (
  id         bigserial PRIMARY KEY,
  name       varchar(80) NOT NULL,
  title      varchar(80),
  account_id bigint REFERENCES accounts(id) ON DELETE SET NULL,
  email      varchar(120),
  mobile     varchar(30),
  is_primary boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX contacts_one_primary ON contacts (account_id) WHERE is_primary;
CREATE TABLE stages (
  id          smallint PRIMARY KEY,
  name        varchar(30) NOT NULL,
  probability smallint NOT NULL
);
INSERT INTO stages VALUES
  (0, 'Prospecting', 10), (1, 'Qualification', 20), (2, 'Needs Analysis', 40),
  (3, 'Proposal', 75),    (4, 'Negotiation', 90),   (5, 'Closed Won', 100);

-- ======================================================================
-- Products
-- ======================================================================
CREATE TABLE products (
  code       varchar(30) PRIMARY KEY,
  name       varchar(120) NOT NULL,
  list_price numeric(14,2) NOT NULL,
  min_price  numeric(14,2) NOT NULL,
  max_price  numeric(14,2) NOT NULL,
  active     boolean NOT NULL DEFAULT true,
  hsn_code varchar(8),
  gst_rate numeric(5,2) CHECK (gst_rate BETWEEN 0 AND 40),
  CHECK (min_price > 0 AND min_price <= list_price AND list_price <= max_price)
);

-- ======================================================================
-- Opportunities and leads
-- ======================================================================
CREATE TABLE opportunities (
  id                  bigserial PRIMARY KEY,
  name                varchar(160) NOT NULL,
  account_id          bigint NOT NULL REFERENCES accounts(id),
  owner_id            text NOT NULL REFERENCES users(id),
  stage               smallint NOT NULL REFERENCES stages(id) DEFAULT 0,
  is_lost             boolean NOT NULL DEFAULT false,
  amount              numeric(14,2) NOT NULL DEFAULT 0,
  original_amount     numeric(14,2),
  close_date          date NOT NULL,
  next_step           varchar(200),
  priority            varchar(10) DEFAULT 'Medium',
  type                varchar(30),
  source              varchar(40),
  channel             varchar(20),
  currency            char(3) DEFAULT 'INR' CONSTRAINT opp_currency_iso CHECK (currency ~ '^[A-Z]{3}$'),
  record_type         varchar(20),
  forecast_status     varchar(20),
  manager_forecast    varchar(20),
  stage_duration_risk varchar(10),
  risk                varchar(10),
  churn_level         varchar(10),
  competitor          varchar(80),
  sales_order_no      varchar(40),
  auto_bill_status    varchar(20),
  hold_tag            varchar(40),
  referral_rep        varchar(80),
  channel_initiated   boolean DEFAULT false,
  description         text,
  won_reason          text,
  lost_reason         text,
  at_risk_notes       text,
  team_id text REFERENCES teams(id) ON DELETE SET NULL,
  churn_reasons text[] NOT NULL DEFAULT '{}',
  churn_notes text,
  closed_won_notes text,
  closed_won_by text REFERENCES users(id),
  closed_won_at timestamptz,
  socials             jsonb DEFAULT '{}',
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX opp_owner_idx ON opportunities (owner_id);
CREATE INDEX opp_stage_idx ON opportunities (stage);
CREATE INDEX opp_close_idx ON opportunities (close_date);
CREATE TABLE leads (
  id               bigserial PRIMARY KEY,
  name             varchar(80) NOT NULL,
  company          varchar(120) NOT NULL,
  source           varchar(40),
  status           varchar(20) NOT NULL DEFAULT 'New',
  converted_opp_id bigint REFERENCES opportunities(id)
);
CREATE TABLE opportunity_followers (
  opp_id  bigint REFERENCES opportunities(id) ON DELETE CASCADE,
  user_id text   REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (opp_id, user_id)
);
CREATE TABLE opportunity_contacts (
  opp_id     bigint REFERENCES opportunities(id) ON DELETE CASCADE,
  contact_id bigint REFERENCES contacts(id) ON DELETE CASCADE,
  role       varchar(40),
  is_primary boolean NOT NULL DEFAULT false,
  PRIMARY KEY (opp_id, contact_id)
);
CREATE TABLE opportunity_items (
  id           bigserial PRIMARY KEY,
  opp_id       bigint NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  product_code varchar(30) REFERENCES products(code),
  name         varchar(120) NOT NULL,
  unit_price   numeric(14,2) NOT NULL,
  qty          integer NOT NULL CHECK (qty > 0),
  discount_pct numeric(5,2) NOT NULL DEFAULT 0
);

-- ======================================================================
-- Activity, tasks and files
-- ======================================================================
CREATE TABLE activities (
  id         bigserial PRIMARY KEY,
  opp_id     bigint NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  kind       varchar(20) NOT NULL,
  body       text NOT NULL,
  created_by text REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activities_opp_idx ON activities (opp_id, created_at DESC);
CREATE TABLE tasks (
  id          bigserial PRIMARY KEY,
  opp_id      bigint REFERENCES opportunities(id) ON DELETE CASCADE,
  title       varchar(200) NOT NULL,
  due_date    date,
  done        boolean NOT NULL DEFAULT false,
  assigned_to text REFERENCES users(id)
);
CREATE TABLE attachments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opp_id      bigint NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  file_name   varchar(200) NOT NULL,
  mime_type   varchar(100),
  size_bytes  bigint,
  category varchar(20) NOT NULL DEFAULT 'General',
  link_url text,
  storage_key text,
  uploaded_by text REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (storage_key IS NOT NULL OR link_url IS NOT NULL)
);

-- ======================================================================
-- Quotations
-- ======================================================================
CREATE TABLE quotations (
  id             bigserial PRIMARY KEY,
  quote_no       varchar(20) NOT NULL UNIQUE,
  opp_id         bigint NOT NULL REFERENCES opportunities(id),
  status         quote_status NOT NULL DEFAULT 'Draft',
  valid_until    date,
  terms          varchar(40) DEFAULT 'Net 30',
  tnc            text,
  notes          text,
  created_by     text REFERENCES users(id),
  requested_at   timestamptz,
  next_approver  text REFERENCES users(id),
  approved_by    text REFERENCES users(id),
  approved_at    timestamptz,
  approved_notes text,
  rejected_notes text,
  name varchar(160),
  is_primary boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false,
  show_discount boolean NOT NULL DEFAULT false,
  prepared_for varchar(120),
  to_email varchar(120),
  to_phone varchar(30),
  billing_address text,
  shipping_address text,
  synced_at timestamptz,
  signed_by varchar(80),
  signed_at timestamptz,
  signed_via varchar(10) CHECK (signed_via IN ('customer','staff')),
  signed_recorded_by text REFERENCES users(id),
  po_no varchar(40),
  po_date date,
  public_token varchar(40) UNIQUE,
  first_viewed_at timestamptz,
  view_count integer NOT NULL DEFAULT 0,
  customer_status varchar(10) CHECK (customer_status IN ('Accepted','Declined')),
  customer_name varchar(80),
  customer_responded_at timestamptz,
  customer_reason text,
  paid_online_at  timestamptz,
  prev_status quote_status,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quotations_status_idx ON quotations (status);
CREATE TABLE quotation_items (
  id           bigserial PRIMARY KEY,
  quote_id     bigint NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  product_code varchar(30) REFERENCES products(code),
  name         varchar(120) NOT NULL,
  unit_price   numeric(14,2) NOT NULL,
  qty          integer NOT NULL CHECK (qty > 0),
  discount_pct numeric(5,2) NOT NULL DEFAULT 0,
  bundle_name varchar(80)
);
CREATE TABLE quotation_history (
  id         bigserial PRIMARY KEY,
  quote_id   bigint NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  action     varchar(30) NOT NULL,
  note       text,
  by_user    text REFERENCES users(id),
  confirmed_with varchar(12) CHECK (confirmed_with IS NULL OR confirmed_with = 'APPROVED'),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ======================================================================
-- Invoices
-- ======================================================================
CREATE TABLE invoices (
  id           bigserial PRIMARY KEY,
  invoice_no   varchar(20) NOT NULL UNIQUE,
  quote_id     bigint NOT NULL UNIQUE REFERENCES quotations(id),
  opp_id       bigint NOT NULL REFERENCES opportunities(id),
  subtotal     numeric(14,2) NOT NULL,
  discount     numeric(14,2) NOT NULL DEFAULT 0,
  total        numeric(14,2) NOT NULL,
  terms        varchar(40),
  tnc          text,
  currency     char(3) DEFAULT 'INR',
  status       invoice_status NOT NULL DEFAULT 'Ready to submit',
  generated_at timestamptz NOT NULL DEFAULT now(),
  sent_at      timestamptz,
  paid_at      timestamptz,
  due_date date,
  price_mode varchar(10) NOT NULL DEFAULT 'inclusive' CHECK (price_mode IN ('inclusive','exclusive')),
  show_discount boolean NOT NULL DEFAULT false,
  taxable_value numeric(14,2),
  cgst numeric(14,2) NOT NULL DEFAULT 0,
  sgst numeric(14,2) NOT NULL DEFAULT 0,
  igst numeric(14,2) NOT NULL DEFAULT 0,
  round_off numeric(14,2) NOT NULL DEFAULT 0,
  payable numeric(14,2),
  paid_amount numeric(14,2) NOT NULL DEFAULT 0,
  gst_snapshot jsonb
);
CREATE TABLE invoice_items (
  id           bigserial PRIMARY KEY,
  invoice_id   bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  name         varchar(120) NOT NULL,
  unit_price   numeric(14,2) NOT NULL,
  qty          integer NOT NULL,
  discount_pct numeric(5,2) NOT NULL DEFAULT 0,
  product_code varchar(30) REFERENCES products(code),
  hsn_code varchar(8),
  gst_rate numeric(5,2) NOT NULL DEFAULT 0
);

-- ======================================================================
-- Notifications, open tabs and favourites
-- ======================================================================
CREATE TABLE notification_dismissals (
  user_id      text REFERENCES users(id) ON DELETE CASCADE,
  text         text,
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, text)
);
CREATE TABLE user_open_tabs (
  user_id     text   REFERENCES users(id) ON DELETE CASCADE,
  opp_id      bigint REFERENCES opportunities(id) ON DELETE CASCADE,
  position    integer NOT NULL,
  custom_name varchar(40),
  PRIMARY KEY (user_id, opp_id)
);
CREATE TABLE user_favourites (
  user_id text REFERENCES users(id) ON DELETE CASCADE,
  app_key varchar(30),
  PRIMARY KEY (user_id, app_key)
);
-- ===== Version 2: new tables. Run after everything above. =====

-- ======================================================================
-- Payments and overdue reminders
-- ======================================================================
CREATE TABLE payments (
  id bigserial PRIMARY KEY,
  invoice_id bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  paid_on date NOT NULL,
  method varchar(40),
  reference varchar(80),
  note varchar(200),
  recorded_by text REFERENCES users(id),
  source      varchar(10) NOT NULL DEFAULT 'staff' CHECK (source IN ('staff','online')),
  gateway     varchar(20),
  gateway_txn_id varchar(80) UNIQUE,
  card_brand  varchar(12),
  card_last4  char(4) CHECK (card_last4 ~ '^[0-9]{4}$'),
  bank_name   varchar(60),
  wallet_name varchar(30),
  balance_after numeric(14,2),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payments_staff_recorded CHECK (source = 'online' OR recorded_by IS NOT NULL)
);
CREATE INDEX payments_invoice_idx ON payments (invoice_id);
CREATE TABLE invoice_reminders (
  id bigserial PRIMARY KEY,
  invoice_id bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  channel varchar(10) NOT NULL,
  sent_to varchar(120) NOT NULL,
  sent_by text REFERENCES users(id),
  sent_at timestamptz NOT NULL DEFAULT now()
);

-- ======================================================================
-- Sending quotes and customer views
-- ======================================================================
CREATE TABLE quotation_sends (
  id bigserial PRIMARY KEY,
  quote_id bigint NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  channel varchar(10) NOT NULL,
  sent_to varchar(120) NOT NULL,
  sent_by text REFERENCES users(id),
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE quotation_views (
  id bigserial PRIMARY KEY,
  quote_id bigint NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now()
);

-- ======================================================================
-- Price book: quantity tiers and bundles
-- ======================================================================
CREATE TABLE price_tiers (
  id bigserial PRIMARY KEY,
  product_code varchar(30) REFERENCES products(code) ON DELETE CASCADE,
  min_qty integer NOT NULL CHECK (min_qty >= 2),
  discount_pct numeric(5,2) NOT NULL CHECK (discount_pct BETWEEN 0 AND 100)
);
CREATE UNIQUE INDEX price_tiers_product_uq ON price_tiers (product_code, min_qty) WHERE product_code IS NOT NULL;
CREATE UNIQUE INDEX price_tiers_global_uq ON price_tiers (min_qty) WHERE product_code IS NULL;
INSERT INTO price_tiers (product_code, min_qty, discount_pct) VALUES (NULL, 2, 5), (NULL, 4, 10);
CREATE TABLE bundles (
  id text PRIMARY KEY,
  name varchar(80) NOT NULL,
  discount_pct numeric(5,2) NOT NULL CHECK (discount_pct BETWEEN 0 AND 100),
  active boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX bundles_name_uq ON bundles (lower(name));
CREATE TABLE bundle_items (
  bundle_id text REFERENCES bundles(id) ON DELETE CASCADE,
  product_code varchar(30) REFERENCES products(code),
  qty integer NOT NULL CHECK (qty > 0),
  PRIMARY KEY (bundle_id, product_code)
);

-- ======================================================================
-- Terms & conditions requests and pop-ups
-- ======================================================================
CREATE TABLE tnc_requests (
  id text PRIMARY KEY,
  quote_id bigint NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  proposed_text text NOT NULL,
  reason text NOT NULL,
  requested_by text REFERENCES users(id),
  status varchar(10) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected')),
  decided_by text REFERENCES users(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tnc_requests_status_idx ON tnc_requests (status);
CREATE TABLE popups (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  kind varchar(30) NOT NULL,
  quote_id bigint REFERENCES quotations(id) ON DELETE CASCADE,
  invoice_id bigint REFERENCES invoices(id) ON DELETE CASCADE,
  payload jsonb,
  to_user text REFERENCES users(id),
  to_role user_role,
  by_user text REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (to_user IS NOT NULL OR to_role IS NOT NULL)
);
CREATE INDEX popups_to_idx ON popups (to_user, to_role, created_at);
CREATE TABLE popup_seen (
  popup_id text REFERENCES popups(id) ON DELETE CASCADE,
  user_id text REFERENCES users(id) ON DELETE CASCADE,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (popup_id, user_id)
);

-- ======================================================================
-- Opportunity history, partners and chatter
-- ======================================================================
CREATE TABLE opportunity_field_history (
  id bigserial PRIMARY KEY,
  opp_id bigint NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  field varchar(60) NOT NULL,
  old_value text,
  new_value text,
  changed_by text REFERENCES users(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX field_history_opp_idx ON opportunity_field_history (opp_id, changed_at DESC);
CREATE TABLE opportunity_stage_history (
  id bigserial PRIMARY KEY,
  opp_id bigint NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  stage smallint NOT NULL REFERENCES stages(id),
  amount numeric(14,2),
  close_date date,
  changed_by text REFERENCES users(id),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stage_history_opp_idx ON opportunity_stage_history (opp_id, changed_at DESC);
CREATE TABLE opportunity_partners (
  id bigserial PRIMARY KEY,
  opp_id bigint NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  name varchar(120) NOT NULL,
  type varchar(40)
);
CREATE TABLE chatter_posts (
  id bigserial PRIMARY KEY,
  opp_id bigint NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_by text REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chatter_opp_idx ON chatter_posts (opp_id, created_at DESC);
CREATE TABLE digest_seen (
  user_id text REFERENCES users(id) ON DELETE CASCADE,
  day date,
  kind varchar(20) DEFAULT 'overdue',
  PRIMARY KEY (user_id, day, kind)
);

-- ======================================================================
-- Extra indexes
-- ======================================================================
CREATE INDEX opp_team_idx ON opportunities (team_id);
CREATE INDEX invoices_due_idx ON invoices (due_date) WHERE status IN ('Submitted to client', 'Partially paid');
CREATE INDEX quotations_expiry_idx ON quotations (valid_until) WHERE NOT is_default;
CREATE INDEX attachments_opp_idx ON attachments (opp_id, category);

-- ======================================================================
-- Views
-- ======================================================================
-- GST per invoice line. Inclusive prices: tax is taken out of the line total. Exclusive: tax is added on top.
-- intra_state comes from invoices.gst_snapshot (frozen when the invoice is submitted); NULL counts as intra-state.
CREATE VIEW invoice_item_tax AS
SELECT ii.id, ii.invoice_id, ii.name, ii.hsn_code, ii.gst_rate, ii.qty, ii.unit_price, ii.discount_pct,
       round(t.taxable, 2) AS taxable,
       CASE WHEN coalesce((i.gst_snapshot->>'intra_state')::boolean, true) THEN round(x.tax / 2, 2) ELSE 0 END AS cgst,
       CASE WHEN coalesce((i.gst_snapshot->>'intra_state')::boolean, true) THEN round(x.tax / 2, 2) ELSE 0 END AS sgst,
       CASE WHEN coalesce((i.gst_snapshot->>'intra_state')::boolean, true) THEN 0 ELSE round(x.tax, 2) END AS igst,
       round(t.taxable + x.tax, 2) AS amount
FROM invoice_items ii
JOIN invoices i ON i.id = ii.invoice_id
CROSS JOIN LATERAL (SELECT ii.unit_price * ii.qty * (1 - ii.discount_pct / 100) AS net) n
CROSS JOIN LATERAL (SELECT CASE WHEN i.price_mode = 'inclusive' THEN n.net / (1 + ii.gst_rate / 100) ELSE n.net END AS taxable) t
CROSS JOIN LATERAL (SELECT t.taxable * ii.gst_rate / 100 AS tax) x;


-- ======================================================================
-- Added for the current app (v3)
-- ======================================================================

-- Colour theme chosen in Settings → Appearance & view (stored per user).
ALTER TABLE user_prefs
  ADD COLUMN accent text NOT NULL DEFAULT 'navy'
    CONSTRAINT user_prefs_accent_chk CHECK (accent IN ('navy', 'indigo', 'teal', 'wine', 'classic')),
  ADD CONSTRAINT user_prefs_theme_chk CHECK (theme IN ('system', 'light', 'dark')),
  ADD CONSTRAINT user_prefs_view_chk CHECK (default_view IN ('list', 'kanban'));

-- Opportunity priority values used by the app.
ALTER TABLE opportunities
  ADD CONSTRAINT opp_priority_chk CHECK (priority IN ('High', 'Medium', 'Low'));

-- Default company settings (same defaults as the app).
INSERT INTO app_settings (key, value) VALUES
  ('quote.admin_discount_limit', '5'),
  ('billing.reminder_every_days', '3'),
  ('payments', '{"enabled": true, "mode": "test", "methods": {"card": true, "netbanking": true, "wallet": true}}')
ON CONFLICT (key) DO NOTHING;

-- ======================================================================
-- Table descriptions (visible in pgAdmin, DBeaver and \d+ in psql)
-- ======================================================================
COMMENT ON TABLE teams IS 'Sales teams (e.g. Team Alpha). Reps belong to one team.';
COMMENT ON TABLE users IS 'People who sign in: rep, admin or ceo. is_senior marks a Senior Rep. target = revenue target.';
COMMENT ON TABLE user_prefs IS 'Per-user preferences: notifications, default opportunity view, light/dark mode and colour theme.';
COMMENT ON TABLE app_settings IS 'Company-wide settings as key/value JSON (company details, GST, payments, discount limit, terms).';
COMMENT ON TABLE accounts IS 'Customer companies, with billing/shipping address and GSTIN.';
COMMENT ON TABLE contacts IS 'People at customer accounts.';
COMMENT ON TABLE stages IS 'Pipeline stages and their win probability (Prospecting 10% … Closed Won 100%).';
COMMENT ON TABLE products IS 'Product catalogue with list, minimum and maximum price, HSN code and GST rate.';
COMMENT ON TABLE opportunities IS 'Deals: account, owner, stage, amount, close date, priority, currency, risk, churn and Closed Won details.';
COMMENT ON TABLE leads IS 'Leads before they become opportunities.';
COMMENT ON TABLE opportunity_followers IS 'Users following an opportunity.';
COMMENT ON TABLE opportunity_contacts IS 'Contacts linked to an opportunity, with their role and the primary contact.';
COMMENT ON TABLE opportunity_items IS 'Products on an opportunity (before a quote is made).';
COMMENT ON TABLE activities IS 'Activity log on an opportunity (calls, emails, notes, system events).';
COMMENT ON TABLE tasks IS 'To-dos, optionally linked to an opportunity.';
COMMENT ON TABLE attachments IS 'Files and links on an opportunity. The file itself lives in object storage; this row holds its key or URL.';
COMMENT ON TABLE quotations IS 'Quotes: status and approval, validity, terms, contact and address, customer link, client response, e-signature and PO.';
COMMENT ON TABLE quotation_items IS 'Lines on a quote: product, price, quantity, discount, bundle.';
COMMENT ON TABLE quotation_history IS 'Every action on a quote: submitted, approved (with typed APPROVED), rejected, sent, extended.';
COMMENT ON TABLE invoices IS 'GST invoices made from approved quotes: totals, GST split, due date, amount paid and status.';
COMMENT ON TABLE invoice_items IS 'Lines on an invoice, with HSN code and GST rate frozen at the time of invoicing.';
COMMENT ON TABLE notification_dismissals IS 'Notifications a user has dismissed.';
COMMENT ON TABLE user_open_tabs IS 'Record tabs a user has open (with custom names), restored on next sign-in.';
COMMENT ON TABLE user_favourites IS 'Records a user has starred.';
COMMENT ON TABLE payments IS 'Payments against invoices: manual entries and online payments (card, net banking, wallet).';
COMMENT ON TABLE invoice_reminders IS 'Overdue-payment reminders sent for an invoice.';
COMMENT ON TABLE quotation_sends IS 'Each time a quote was sent to the client (email / WhatsApp / link).';
COMMENT ON TABLE quotation_views IS 'Each time the client opened the customer quote link.';
COMMENT ON TABLE price_tiers IS 'Quantity discounts (product-specific, or for all products when product_code is NULL).';
COMMENT ON TABLE bundles IS 'Product bundles sold together at a bundle discount.';
COMMENT ON TABLE bundle_items IS 'Products inside a bundle.';
COMMENT ON TABLE tnc_requests IS 'Rep requests to change a quotes terms & conditions, waiting for Admin/CEO approval.';
COMMENT ON TABLE popups IS 'Pop-up alerts for a user or a role (needs approval, customer viewed/accepted/declined, invoice overdue or paid).';
COMMENT ON TABLE popup_seen IS 'Which user has already seen which pop-up.';
COMMENT ON TABLE opportunity_field_history IS 'Field-level change history on opportunities (old value, new value, who, when).';
COMMENT ON TABLE opportunity_stage_history IS 'Every stage change on an opportunity, used for stage duration and win analysis.';
COMMENT ON TABLE opportunity_partners IS 'Partner companies involved in an opportunity.';
COMMENT ON TABLE chatter_posts IS 'Team discussion posts on an opportunity.';
COMMENT ON TABLE digest_seen IS 'Tracks which daily/weekly digest a user has already seen.';
COMMENT ON VIEW invoice_item_tax IS 'GST per invoice line: taxable value, CGST/SGST (same state) or IGST (other state), and line amount.';

COMMIT;
