import { useMemo } from 'react';
import { ChevronRight, Database, Lightbulb, Play, Server } from 'lucide-react';
import { Code, lineRange } from '../components/Code';
import { simulate, type Frame, type SimEvent, type ThreadState } from './engine';
import { GUIDE } from './guide';
import { ASYNC_SCENARIOS, type AsyncScenario } from './scenarios';
import { StackView } from './StackView';
import { WhenView } from './WhenView';

export type AsyncTab = 'stack' | 'sim' | 'when' | 'guide';

const TABS: [AsyncTab, string][] = [
  ['stack', '1 · Function calls & CPU'],
  ['sim', '2 · Server simulator'],
  ['when', '3 · When to use it'],
  ['guide', '4 · Keyword guide'],
];

export interface AsyncState {
  scenarioId: string;
  variant: 0 | 1;
  /** position in the server simulator */
  idx: number;
  /** position in the function-call walkthrough */
  stackIdx: number;
  tab: AsyncTab;
}

export const ASYNC_START: AsyncState = { scenarioId: ASYNC_SCENARIOS[0].id, variant: 0, idx: -1, stackIdx: -1, tab: 'stack' };

export const asyncScenario = (id: string): AsyncScenario => ASYNC_SCENARIOS.find((s) => s.id === id) ?? ASYNC_SCENARIOS[0];

export const asyncRun = (s: AsyncScenario, variant: 0 | 1) => simulate({ threads: s.threads, arrivals: s.arrivals, program: s.variants[variant].program });

const REQ_COLOR = ['#3b82f6', '#8b5cf6', '#06b6d4', '#d946ef', '#10b981', '#f97316'];
const colorOf = (req: string) => REQ_COLOR[(req.charCodeAt(0) - 65) % REQ_COLOR.length];

const STATE_TEXT: Record<ThreadState, string> = { idle: 'Free', run: 'Running', blocked: 'Blocked', work: 'CPU work' };

function describe(e: SimEvent): string {
  const t = `Thread ${e.thread}`;
  switch (e.kind) {
    case 'arrive':
      return `Request ${e.req} arrives.`;
    case 'start':
      return `${t} picks up request ${e.req}.`;
    case 'resume':
      return `${t} continues ${e.req} on the line after the await${e.from && e.from !== e.thread ? ` (it started on Thread ${e.from})` : ''}.`;
    case 'await':
      return `${e.req} reaches await (${e.what}). ${t} goes back to the pool; nothing is holding a thread for ${e.req}.`;
    case 'block':
      return `${e.req} makes a blocking call. ${t} stops and waits for ${e.what}, doing nothing.`;
    case 'unblock':
      return `The result for ${e.req} is ready and ${t}, frozen until now, carries on.`;
    case 'ioDone':
      return `The reply for ${e.req} arrives. The rest of its method is queued for any free thread.`;
    case 'result':
      return `.Result: ${t} freezes until ${e.req}’s Task is finished.`;
    case 'resultReady':
      return `${e.req}’s data has arrived, but a thread is needed to finish the Task.`;
    case 'complete':
      return `${t} runs the completion of ${e.req}’s Task.`;
    case 'offload':
      return `Task.Run: ${e.req}’s work is queued back to the same pool and ${t} is released.`;
    case 'work':
      return `${t} starts ${e.what} for ${e.req}.`;
    case 'inject':
      return `Work is queued and every thread is stuck, so the pool slowly adds ${t}.`;
    case 'done':
      return `${e.req} is finished: response sent.`;
  }
}

function quiet(f: Frame): string {
  const blocked = f.threads.filter((t) => t.state === 'blocked').length;
  if (blocked === f.threads.length)
    return f.queue.length ? `Nothing can move: every thread is waiting, and ${f.queue.length} item(s) sit in the queue.` : 'Every thread is waiting. The CPU is idle, yet the server could not accept another request right now.';
  if (f.threads.every((t) => t.state === 'idle')) return 'All threads are free. The waiting happens in the network and the database, not on your server.';
  return 'Work continues.';
}

function headline(f: Frame): string {
  const has = (k: SimEvent['kind']) => f.events.some((e) => e.kind === k);
  if (has('inject')) return 'The pool adds a thread';
  if (has('result')) return 'A thread freezes on .Result';
  if (has('resultReady')) return 'Data is back, but who will handle it?';
  if (has('block')) return 'A thread is stuck waiting';
  if (has('await')) return 'await releases the thread';
  if (has('offload')) return 'Work is handed to another thread';
  if (has('ioDone') || has('resume')) return 'The method resumes';
  if (has('done')) return 'Response sent';
  if (has('start')) return 'A request gets a thread';
  return 'Time passes';
}

function Chip({ req, note }: { req: string; note?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-panel px-1.5 py-0.5 text-[11.5px]">
      <b className="grid h-4 w-4 place-items-center rounded text-[10px] text-white" style={{ background: colorOf(req) }}>
        {req}
      </b>
      {note && <span className="text-mute">{note}</span>}
    </span>
  );
}

function Box({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-line bg-soft/60 p-2.5 ${className}`}>
      <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-mute">{title}</div>
      {children}
    </div>
  );
}

interface Props {
  state: AsyncState;
  onChange: (change: Partial<AsyncState>) => void;
  onStart: () => void;
  onNext: () => void;
}

export function AsyncView({ state, onChange, onStart, onNext }: Props) {
  const scenario = asyncScenario(state.scenarioId);
  const runs = useMemo(() => [asyncRun(scenario, 0), asyncRun(scenario, 1)], [scenario]);
  const run = runs[state.variant];
  const variant = scenario.variants[state.variant];
  const idx = Math.min(state.idx, run.frames.length - 1);
  const frame: Frame = idx >= 0 ? run.frames[idx] : { threads: Array.from({ length: scenario.threads }, (_, i) => ({ id: i + 1, state: 'idle' })), queue: [], flights: [], done: [], events: [], lines: [] };
  const atEnd = idx === run.frames.length - 1;
  const marks = frame.lines.map((l) => lineRange(variant.code, l)).filter((m): m is [number, number] => !!m);
  // keep the timeline the same width for both versions so they can be compared
  const columns = Math.max(runs[0].frames.length, runs[1].frames.length);

  const tabs = (
    <div className="flex w-max max-w-full shrink-0 overflow-x-auto rounded-lg border border-line bg-soft p-0.5">
      {TABS.map(([id, label]) => (
        <button
          key={id}
          onClick={() => onChange({ tab: id })}
          className={`h-8 whitespace-nowrap rounded-md px-3 text-[12.5px] font-semibold ${state.tab === id ? 'bg-panel text-accent shadow' : 'text-mute hover:text-ink'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (state.tab !== 'sim') {
    return (
      <div className="rl-scroll h-full overflow-y-auto p-3">
        <div className="mx-auto max-w-[1200px] space-y-3">
          {tabs}
          {state.tab === 'stack' && <StackView idx={state.stackIdx} onStart={onStart} onNext={onNext} />}
          {state.tab === 'when' && <WhenView />}
          {state.tab === 'guide' &&
            GUIDE.map((section) => (
              <section key={section.title}>
                <h2 className="mb-2 mt-2 text-[15px] font-bold">{section.title}</h2>
                <div className="grid gap-3 lg:grid-cols-2">
                  {section.cards.map((c) => (
                    <article key={c.title} className="flex min-w-0 flex-col rounded-xl border border-line bg-panel p-3">
                      <h3 className="mono text-[13px] font-bold text-accent">{c.title}</h3>
                      <p className="mb-2 mt-1 text-[12.5px] leading-relaxed">{c.text}</p>
                      <Code source={c.code} className="mt-auto rounded-lg border border-line" />
                    </article>
                  ))}
                </div>
              </section>
            ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      {tabs}
      <div className="rl-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto min-[1100px]:flex-row min-[1100px]:overflow-hidden">
        {/* code */}
        <section className="flex shrink-0 flex-col overflow-hidden rounded-2xl border border-line bg-panel min-[1100px]:w-[32%] min-[1100px]:max-w-[480px]">
          <div className="flex gap-1.5 border-b border-line p-2">
            {scenario.variants.map((v, i) => (
              <button
                key={v.label}
                onClick={() => onChange({ variant: i as 0 | 1, idx: -1 })}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-[12.5px] font-semibold ${
                  i !== state.variant
                    ? 'border-line text-mute hover:text-ink'
                    : v.kind === 'good'
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : v.kind === 'bad'
                        ? 'border-amber-600 bg-amber-600 text-white'
                        : 'border-violet-600 bg-violet-600 text-white'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <div className="mono border-b border-line bg-soft px-3 py-1.5 text-[11px]">C# · highlighted = where requests are right now</div>
          <Code source={variant.code} marks={marks} className="max-h-72 min-[1100px]:max-h-none min-[1100px]:flex-1" />
        </section>

        {/* the server */}
        <section className="rl-scroll flex min-w-0 shrink-0 flex-col gap-3 min-[1100px]:flex-1 min-[1100px]:shrink min-[1100px]:overflow-y-auto">
          <div className="rounded-2xl border border-emerald-500/40 bg-panel p-3">
            <div className="mb-2 flex items-center gap-2 text-[12.5px] font-bold">
              <Server size={15} className="text-emerald-500" /> Cloud server · one ASP.NET Core process
            </div>
            <Box title="Queue · waiting for a thread" className="mb-2">
              <div className="flex min-h-6 flex-wrap gap-1.5">
                {frame.queue.length ? frame.queue.map((q, i) => <Chip key={i} req={q.req} note={q.why} />) : <span className="text-[12px] text-mute">empty</span>}
              </div>
            </Box>
            <Box title="Thread pool" className="mb-2">
              <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
                {frame.threads.map((t) => (
                  <div key={t.id} className={`rl-thread t-${t.state}`}>
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>Thread {t.id}</span>
                      <span className="uppercase tracking-wide">{STATE_TEXT[t.state]}</span>
                    </div>
                    <div className="mt-1.5 flex min-h-8 items-center gap-1.5 text-[11.5px] leading-tight">
                      {t.req ? (
                        <>
                          <Chip req={t.req} />
                          <span>{t.label}</span>
                        </>
                      ) : (
                        <span className="text-mute">ready for work</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Box>
            <Box title="Responses sent">
              <div className="flex min-h-6 flex-wrap gap-1.5">
                {frame.done.length ? frame.done.map((r) => <Chip key={r} req={r} note="200 OK" />) : <span className="text-[12px] text-mute">none yet</span>}
              </div>
            </Box>
          </div>

          <div className="rounded-2xl border border-amber-500/40 bg-panel p-3">
            <div className="mb-2 flex items-center gap-2 text-[12.5px] font-bold">
              <Database size={15} className="text-amber-500" /> Elsewhere · database and other services (I/O in flight)
            </div>
            <div className="min-h-8 space-y-1.5">
              {frame.flights.length ? (
                frame.flights.map((f, i) => (
                  <div key={i} className="flex items-center gap-2 text-[11.5px]">
                    <Chip req={f.req} />
                    <span className="w-28 shrink-0 truncate">{f.call}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-soft">
                      <div className="h-full rounded-full bg-amber-500 transition-all duration-500" style={{ width: `${((f.total - f.left + 1) / f.total) * 100}%` }} />
                    </div>
                  </div>
                ))
              ) : (
                <span className="text-[12px] text-mute">nothing in flight</span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-panel p-3">
            <div className="mb-2 text-[12.5px] font-bold">Timeline · what each thread did, tick by tick</div>
            <div className="rl-scroll overflow-x-auto pb-1">
              <div className="grid w-max gap-1" style={{ gridTemplateColumns: `62px repeat(${columns}, 26px)` }}>
                <span />
                {Array.from({ length: columns }, (_, i) => (
                  <span key={i} className={`mono text-center text-[10px] ${i === idx ? 'font-bold text-accent' : 'text-mute'}`}>
                    {i + 1}
                  </span>
                ))}
                {Array.from({ length: run.threads }, (_, row) => (
                  <div key={row} className="contents">
                    <span className="self-center text-[11px] text-mute">Thread {row + 1}</span>
                    {Array.from({ length: columns }, (_, i) => {
                      const cell = i <= idx ? run.frames[i]?.threads[row] : undefined;
                      return (
                        <button
                          key={i}
                          disabled={i >= run.frames.length}
                          onClick={() => onChange({ idx: i })}
                          title={cell ? `${STATE_TEXT[cell.state]}${cell.req ? ` · request ${cell.req}` : ''}` : undefined}
                          className={`rl-cell c-${cell ? cell.state : 'none'} ${i === idx ? 'now' : ''}`}
                          style={{ ['--c' as string]: cell?.req ? colorOf(cell.req) : undefined }}
                        >
                          {cell?.req}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-mute">
              <span>
                <i className="rl-key c-run" /> running your code (letter = request)
              </span>
              <span>
                <i className="rl-key c-blocked" /> blocked (waiting, wasted)
              </span>
              <span>
                <i className="rl-key c-idle" /> free
              </span>
            </div>
          </div>
        </section>

        {/* explanation */}
        <aside className="rl-scroll shrink-0 space-y-3 rounded-2xl border border-line bg-panel p-4 min-[1100px]:w-[300px] min-[1100px]:overflow-y-auto xl:w-[340px]">
          <div>
            <div className="text-[17px] font-bold leading-tight">{scenario.question}</div>
            {idx < 0 && <p className="mt-1.5 text-[13px] leading-relaxed text-mute">{scenario.intro}</p>}
          </div>

          {idx < 0 ? (
            <button onClick={onStart} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-semibold text-white hover:opacity-90">
              <Play size={14} /> Start
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="mono rounded-md bg-accent px-1.5 py-0.5 text-[10.5px] font-bold text-white">
                  {idx + 1}/{run.frames.length}
                </span>
                <span className="text-[14px] font-bold leading-snug">{headline(frame)}</span>
              </div>
              <ul className="space-y-1.5 text-[13px] leading-relaxed">
                {frame.events.length ? frame.events.map((e, i) => <li key={i}>{describe(e)}</li>) : <li>{quiet(frame)}</li>}
              </ul>
              {!atEnd && (
                <button onClick={onNext} className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-white hover:opacity-90">
                  Next <ChevronRight size={14} />
                </button>
              )}
            </div>
          )}

          {atEnd && (
            <div className="flex gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-2.5 text-[12.5px] leading-relaxed">
              <Lightbulb size={14} className="mt-0.5 shrink-0 text-amber-500" />
              <div>{scenario.takeaway}</div>
            </div>
          )}

          <div>
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-mute">Side by side (simulated ticks)</div>
            <table className="w-full table-fixed border-collapse overflow-hidden text-[12px]">
              <thead>
                <tr className="text-left text-mute">
                  <th className="w-[38%] py-1 font-semibold" />
                  {scenario.variants.map((v, i) => (
                    <th key={v.label} className={`py-1 font-semibold ${i === state.variant ? 'text-accent' : ''}`}>
                      {v.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ['All done after', (r) => `${r.total}`],
                    ['Average response', (r) => r.average.toFixed(1)],
                    ['Thread time wasted', (r) => `${r.wasted}`],
                    ['Threads needed', (r) => `${r.threads}`],
                  ] as [string, (r: (typeof runs)[number]) => string][]
                ).map(([label, value]) => (
                  <tr key={label} className="border-t border-line">
                    <td className="py-1 text-mute">{label}</td>
                    {runs.map((r, i) => (
                      <td key={i} className="mono py-1">
                        {value(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1.5 text-[10.5px] italic leading-snug text-mute">A simplified model for learning. Real thread pools have many more threads and waits measured in milliseconds.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
