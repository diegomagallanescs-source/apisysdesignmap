/**
 * A tiny model of a .NET thread pool. Each request runs the same list of segments;
 * the engine records who holds which thread at every tick.
 */

export type Seg =
  /** C# executing on a thread */
  | { kind: 'cpu'; ticks: number; line: string; label: string }
  /** synchronous I/O: the thread waits */
  | { kind: 'block'; ticks: number; line: string; call: string }
  /** await: the thread is released while the calls are in flight */
  | { kind: 'await'; line: string; calls: { call: string; ticks: number }[] }
  /** .Result / .Wait(): the thread waits, and finishing the Task needs another thread */
  | { kind: 'result'; ticks: number; line: string; call: string }
  /** await Task.Run: CPU work queued back to the same pool */
  | { kind: 'offload'; ticks: number; line: string; label: string };

export interface Setup {
  threads: number;
  /** arrival tick of each request */
  arrivals: number[];
  program: Seg[];
}

export type ThreadState = 'idle' | 'run' | 'blocked' | 'work';

export interface ThreadView {
  id: number;
  state: ThreadState;
  req?: string;
  label?: string;
}

export interface Flight {
  req: string;
  call: string;
  left: number;
  total: number;
}

export type EventKind = 'arrive' | 'start' | 'resume' | 'await' | 'block' | 'unblock' | 'ioDone' | 'result' | 'resultReady' | 'complete' | 'offload' | 'work' | 'inject' | 'done';

export interface SimEvent {
  kind: EventKind;
  req?: string;
  thread?: number;
  /** thread the request was on before its await */
  from?: number;
  what?: string;
}

export interface Frame {
  threads: ThreadView[];
  queue: { req: string; why: string }[];
  flights: Flight[];
  done: string[];
  events: SimEvent[];
  /** text of the code lines that requests are currently sitting on */
  lines: string[];
}

export interface Run {
  frames: Frame[];
  /** ticks until the last response */
  total: number;
  /** average ticks from arrival to response */
  average: number;
  /** thread-ticks spent waiting and doing nothing */
  wasted: number;
  threads: number;
}

type Job = { req: Req; type: 'start' | 'resume' | 'work' | 'complete' };

interface Req {
  id: string;
  arrive: number;
  pc: number;
  finished?: number;
  lastThread?: number;
  /** thread frozen on .Result for this request */
  owner?: Thread;
}

interface Thread {
  id: number;
  state: ThreadState;
  job?: Job;
  left: number;
  lastBusy: number;
}

interface Pending {
  req: Req;
  call: string;
  ends: number;
  total: number;
  type: 'await' | 'block' | 'result';
}

/** ticks of starvation before the pool adds a thread */
const INJECT_AFTER = 3;

export function simulate({ threads: count, arrivals, program }: Setup): Run {
  const reqs: Req[] = arrivals.map((arrive, i) => ({ id: String.fromCharCode(65 + i), arrive, pc: 0 }));
  const threads: Thread[] = Array.from({ length: count }, (_, i) => ({ id: i + 1, state: 'idle', left: 0, lastBusy: -1 }));
  const queue: Job[] = [];
  let pending: Pending[] = [];
  const frames: Frame[] = [];
  let starved = 0;
  let wasted = 0;

  for (let t = 0; t < 80; t++) {
    const events: SimEvent[] = [];
    const free = (th: Thread) => {
      th.state = 'idle';
      th.job = undefined;
      th.lastBusy = t;
    };

    /** Run the segment at req.pc on thread th. */
    const enter = (th: Thread, req: Req) => {
      const seg = program[req.pc];
      req.lastThread = th.id;
      if (!seg) {
        req.finished = t;
        events.push({ kind: 'done', req: req.id, thread: th.id });
        free(th);
        return;
      }
      if (seg.kind === 'cpu') {
        th.state = 'run';
        th.job = { req, type: 'resume' };
        th.left = seg.ticks;
      } else if (seg.kind === 'await') {
        for (const c of seg.calls) pending.push({ req, call: c.call, ends: t + c.ticks, total: c.ticks, type: 'await' });
        events.push({ kind: 'await', req: req.id, thread: th.id, what: seg.calls.map((c) => c.call).join(', ') });
        free(th);
      } else if (seg.kind === 'offload') {
        queue.push({ req, type: 'work' });
        events.push({ kind: 'offload', req: req.id, thread: th.id, what: seg.label });
        free(th);
      } else {
        th.state = 'blocked';
        th.job = { req, type: 'resume' };
        if (seg.kind === 'result') req.owner = th;
        pending.push({ req, call: seg.call, ends: t + seg.ticks, total: seg.ticks, type: seg.kind });
        events.push({ kind: seg.kind, req: req.id, thread: th.id, what: seg.call });
      }
    };

    // new requests
    for (const req of reqs)
      if (req.arrive === t) {
        queue.push({ req, type: 'start' });
        events.push({ kind: 'arrive', req: req.id });
      }

    // CPU work that finished during the previous tick
    for (const th of threads) {
      if ((th.state !== 'run' && th.state !== 'work') || th.left > 0 || !th.job) continue;
      const { req, type } = th.job;
      if (type === 'complete') {
        const owner = req.owner!;
        req.owner = undefined;
        free(th);
        req.pc++;
        events.push({ kind: 'unblock', req: req.id, thread: owner.id });
        enter(owner, req);
      } else if (type === 'work') {
        free(th);
        req.pc++;
        queue.push({ req, type: 'resume' });
      } else {
        req.pc++;
        enter(th, req);
      }
    }

    // I/O that has come back
    const back = pending.filter((p) => p.ends <= t);
    pending = pending.filter((p) => p.ends > t);
    for (const p of back) {
      if (p.type === 'await') {
        // resume only once every call of this await has returned
        if (pending.some((o) => o.req === p.req) || queue.some((j) => j.req === p.req)) continue;
        p.req.pc++;
        queue.push({ req: p.req, type: 'resume' });
        events.push({ kind: 'ioDone', req: p.req.id, what: p.call });
      } else if (p.type === 'block') {
        const th = threads.find((x) => x.job?.req === p.req)!;
        events.push({ kind: 'unblock', req: p.req.id, thread: th.id });
        p.req.pc++;
        enter(th, p.req);
      } else {
        queue.push({ req: p.req, type: 'complete' });
        events.push({ kind: 'resultReady', req: p.req.id, what: p.call });
      }
    }

    // hand queued work to idle threads, least recently used first
    const dispatch = () => {
      while (queue.length) {
        const th = threads.filter((x) => x.state === 'idle').sort((a, b) => a.lastBusy - b.lastBusy || a.id - b.id)[0];
        if (!th) return;
        const job = queue.shift()!;
        const { req, type } = job;
        if (type === 'complete') {
          th.state = 'run';
          th.job = job;
          th.left = 1;
          events.push({ kind: 'complete', req: req.id, thread: th.id });
        } else if (type === 'work') {
          const seg = program[req.pc] as Extract<Seg, { kind: 'offload' }>;
          th.state = 'work';
          th.job = job;
          th.left = seg.ticks;
          events.push({ kind: 'work', req: req.id, thread: th.id, what: seg.label });
        } else {
          events.push({ kind: type, req: req.id, thread: th.id, from: req.lastThread });
          enter(th, req);
        }
      }
    };
    dispatch();

    // thread pool starvation: add a thread, slowly
    starved = queue.length && threads.every((x) => x.state !== 'idle') ? starved + 1 : 0;
    if (starved >= INJECT_AFTER && threads.some((x) => x.state === 'blocked')) {
      threads.push({ id: threads.length + 1, state: 'idle', left: 0, lastBusy: -1 });
      events.push({ kind: 'inject', thread: threads.length });
      starved = 0;
      dispatch();
    }

    const lineOf = (r: Req) => program[r.pc]?.line;
    const active = [...threads.filter((x) => x.job).map((x) => x.job!.req), ...pending.map((p) => p.req)];
    frames.push({
      threads: threads.map((th) => {
        const seg = th.job ? program[th.job.req.pc] : undefined;
        const label = !th.job
          ? undefined
          : th.job.type === 'complete'
            ? 'finishing the Task'
            : th.state === 'blocked'
              ? `waiting for ${(seg as { call: string }).call}`
              : (seg as { label?: string })?.label;
        return { id: th.id, state: th.state, req: th.job?.req.id, label };
      }),
      queue: queue.map((j) => ({ req: j.req.id, why: j.type === 'start' ? 'new' : j.type === 'resume' ? 'continue' : j.type === 'work' ? 'CPU work' : 'complete Task' })),
      flights: pending.map((p) => ({ req: p.req.id, call: p.call, left: p.ends - t, total: p.total })),
      done: reqs.filter((r) => r.finished !== undefined).map((r) => r.id),
      events,
      lines: [...new Set(active.map(lineOf).filter((l): l is string => !!l))],
    });

    if (reqs.every((r) => r.finished !== undefined)) break;

    for (const th of threads) {
      if (th.state === 'blocked') wasted++;
      if (th.state === 'run' || th.state === 'work') th.left--;
    }
  }

  const total = frames.length - 1;
  const average = reqs.reduce((sum, r) => sum + ((r.finished ?? total) - r.arrive), 0) / reqs.length;
  return { frames, total, average, wasted, threads: threads.length };
}
