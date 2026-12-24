// Usage: node demo/seed-demo.mjs [API_URL] [ADMIN_USER] [ADMIN_PASSWORD]
// WIPES all business data (keeps users + workshops) and loads fake data for 2025-2026. Needs ALLOW_RESET=on in backend/.env (remove it afterwards).
// Asks for the login code (2nd step) in this window.
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const API = process.argv[2] || 'http://localhost:4000';
const D = JSON.parse(readFileSync(new URL('./demo-data.json', import.meta.url), 'utf8'));
let session = '';   // the session cookie
const DEMO_PASSWORD = 'Demo-' + randomBytes(6).toString('hex');   // temporary: every person sets an own one at the first login
async function call(path, method = 'GET', body) {
  const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(session ? { Cookie: session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const c = r.headers.getSetCookie().find(x => x.startsWith('tm_session=')); if (c) session = c.split(';')[0];
  const t = await r.text(); const j = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(j?.message ?? j)}\n${JSON.stringify(body)}`);
  return j;
}
const slug = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
const nn = v => (v === undefined || v === '' ? null : v);

// login: password, then the 6-digit code (authenticator app, Gmail or a backup code) typed in this window
{
  const r = await call('/auth/login', 'POST', { username: process.argv[3] || 'admin', password: process.argv[4] || 'admin123' });
  if (r.stage === 'done') { /* session cookie received */ }
  else if (r.stage === 'setup') { console.error('Bu ulanyjy üçin ikinji ädim heniz sazlanmadyk: ilki brauzerde bir gezek giriň (http://localhost:3000/login), soňra gaýtadan işlediň.'); process.exit(1); }
  else {
    const { createInterface } = await import('node:readline/promises');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    if (r.methods.includes('email') && !r.methods.includes('totp') && !r.sent) await call('/auth/code/send', 'POST', { ticket: r.ticket });
    const code = (await rl.question(r.methods.includes('totp') ? 'Programmadaky (Google Authenticator / Duo Mobile) 6 sanly kod: ' : `Gmail-e (${r.email}) gelen 6 sanly kod: `)).trim(); rl.close();
    await call('/auth/code/verify', 'POST', { ticket: r.ticket, code });
  }
}
console.log('Logged in. Wiping old data...');
await call('/admin/reset', 'POST');

// users (people accounts) + a boss
let users = await call('/users');
const ensureUser = async (fullName, username, role) => {
  if (!users.find(u => u.username === username)) await call('/users', 'POST', { fullName, username, role, password: DEMO_PASSWORD });
};
await ensureUser('Boss', 'boss', 'boss');
for (const name of Object.values(D.persons)) await ensureUser(name, slug(name), 'buyer');
users = await call('/users');
// every person: "Satyn alyjy" + the role of his workshop, so he only sees that workshop (Vepa: Gapy seh + Merkezi ofis; Ahmet also Nahar)
{
  const wsRole = name => [['ws-mebel', /mebel/i], ['ws-metal', /metal/i], ['ws-gapy', /gapy/i], ['ws-alyumin', /al[yý]umin/i], ['ws-merkezi', /merkezi/i], ['ws-gurlusyk', /gurlu/i]].find(([, re]) => re.test(name))?.[0];
  const extra = { 'Vepa Gurbanov': ['ws-merkezi'], 'Ahmet Nuryýew': ['nahar'] };
  for (const [ws, name] of Object.entries(D.persons)) { const u = users.find(x => x.fullName === name); if (u) await call(`/users/${u.id}`, 'PUT', { roles: ['buyer', wsRole(ws), ...(extra[name] || [])].filter(Boolean) }); }
}
const U = Object.fromEntries(users.map(u => [u.fullName, u.id]));
let acc = 0;   // every 5th money request goes to the personal account, every 8th receipt is paid from the personal account
const W = Object.fromEntries((await call('/workshops')).map(w => [w.name, w.id]));

const S = {}; for (const s of D.suppliers) S[s.name] = (await call('/suppliers', 'POST', s)).id;
const C = {}; for (const c of D.clients) C[c.name] = (await call('/clients', 'POST', c)).id;
const P = {};
for (const p of D.projects) P[p.name] = (await call('/projects', 'POST', { name: p.name, workshopId: W[p.workshop], clientId: C[p.client], status: p.status, price: p.price, currency: p.currency, orderDate: p.orderDate, dueDate: p.dueDate, doneDate: nn(p.doneDate), laborManat: p.laborManat, laborUsd: p.laborUsd })).id;
for (const a of D.assets) await call('/assets', 'POST', { name: a.name, inventoryNo: a.inventoryNo, kind: a.kind, workshopId: W[a.workshop], date: a.date, cost: a.cost, currency: a.currency, personId: U[a.person], status: a.status, place: a.place });
console.log('Master data done. Loading', D.timeline.length, 'events...');

const weekStart = d => { const t = Date.parse(d + 'T00:00:00Z'); const dow = (new Date(t).getUTCDay() + 6) % 7; return new Date(t - dow * 86400000).toISOString().slice(0, 10); };
const orderKeyOf = e => `${e.workshop}|${e.buyer}|${weekStart(e.requestDate)}`;
const orders = new Map();   // key -> { id, events }
for (const e of D.timeline) if (e.kind === 'purchase') { const k = orderKeyOf(e); if (!orders.has(k)) orders.set(k, { id: null, events: [], note: 'Hepdelik talap' }); orders.get(k).events.push(e); }
const itemId = {};
let n = 0;
for (const e of D.timeline) {
  if (e.kind === 'purchase') {
    // purchases are written as orders: one order per person, workshop and week, one receipt per supplier and day
    let og = orders.get(orderKeyOf(e));
    if (!og.id) {
      const evs = og.events; const first = evs.map(x => x.requestDate).sort()[0];
      const created = await call('/orders', 'POST', { workshopId: W[e.workshop], createdById: U[e.buyer], date: first, note: og.note,
        items: evs.map(x => ({ itemName: x.item, unit: x.unit, qty: x.qty, projectId: x.project ? P[x.project] : null, destWorkshopId: x.destWorkshop ? W[x.destWorkshop] : null, warehouseQty: x.destWorkshop ? null : x.warehouseQty })) });
      og.id = created.id; let pendingSeen = 0;
      for (let i = 0; i < evs.length; i++) {
        const x = evs[i]; const lid = created.lineIds[i]; x.lineId = lid;
        if (x.status === 'pending') { if (pendingSeen++ >= 2) await call(`/orders/items/${lid}/decision`, 'POST', { status: 'denied', reason: 'Býudjet ýok, soňra', date: x.confirmDate }); }
        else await call(`/orders/items/${lid}/decision`, 'POST', { status: 'confirmed', date: x.confirmDate });
      }
    }
    if (e.status === 'bought' && !e.done) {
      const bundle = og.events.filter(x => x.status === 'bought' && !x.done && x.supplier === e.supplier && x.purchaseDate === e.purchaseDate && x.payType === e.payType && x.currency === e.currency);
      const r = await call(`/orders/${og.id}/receipts`, 'POST', { supplierId: S[e.supplier], invoiceNo: bundle[0].invoice, date: e.purchaseDate, payType: e.payType, currency: e.currency, buyerId: U[e.buyer], payAccount: (++acc % 8 === 0 ? 'Şahsy' : 'Iş'),
        paid: e.payType === 'Nagt' ? 0 : bundle.reduce((t, x) => t + (x.paid || 0), 0),
        lines: bundle.map(x => ({ orderItemId: x.lineId, qty: x.qty, price: x.price, warehouseQty: x.destWorkshop ? undefined : x.warehouseQty })) });
      for (const x of bundle) { x.done = true; const it = r.items.find(i => i.orderItemId === x.lineId); if (it?.itemId) itemId[x.item + '|' + x.currency] = it.itemId; }
    }
  } else if (e.kind === 'pull') {
    await call('/purchases', 'POST', { itemId: itemId[e.item + '|' + e.currency], sourceWorkshopId: W[e.source], workshopId: W[e.workshop], qty: e.qty, warehouseQty: e.warehouseQty || null, projectId: e.project ? P[e.project] : null, buyerId: U[e.buyer], requestDate: e.date, purchaseDate: e.date });
  } else if (e.kind === 'issue') {
    await call('/issues', 'POST', { date: e.date, workshopId: W[e.workshop], itemId: itemId[e.item + '|' + e.currency], qty: e.qty, projectId: e.project ? P[e.project] : null, toWorkshopId: e.toWorkshop ? W[e.toWorkshop] : null, receiver: e.receiver });
  } else if (e.kind === 'money') {
    await call('/money-requests', 'POST', { requestDate: e.date, personId: U[e.person], workshopId: W[e.workshop], reason: e.reason, projectId: e.project ? P[e.project] : null, amount: e.amount, currency: e.currency, account: (++acc % 5 === 0 ? 'Şahsy' : 'Iş'), giver: e.giver, confirmed: e.confirmed, confirmDate: nn(e.confirmDate) });
  } else if (e.kind === 'supplierpay') {
    await call('/supplier-payments', 'POST', { date: e.date, supplierId: S[e.supplier], workshopId: W[e.workshop], amount: e.amount, currency: e.currency, personId: U[e.person], method: e.method });
  } else if (e.kind === 'clientpay') {
    await call('/client-payments', 'POST', { date: e.date, clientId: C[e.client], projectId: P[e.project], amount: e.amount, currency: e.currency, method: e.method });
  } else if (e.kind === 'wspay') {
    await call('/workshop-payments', 'POST', { date: e.date, fromWorkshopId: W[e.fromWorkshop], toWorkshopId: W[e.toWorkshop], amount: e.amount, currency: e.currency });
  }
  if (++n % 100 === 0) console.log(n, '/', D.timeline.length);
}

// ---- employees, attendance, advances (fake; salaries are Manat only) ----
{
  console.log('Loading employees...');
  let seed = 20261215; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)]; const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const FIRST = ['Merdan', 'Serdar', 'Kakamyrat', 'Myrat', 'Döwran', 'Resul', 'Arslan', 'Berdi', 'Orazmyrat', 'Gurbanmyrat', 'Aziz', 'Atamyrat', 'Maksat', 'Dowletmyrat', 'Annamyrat', 'Ruslan', 'Meret', 'Batyr', 'Yhlas', 'Nurmyrat', 'Jumamyrat', 'Hojamyrat', 'Selim', 'Rahym'];
  const LAST = ['Täçmyradow', 'Orazow', 'Rejepow', 'Atayew', 'Hydyrow', 'Berdiýew', 'Annaýew', 'Saparow', 'Meredow', 'Nurýagdyýew', 'Gurbanow', 'Hojaýew', 'Aşyrow', 'Çaryýew', 'Amanow', 'Durdyýew'];
  const POS = { 'Merkezi ofis': ['Buhgalter', 'Kassir', 'Menejer', 'Ofis işgäri'], 'Metal seh': ['Kebşirleýji', 'Slesar', 'Stanokçy', 'Kömekçi', 'Boýagçy'], 'Gapy seh': ['Kebşirleýji', 'Gapy ussasy', 'Boýagçy', 'Kömekçi', 'Oturdyjy'], 'Alýumin we aýna seh': ['Alýumin ussasy', 'Aýna ussasy', 'Oturdyjy', 'Kömekçi'], 'Mebel seh': ['Agaç ussasy', 'Mebel ýygnaýjy', 'Lak çekijisi', 'Kömekçi'], 'Gurluşyk proýektleri': ['Gurluşykçy', 'Ussa', 'Brigadir', 'Kömekçi', 'Işçi'] };
  const projOf = {}; for (const p of D.projects) if (p.status !== 'Ýatyryldy') (projOf[p.workshop] ||= []).push(P[p.name]);
  const people = Object.values(D.persons); const FROM = '2025-01-01', TO = '2026-12-14';
  const days = []; for (let t = Date.parse(FROM + 'T00:00:00Z'); t <= Date.parse(TO + 'T00:00:00Z'); t += 86400000) days.push(new Date(t).toISOString().slice(0, 10));
  const att = [], adv = [], emps0 = []; let count = 0;
  for (const [wname, wid] of Object.entries(W)) {
    const jobs = POS[wname] || ['Işgär']; const cnt = wname === 'Merkezi ofis' ? 4 : between(6, 8);
    for (let i = 0; i < cnt; i++) {
      const pos = jobs[i % jobs.length]; const kind = wname === 'Merkezi ofis' ? 'Aýlyk' : pick(['Aýlyk', 'Aýlyk', 'Günlük', 'Sagatlyk']);
      const rate = kind === 'Aýlyk' ? pick([3000, 3500, 4000, 4500, 5000, 6000]) : kind === 'Günlük' ? pick([120, 140, 160, 180]) : pick([12, 15, 18]);
      const start = between(0, 4) === 0 ? `2025-0${between(2, 6)}-01` : '2025-01-01';
      const e = await call('/employees', 'POST', { fullName: `${pick(FIRST)} ${pick(LAST)}`, position: pos, workshopId: wid, startDate: start, payType: kind, rate, normDays: null, normHours: 10, otCoef: pick([1, 1, 1.5]), phone: `+993 6${between(1, 5)} ${between(10, 99)}-${between(10, 99)}-${between(10, 99)}`, active: true });
      const overtimer = rnd() < 0.35;
      for (const d of days) {
        if (d < start) continue; const dow = new Date(d + 'T00:00:00Z').getUTCDay();
        if (kind !== 'Aýlyk' && dow === 0) { att.push({ employeeId: e.id, date: d, days: 0 }); continue; }   // Sunday off for daily/hourly workers
        const r = rnd();
        if (r < 0.018) att.push({ employeeId: e.id, date: d, days: pick([0, 0, 0.5]) });
        else if (overtimer && dow !== 0 && r > 0.93) att.push({ employeeId: e.id, date: d, days: 1, overtime: between(1, 4), projectId: projOf[wname] ? pick(projOf[wname]) : null });
      }
      // advances: about 1-2 per month
      for (let y = 2025; y <= 2026; y++) for (let m = 1; m <= 12; m++) {
        if (y === 2026 && m === 12) break; const k = between(0, 2);
        for (let j = 0; j < k; j++) { const d = `${y}-${String(m).padStart(2, '0')}-${String(between(3, 27)).padStart(2, '0')}`; if (d >= start) adv.push({ employeeId: e.id, date: d, amount: between(2, 12) * 50, ...(rnd() < 0.5 ? { givenBy: 'Boss' } : (() => { const who = pick(people); return { givenBy: who, givenById: U[who], account: rnd() < 0.2 ? 'Şahsy' : 'Iş' }; })()) }); }
      }
      emps0.push(e.id); count++;
    }
  }
  await call('/attendance/bulk', 'POST', { rows: att }); await call('/advances/bulk', 'POST', { rows: adv });
  // a few bonuses and deductions
  const adjRows = []; for (let i = 0; i < Math.min(12, count); i++) adjRows.push({ employeeId: emps0[i % emps0.length], kind: i % 3 === 0 ? 'Tutum' : 'Goşmaça', amount: between(1, 6) * 50, date: `2026-1${i % 2}-${String(between(2, 25)).padStart(2, '0')}`, note: i % 3 === 0 ? 'Zeper / jerime' : 'Goşmaça iş üçin baýrak' });
  for (const r of adjRows) await call('/employee-adjust', 'POST', r);
  console.log(`Employees: ${count}, attendance exceptions: ${att.length}, advances: ${adv.length}`);
}
console.log(`Done. New demo users (boss, vepa.gurbanov...) got the temporary password ${DEMO_PASSWORD}; users that already existed keep theirs.`);

// ---- project stages (tapgyrlar): spread evenly, then progress set so that some are fine, some slightly behind, some late ----
{
  console.log('Creating project stages...');
  let seed = 777; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const now = new Date().toISOString().slice(0, 10); const dn = d => Date.parse(d + 'T00:00:00Z') / 86400000;
  const addDays = (d, n) => new Date((dn(d) + n) * 86400000).toISOString().slice(0, 10);
  for (const pr of D.projects) {
    if (pr.status === 'Ýatyryldy' || !pr.dueDate) continue;
    const st = await call(`/projects/${P[pr.name]}/stages/generate`, 'POST', { start: pr.orderDate, end: pr.dueDate });
    for (const s of st) {
      let body;
      if (pr.status === 'Tamamlandy' || s.plannedEnd < now && rnd() < 0.8) body = { progress: 100, actualStart: s.plannedStart, actualEnd: addDays(s.plannedEnd, pr.status === 'Tamamlandy' ? (rnd() < 0.15 ? 2 : 0) : pick([0, 0, 1, 3])) };
      else if (s.plannedStart > now) body = { progress: 0 };
      else {
        const exp = Math.max(0, Math.min(100, ((dn(now) - dn(s.plannedStart) + 1) / (dn(s.plannedEnd) - dn(s.plannedStart) + 1)) * 100));
        body = { progress: Math.max(s.plannedEnd < now ? 60 : 5, Math.min(95, Math.round(exp + pick([0, 5, -5, 10, -25, -45])))) };
      }
      await call(`/projects/${P[pr.name]}/stages/${s.id}`, 'PUT', body);
    }
  }
}

// ---- overheads (goşmaçalar) and services (hyzmatlar) ----
{
  console.log('Creating overheads and services...');
  let seed = 4242; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const between = (a, b) => a + Math.floor(rnd() * (b - a + 1)); const pick = a => a[Math.floor(rnd() * a.length)];
  const wl = await call('/workshops'); const RENT = { 'Merkezi ofis': 6000, 'Metal seh': 9000, 'Gapy seh': 7500, 'Alýumin we aýna seh': 7000, 'Mebel seh': 6500, 'Gurluşyk proýektleri': 4000 };
  const now = new Date().toISOString().slice(0, 7);
  for (let y = 2025; y <= 2026; y++) for (let m = 1; m <= 12; m++) {
    const ym = `${y}-${String(m).padStart(2, '0')}`; if (ym > now) break; let tot = {};
    for (const w of wl) {
      const items = [['Arenda', RENT[w.name] || 5000, '05'], ['Gaz', between(300, 900), '12'], ['Tok (elektrik)', between(900, 2600), '14'], ['Suw', between(80, 200), '14']];
      if (rnd() < 0.3) items.push(['Goşmaça arenda', between(5, 12) * 100, '20']); if (rnd() < 0.15) items.push(['Barlag (tekshiriş)', between(2, 6) * 100, '22']); if (rnd() < 0.5) items.push(['Internet / telefon', between(100, 250), '10']);
      for (const [category, amount, dd] of items) { await call('/expenses', 'POST', { date: `${ym}-${dd}`, workshopId: w.id, kind: 'Goşmaça', category, title: category === 'Arenda' ? `${ym} aýlyk arenda` : '', amount, currency: 'Manat' }); tot[w.id] = (tot[w.id] || 0) + amount; }
      if (rnd() < 0.35) { const amount = between(3, 20) * 100; const cat = pick(['Enjama bejergi', 'Abatlaýyş', 'Ulag hyzmaty']); const open = D.projects.filter(p => p.workshop === w.name && p.status !== 'Ýatyryldy' && p.orderDate <= `${ym}-28`);
        const prj = open.length && rnd() < 0.7 ? P[pick(open).name] : null; await call('/expenses', 'POST', { date: `${ym}-${String(between(3, 27)).padStart(2, '0')}`, workshopId: w.id, kind: 'Hyzmat', category: cat, title: prj ? 'Proýekt üçin' : 'Seh enjamy', amount, currency: 'Manat', projectId: prj }); tot[w.id] += amount; }
    }
    for (const w of wl) await call('/money-requests', 'POST', { requestDate: `${ym}-01`, personId: U['Boss'], workshopId: w.id, reason: 'Aýlyk çykdajylar üçin', amount: Math.ceil(tot[w.id] / 500) * 500, currency: 'Manat', account: 'Iş', giver: 'Boss', confirmed: true, confirmDate: `${ym}-02` });
  }
}

// ---- foreign orders (Daşary ýurt) ----
{
  console.log('Creating foreign orders...');
  const F = {}; for (const f of [['Anadolu Çelik San.', 'Türkiýe', 'Stambul', 'Polat, profil, listler'], ['Guangzhou Hardware Co.', 'Hytaý', 'Guangzhou', 'Gulplar, ilmekler, furnitura'], ['Dubai Aluminium Trading', 'BAA', 'Dubaý', 'Alýumin profil, aýna']]) F[f[0]] = (await call('/foreign-factories', 'POST', { name: f[0], country: f[1], city: f[2], products: f[3] })).id;
  const W2 = (n) => W[n];
  for (const [d, amt] of [['2025-02-01', 40000], ['2025-08-01', 40000], ['2026-02-01', 50000], ['2026-09-01', 40000]]) await call('/foreign-cash', 'POST', { date: d, amount: amt, currency: 'USD', giver: 'Boss' });
  const projs = D.projects.filter(p => p.status !== 'Ýatyryldy');
  const orders = [
    ['Anadolu Çelik San.', '2025-03-05', '2025-05-02', 'Paýlandy', [['Polat list 3mm', 'tonna', 12, 780, 'Metal seh'], ['Profil 40x40', 'tonna', 8, 820, 'Metal seh'], ['Profil 20x20', 'tonna', 6, 840, 'Gapy seh']], 3500, 1800, 900],
    ['Guangzhou Hardware Co.', '2025-09-10', '2025-11-20', 'Paýlandy', [['Gapy gulpy', 'sany', 400, 6.5, 'Gapy seh'], ['Ilmek (petlýa)', 'sany', 1500, 1.2, 'Gapy seh'], ['Mebel furnitura toplumy', 'toplum', 300, 9, 'Mebel seh']], 2200, 1400, 600],
    ['Dubai Aluminium Trading', '2026-03-12', '2026-05-18', 'Paýlandy', [['Alýumin profil', 'tonna', 5, 3100, 'Alýumin we aýna seh'], ['Aýna 6mm', 'm²', 900, 14, 'Alýumin we aýna seh']], 3800, 2500, 1100],
    ['Anadolu Çelik San.', '2026-10-02', '2026-11-30', 'Geldi', [['Polat list 4mm', 'tonna', 10, 810, 'Metal seh'], ['Profil 60x40', 'tonna', 7, 830, 'Gurluşyk proýektleri']], 3000, 1700, 800],
    ['Guangzhou Hardware Co.', '2026-11-20', '2027-01-15', 'Ýolda', [['Elektrik gulplar', 'sany', 250, 11, 'Gapy seh'], ['Aýna ilmegi', 'sany', 800, 2.1, 'Alýumin we aýna seh']], 0, 0, 0],
    ['Dubai Aluminium Trading', '2026-12-05', '2027-02-10', 'Önümçilikde', [['Alýumin profil (ak)', 'tonna', 4, 3200, 'Alýumin we aýna seh']], 0, 0, 0],
  ];
  for (const [fac, date, arrive, status, lines, freight, customs, local] of orders) {
    const items = lines.map(([name, unit, qty, price, w]) => ({ name, unit, qty, price, destWorkshopId: W2(w) }));
    const total = items.reduce((t, i) => t + i.qty * i.price, 0); const arrived = ['Geldi', 'Paýlandy'].includes(status);
    const r = await call('/foreign-orders', 'POST', { factoryId: F[fac], date, status: arrived ? 'Geldi' : status, currency: 'USD', expectedDate: arrive, arrivalDate: arrived ? arrive : undefined, items, responsibleId: U['Boss'] });
    await call(`/foreign-orders/${r.id}/payments`, 'POST', { date, kind: 'Öňünden töleg', amount: Math.round(total * 0.3), currency: 'USD' });
    if (status !== 'Önümçilikde') await call(`/foreign-orders/${r.id}/payments`, 'POST', { date: arrived ? arrive : date, kind: 'Soňky töleg', amount: arrived ? Math.round(total * 0.7) : Math.round(total * 0.3), currency: 'USD' });
    if (freight) { await call(`/foreign-orders/${r.id}/payments`, 'POST', { date: arrive, kind: 'Ýol / kargo', amount: freight, currency: 'USD' }); await call(`/foreign-orders/${r.id}/payments`, 'POST', { date: arrive, kind: 'Gümrük', amount: customs, currency: 'USD' }); await call(`/foreign-orders/${r.id}/payments`, 'POST', { date: arrive, kind: 'Içerki gatnaw', amount: local, currency: 'USD' }); }
    if (status === 'Paýlandy') { const o = await call('/foreign-orders/' + r.id); for (const l of o.lines) {
      const prj = projs.find(p => p.workshop === lines.find(x => x[0] === l.name)[4] && p.orderDate <= arrive);
      const half = Math.floor(l.qty / 2); await call(`/foreign-orders/${r.id}/allocations`, 'POST', { itemId: l.id, qty: half, workshopId: l.destWorkshopId, date: arrive });
      await call(`/foreign-orders/${r.id}/allocations`, 'POST', prj ? { itemId: l.id, qty: l.qty - half, projectId: P[prj.name], date: arrive } : { itemId: l.id, qty: l.qty - half, workshopId: l.destWorkshopId, date: arrive }); } }
  }
}

// ---- Nahar (canteen) from October 2026: dishes, menus, head counts, food ordered through Talaplar, daily use ----
{
  console.log('Creating canteen (Nahar) data...');
  const today = new Date().toISOString().slice(0, 10);
  const day = (t) => new Date(t).toISOString().slice(0, 10); const DAY = 86400000;
  await call('/meals/defaults', 'POST', { update: true });
  await call('/meals/settings', 'PUT', { sponsor: W['Merkezi ofis'], start: '2026-10-01', awayRate: 30, offWeekdays: '7' });   // no cooking on Sundays
  await call('/employees', 'POST', { fullName: 'Ogulgerek Annaýewa', position: 'Aşpez', workshopId: W['Merkezi ofis'], startDate: '2025-01-10', payType: 'Aýlyk', rate: 3500, normDays: null, normHours: 10, otCoef: 1, active: true });
  for (const m of ['2026-10', '2026-11', '2026-12', '2027-01']) await call('/meals/menu/generate', 'POST', { month: m, replace: true });
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const bazar = (await call('/suppliers', 'POST', { name: 'Bazar (azyk önümleri)', phone: '', note: 'Aşhana üçin' })).id;
  // head-count changes: construction people on site, some montage trips
  for (let t = Date.parse('2026-10-01T00:00:00Z'); t <= Date.parse(today + 'T00:00:00Z'); t += DAY) {
    const d = day(t); if (new Date(t).getUTCDay() === 0) continue;
    if (Math.random() < 0.25) await call('/meals/counts', 'PUT', { date: d, workshopId: W['Gurluşyk proýektleri'], lunch: rnd(2, 5), dinner: rnd(0, 3), away: rnd(4, 9), note: 'Obýektde' });
    else if (Math.random() < 0.15) await call('/meals/counts', 'PUT', { date: d, workshopId: W['Gurluşyk proýektleri'], away: rnd(3, 8), note: 'Obýektde' });
    if (Math.random() < 0.1) await call('/meals/counts', 'PUT', { date: d, workshopId: W['Alýumin we aýna seh'], away: rnd(2, 4), note: 'Gurnama' });
  }
  const prods = await call('/meals/products');
  // every Monday: a Talap for the week's food -> boss confirms -> bought at the bazar (goes to the Nahar stock, not to Harytlar);
  // then each cooking day of that week writes what was used (planned +-5%)
  for (let t = Date.parse('2026-09-28T00:00:00Z'); t <= Date.parse(today + 'T00:00:00Z'); t += 7 * DAY) {
    const mon = day(Math.max(t, Date.parse('2026-10-01T00:00:00Z'))), sun = day(t + 6 * DAY);
    const need = await call(`/meals/needs?from=${mon}&to=${sun}`);
    const items = need.totals.filter(x => x.toBuy > 0).map(x => ({ itemName: x.name, unit: x.unit, qty: Math.ceil(x.toBuy * 1.1 * 10) / 10, meal: true, mealProductId: x.productId }));
    if (items.length) {
      const o = await call('/orders', 'POST', { workshopId: W['Merkezi ofis'], createdById: U['Boss'], date: mon, note: 'Nahar üçin hepdelik azyk', items });
      await call(`/orders/${o.id}/confirm`, 'POST', {});
      await call(`/orders/${o.id}/receipts`, 'POST', { date: mon, supplierId: bazar, currency: 'Manat', payType: 'Nagt', buyerId: U['Boss'],
        lines: items.map((x, i) => ({ orderItemId: o.lineIds[i], qty: x.qty, price: Math.round((prods.find(p => p.id === x.mealProductId)?.price || 10) * (0.9 + Math.random() * 0.2) * 100) / 100 })) });
    }
    for (let k = Date.parse(mon + 'T00:00:00Z'); k <= Date.parse(sun + 'T00:00:00Z') && k < Date.parse(today + 'T00:00:00Z'); k += DAY) {
      const d = day(k); if (new Date(k).getUTCDay() === 0) continue;
      const u = await call(`/meals/uses/day?date=${d}`);
      await call('/meals/uses/day', 'PUT', { date: d, items: u.items.filter(i => i.planned > 0).map(i => ({ productId: i.productId, qty: Math.round(i.planned * (0.95 + Math.random() * 0.08) * 1000) / 1000 })) });
    }
  }
  for (let t = Date.parse('2026-10-01T00:00:00Z'); t <= Date.parse(today + 'T00:00:00Z'); t += DAY) {
    const d = day(t);
    if (d.endsWith('-05')) await call('/meals/expenses', 'POST', { date: d, category: 'Gaz / ot', title: 'Gaz balonlary', amount: rnd(600, 900) });
    if (d.endsWith('-28')) await call('/meals/expenses', 'POST', { date: d, category: 'Ýoldaky nahar puly', title: 'Obýektdäki işgärlere nahar puly', amount: rnd(1500, 3000) });
  }
}
