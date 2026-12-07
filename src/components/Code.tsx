import { useEffect, useRef, type ReactNode } from 'react';

const KEYWORDS = new Set(
  (
    'abstract async await base bool break byte case catch class const continue decimal default delegate do double else enum event ' +
    'false finally fixed float for foreach get if in init int interface internal is lock long namespace new null object out override ' +
    'params private protected public readonly record ref required return sealed set short static string struct switch this throw true ' +
    'try typeof using var virtual void while with export from function import let of type interface extends SELECT FROM WHERE JOIN LEFT ' +
    'ON LIMIT AS INSERT INTO VALUES'
  ).split(' '),
);

/** comments · strings · [attributes] · numbers · words */
const TOKEN =
  /(\/\/.*$|--\s.*$)|(\$?"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(^\s*\[[A-Z][^\]]*\])|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)/g;

function highlight(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    const [text, comment, str, attr, num, word] = m;
    let cls = '';
    if (comment) cls = 'tk-com';
    else if (str) cls = 'tk-str';
    else if (attr) cls = 'tk-attr';
    else if (num) cls = 'tk-num';
    else if (word && KEYWORDS.has(word)) cls = 'tk-key';
    else if (word && /^[A-Z]/.test(word)) cls = 'tk-type';
    if (!cls) continue;
    if (m.index > last) out.push(line.slice(last, m.index));
    out.push(
      <span key={m.index} className={cls}>
        {text}
      </span>,
    );
    last = m.index + text.length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

/** First and last line (0-based) matched by the two pieces of text, or undefined. */
export function lineRange(source: string, from?: string, to?: string): [number, number] | undefined {
  if (!from) return;
  const lines = source.split('\n');
  const a = lines.findIndex((l) => l.includes(from));
  if (a < 0) return;
  if (!to) return [a, a];
  const b = lines.findIndex((l, i) => i >= a && l.includes(to));
  return b < 0 ? undefined : [a, b];
}

/** Source code with line numbers; the highlighted lines are scrolled into view. */
export function Code({ source, marks = [], className = '' }: { source: string; marks?: [number, number][]; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const first = marks[0]?.[0];

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const row = first === undefined ? undefined : el.querySelector<HTMLElement>(`[data-line="${first}"]`);
    el.scrollTo({ top: row ? Math.max(0, row.offsetTop - el.clientHeight / 4) : 0, left: 0, behavior: 'smooth' });
  }, [source, first]);

  return (
    <div ref={box} className={`rl-code rl-scroll ${className}`}>
      <div className="rl-code-inner">
        {source.split('\n').map((line, i) => (
          <div key={i} data-line={i} className={`rl-line ${marks.some(([a, b]) => i >= a && i <= b) ? 'on' : ''}`}>
            <span className="rl-ln">{i + 1}</span>
            <span>{highlight(line)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
