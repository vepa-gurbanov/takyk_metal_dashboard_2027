export const PAGES = ['dashboard', 'orders', 'purchases', 'money-requests', 'warehouse', 'workshop-payments', 'suppliers', 'supplier-payments', 'projects', 'clients', 'client-payments', 'assets', 'reports', 'employees', 'cashboxes', 'products', 'expenses', 'foreign', 'meals'];
export const ACTIONS = ['view', 'add', 'edit', 'delete', 'confirm'];
export type Perms = Record<string, string[]>;

const make = (base: string[], extra: string[] = [], extraPages: string[] = []): Perms =>
  Object.fromEntries(PAGES.map(p => [p, extraPages.includes(p) ? [...base, ...extra] : [...base]]));

export const DEFAULT_ROLES: { key: string; name: string; perms: Perms }[] = [
  { key: 'admin', name: 'Administrator', perms: make(ACTIONS) },
  { key: 'boss', name: 'Boss (tassyklaýar)', perms: make(ACTIONS) },
  { key: 'buyer', name: 'Satyn alyjy', perms: make(['view', 'add', 'edit']) },
  { key: 'manager', name: 'Seh başlygy', perms: make(['view'], ['add', 'edit'], ['orders', 'purchases', 'money-requests', 'warehouse', 'projects', 'assets', 'meals']) },
  { key: 'accountant', name: 'Buhgalter', perms: (() => { const p = make(['view'], ['add', 'edit'], ['money-requests', 'supplier-payments', 'client-payments', 'workshop-payments', 'employees']); p['cashboxes'] = ['view', 'confirm']; p['expenses'] = ['view', 'add', 'edit']; p['meals'] = ['view', 'add', 'edit']; return p; })() },
  { key: 'foreign', name: 'Daşary ýurt jogapkäri', perms: (() => { const p = make([]); p['foreign'] = ['view', 'add', 'edit', 'delete']; p['dashboard'] = ['view']; p['warehouse'] = ['view']; p['products'] = ['view']; return p; })() },
  { key: 'viewer', name: 'Diňe görmek', perms: make(['view']) },
];
for (const r of DEFAULT_ROLES) if (!['admin', 'boss', 'foreign'].includes(r.key)) r.perms['foreign'] = [];   // foreign orders: head office / foreign role only
/** one role per workshop (+ Nahar). key, name, how to find the workshop by name */
export const WORKSHOP_ROLES: [string, string, RegExp][] = [
  ['ws-mebel', 'Mebel seh', /mebel/i], ['ws-metal', 'Metal seh', /metal/i], ['ws-gapy', 'Gapy seh', /gapy/i], ['ws-alyumin', 'Alýumin seh', /al[yý]umin/i],
  ['ws-merkezi', 'Merkezi ofis', /merkezi/i], ['ws-gurlusyk', 'Gurluşyk', /gurlu/i], ['nahar', 'Nahar', /merkezi/i],
];
export const workshopRolePerms = (key: string): Perms => {
  if (key === 'nahar') { const p = make([]); p['meals'] = ['view', 'add', 'edit', 'delete']; p['orders'] = ['view', 'add', 'edit']; p['purchases'] = ['view']; p['suppliers'] = ['view']; return p; }
  const p = make(['view'], ['add', 'edit'], ['orders', 'purchases', 'money-requests', 'warehouse', 'projects', 'assets', 'employees', 'expenses', 'supplier-payments', 'client-payments', 'workshop-payments']);
  p['foreign'] = []; p['meals'] = []; return p;
};
export const parsePerms = (s: string): Perms => { try { return JSON.parse(s) || {}; } catch { return {}; } };
