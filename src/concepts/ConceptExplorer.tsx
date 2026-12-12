import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, BookOpen, Cloud, Code2, Lightbulb, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { DiagramView } from './diagram';
import { Code } from '../components/Code';
import type { Concept, Group, Primer } from './types';
import type { Level } from '../data/types';

const h = 'text-[10.5px] font-bold uppercase tracking-wider text-mute';
const card = 'rounded-2xl border border-line bg-panel p-4';

export function ConceptExplorer({
  primer,
  selected,
  onSelect,
  onOpenScenario,
  scenarioName,
}: {
  primer: Primer;
  selected: string;
  onSelect: (id: string) => void;
  onOpenScenario: (level: Level, id: string) => void;
  scenarioName: (level: Level, id: string) => string;
}) {
  const { concepts: CONCEPTS, groups: GROUPS } = primer;
  const [query, setQuery] = useState('');
  const main = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(CONCEPTS.map((c) => [c.id, c])), [CONCEPTS]);
  const concept = byId.get(selected) ?? CONCEPTS[0];

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? CONCEPTS.filter((c) => [c.name, c.tagline, ...(c.aka ?? [])].join(' ').toLowerCase().includes(q)) : CONCEPTS;
  }, [query, CONCEPTS]);

  useEffect(() => {
    main.current?.scrollTo({ top: 0 });
  }, [concept.id]);

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-72 shrink-0 flex-col border-r border-line bg-panel">
        <div className="border-b border-line p-3">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={primer.placeholder}
              aria-label="Search concepts"
              className="h-9 w-full rounded-lg border border-line bg-soft pl-8 pr-2 text-[13px] text-ink outline-none placeholder:text-mute focus:border-accent"
            />
          </div>
          <div className="mt-2 text-[11px] text-mute">
            {shown.length} of {CONCEPTS.length} concepts. Click one to see what it is and what it does.
          </div>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto p-2">
          {GROUPS.map((g) => {
            const items = shown.filter((c) => c.group === g.id);
            if (!items.length) return null;
            return (
              <div key={g.id} className="mb-3">
                <div className={`${h} px-2 pb-1`} title={g.blurb}>
                  {g.name}
                </div>
                {items.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => onSelect(c.id)}
                    className={`block w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] transition ${
                      c.id === concept.id ? 'bg-accent font-semibold text-white' : 'text-ink hover:bg-soft'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            );
          })}
          {!shown.length && <div className="p-3 text-[13px] text-mute">Nothing matches “{query}”.</div>}
        </nav>
      </aside>

      <div ref={main} className="min-w-0 flex-1 overflow-y-auto">
        <Page key={concept.id} c={concept} groups={GROUPS} byId={byId} onSelect={onSelect} onOpenScenario={onOpenScenario} scenarioName={scenarioName} />
      </div>
    </div>
  );
}

function Page({
  c,
  groups,
  byId,
  onSelect,
  onOpenScenario,
  scenarioName,
}: {
  c: Concept;
  groups: Group[];
  byId: Map<string, Concept>;
  onSelect: (id: string) => void;
  onOpenScenario: (level: Level, id: string) => void;
  scenarioName: (level: Level, id: string) => string;
}) {
  const group = groups.find((g) => g.id === c.group)!;
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 p-6">
      <header>
        <div className="mb-1 flex items-center gap-2">
          <span className="rounded-full bg-soft px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-accent">{group.name}</span>
          {c.aka && <span className="text-[11.5px] text-mute">also: {c.aka.slice(0, 4).join(' · ')}</span>}
        </div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight">{c.name}</h1>
        <p className="mt-1 text-[15.5px] leading-relaxed text-ink">{c.tagline}</p>
      </header>

      <section className={card}>
        <div className={`${h} mb-2`}>How it works, pictured</div>
        <div className="rounded-xl bg-soft p-2">
          <DiagramView d={c.diagram} uid={`${c.id}-main`} />
        </div>
        {c.steps && (
          <ol className="mt-3 flex flex-col gap-2">
            {c.steps.map((s, i) => (
              <li key={i} className="flex gap-2.5 text-[13.5px] leading-relaxed">
                <span className="mono mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-bold text-white">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {c.code && (
        <section className={card}>
          <div className={`${h} mb-2 flex items-center gap-1.5`}>
            <Code2 size={13} /> In the code
          </div>
          <div className="flex flex-col gap-3">
            {c.code.map((b) => (
              <div key={b.title}>
                <div className="mb-1 text-[12.5px] font-semibold">{b.title}</div>
                <Code source={b.source} className="max-h-[560px] rounded-lg border border-line" />
                {b.note && <p className="mt-1.5 text-[13px] leading-relaxed text-mute">{b.note}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {c.compare && (
        <section className={card}>
          <div className={`${h} mb-2`}>{c.compare.title}: without it and with it</div>
          <div className="grid gap-3">
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/5 p-2">
              <div className="mb-1 px-1 text-[12px] font-bold text-rose-600 dark:text-rose-400">Without {c.name.split(' (')[0]}</div>
              <DiagramView d={c.compare.without} uid={`${c.id}-no`} />
              <p className="px-1 pb-1 pt-2 text-[13px] leading-relaxed">{c.compare.withoutNote}</p>
            </div>
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-2">
              <div className="mb-1 px-1 text-[12px] font-bold text-emerald-600 dark:text-emerald-400">With {c.name.split(' (')[0]}</div>
              <DiagramView d={c.compare.with} uid={`${c.id}-yes`} />
              <p className="px-1 pb-1 pt-2 text-[13px] leading-relaxed">{c.compare.withNote}</p>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className={card}>
          <div className={`${h} mb-2 flex items-center gap-1.5`}>
            <BookOpen size={13} /> What it does
          </div>
          <ul className="flex flex-col gap-2">
            {c.does.map((d, i) => (
              <li key={i} className="flex gap-2 text-[13.5px] leading-relaxed">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>{d}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="flex flex-col gap-4">
          <section className={card}>
            <div className={`${h} mb-1.5 flex items-center gap-1.5`}>
              <ShieldCheck size={13} /> Why it matters
            </div>
            <p className="text-[13.5px] leading-relaxed">{c.why}</p>
          </section>
          <section className={card}>
            <div className={`${h} mb-1.5 flex items-center gap-1.5`}>
              <Lightbulb size={13} /> In everyday life
            </div>
            <p className="text-[13.5px] leading-relaxed">{c.example}</p>
          </section>
        </div>
      </div>

      {(c.watch || c.azure) && (
        <div className="grid gap-4 md:grid-cols-2">
          {c.watch && (
            <section className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4">
              <div className={`${h} mb-1.5 flex items-center gap-1.5 !text-amber-600 dark:!text-amber-400`}>
                <AlertTriangle size={13} /> Watch out
              </div>
              <p className="text-[13.5px] leading-relaxed">{c.watch}</p>
            </section>
          )}
          {c.azure && (
            <section className={card}>
              <div className={`${h} mb-1.5 flex items-center gap-1.5`}>
                <Cloud size={13} /> In the cloud
              </div>
              <p className="text-[13.5px] leading-relaxed">{c.azure}</p>
            </section>
          )}
        </div>
      )}

      {c.see && (
        <section className={card}>
          <div className={`${h} mb-2 flex items-center gap-1.5`}>
            <Sparkles size={13} /> See it in action in the simulator
          </div>
          <div className="flex flex-wrap gap-2">
            {c.see.map(([lvl, id]) => (
              <button
                key={`${lvl}-${id}`}
                onClick={() => onOpenScenario(lvl, id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-soft px-3 py-1.5 text-left text-[12.5px] font-medium transition hover:border-accent hover:text-accent"
              >
                <span className="mono rounded bg-accent px-1.5 text-[10.5px] font-bold text-white">Level {lvl}</span>
                {scenarioName(lvl, id)}
                <ArrowRight size={13} />
              </button>
            ))}
          </div>
        </section>
      )}

      <section className={card}>
        <div className={`${h} mb-2`}>Connects to</div>
        <div className="flex flex-wrap gap-2">
          {c.related.map((id) => {
            const r = byId.get(id);
            return (
              r && (
                <button
                  key={id}
                  onClick={() => onSelect(id)}
                  className="rounded-full border border-line bg-soft px-3 py-1 text-[12.5px] font-medium transition hover:border-accent hover:text-accent"
                >
                  {r.name}
                </button>
              )
            );
          })}
        </div>
      </section>
    </div>
  );
}
