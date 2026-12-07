import { Plus, RotateCcw, SlidersHorizontal, Stethoscope, X } from 'lucide-react';
import type { Hop, Insight, Knob, NetCfg, NsgRule, RouteRow, StepTable } from '../data/types';

const MARK: Record<string, string> = {
  allow: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold',
  deny: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold',
  pick: 'bg-accent/15 text-accent font-semibold',
};

/** Key/value details such as addresses or the 5-tuple. */
export function Facts({ items }: { items: [string, string][] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      {items.map(([k, v]) => (
        <div key={k} className="flex gap-2 border-b border-line px-2.5 py-1 text-[12px] last:border-b-0">
          <span className="w-[118px] shrink-0 text-mute">{k}</span>
          <span className="mono min-w-0 break-words text-ink">{v}</span>
        </div>
      ))}
    </div>
  );
}

const WIDTH: Record<string, string> = { Pri: 'w-[42px]', Port: 'w-[58px]', Act: 'w-[44px]', Source: 'w-[58px]' };

/** A rule / route table with the deciding row highlighted. */
export function TableView({ table }: { table: StepTable }) {
  return (
    <div>
      <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-mute">{table.title}</div>
      <div className="overflow-hidden rounded-lg border border-line">
        <table className="mono w-full table-fixed border-collapse text-[10.5px]">
          <thead>
            <tr className="bg-soft text-left text-mute">
              {table.cols.map((c, i) => (
                <th key={i} className={`px-1.5 py-1 font-semibold ${WIDTH[c] ?? ''}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i} className={`border-t border-line ${r.mark ? MARK[r.mark] : r.dim ? 'text-mute opacity-55' : 'text-ink'}`}>
                {r.cells.map((c, j) => (
                  <td key={j} className="px-1.5 py-1 align-top [overflow-wrap:anywhere]">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note && <div className="mt-1 text-[10.5px] italic text-mute">{table.note}</div>}
    </div>
  );
}

export function LogView({ lines, title = 'Log entries (synthetic)' }: { lines: string[]; title?: string }) {
  return (
    <div>
      <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-mute">{title}</div>
      <div className="mono space-y-1 overflow-x-auto rounded-lg bg-slate-900 p-2 text-[10px] leading-snug text-slate-200">
        {lines.map((l, i) => (
          <div key={i} className="whitespace-pre-wrap break-all">
            {l}
          </div>
        ))}
      </div>
    </div>
  );
}

const KIND: Record<string, string> = {
  without: 'border-slate-400/60 text-slate-600 dark:text-slate-300 data-[on=true]:bg-slate-500 data-[on=true]:text-white',
  bad: 'border-amber-500/60 text-amber-700 dark:text-amber-300 data-[on=true]:bg-amber-500 data-[on=true]:text-white',
  good: 'border-emerald-500/60 text-emerald-700 dark:text-emerald-300 data-[on=true]:bg-emerald-600 data-[on=true]:text-white',
  alt: 'border-violet-500/60 text-violet-700 dark:text-violet-300 data-[on=true]:bg-violet-600 data-[on=true]:text-white',
};

/** One-click configuration switches for the current scenario. */
export function Knobs({ knobs, cfg, onCfg, onReset }: { knobs: Knob[]; cfg: NetCfg; onCfg: (c: NetCfg, restart?: boolean) => void; onReset: () => void }) {
  return (
    <div className="space-y-2.5 rounded-xl border border-violet-500/40 bg-violet-500/[0.07] p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-300">
        <SlidersHorizontal size={13} /> Change the configuration
        <button onClick={onReset} title="Reset this scenario’s configuration" className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] normal-case tracking-normal hover:bg-violet-500/20">
          <RotateCcw size={11} /> Reset
        </button>
      </div>
      {knobs.map((k) => {
        const current = cfg.opts[k.key] ?? k.options[0].value;
        return (
          <div key={k.key}>
            <div className="text-[12px] font-semibold">{k.label}</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {k.options.map((o) => (
                <button
                  key={o.value}
                  data-on={current === o.value}
                  onClick={() => {
                    const base = o.apply ? o.apply(cfg) : cfg;
                    onCfg({ ...base, opts: { ...base.opts, [k.key]: o.value } }, true);
                  }}
                  className={`rounded-lg border bg-panel px-2.5 py-1 text-[11.5px] font-semibold transition hover:brightness-110 ${KIND[o.kind ?? 'alt']}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <div className="text-[11px] text-mute">The simulation is recomputed from these settings. The run restarts so you can follow the packet again.</div>
    </div>
  );
}

let seq = 0;
const uid = () => `u${Date.now().toString(36)}${seq++}`;

/** Editable NSG (or firewall) rule list. The simulation reads these rules directly. */
export function RuleEditor({ title, rules, fw, hit, onChange }: { title: string; rules: NsgRule[]; fw?: boolean; hit?: string; onChange: (r: NsgRule[]) => void }) {
  const set = (id: string, change: Partial<NsgRule>) => onChange(rules.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const sorted = [...rules].sort((a, b) => a.priority - b.priority);
  return (
    <div className="rounded-xl border border-line bg-soft p-2.5">
      <div className="flex items-center text-[11px] font-bold uppercase tracking-wider text-mute">
        {title}
        <button
          onClick={() =>
            onChange([...rules, { id: uid(), name: 'Custom rule', priority: Math.min(4000, Math.max(100, ...rules.map((r) => r.priority + 10))), dir: 'In', src: '*', dst: '*', proto: 'TCP', port: '443', action: 'Deny' }])
          }
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-line bg-panel px-1.5 py-0.5 text-[10.5px] normal-case tracking-normal text-ink hover:border-accent"
        >
          <Plus size={11} /> Add rule
        </button>
      </div>
      <div className="mt-2 space-y-1.5">
        {sorted.length === 0 && <div className="text-[11.5px] text-mute">No custom rules. Only the default rules below apply.</div>}
        {sorted.map((r) => (
          <div key={r.id} className={`rounded-lg border bg-panel p-1.5 ${hit === r.id ? (r.action === 'Allow' ? 'border-emerald-500 ring-2 ring-emerald-500/30' : 'border-rose-500 ring-2 ring-rose-500/30') : 'border-line'}`}>
            <div className="flex items-center gap-1">
              <input className="rl-in w-[52px]" type="number" min={100} max={4096} value={r.priority} title="Priority (lower number wins)" onChange={(e) => set(r.id, { priority: Number(e.target.value) })} />
              {!fw && (
                <select className="rl-in" value={r.dir} title="Direction" onChange={(e) => set(r.id, { dir: e.target.value as NsgRule['dir'] })}>
                  <option value="In">In</option>
                  <option value="Out">Out</option>
                </select>
              )}
              <select className="rl-in" value={r.proto} title="Protocol" onChange={(e) => set(r.id, { proto: e.target.value as NsgRule['proto'] })}>
                <option>Any</option>
                <option>TCP</option>
                <option>UDP</option>
              </select>
              <input className="rl-in w-[64px] flex-1" value={r.port} title="Destination port: 443, 80-90, * …" onChange={(e) => set(r.id, { port: e.target.value })} />
              <select
                className={`rl-in font-bold ${r.action === 'Allow' ? '!text-emerald-600 dark:!text-emerald-400' : '!text-rose-600 dark:!text-rose-400'}`}
                value={r.action}
                title="Action"
                onChange={(e) => set(r.id, { action: e.target.value as NsgRule['action'] })}
              >
                <option>Allow</option>
                <option>Deny</option>
              </select>
              <button onClick={() => onChange(rules.filter((x) => x.id !== r.id))} title="Delete rule" className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-mute hover:bg-rose-500/15 hover:text-rose-500">
                <X size={13} />
              </button>
            </div>
            <div className="mt-1 flex items-center gap-1">
              <input className="rl-in flex-1" value={r.src} title="Source: CIDR, IP, *, VirtualNetwork, Internet" onChange={(e) => set(r.id, { src: e.target.value })} />
              <span className="text-[11px] text-mute">→</span>
              <input className="rl-in flex-1" value={r.dst} title="Destination: CIDR, IP, *, VirtualNetwork, Internet" onChange={(e) => set(r.id, { dst: e.target.value })} />
            </div>
            <div className="mt-0.5 truncate text-[10px] text-mute">{r.name}</div>
          </div>
        ))}
      </div>
      <div className="mono mt-2 rounded-lg border border-dashed border-line px-2 py-1.5 text-[10px] leading-relaxed text-mute">
        {fw ? (
          <>65500 · Default: deny everything else</>
        ) : (
          <>
            Default rules (always present, cannot be deleted)
            <br />
            In: 65000 Allow VirtualNetwork → VirtualNetwork · 65001 Allow AzureLoadBalancer · 65500 Deny all
            <br />
            Out: 65000 Allow VirtualNetwork → VirtualNetwork · 65001 Allow → Internet · 65500 Deny all
          </>
        )}
      </div>
      <div className="mt-1.5 text-[11px] text-mute">Lower priority number = evaluated first. Edit a value and the simulated connection is re-evaluated immediately.</div>
    </div>
  );
}

const HOPS: Hop[] = ['VirtualAppliance', 'VnetLocal', 'Internet', 'None'];

/** Editable user-defined routes of one route table. */
export function RouteEditor({ title, routes, onChange }: { title: string; routes: RouteRow[]; onChange: (r: RouteRow[]) => void }) {
  const set = (id: string, change: Partial<RouteRow>) => onChange(routes.map((r) => (r.id === id ? { ...r, ...change } : r)));
  return (
    <div className="rounded-xl border border-line bg-soft p-2.5">
      <div className="flex items-center text-[11px] font-bold uppercase tracking-wider text-mute">
        {title}
        <button
          onClick={() => onChange([...routes, { id: uid(), prefix: '0.0.0.0/0', hop: 'VirtualAppliance', ip: '10.0.4.4' }])}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-line bg-panel px-1.5 py-0.5 text-[10.5px] normal-case tracking-normal text-ink hover:border-accent"
        >
          <Plus size={11} /> Add route
        </button>
      </div>
      <div className="mt-2 space-y-1.5">
        {routes.length === 0 && <div className="text-[11.5px] text-mute">No user-defined routes. The subnet uses Azure’s default (system) routes only.</div>}
        {routes.map((r) => (
          <div key={r.id} className="flex items-center gap-1 rounded-lg border border-line bg-panel p-1.5">
            <input className="rl-in w-[104px]" value={r.prefix} title="Address prefix (CIDR)" onChange={(e) => set(r.id, { prefix: e.target.value })} />
            <select className="rl-in min-w-0 flex-1" value={r.hop} title="Next hop type" onChange={(e) => set(r.id, { hop: e.target.value as Hop })}>
              {HOPS.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
            {r.hop === 'VirtualAppliance' && <input className="rl-in w-[84px]" value={r.ip ?? ''} title="Next hop IP address" onChange={(e) => set(r.id, { ip: e.target.value })} />}
            <button onClick={() => onChange(routes.filter((x) => x.id !== r.id))} title="Delete route" className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-mute hover:bg-rose-500/15 hover:text-rose-500">
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
      <div className="mt-1.5 text-[11px] text-mute">User-defined routes override default routes with the same or a shorter prefix. They change where packets go, not whether they are permitted.</div>
    </div>
  );
}

const ROWS: [keyof Insight, string][] = [
  ['expected', 'Expected network behaviour'],
  ['actual', 'Actual behaviour'],
  ['cause', 'Configuration that caused the difference'],
  ['symptoms', 'Application symptoms'],
  ['troubleshoot', 'How an engineer troubleshoots it'],
  ['soc', 'What a SOC analyst investigates'],
  ['tradeoffs', 'Architecture trade-offs'],
];

/** Production troubleshooting and security notes for a scenario. */
export function InsightCard({ insight }: { insight: Insight }) {
  return (
    <div className="space-y-2.5 rounded-xl border border-line bg-soft p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
        <Stethoscope size={13} /> Troubleshooting &amp; security insights
      </div>
      {ROWS.map(([key, label]) => (
        <div key={key}>
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-mute">{label}</div>
          <div className="text-[12.5px] leading-relaxed">{insight[key] as string}</div>
        </div>
      ))}
      {insight.log && <LogView lines={insight.log} />}
    </div>
  );
}
