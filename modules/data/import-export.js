// Import & export client data (accounts, contacts, leads) as Excel (.xlsx) or CSV.
// Everything happens in the browser: files are read and written by sheet-files.js and the
// imported rows are saved with the rest of the CRM data. Admin and CEO only.
//
// Import steps: pick a file → match its columns to CRM fields (done automatically from the
// header row, can be changed) → check the preview → import. Rows with problems are left out
// and can be downloaded as a file to fix and import again.

const dxAllowed = () => ['admin', 'ceo'].includes(S.role);
const dxNorm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const dxYes = (v) => /^(y|yes|true|1|primary|✓)$/i.test(String(v).trim());
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DX_MAX_ROWS = 5000;

// every account name the CRM knows: from deals, saved account details and contacts
const allAccountNames = () =>
  [
    ...new Set([
      ...S.opps.map((o) => o.account),
      ...Object.keys(S.accountInfo || {}),
      ...S.contacts.map((c) => c[2]),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
const findAccountName = (name) =>
  allAccountNames().find((a) => a.toLowerCase() === String(name).trim().toLowerCase());
function ensureAccount(name, by) {
  if (!S.accountInfo[name]) S.accountInfo[name] = { address: '', shipping: '', by, at: Date.now() };
}

const DX = {
  accounts: {
    label: 'Accounts',
    one: 'account',
    icon: 'domain',
    fields: [
      {
        k: 'name',
        l: 'Account name',
        req: true,
        syn: [
          'account',
          'accountname',
          'company',
          'companyname',
          'client',
          'clientname',
          'customer',
          'customername',
          'organisation',
          'organization',
          'business',
          'name',
        ],
      },
      {
        k: 'address',
        l: 'Billing address',
        syn: ['address', 'billingaddress', 'billtoaddress', 'registeredaddress', 'officeaddress'],
      },
      {
        k: 'shipping',
        l: 'Shipping address',
        syn: ['shipping', 'shippingaddress', 'shiptoaddress', 'deliveryaddress'],
      },
      { k: 'gstin', l: 'GSTIN', syn: ['gstin', 'gst', 'gstno', 'gstnumber', 'gstinno', 'taxid'] },
      { k: 'state', l: 'State', syn: ['state', 'statename', 'placeofsupply'] },
    ],
    sample: [
      [
        'Acme Traders Pvt Ltd',
        '12 MG Road, Bengaluru, Karnataka 560001',
        '',
        '29ABCDE1234F1Z5',
        'Karnataka',
      ],
      [
        'Sunrise Foods LLP',
        '5 Linking Road, Mumbai, Maharashtra 400050',
        'Unit 4, Bhiwandi, Maharashtra 421302',
        '',
        'Maharashtra',
      ],
    ],
    rows: () =>
      allAccountNames().map((n) => {
        const i = S.accountInfo[n] || {};
        return {
          name: n,
          address: i.address || '',
          shipping: i.shipping || '',
          gstin: i.gstin || '',
          state: i.state || '',
        };
      }),
    check(r) {
      const e = [];
      if (r.gstin) {
        r.gstin = r.gstin.toUpperCase().replace(/\s/g, '');
        if (!GSTIN_RX.test(r.gstin))
          e.push('GSTIN is not valid (15 characters, e.g. 29ABCDE1234F1Z5)');
        else if (
          r.state &&
          stateOfGstin(r.gstin) &&
          dxNorm(stateOfGstin(r.gstin)) !== dxNorm(r.state)
        )
          e.push(`GSTIN is for ${stateOfGstin(r.gstin)}, but State says ${r.state}`);
      }
      if (r.state) {
        const st = Object.values(INDIAN_STATES).find((s) => dxNorm(s) === dxNorm(r.state));
        if (st) r.state = st;
        else e.push(`"${r.state}" is not an Indian state or union territory`);
      }
      return e;
    },
    dupKey: (r) => dxNorm(r.name),
    existing: (r) => findAccountName(r.name),
    write(r, existing, by) {
      const name = existing || r.name.trim(),
        cur = S.accountInfo[name] || { address: '', shipping: '' },
        address = r.address || cur.address || '';
      S.accountInfo[name] = {
        ...cur,
        address,
        shipping:
          r.shipping || cur.shipping || (r.address && !existing ? r.address : '') || address,
        gstin: r.gstin || cur.gstin || '',
        state: r.state || (r.gstin ? stateOfGstin(r.gstin) : '') || cur.state || '',
        by,
        at: Date.now(),
      };
    },
  },
  contacts: {
    label: 'Contacts',
    one: 'contact',
    icon: 'contacts',
    fields: [
      {
        k: 'name',
        l: 'Full name',
        req: true,
        syn: ['name', 'fullname', 'contactname', 'contact', 'person', 'contactperson'],
      },
      {
        k: 'title',
        l: 'Designation',
        syn: ['designation', 'title', 'jobtitle', 'position', 'role'],
      },
      {
        k: 'account',
        l: 'Account',
        req: true,
        syn: [
          'account',
          'accountname',
          'company',
          'companyname',
          'organisation',
          'organization',
          'client',
          'customer',
        ],
      },
      { k: 'email', l: 'Email', syn: ['email', 'emailaddress', 'emailid', 'mail'] },
      {
        k: 'mobile',
        l: 'Contact number',
        syn: [
          'mobile',
          'phone',
          'contactnumber',
          'mobilenumber',
          'phonenumber',
          'mobileno',
          'phoneno',
          'telephone',
          'tel',
          'whatsapp',
        ],
      },
      {
        k: 'primary',
        l: 'Primary contact (Yes/No)',
        syn: ['primary', 'primarycontact', 'isprimary', 'main'],
      },
    ],
    sample: [
      [
        'Priya Sharma',
        'Purchase Manager',
        'Acme Traders Pvt Ltd',
        'priya.sharma@acmetraders.in',
        '+91 98450 12345',
        'Yes',
      ],
      [
        'Rahul Verma',
        'Finance Head',
        'Acme Traders Pvt Ltd',
        'rahul@acmetraders.in',
        '+91 99000 54321',
        'No',
      ],
    ],
    rows: () =>
      S.contacts.map((c) => ({
        name: c[0] || '',
        title: c[1] || '',
        account: c[2] || '',
        email: c[3] || '',
        mobile: c[4] || '',
        primary: c[5] ? 'Yes' : 'No',
      })),
    check(r) {
      const e = [];
      if (r.email) {
        r.email = r.email.toLowerCase();
        if (!EMAIL_RX.test(r.email)) e.push('Email is not valid');
      }
      if (r.mobile && r.mobile.replace(/\D/g, '').length < 8)
        e.push('Contact number looks too short');
      if (r.primary && !/^(y|yes|true|1|n|no|false|0|primary)$/i.test(r.primary.trim()))
        e.push('Primary should be Yes or No');
      return e;
    },
    warn: (r) => (!r.email && !r.mobile ? ['No email or contact number'] : []),
    dupKey: (r) =>
      r.email ? 'e:' + r.email.toLowerCase() : 'n:' + dxNorm(r.name) + '|' + dxNorm(r.account),
    existing(r) {
      const i = S.contacts.findIndex((c) =>
        r.email
          ? String(c[3] || '').toLowerCase() === r.email.toLowerCase()
          : dxNorm(c[0]) === dxNorm(r.name) && dxNorm(c[2]) === dxNorm(r.account)
      );
      return i < 0 ? undefined : i;
    },
    write(r, i, by) {
      const account = findAccountName(r.account) || r.account.trim();
      ensureAccount(account, by);
      let c;
      if (i === undefined) {
        c = [
          r.name.trim(),
          r.title || '',
          account,
          r.email || '',
          r.mobile || '',
          r.primary ? dxYes(r.primary) : false,
        ];
        S.contacts.push(c);
        i = S.contacts.length - 1;
      } else {
        c = S.contacts[i];
        c[0] = r.name.trim() || c[0];
        c[1] = r.title || c[1];
        c[2] = account || c[2];
        c[3] = r.email || c[3];
        c[4] = r.mobile || c[4];
        if (r.primary) c[5] = dxYes(r.primary);
      }
      if (c[5] && typeof applyPrimaryContact === 'function') applyPrimaryContact(i);
    },
  },
  leads: {
    label: 'Leads',
    one: 'lead',
    icon: 'person_search',
    fields: [
      {
        k: 'name',
        l: 'Name',
        req: true,
        syn: ['name', 'leadname', 'fullname', 'contactname', 'person', 'contact'],
      },
      {
        k: 'company',
        l: 'Company',
        req: true,
        syn: ['company', 'companyname', 'account', 'organisation', 'organization', 'business'],
      },
      { k: 'source', l: 'Source', syn: ['source', 'leadsource', 'channel', 'campaign'] },
      { k: 'status', l: 'Status', syn: ['status', 'leadstatus', 'stage'] },
    ],
    sample: [
      ['Anita Desai', 'Bluewave Logistics', 'Trade Show', 'New'],
      ['Karan Mehta', 'Greenfield Agro', 'Website', 'Working'],
    ],
    rows: () =>
      S.leads.map((l) => ({
        name: l[0] || '',
        company: l[1] || '',
        source: l[2] || '',
        status: l[3] || '',
      })),
    check(r) {
      if (!r.status) return [];
      const st = LEAD_STATUS.find((s) => s.toLowerCase() === r.status.trim().toLowerCase());
      if (st) {
        r.status = st;
        return [];
      }
      return [`Status must be one of: ${LEAD_STATUS.join(', ')}`];
    },
    dupKey: (r) => dxNorm(r.name) + '|' + dxNorm(r.company),
    existing(r) {
      const i = S.leads.findIndex(
        (l) => dxNorm(l[0]) === dxNorm(r.name) && dxNorm(l[1]) === dxNorm(r.company)
      );
      return i < 0 ? undefined : i;
    },
    write(r, i) {
      if (i === undefined)
        S.leads.unshift([r.name.trim(), r.company.trim(), r.source || 'Import', r.status || 'New']);
      else {
        const l = S.leads[i];
        l[2] = r.source || l[2];
        l[3] = r.status || l[3];
      }
    },
  },
};

// import state lives only in memory (never saved)
let DXS = { ent: 'contacts', mode: 'update', onlyProblems: false };
const dxEnt = () => DX[DXS.ent] || DX.contacts;
const dxStamp = () => new Date().toISOString().slice(0, 10);

function openImportExport(ent) {
  if (ent && DX[ent] && ent !== DXS.ent) DXS = { ent, mode: DXS.mode, onlyProblems: false };
  if (location.hash === '#data') render();
  else nav('data');
}
function dxButtons(ent) {
  return dxAllowed()
    ? `<button class="btn" onclick="openImportExport('${ent}')"><span class="ms">import_export</span>Import / Export</button>`
    : '';
}

// ---------- export & templates ----------
function dxExport(format) {
  const d = dxEnt(),
    rows = d.rows();
  if (!rows.length) return toast(`There are no ${d.label.toLowerCase()} to export`);
  downloadSheet(
    `ceph-crm-${DXS.ent}-${dxStamp()}.${format}`,
    [d.fields.map((f) => f.l), ...rows.map((r) => d.fields.map((f) => r[f.k] ?? ''))],
    format
  );
  toast(`${rows.length} ${rows.length === 1 ? d.one : d.label.toLowerCase()} exported`);
}
function dxTemplate(format) {
  const d = dxEnt();
  downloadSheet(
    `ceph-crm-${DXS.ent}-template.${format}`,
    [d.fields.map((f) => f.l), ...d.sample],
    format
  );
}

// ---------- reading a file ----------
async function dxLoad(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024)
    return toast('That file is over 10 MB. Split it into smaller files.');
  if (typeof DecompressionStream === 'undefined' && /\.xlsx?$/i.test(file.name))
    return toast(
      'This browser can’t read Excel files. Save the sheet as CSV, or use a current Chrome, Edge, Firefox or Safari.'
    );
  DXS.loading = true;
  render();
  try {
    const rows = await readSheetFile(file);
    if (rows.length < 2) throw new Error('empty');
    const headers = rows[0].map((h, i) => h || 'Column ' + colName(i));
    const body = rows.slice(1);
    if (body.length > DX_MAX_ROWS) throw new Error('big');
    DXS = {
      ent: DXS.ent,
      mode: DXS.mode,
      onlyProblems: false,
      fileName: file.name,
      headers,
      body,
      map: dxAutoMap(headers),
    };
  } catch (e) {
    DXS.loading = false;
    render();
    const why = {
      'old-xls':
        'Old .xls files can’t be read here. In Excel, use File → Save As → Excel Workbook (.xlsx) or CSV, then try again.',
      type: 'Choose an Excel (.xlsx) or CSV file.',
      empty: 'The file has no rows under the header row.',
      big: `The file has more than ${DX_MAX_ROWS.toLocaleString('en-IN')} rows. Split it into smaller files.`,
    }[e.message];
    return toast(
      why || 'This file couldn’t be read. Check it opens in Excel, or save it as CSV and try again.'
    );
  }
  render();
}
// demo files in public/samples: made-up data for trying the import
const dxDemoFile = () => `demo-${DXS.ent}.xlsx`;
async function dxLoadDemo() {
  try {
    const res = await fetch('/samples/' + dxDemoFile());
    if (!res.ok) throw new Error();
    dxLoad(new File([await res.blob()], dxDemoFile()));
  } catch (e) {
    toast('The demo file couldn’t be loaded');
  }
}
function dxAutoMap(headers) {
  const map = {},
    used = new Set(),
    hs = headers.map(dxNorm);
  dxEnt().fields.forEach((f) => {
    let i = hs.findIndex((h, j) => !used.has(j) && (h === dxNorm(f.l) || f.syn.includes(h)));
    if (i < 0)
      i = hs.findIndex(
        (h, j) => !used.has(j) && h && f.syn.some((s) => s.length > 3 && h.includes(s))
      );
    if (i >= 0) used.add(i), (map[f.k] = i);
  });
  return map;
}

// ---------- checking rows ----------
function dxAnalyse() {
  const d = dxEnt(),
    seen = {},
    out = [];
  DXS.body.forEach((cells, n) => {
    const r = {};
    d.fields.forEach(
      (f) => (r[f.k] = DXS.map[f.k] == null ? '' : String(cells[DXS.map[f.k]] ?? '').trim())
    );
    const errors = [];
    d.fields.filter((f) => f.req && !r[f.k]).forEach((f) => errors.push(`${f.l} is missing`));
    if (!errors.length) errors.push(...d.check(r));
    const warnings = d.warn && !errors.length ? d.warn(r) : [];
    let action = 'new',
      key;
    if (!errors.length) {
      const k = d.dupKey(r);
      if (seen[k] != null) errors.push(`Same ${d.one} as row ${seen[k] + 2} in this file`);
      else {
        seen[k] = n;
        key = d.existing(r);
        if (key !== undefined) action = DXS.mode === 'update' ? 'update' : 'skip';
      }
    }
    out.push({
      n: n + 2,
      r,
      cells,
      errors,
      warnings,
      action: errors.length ? 'error' : action,
      key,
    });
  });
  return out;
}
function dxImport() {
  if (!dxAllowed()) return;
  const d = dxEnt(),
    rows = dxAnalyse(),
    by = 'Imported by ' + roleNow().name,
    todo = rows.filter((x) => x.action === 'new' || x.action === 'update');
  if (!todo.length) return toast('There is nothing to import');
  // existing rows are found again at write time, so earlier rows in the same import count too
  todo.forEach((x) => d.write(x.r, x.action === 'update' ? d.existing(x.r) : undefined, by));
  save();
  DXS.result = {
    added: todo.filter((x) => x.action === 'new').length,
    updated: todo.filter((x) => x.action === 'update').length,
    skipped: rows.filter((x) => x.action === 'skip').length,
    errors: rows.filter((x) => x.action === 'error'),
  };
  toast(`${todo.length} ${todo.length === 1 ? d.one : d.label.toLowerCase()} imported`);
  render();
}
function dxErrorFile(format) {
  const errs = (DXS.result && DXS.result.errors) || dxAnalyse().filter((x) => x.action === 'error');
  downloadSheet(
    `ceph-crm-${DXS.ent}-rows-to-fix.${format}`,
    [
      [...DXS.headers, 'Problem'],
      ...errs.map((x) => [...DXS.headers.map((_, i) => x.cells[i] ?? ''), x.errors.join('; ')]),
    ],
    format
  );
}
function dxReset() {
  DXS = { ent: DXS.ent, mode: DXS.mode, onlyProblems: false };
  render();
}

// ---------- page ----------
V.data = () => {
  if (!dxAllowed())
    return '<div class="card p-5">Import and export is available to Admin and CEO.</div>';
  const d = dxEnt(),
    count = (k) => DX[k].rows().length;
  const tabs = `<div class="dx-tabs mb-4">${Object.entries(DX)
    .map(
      ([k, x]) =>
        `<button class="dx-tab ${k === DXS.ent ? 'on' : ''}" ${DXS.body && !DXS.result ? 'disabled title="Finish or cancel the current import first"' : ''} onclick="DXS={ent:'${k}',mode:DXS.mode,onlyProblems:false};render()"><span class="ms">${x.icon}</span>${x.label} <span class="mut">${count(k)}</span></button>`
    )
    .join('')}</div>`;
  const head = `<div class="mb-3"><h1 class="text-xl font-bold">Import & export</h1><p class="mut">Bring client data in from Excel or CSV, or download it. Files stay on this computer; nothing is uploaded.</p></div>`;
  let body;
  if (DXS.result) body = dxResultView();
  else if (DXS.body) body = dxMappingView();
  else body = dxStartView(d);
  return head + tabs + body;
};

function dxStartView(d) {
  const n = d.rows().length;
  return `<div class="grid lg:grid-cols-2 gap-4">
<section class="card p-5"><div class="flex items-center gap-2 mb-1"><span class="ms dx-ic">upload_file</span><h2 class="font-bold text-lg">Import ${d.label.toLowerCase()}</h2></div>
<p class="mut mb-3">Add new ${d.label.toLowerCase()} or update existing ones from a spreadsheet. The first row must be the column names.</p>
<label class="dx-drop ${DXS.loading ? 'busy' : ''}" ondragover="event.preventDefault();this.classList.add('over')" ondragleave="this.classList.remove('over')" ondrop="event.preventDefault();this.classList.remove('over');dxLoad(event.dataTransfer.files[0])">
<input type="file" accept=".xlsx,.csv,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" class="sr-only" onchange="dxLoad(this.files[0])">
<span class="ms">${DXS.loading ? 'hourglass_top' : 'cloud_upload'}</span><b>${DXS.loading ? 'Reading file…' : 'Drop an Excel or CSV file here'}</b><span class="mut">${DXS.loading ? '' : 'or <u>choose a file</u> · .xlsx or .csv, up to 10 MB'}</span></label>
<div class="mt-4"><div class="text-sm font-semibold mb-1">Columns</div><div class="flex flex-wrap gap-1">${d.fields.map((f) => `<span class="chip">${E(f.l)}${f.req ? ' *' : ''}</span>`).join('')}</div><p class="mut text-xs mt-1">* required. Column names don’t have to match exactly: “Company”, “Phone” or “GST No.” are recognised too.</p></div>
<div class="mt-3 text-sm">Need a starting point? Download a template: <a class="rep-link" onclick="dxTemplate('xlsx')">Excel</a> · <a class="rep-link" onclick="dxTemplate('csv')">CSV</a></div>
<div class="dx-demo mt-3"><span class="ms">science</span><div class="flex-1 text-sm"><b>Try it with demo data</b><div class="mut">${E(dxDemoFile())}: made-up ${d.label.toLowerCase()} with Indian names</div></div><button class="btn" onclick="dxLoadDemo()">Load demo file</button><a class="btn" href="/samples/${dxDemoFile()}" download title="Download the demo file" aria-label="Download the demo file"><span class="ms">download</span></a></div></section>
<section class="card p-5"><div class="flex items-center gap-2 mb-1"><span class="ms dx-ic">download</span><h2 class="font-bold text-lg">Export ${d.label.toLowerCase()}</h2></div>
<p class="mut mb-4">Download all <b style="color:var(--tx)">${n}</b> ${n === 1 ? d.one : d.label.toLowerCase()} with the same columns, ready to edit and import again.</p>
<div class="flex flex-wrap gap-2"><button class="btn btn-p" onclick="dxExport('xlsx')" ${n ? '' : 'disabled'}><span class="ms">table_view</span>Excel (.xlsx)</button><button class="btn" onclick="dxExport('csv')" ${n ? '' : 'disabled'}><span class="ms">description</span>CSV</button></div>
<p class="mut text-xs mt-4">Tip: export, edit the file in Excel or Google Sheets, then import it back. Matching ${d.label.toLowerCase()} are updated instead of added twice.</p></section></div>`;
}

function dxMappingView() {
  const d = dxEnt(),
    rows = dxAnalyse(),
    c = (a) => rows.filter((x) => x.action === a).length,
    toImport = c('new') + c('update'),
    missingReq = d.fields.filter((f) => f.req && DXS.map[f.k] == null);
  const opt = (k) =>
    `<option value="">— Don’t import —</option>` +
    DXS.headers
      .map(
        (h, i) =>
          `<option value="${i}" ${DXS.map[k] === i ? 'selected' : ''}>${colName(i)} · ${E(h)}</option>`
      )
      .join('');
  const mapping = d.fields
    .map((f) => {
      const ex =
        DXS.map[f.k] == null
          ? ''
          : (DXS.body.find((r) => r[DXS.map[f.k]]) || [])[DXS.map[f.k]] || '';
      return `<tr><td><b>${E(f.l)}</b>${f.req ? ' <span class="ai-bad">*</span>' : ''}</td><td><select class="inp" aria-label="Column for ${E(f.l)}" onchange="DXS.map['${f.k}']=this.value===''?null:+this.value;render()">${opt(f.k)}</select></td><td class="mut text-sm dx-ex">${ex ? E(ex) : '—'}</td></tr>`;
    })
    .join('');
  const chip = (a, label, tone) =>
    c(a) ? `<span class="chip ${tone}">${c(a)} ${label}</span>` : '';
  const list = rows
    .filter((x) => !DXS.onlyProblems || x.errors.length || x.warnings.length)
    .slice(0, 100);
  const status = (x) =>
    ({
      new: '<span class="chip ok">New</span>',
      update: '<span class="chip">Update</span>',
      skip: '<span class="chip">Skip · exists</span>',
      error: '<span class="chip er">Won’t import</span>',
    })[x.action];
  const preview = `<div class="card overflow-x-auto mt-3"><table><thead><tr><th>Row</th><th>Status</th>${d.fields.map((f) => `<th>${E(f.l)}</th>`).join('')}<th>Notes</th></tr></thead><tbody>${
    list
      .map(
        (x) =>
          `<tr class="${x.action === 'error' ? 'dx-err' : ''}"><td class="mut">${x.n}</td><td>${status(x)}</td>${d.fields.map((f) => `<td>${E(x.r[f.k] || '')}</td>`).join('')}<td class="text-xs">${[...x.errors.map((e) => `<div class="ai-bad">${E(e)}</div>`), ...x.warnings.map((w) => `<div class="mut">${E(w)}</div>`)].join('')}</td></tr>`
      )
      .join('') ||
    `<tr><td colspan="${d.fields.length + 3}" class="mut">No rows with problems.</td></tr>`
  }</tbody></table></div>${rows.length > list.length && !DXS.onlyProblems ? `<p class="mut text-xs mt-1">Showing the first ${list.length} of ${rows.length} rows.</p>` : ''}`;

  return `<div class="card p-4 mb-3 flex flex-wrap items-center gap-3"><span class="ms dx-ic">description</span><div class="flex-1"><b>${E(DXS.fileName)}</b><div class="mut text-sm">${rows.length} row${rows.length === 1 ? '' : 's'} · ${DXS.headers.length} columns</div></div><button class="btn" onclick="dxReset()"><span class="ms">close</span>Cancel</button></div>
<div class="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-4">
<section class="card p-4"><h2 class="font-bold mb-1">1. Match columns</h2><p class="mut text-sm mb-2">We matched what we could from your header row. Change any that are wrong.</p>
<table class="dx-map"><thead><tr><th>CRM field</th><th>Column in your file</th><th>Example</th></tr></thead><tbody>${mapping}</tbody></table></section>
<section class="card p-4"><h2 class="font-bold mb-1">2. Check and import</h2>
<fieldset class="mb-3"><legend class="text-sm mb-1">If a ${d.one} already exists in the CRM</legend>
<label class="flex items-center gap-2 text-sm"><input type="radio" name="dxmode" ${DXS.mode === 'update' ? 'checked' : ''} onchange="DXS.mode='update';render()"> Update it with the values from the file</label>
<label class="flex items-center gap-2 text-sm"><input type="radio" name="dxmode" ${DXS.mode === 'skip' ? 'checked' : ''} onchange="DXS.mode='skip';render()"> Skip it and keep what’s in the CRM</label></fieldset>
<div class="flex flex-wrap gap-2 mb-3">${chip('new', 'new', 'ok')}${chip('update', 'to update', '')}${chip('skip', 'skipped', '')}${chip('error', 'with problems', 'er')}</div>
${missingReq.length ? `<div class="qt-banner wr mb-3"><span class="ms">warning</span><div>Choose a column for ${missingReq.map((f) => '<b>' + E(f.l) + '</b>').join(' and ')}.</div></div>` : c('error') ? `<div class="qt-banner wr mb-3"><span class="ms">info</span><div>${c('error')} row${c('error') === 1 ? '' : 's'} won’t be imported. You can download them to fix after importing the rest.</div></div>` : ''}
<div class="flex flex-wrap gap-2"><button class="btn btn-p" onclick="dxImport()" ${toImport && !missingReq.length ? '' : 'disabled'}><span class="ms">upload</span>Import ${toImport} ${toImport === 1 ? d.one : d.label.toLowerCase()}</button></div></section></div>
<div class="flex items-center gap-3 mt-4"><h2 class="font-bold">Preview</h2><label class="flex items-center gap-2 text-sm"><input type="checkbox" ${DXS.onlyProblems ? 'checked' : ''} onchange="DXS.onlyProblems=this.checked;render()"> Show only rows with problems</label></div>${preview}`;
}

function dxResultView() {
  const d = dxEnt(),
    r = DXS.result,
    page = { accounts: 'accounts', contacts: 'contacts', leads: 'leads' }[DXS.ent];
  return `<section class="card p-6 max-w-2xl"><div class="flex items-center gap-3 mb-3"><span class="ms dx-done">task_alt</span><div><h2 class="font-bold text-lg">Import finished</h2><div class="mut">${E(DXS.fileName)}</div></div></div>
<div class="dx-stats"><div><b>${r.added}</b><span>added</span></div><div><b>${r.updated}</b><span>updated</span></div><div><b>${r.skipped}</b><span>skipped (already existed)</span></div><div class="${r.errors.length ? 'bad' : ''}"><b>${r.errors.length}</b><span>not imported</span></div></div>
${r.errors.length ? `<div class="qt-banner wr mt-3"><span class="ms">report</span><div>${r.errors.length} row${r.errors.length === 1 ? ' has' : 's have'} problems. Download ${r.errors.length === 1 ? 'it' : 'them'} with a <b>Problem</b> column, fix and import again: <a class="rep-link" onclick="dxErrorFile('xlsx')">Excel</a> · <a class="rep-link" onclick="dxErrorFile('csv')">CSV</a></div></div>` : ''}
<div class="flex flex-wrap gap-2 mt-4"><button class="btn btn-p" onclick="DXS={ent:'${DXS.ent}',mode:DXS.mode};nav('${page}')">View ${d.label.toLowerCase()}</button><button class="btn" onclick="dxReset()">Import another file</button></div></section>`;
}
