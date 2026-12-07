import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Home, Package, RotateCcw, User } from 'lucide-react';
import { Code, lineRange } from '../components/Code';
import { DEFAULTS, PRODUCTS, STATUS_TEXT, newStore, respond, total, type Method, type Order, type Phase, type Product, type Settings } from './server';

// ---------- what the request log keeps ----------
interface Entry {
  id: number;
  method: Method;
  path: string;
  body?: unknown;
  status: number;
  reply: unknown;
  phases: Phase[];
  start: number;
  end?: number;
  canceled?: boolean;
}

type Screen = 'shop' | 'product' | 'orders' | 'order' | 'account';
interface Account {
  name: string;
  orders: number;
  tips: string[];
}
interface View {
  screen: Screen;
  loading: boolean;
  /** failed status code */
  error?: number;
  data?: unknown;
  /** what to reload on "Try again" */
  param?: number;
}

class HttpError extends Error {
  constructor(public status: number) {
    super(String(status));
  }
}
const CANCELED = 'canceled';

const productOf = (id: number) => PRODUCTS.find((p) => p.id === id)!;
const money = (n: number) => `$${n.toFixed(2)}`;

// ---------- settings column ----------
type Option<K extends keyof Settings> = [Settings[K], string];

function Toggle<K extends keyof Settings>({ label, hint, name, options, settings, onChange }: { label: string; hint: string; name: K; options: Option<K>[]; settings: Settings; onChange: (s: Settings) => void }) {
  return (
    <div>
      <div className="text-[12px] font-bold">{label}</div>
      <div className="mt-1 flex rounded-lg border border-line bg-soft p-0.5">
        {options.map(([value, text]) => (
          <button
            key={value}
            aria-pressed={settings[name] === value}
            onClick={() => onChange({ ...settings, [name]: value })}
            className={`flex-1 rounded-md px-1.5 py-1 text-[11.5px] font-semibold ${settings[name] === value ? 'bg-accent text-white' : 'text-mute hover:text-ink'}`}
          >
            {text}
          </button>
        ))}
      </div>
      <div className="mt-1 text-[11px] leading-snug text-mute">{hint}</div>
    </div>
  );
}

// ---------- request log ----------
const PHASE_COLOR: Record<Phase['kind'], string> = { net: '#6366f1', queue: '#ef4444', server: '#10b981', db: '#f59e0b' };
const PHASE_NAME: Record<Phase['kind'], string> = { net: 'network', queue: 'waiting for a thread', server: 'your C#', db: 'database' };

function Waterfall({ entry, now }: { entry: Entry; now: number }) {
  const all = total(entry.phases);
  let left = (entry.end ?? now) - entry.start;
  return (
    <div className="flex h-1.5 overflow-hidden rounded-full bg-soft">
      {entry.phases.map((p, i) => {
        const filled = Math.max(0, Math.min(left, p.ms));
        left -= p.ms;
        return <div key={i} style={{ width: `${(filled / all) * 100}%`, background: PHASE_COLOR[p.kind] }} />;
      })}
    </div>
  );
}

const statusTone = (e: Entry) => (e.canceled ? 'text-mute' : !e.end ? 'text-accent' : e.status >= 400 ? 'text-rose-500' : 'text-emerald-500');
const statusLabel = (e: Entry) => (e.canceled ? 'canceled' : !e.end ? 'pending' : String(e.status));

function frontCode(e: Entry, s: Settings): { source: string; mark: string } {
  const url = `'${e.path}'`;
  if (s.frontend === 'sync')
    return {
      source: `const xhr = new XMLHttpRequest();
xhr.open('${e.method}', ${url}, false);   // false = synchronous
xhr.send();                    // the page is frozen on this line
render(JSON.parse(xhr.responseText));`,
      mark: e.end ? 'render(' : 'xhr.send()',
    };
  const options = e.method === 'GET' ? '{ signal }' : `{ method: '${e.method}', body }`;
  return {
    source: `setLoading(true);              // show a spinner
const res = await fetch(${url}, ${options});
setLoading(false);
if (!res.ok) return setError(res.status);
setData(await res.json());     // screen updates`,
    mark: !e.end ? 'await fetch' : e.status >= 400 ? '!res.ok' : 'setData',
  };
}

function userSees(e: Entry, s: Settings): string {
  if (e.canceled) return 'Nothing: they moved to another screen, so the app gave up on this answer. In ASP.NET Core the CancellationToken fires and the query can stop.';
  if (!e.end)
    return s.frontend === 'sync'
      ? 'A frozen page. No spinner can even be drawn, and taps get no reaction.'
      : e.method === 'GET'
        ? 'A loading state. The rest of the app still scrolls and responds.'
        : s.guard === 'on'
          ? 'The button says it is working and cannot be tapped twice. Everything else still responds.'
          : 'No sign that anything is happening, so an impatient user taps again.';
  if (e.status === 401) return '“Your session expired”, with a button to sign in again.';
  if (e.status === 403) return 'A message that they are not allowed to do that.';
  if (e.status >= 500) return 'A friendly error with “Try again”. No stack trace, no server details.';
  if (e.status === 202) return '“Preparing your invoice”. They can keep browsing while the server works in the background.';
  if (e.status === 201) return 'A confirmation with the new order number.';
  return 'The content appears.';
}

function Details({ entry, settings }: { entry: Entry; settings: Settings }) {
  const code = frontCode(entry, settings);
  const mark = lineRange(code.source, code.mark);
  const request = [`${entry.method} ${entry.path} HTTP/1.1`, 'Host: api.shop.example.com', 'Authorization: Bearer eyJhbGci…', ...(entry.body ? ['Content-Type: application/json', '', JSON.stringify(entry.body)] : [])].join('\n');
  const response = entry.canceled ? '(never read)' : !entry.end ? '… not here yet' : `HTTP/1.1 ${entry.status} ${STATUS_TEXT[entry.status]}\n\n${JSON.stringify(entry.reply, null, 1)}`;
  const label = 'mb-1 text-[10.5px] font-bold uppercase tracking-wider text-mute';
  const pre = 'rl-scroll mono max-h-40 overflow-auto rounded-lg bg-slate-900 p-2 text-[10.5px] leading-snug text-slate-200';
  return (
    <div className="space-y-3">
      <div>
        <div className={label}>What the user sees</div>
        <div className="text-[12.5px] leading-relaxed">{userSees(entry, settings)}</div>
      </div>
      <div>
        <div className={label}>Where the time goes</div>
        {entry.phases.map((p, i) => (
          <div key={i} className="flex items-baseline gap-2 text-[11.5px]">
            <i className="h-2 w-2 shrink-0 rounded-sm" style={{ background: PHASE_COLOR[p.kind] }} />
            <span className="min-w-0 flex-1">{p.label}</span>
            <span className="mono text-mute">{p.ms} ms</span>
          </div>
        ))}
      </div>
      <div>
        <div className={label}>Front-end code (simplified)</div>
        <Code source={code.source} marks={mark ? [mark] : []} className="rounded-lg border border-line" />
      </div>
      <div>
        <div className={label}>Request</div>
        <pre className={pre}>{request}</pre>
      </div>
      <div>
        <div className={label}>Response</div>
        <pre className={pre}>{response}</pre>
      </div>
    </div>
  );
}

// ---------- the tablet app ----------
const appBtn = 'rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-white hover:opacity-90 disabled:cursor-wait disabled:opacity-55';
const appBtn2 = 'rounded-lg border border-line px-3 py-2 text-[13px] font-semibold hover:border-accent';

function Skeleton() {
  return (
    <div className="animate-pulse space-y-2" aria-label="Loading">
      <div className="text-[12px] text-mute">Loading…</div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-14 rounded-xl bg-soft" />
      ))}
    </div>
  );
}

function Row({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl border border-line bg-panel p-3 text-left text-[13px] hover:border-accent">
      {children}
    </button>
  );
}

export function ClientView() {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [log, setLog] = useState<Entry[]>([]);
  const [picked, setPicked] = useState<number>();
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<View>({ screen: 'shop', loading: false });
  const [toast, setToast] = useState<string>();
  const [buying, setBuying] = useState(false);
  const [qty, setQty] = useState(1);
  const [taps, setTaps] = useState(0);
  const [likes, setLikes] = useState(0);
  const [invoices, setInvoices] = useState<Record<number, 'working' | 'done'>>({});

  const store = useRef(newStore());
  const nextEntry = useRef(1);
  const visit = useRef(0);
  const timers = useRef(new Set<number>());
  const pendingGets = useRef(new Map<number, () => void>());

  const later = useCallback((fn: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
    return t;
  }, []);

  /** the pretend fetch: logs the request and resolves when its trip is over */
  const call = useCallback(
    (method: Method, path: string, body?: unknown, cancellable = method === 'GET'): Promise<unknown> =>
      new Promise((resolve, reject) => {
        const r = respond(method, path, body, settingsRef.current, store.current);
        const id = nextEntry.current++;
        const entry: Entry = { id, method, path, body, status: r.status, reply: r.body, phases: r.phases, start: Date.now() };
        setLog((l) => [entry, ...l].slice(0, 30));
        setPicked(undefined);
        setNow(entry.start);
        const finish = (patch: Partial<Entry>) => setLog((l) => l.map((e) => (e.id === id ? { ...e, ...patch } : e)));
        const timer = later(() => {
          pendingGets.current.delete(id);
          r.commit?.();
          finish({ end: Date.now() });
          if (r.status >= 400) reject(new HttpError(r.status));
          else resolve(r.body);
        }, total(r.phases));
        if (cancellable)
          pendingGets.current.set(id, () => {
            clearTimeout(timer);
            finish({ end: Date.now(), canceled: true });
            reject(new Error(CANCELED));
          });
      }),
    [later],
  );

  const pending = log.filter((e) => !e.end).length;
  const frozen = settings.frontend === 'sync' && pending > 0;

  // animate the bars while something is in flight
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setNow(Date.now()), 80);
    return () => clearInterval(t);
  }, [pending]);

  useEffect(() => {
    if (!frozen) setTaps(0);
  }, [frozen]);

  const say = (text: string) => {
    setToast(text);
    later(() => setToast((t) => (t === text ? undefined : t)), 4000);
  };

  const load = async (screen: Screen, param?: number): Promise<unknown> => {
    if (screen === 'shop') return call('GET', '/api/products');
    if (screen === 'product') return call('GET', `/api/products/${param}`);
    if (screen === 'orders') return call('GET', '/api/orders');
    if (screen === 'order') return call('GET', `/api/orders/${param}`);
    // the account page needs three things
    const s = settingsRef.current;
    let me: unknown, orders: unknown, tips: unknown;
    if (s.parallel === 'all' && s.frontend === 'async') {
      [me, orders, tips] = await Promise.all([call('GET', '/api/me'), call('GET', '/api/orders'), call('GET', '/api/tips')]);
    } else {
      me = await call('GET', '/api/me');
      orders = await call('GET', '/api/orders');
      tips = await call('GET', '/api/tips');
    }
    return { name: (me as { name: string }).name, orders: (orders as Order[]).length, tips: tips as string[] } satisfies Account;
  };

  const open = async (screen: Screen, param?: number) => {
    // leaving a screen abandons its unfinished reads
    pendingGets.current.forEach((cancel) => cancel());
    pendingGets.current.clear();
    const mine = ++visit.current;
    setQty(1);
    // a synchronous page cannot repaint until the call returns, so the old screen stays up
    if (settingsRef.current.frontend === 'async') setView({ screen, param, loading: true });
    try {
      const data = await load(screen, param);
      if (mine === visit.current) setView({ screen, param, loading: false, data });
    } catch (e) {
      if (mine === visit.current && e instanceof HttpError) setView({ screen, param, loading: false, error: e.status });
    }
  };

  // The first visit loads the shop. The cleanup drops anything in flight, which also
  // covers React Strict Mode mounting everything twice during development.
  useEffect(() => {
    open('shop');
    return () => {
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      pendingGets.current.clear();
      setLog([]);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buy = async (p: Product) => {
    if (settingsRef.current.guard === 'on') setBuying(true);
    try {
      const order = (await call('POST', '/api/orders', { productId: p.id, quantity: qty })) as Order;
      say(`Order #${order.id} placed: ${qty} × ${p.name}`);
    } catch (e) {
      if (e instanceof HttpError) say(e.status === 401 ? 'Please sign in again to order.' : 'Your order did not go through. Try again.');
    }
    setBuying(false);
  };

  const remove = async (id: number) => {
    try {
      await call('DELETE', `/api/orders/${id}`);
    } catch (e) {
      if (e instanceof HttpError) say(e.status === 403 ? 'Only an admin can delete orders (403).' : `Could not delete (${e.status}).`);
    }
  };

  const invoice = async (id: number) => {
    setInvoices((v) => ({ ...v, [id]: 'working' }));
    const fail = () => {
      setInvoices(({ [id]: _, ...rest }) => rest);
      say('The invoice could not be prepared.');
    };
    try {
      const { jobId } = (await call('POST', `/api/orders/${id}/invoice`)) as { jobId: string };
      store.current.jobs[jobId] = 0;
      const poll = async () => {
        try {
          const job = (await call('GET', `/api/jobs/${jobId}`, undefined, false)) as { status: string };
          if (job.status !== 'done') return void later(poll, 1500);
          setInvoices((v) => ({ ...v, [id]: 'done' }));
          say(`Invoice for order #${id} is ready.`);
        } catch {
          fail();
        }
      };
      later(poll, 1500);
    } catch {
      fail();
    }
  };

  const signIn = async () => {
    const next: Settings = { ...settingsRef.current, session: 'valid' };
    settingsRef.current = next;
    setSettings(next);
    await call('POST', '/api/auth/login', { email: 'ana@example.com', password: '••••••' });
    open(view.screen, view.param);
  };

  const reset = () => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    pendingGets.current.clear();
    store.current = newStore();
    settingsRef.current = DEFAULTS;
    setSettings(DEFAULTS);
    setLog([]);
    setInvoices({});
    setBuying(false);
    setToast(undefined);
    setLikes(0);
    open('shop');
  };

  const shown = log.find((e) => e.id === picked) ?? log[0];

  const screenBody = () => {
    if (view.loading) return <Skeleton />;
    if (view.error)
      return (
        <div className="space-y-3 py-8 text-center">
          <div className="text-4xl">{view.error === 401 ? '🔒' : '⚠️'}</div>
          <div className="text-[14px] font-bold">{view.error === 401 ? 'Your session expired' : view.error === 404 ? 'We could not find that' : 'Something went wrong on our side'}</div>
          <button onClick={view.error === 401 ? signIn : () => open(view.screen, view.param)} className={appBtn}>
            {view.error === 401 ? 'Sign in again' : 'Try again'}
          </button>
        </div>
      );
    if (view.data === undefined) return null;

    if (view.screen === 'shop')
      return (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {(view.data as Product[]).map((p) => (
            <button key={p.id} onClick={() => open('product', p.id)} className="rounded-xl border border-line bg-panel p-3 text-center hover:border-accent">
              <div className="text-3xl">{p.emoji}</div>
              <div className="mt-1 text-[12.5px] font-semibold">{p.name}</div>
              <div className="text-[12px] text-mute">{money(p.price)}</div>
            </button>
          ))}
        </div>
      );

    if (view.screen === 'product') {
      const p = view.data as Product;
      return (
        <div className="space-y-3 text-center">
          <div className="text-6xl">{p.emoji}</div>
          <div className="text-[17px] font-bold">{p.name}</div>
          <div className="text-mute">{money(p.price)}</div>
          <div className="flex items-center justify-center gap-3">
            <button onClick={() => setQty((q) => Math.max(1, q - 1))} className={appBtn2} aria-label="Fewer">
              −
            </button>
            <span className="mono w-6 text-center">{qty}</span>
            <button onClick={() => setQty((q) => Math.min(9, q + 1))} className={appBtn2} aria-label="More">
              +
            </button>
          </div>
          <button onClick={() => buy(p)} disabled={buying} className={appBtn}>
            {buying ? 'Placing order…' : 'Buy now'}
          </button>
        </div>
      );
    }

    if (view.screen === 'orders') {
      const orders = view.data as Order[];
      return (
        <div className="space-y-2">
          {orders.map((o) => (
            <Row key={o.id} onClick={() => open('order', o.id)}>
              <span className="text-2xl">{productOf(o.productId).emoji}</span>
              <span className="flex-1">
                <b>Order #{o.id}</b>
                <span className="block text-[12px] text-mute">
                  {o.quantity} × {productOf(o.productId).name} · {o.status}
                </span>
              </span>
              <span className="mono">{money(o.total)}</span>
            </Row>
          ))}
        </div>
      );
    }

    if (view.screen === 'order') {
      const o = view.data as Order;
      const state = invoices[o.id];
      return (
        <div className="space-y-3">
          <div className="rounded-xl border border-line bg-panel p-3 text-[13px]">
            <div className="text-[16px] font-bold">Order #{o.id}</div>
            <div>
              {productOf(o.productId).emoji} {o.quantity} × {productOf(o.productId).name}
            </div>
            <div className="text-mute">
              {o.status} · {money(o.total)}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => invoice(o.id)} disabled={!!state} className={appBtn}>
              {state === 'working' ? 'Preparing invoice…' : state === 'done' ? 'Invoice ready ✓' : 'Get invoice'}
            </button>
            <button onClick={() => remove(o.id)} className={appBtn2}>
              Delete order
            </button>
          </div>
        </div>
      );
    }

    const a = view.data as Account;
    return (
      <div className="space-y-2.5 text-[13px]">
        <div className="rounded-xl border border-line bg-panel p-3">
          <b>Hi, {a.name}</b>
          <div className="text-mute">You have {a.orders} order(s).</div>
        </div>
        {a.tips.map((t) => (
          <div key={t} className="rounded-xl border border-line bg-panel p-3">
            {t}
          </div>
        ))}
      </div>
    );
  };

  const nav: [Screen, string, typeof Home][] = [
    ['shop', 'Shop', Home],
    ['orders', 'My orders', Package],
    ['account', 'Account', User],
  ];
  const section: Screen = view.screen === 'product' ? 'shop' : view.screen === 'order' ? 'orders' : view.screen;
  const common = { settings, onChange: setSettings };

  return (
    <div className="rl-scroll flex h-full flex-col gap-3 overflow-y-auto p-3 min-[1100px]:flex-row min-[1100px]:overflow-hidden">
      {/* conditions */}
      <aside className="rl-scroll order-3 shrink-0 space-y-3 rounded-2xl border border-line bg-panel p-3 min-[1100px]:order-1 min-[1100px]:w-[250px] min-[1100px]:overflow-y-auto">
        <div className="flex items-center justify-between">
          <b className="text-[13px]">Change the conditions</b>
          <button onClick={reset} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-accent hover:underline">
            <RotateCcw size={12} /> Reset
          </button>
        </div>
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-mute">Front end (React)</div>
        <Toggle {...common} label="How it calls the API" name="frontend" options={[['async', 'await fetch'], ['sync', 'Synchronous']]} hint="Synchronous calls freeze the page. Browsers discourage them; try one to see why." />
        <Toggle {...common} label="Account page: 3 requests" name="parallel" options={[['sequential', 'One by one'], ['all', 'Promise.all']]} hint="Promise.all is JavaScript’s Task.WhenAll." />
        <Toggle {...common} label="Disable button while waiting" name="guard" options={[['on', 'On'], ['off', 'Off']]} hint="Off: tap “Buy now” three times quickly, then check My orders." />
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-mute">Back end (ASP.NET Core)</div>
        <Toggle {...common} label="Server code" name="server" options={[['async', 'async'], ['blocking', 'Blocking']]} hint="On a quiet server the user cannot tell these apart. The response is identical." />
        <Toggle {...common} label="Other users" name="load" options={[['quiet', 'Quiet'], ['busy', 'Busy']]} hint="Busy + Blocking is where it hurts: watch for red waiting time." />
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-mute">Things that go wrong</div>
        <Toggle {...common} label="Network" name="network" options={[['fast', 'Fast'], ['slow', 'Slow']]} hint="A phone on a train." />
        <Toggle {...common} label="Database" name="database" options={[['up', 'Up'], ['down', 'Down']]} hint="The API answers 500." />
        <Toggle {...common} label="Sign-in token" name="session" options={[['valid', 'Valid'], ['expired', 'Expired']]} hint="The API answers 401." />
      </aside>

      {/* tablet */}
      <section className="order-1 flex min-h-[520px] min-w-0 shrink-0 items-center justify-center min-[1100px]:order-2 min-[1100px]:min-h-0 min-[1100px]:flex-1 min-[1100px]:shrink">
        <div className="rl-tablet">
          <div className="relative flex h-full flex-col overflow-hidden rounded-[18px] bg-bg">
            <header className="flex items-center gap-2 border-b border-line bg-panel px-3 py-2">
              {(view.screen === 'product' || view.screen === 'order') && (
                <button onClick={() => open(section)} aria-label="Back" className="grid h-7 w-7 place-items-center rounded-md hover:bg-soft">
                  <ArrowLeft size={16} />
                </button>
              )}
              <b className="text-[14px]">Shopfront</b>
              <span className="ml-auto flex items-center gap-1.5 text-[11px] text-mute" title="An animation that stops whenever the page is frozen">
                <i className={`rl-spin ${frozen ? 'paused' : ''}`} />
                {frozen ? 'frozen' : 'responsive'}
              </span>
              <button onClick={() => setLikes((n) => n + 1)} className="rounded-md border border-line px-2 py-0.5 text-[12px]" title="Tap while a request is in flight">
                ♥ {likes}
              </button>
            </header>
            <input className="mx-3 mt-2 rounded-lg border border-line bg-panel px-3 py-1.5 text-[12.5px] outline-none focus:border-accent" placeholder="Type here while something loads…" disabled={frozen} />
            <main className="rl-scroll min-h-0 flex-1 overflow-y-auto p-3">{screenBody()}</main>
            {toast && <div className="absolute inset-x-3 bottom-16 rounded-lg bg-slate-800 px-3 py-2 text-center text-[12.5px] text-white shadow-lg">{toast}</div>}
            <nav className="flex border-t border-line bg-panel">
              {nav.map(([screen, label, Icon]) => (
                <button key={screen} onClick={() => open(screen)} className={`flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold ${section === screen ? 'text-accent' : 'text-mute'}`}>
                  <Icon size={16} />
                  {label}
                </button>
              ))}
            </nav>
            {frozen && (
              <button onClick={() => setTaps((t) => t + 1)} className="absolute inset-0 flex cursor-wait items-start justify-center bg-transparent pt-24">
                <span className="rounded-lg bg-rose-600 px-3 py-2 text-[12px] font-semibold text-white shadow-lg">
                  Page frozen (simulated){taps > 0 && ` · ${taps} tap(s) ignored`}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* network log */}
      <aside className="order-2 flex shrink-0 flex-col overflow-hidden rounded-2xl border border-line bg-panel min-[1100px]:order-3 min-[1100px]:w-[360px]">
        <div className="border-b border-line px-3 py-2">
          <b className="text-[13px]">Requests the browser sent</b>
          <div className="mt-1 flex flex-wrap gap-x-3 text-[10.5px] text-mute">
            {(Object.keys(PHASE_COLOR) as Phase['kind'][]).map((k) => (
              <span key={k}>
                <i className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: PHASE_COLOR[k] }} />
                {PHASE_NAME[k]}
              </span>
            ))}
          </div>
        </div>
        <div className="rl-scroll max-h-44 shrink-0 overflow-y-auto border-b border-line">
          {log.map((e) => (
            <button key={e.id} onClick={() => setPicked(e.id)} className={`block w-full px-3 py-1.5 text-left ${shown?.id === e.id ? 'bg-accent/15' : 'hover:bg-soft'}`}>
              <div className="mono flex items-center gap-2 text-[11px]">
                <b className="w-12">{e.method}</b>
                <span className="min-w-0 flex-1 truncate">{e.path}</span>
                <span className={statusTone(e)}>{statusLabel(e)}</span>
                <span className="w-12 text-right text-mute">{(((e.end ?? now) - e.start) / 1000).toFixed(1)}s</span>
              </div>
              <div className="mt-1">
                <Waterfall entry={e} now={now} />
              </div>
            </button>
          ))}
          {!log.length && <div className="p-3 text-[12px] text-mute">Tap something in the app.</div>}
        </div>
        <div className="rl-scroll min-h-0 flex-1 overflow-y-auto p-3">{shown && <Details entry={shown} settings={settings} />}</div>
        <div className="border-t border-line px-3 py-1.5 text-[10.5px] leading-snug text-mute">Simulated: nothing leaves this page, and times are slowed so you can watch. In a real app, press F12 → Network.</div>
      </aside>
    </div>
  );
}
