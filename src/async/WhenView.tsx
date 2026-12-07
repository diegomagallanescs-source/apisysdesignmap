import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Code } from '../components/Code';

type Answer = 'async' | 'regular';

const QUIZ: { task: string; answer: Answer; why: string }[] = [
  { task: 'Look up an order in the database', answer: 'async', why: 'The database is another machine. You are waiting, not computing.' },
  { task: 'Add tax to a price', answer: 'regular', why: 'Pure CPU, finished in nanoseconds. There is nothing to wait for.' },
  { task: 'Charge a card through a payment company’s API', answer: 'async', why: 'An HTTP call across the internet can take seconds.' },
  { task: 'Copy an Order entity into an OrderDto', answer: 'regular', why: 'It only moves values around in memory.' },
  { task: 'Save an uploaded photo to cloud storage', answer: 'async', why: 'Writing over the network or to disk is I/O.' },
  { task: 'Sort 500 items you already have in a list', answer: 'regular', why: 'The CPU has to do the work either way.' },
  { task: 'Wait 2 seconds before trying again', answer: 'async', why: 'await Task.Delay frees the thread; Thread.Sleep would hold it.' },
  { task: 'Resize a huge image inside a web API', answer: 'regular', why: 'CPU-bound: async adds nothing. If it is slow, hand it to a background worker and reply 202 Accepted.' },
];

const TOGETHER = `// REGULAR: only computes. Callable from anywhere.
public decimal AddTax(decimal price) => price * 1.08m;

// ASYNC: waits for something, so it returns a Task.
public async Task<decimal> GetTotalAsync(int id, CancellationToken ct)
{
    var order = await repo.FindAsync(id, ct);   // async calls async: await it
    return AddTax(order!.Total);                // async calls regular: just call it
}

// THE TRAP: a regular method that needs an async result
public decimal GetTotal(int id) =>
    GetTotalAsync(id, default).Result;          // blocks. Make the caller async instead`;

const FLOW: [string, string][] = [
  ['Does it wait for something outside your code (database, HTTP, file, queue, timer)?', 'Yes → async, and await the library’s …Async method.'],
  ['No, it computes. Is it quick?', 'Yes → a regular method. This is most of your code.'],
  ['It computes for a long time, on a server?', 'Regular method, moved to a background worker or queue so the request does not sit there.'],
  ['It computes for a long time, in a desktop or mobile app?', 'await Task.Run(...) so the screen does not freeze.'],
];

export function WhenView() {
  const [picked, setPicked] = useState<Record<number, Answer>>({});
  const right = QUIZ.filter((q, i) => picked[i] === q.answer).length;
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-line bg-panel p-4">
        <h2 className="text-[16px] font-bold">The one question: is it waiting, or computing?</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-mute">
          async is not faster and not automatically better. It costs a little extra (a saved object, some bookkeeping) and pays that back only when there is waiting to overlap.
        </p>
        <ol className="mt-3 space-y-2">
          {FLOW.map(([q, a], i) => (
            <li key={q} className="flex gap-2.5 rounded-xl border border-line bg-soft p-2.5 text-[13px] leading-snug">
              <span className="mono grid h-5 w-5 shrink-0 place-items-center rounded bg-accent text-[11px] font-bold text-white">{i + 1}</span>
              <div>
                <b>{q}</b>
                <div className="mt-0.5 text-mute">{a}</div>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="rounded-2xl border border-line bg-panel p-4">
        <h2 className="text-[15px] font-bold">How they work together</h2>
        <Code source={TOGETHER} className="mt-2 rounded-lg border border-line" />
      </div>

      <div className="rounded-2xl border border-line bg-panel p-4">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-[15px] font-bold">Your turn: async or regular?</h2>
          <span className="mono text-[12px] text-mute">
            {right} of {QUIZ.length} right
          </span>
        </div>
        <div className="mt-2 grid gap-2 lg:grid-cols-2">
          {QUIZ.map((q, i) => {
            const mine = picked[i];
            return (
              <div key={q.task} className="rounded-xl border border-line bg-soft p-2.5">
                <div className="text-[13px] font-semibold">{q.task}</div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  {(['async', 'regular'] as const).map((a) => (
                    <button
                      key={a}
                      onClick={() => setPicked((p) => ({ ...p, [i]: a }))}
                      className={`h-7 rounded-md border px-3 text-[12px] font-semibold ${mine === a ? 'border-accent bg-accent text-white' : 'border-line bg-panel text-ink hover:border-accent'}`}
                    >
                      {a}
                    </button>
                  ))}
                  {mine && (mine === q.answer ? <Check size={16} className="text-emerald-500" /> : <X size={16} className="text-rose-500" />)}
                </div>
                {mine && (
                  <div className="mt-1.5 text-[12px] leading-snug text-mute">
                    <b className="text-ink">{q.answer}.</b> {q.why}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
