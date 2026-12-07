import { ChevronRight, Cpu, Layers, MemoryStick, Play } from 'lucide-react';
import { Code, lineRange } from '../components/Code';
import { STACK_CODE, STACK_STEPS, type Side } from './stack';

const THREAD = {
  run: ['Running', 'border-emerald-500 bg-emerald-500/10'],
  blocked: ['Blocked (asleep)', 'border-rose-500 bg-rose-500/10'],
  free: ['Free, back in the pool', 'border-dashed border-line'],
  other: ['Serving request B', 'border-violet-500 bg-violet-500/10'],
} as const;

function Column({ title, tone, code, side }: { title: string; tone: string; code: string; side: Side }) {
  const [label, cls] = THREAD[side.thread];
  const mark = side.line ? lineRange(code, side.line) : undefined;
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-2 rounded-2xl border border-line bg-panel p-3">
      <h3 className={`text-[14px] font-bold ${tone}`}>{title}</h3>

      <div className={`rounded-xl border-[1.5px] p-2.5 transition-colors ${cls}`}>
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
          <Layers size={13} /> Thread 1’s call stack
          <span className="ml-auto normal-case tracking-normal">{label}</span>
        </div>
        {/* newest call on top */}
        <div className="flex min-h-[132px] flex-col justify-end gap-1">
          {side.stack.length ? (
            [...side.stack].reverse().map((f) => (
              <div key={f} className="mono rounded-md border border-line bg-panel px-2 py-1 text-[11.5px]">
                {f}
              </div>
            ))
          ) : (
            <div className="self-center py-8 text-[12px] text-mute">empty: nothing of request A is here</div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-line bg-soft p-2.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-mute">
          <MemoryStick size={13} /> Heap · saved “where I was”
        </div>
        <div className="flex min-h-[78px] flex-col gap-1">
          {side.heap.length ? (
            side.heap.map((h) => (
              <div key={h} className="mono rounded-md border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-[11px]">
                {h}
              </div>
            ))
          ) : (
            <span className="text-[12px] text-mute">nothing saved</span>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-line bg-soft p-2.5 text-[12px] leading-snug">
        <Cpu size={15} className="mt-0.5 shrink-0 text-accent" />
        <div className="min-h-8">
          <b>CPU core: </b>
          {side.cpu}
        </div>
      </div>

      <Code source={code} marks={mark ? [mark] : []} className="h-56 shrink-0 rounded-lg border border-line" />
    </section>
  );
}

export function StackView({ idx, onStart, onNext }: { idx: number; onStart: () => void; onNext: () => void }) {
  const step = STACK_STEPS[Math.max(0, idx)];
  const atEnd = idx === STACK_STEPS.length - 1;
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-line bg-panel p-3.5">
        {idx < 0 ? (
          <>
            <div className="text-[16px] font-bold">What does a function call look like inside the machine?</div>
            <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-mute">
              The same request, written twice: with regular methods and with async methods. A thread has a <b>call stack</b> (one frame per method that has not returned). A CPU <b>core</b> runs one thread at a
              time. In this example the C# needs about 0.1 ms of CPU and the database about 20 ms to answer.
            </p>
            <button onClick={onStart} className="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-semibold text-white hover:opacity-90">
              <Play size={14} /> Start
            </button>
          </>
        ) : (
          <div className="flex flex-wrap items-start gap-3">
            <span className="mono rounded-md bg-accent px-1.5 py-0.5 text-[10.5px] font-bold text-white">
              {idx + 1}/{STACK_STEPS.length}
            </span>
            <div className="min-w-60 flex-1">
              <div className="text-[14.5px] font-bold">{step.title}</div>
              <p className="mt-0.5 text-[13px] leading-relaxed">{step.what}</p>
            </div>
            {!atEnd && (
              <button onClick={onNext} className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-white hover:opacity-90">
                Next <ChevronRight size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 min-[900px]:flex-row">
        <Column title="Regular (synchronous) methods" tone="text-amber-600 dark:text-amber-300" code={STACK_CODE.sync} side={idx < 0 ? EMPTY : step.sync} />
        <Column title="async / await methods" tone="text-emerald-600 dark:text-emerald-400" code={STACK_CODE.async} side={idx < 0 ? EMPTY : step.async} />
      </div>
    </div>
  );
}

const EMPTY: Side = { stack: [], heap: [], thread: 'free', cpu: 'waiting for a request' };
