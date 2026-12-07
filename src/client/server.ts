/**
 * A pretend shop backend for the User's View. Nothing leaves the page: it only decides
 * what a request would return and how long each part of the trip would take.
 */

export interface Settings {
  frontend: 'async' | 'sync';
  parallel: 'sequential' | 'all';
  guard: 'on' | 'off';
  server: 'async' | 'blocking';
  load: 'quiet' | 'busy';
  network: 'fast' | 'slow';
  database: 'up' | 'down';
  session: 'valid' | 'expired';
}

export const DEFAULTS: Settings = {
  frontend: 'async',
  parallel: 'sequential',
  guard: 'on',
  server: 'async',
  load: 'quiet',
  network: 'fast',
  database: 'up',
  session: 'valid',
};

export interface Product {
  id: number;
  name: string;
  price: number;
  emoji: string;
}

export const PRODUCTS: Product[] = [
  { id: 881, name: 'Desk lamp', price: 39.9, emoji: '💡' },
  { id: 882, name: 'Notebook', price: 8.5, emoji: '📓' },
  { id: 883, name: 'Headphones', price: 89, emoji: '🎧' },
  { id: 884, name: 'Coffee mug', price: 12, emoji: '☕' },
  { id: 885, name: 'Backpack', price: 54, emoji: '🎒' },
  { id: 886, name: 'House plant', price: 22, emoji: '🪴' },
];

export interface Order {
  id: number;
  productId: number;
  quantity: number;
  total: number;
  status: string;
}

export interface Store {
  orders: Order[];
  nextId: number;
  /** invoice jobs: how many times each has been asked about */
  jobs: Record<string, number>;
}

export const newStore = (): Store => ({
  orders: [{ id: 42, productId: 881, quantity: 1, total: 39.9, status: 'Shipped' }],
  nextId: 43,
  jobs: {},
});

export type Method = 'GET' | 'POST' | 'DELETE';

export interface Phase {
  kind: 'net' | 'queue' | 'server' | 'db';
  ms: number;
  label: string;
}

export interface Reply {
  status: number;
  body: unknown;
  phases: Phase[];
  /** applies the change once the server has done the work */
  commit?: () => void;
}

export const STATUS_TEXT: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  500: 'Internal Server Error',
};

/** invoice polls answered "working" before the file is ready */
export const POLLS = 2;

export function respond(method: Method, path: string, body: unknown, s: Settings, store: Store): Reply {
  const trip = s.network === 'slow' ? 1100 : 150;
  const queue = s.load === 'busy' ? (s.server === 'blocking' ? 4000 : 150) : 0;

  const done = (status: number, out: unknown, db: number, commit?: () => void): Reply => ({
    status,
    body: out,
    commit,
    phases: [
      { kind: 'net', ms: trip, label: 'Request travels to the server' },
      ...(queue ? [{ kind: 'queue' as const, ms: queue, label: s.server === 'blocking' ? 'Waiting for a free thread (all are blocked)' : 'Waiting for a free thread (barely)' }] : []),
      { kind: 'server', ms: 90, label: status === 401 ? 'Authentication fails; the controller never runs' : 'Middleware, controller, service' },
      ...(db ? [{ kind: 'db' as const, ms: db, label: status === 500 ? 'Database does not answer (timeout)' : 'Database / other service' }] : []),
      { kind: 'net', ms: trip, label: 'Response travels back' },
    ],
  });

  if (path === '/api/auth/login') return done(200, { token: 'eyJhbGci… (new)' }, 300);
  if (s.session === 'expired') return done(401, { title: 'Unauthorized', status: 401 }, 0);
  if (s.database === 'down') return done(500, { title: 'Something went wrong', status: 500 }, 2000);

  const [, , resource, id, action] = path.split('/'); // '', 'api', resource, id, action

  if (resource === 'products') {
    if (!id) return done(200, PRODUCTS, 450);
    const p = PRODUCTS.find((x) => x.id === Number(id));
    return p ? done(200, p, 350) : done(404, { title: 'Product not found', status: 404 }, 350);
  }
  if (resource === 'me') return done(200, { name: 'Ana', memberSince: 2024 }, 600);
  if (resource === 'tips') return done(200, ['Free shipping over $50', 'New plants on Friday'], 1100);
  if (resource === 'jobs') {
    const asked = (store.jobs[id] ?? 0) + 1;
    const ready = asked > POLLS;
    return done(200, ready ? { status: 'done', url: `/files/${id}.pdf` } : { status: 'working' }, 100, () => {
      store.jobs[id] = asked;
    });
  }
  if (resource === 'orders') {
    if (method === 'POST' && action === 'invoice') return done(202, { jobId: `invoice-${id}`, status: 'queued' }, 150);
    if (method === 'POST') {
      const { productId, quantity } = body as { productId: number; quantity: number };
      const p = PRODUCTS.find((x) => x.id === productId)!;
      const order = { id: store.nextId++, productId, quantity, total: Math.round(p.price * quantity * 100) / 100, status: 'Pending' };
      return done(201, order, 900, () => {
        store.orders = [order, ...store.orders];
      });
    }
    if (method === 'DELETE') return done(403, { title: 'Forbidden', status: 403 }, 0);
    if (!id) return done(200, store.orders, 700);
    const order = store.orders.find((o) => o.id === Number(id));
    return order ? done(200, order, 500) : done(404, { title: 'Order not found', status: 404 }, 500);
  }
  return done(404, { title: 'Not found', status: 404 }, 0);
}

export const total = (phases: Phase[]) => phases.reduce((sum, p) => sum + p.ms, 0);
