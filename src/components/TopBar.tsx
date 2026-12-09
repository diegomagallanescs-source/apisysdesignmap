import { ChevronLeft, ChevronRight, Crosshair, FlaskConical, Moon, Play, RotateCcw, Sun, Waypoints, X } from 'lucide-react';
import type { Level, LevelDef } from '../data/types';

interface Props {
  modes: string[];
  mode: number;
  onMode: (m: number) => void;
  /** omitted by modes that have no levels */
  levels?: LevelDef[];
  level: Level;
  scenarios: { id: string; name: string }[];
  scenarioId: string;
  expLabel?: string;
  /** false on screens with nothing to step through */
  playback: boolean;
  idx: number;
  total: number;
  theme: 'dark' | 'light';
  onLevel: (l: Level) => void;
  onScenario: (id: string) => void;
  onExitExp: () => void;
  onStart: () => void;
  onPrev: () => void;
  onNext: () => void;
  onFocus?: () => void;
  /** a pack's Level 0 (concept primer) */
  primer?: { active: boolean; onPick: () => void };
  onTheme: () => void;
}

const btn =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-panel px-3 text-[13px] font-medium text-ink transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-ink';

export function TopBar(p: Props) {
  const def = p.levels?.[p.level - 1];
  const running = p.idx >= 0;
  return (
    <header className="z-20 flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-panel px-4 py-2">
      <div className="flex items-center gap-2">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-white">
          <Waypoints size={18} />
        </div>
        <span className="text-[15px] font-bold tracking-tight">RequestLab</span>
      </div>

      <select
        value={p.mode}
        onChange={(e) => {
          p.onMode(Number(e.target.value));
          // give the arrow keys back to the walkthrough
          e.target.blur();
        }}
        title="Learning mode"
        aria-label="Learning mode"
        className="h-9 rounded-lg border border-line bg-soft px-2.5 text-[13px] font-semibold text-accent outline-none focus:border-accent"
      >
        {p.modes.map((m, i) => (
          <option key={m} value={i} className="bg-panel text-ink">
            {m}
          </option>
        ))}
      </select>

      {p.levels && (def || p.primer?.active) && (
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-line bg-soft p-0.5">
            {p.primer && (
              <button
                title="Level 0 — Concepts: what is each thing?"
                onClick={p.primer.onPick}
                className={`h-8 w-9 rounded-md text-[13px] font-semibold transition ${p.primer.active ? 'bg-accent text-white shadow' : 'text-mute hover:text-ink'}`}
              >
                0
              </button>
            )}
            {p.levels.map((l) => (
              <button
                key={l.level}
                title={`Level ${l.level} — ${l.name}`}
                onClick={() => p.onLevel(l.level)}
                className={`h-8 w-9 rounded-md text-[13px] font-semibold transition ${
                  !p.primer?.active && l.level === p.level ? 'bg-accent text-white shadow' : 'text-mute hover:text-ink'
                }`}
              >
                {l.level}
              </button>
            ))}
          </div>
          <div className="hidden leading-tight 2xl:block">
            <div className="text-[12px] font-semibold">{p.primer?.active ? 'Concepts' : def?.name}</div>
            <div className="text-[11px] text-mute">{p.primer?.active ? 'What is each thing, and what does it do?' : def?.question}</div>
          </div>
        </div>
      )}

      {p.expLabel ? (
        <div className="flex h-9 items-center gap-2 rounded-lg border border-violet-500/50 bg-violet-500/10 pl-3 pr-1 text-[12px] font-medium text-violet-600 dark:text-violet-300">
          <FlaskConical size={14} />
          <span className="max-w-64 truncate">{p.expLabel}</span>
          <button onClick={p.onExitExp} title="Exit experiment" className="grid h-7 w-7 place-items-center rounded-md hover:bg-violet-500/20">
            <X size={14} />
          </button>
        </div>
      ) : (
        p.scenarios.length > 1 && (
          <select
            value={p.scenarioId}
            onChange={(e) => p.onScenario(e.target.value)}
            title="Scenario"
            className="h-9 max-w-72 rounded-lg border border-line bg-panel px-2 text-[13px] text-ink outline-none focus:border-accent"
          >
            {p.scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )
      )}

      <div className="ml-auto flex items-center gap-2">
        {p.playback && (
          <>
            <button onClick={p.onStart} className={`${btn} ${running ? '' : '!border-accent !bg-accent !text-white'}`}>
              {running ? <RotateCcw size={15} /> : <Play size={15} />}
              {running ? 'Restart' : 'Start'}
            </button>
            <button onClick={p.onPrev} disabled={p.idx <= 0} className={btn} title="Previous step (←)">
              <ChevronLeft size={16} />
              Previous
            </button>
            <span className="mono w-12 text-center text-[12px] text-mute">{running ? `${p.idx + 1}/${p.total}` : `–/${p.total}`}</span>
            <button onClick={p.onNext} disabled={p.idx >= p.total - 1} className={btn} title="Next step (→)">
              Next
              <ChevronRight size={16} />
            </button>
            {p.onFocus && (
              <button onClick={p.onFocus} disabled={!running} className={btn} title="Return the camera to the active request">
                <Crosshair size={15} />
                <span className="hidden xl:inline">Focus Current Step</span>
              </button>
            )}
          </>
        )}
        <button onClick={p.onTheme} className={`${btn} w-9 justify-center !px-0`} title="Toggle dark / light mode">
          {p.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </header>
  );
}
