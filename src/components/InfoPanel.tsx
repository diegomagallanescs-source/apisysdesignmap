import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  Ban,
  ChevronRight,
  Cloud,
  Eye,
  FlaskConical,
  HelpCircle,
  Info,
  Lightbulb,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Radio,
  ShieldHalf,
  X,
  type LucideIcon,
} from 'lucide-react';
import { variantAt } from '../data';
import { ICONS } from '../data/icons';
import {
  CAT_COLOR,
  type Experiment,
  type Insight,
  type Level,
  type LevelDef,
  type Metric,
  type NetCfg,
  type NodeDef,
  type Pack,
  type Scenario,
  type Step,
  type Variant,
  type ZoneInfo,
} from '../data/types';
import { LayerStack } from './MapParts';
import { Facts, InsightCard, Knobs, LogView, RouteEditor, RuleEditor, TableView } from './NetWidgets';

interface Props {
  open: boolean;
  onToggle: () => void;
  pack: Pack;
  level: Level;
  levelDef: LevelDef;
  scenario: Scenario;
  step?: Step;
  idx: number;
  total: number;
  /** node being described: the selected one, else the active step's */
  node?: NodeDef;
  /** a selected zone (subnet, VNet…) */
  zone?: ZoneInfo;
  /** true when the user clicked something other than the active component */
  browsing: boolean;
  experiments: Experiment[];
  hasExperiments: boolean;
  activeExp?: Experiment;
  activeVariant?: Variant;
  cfg: NetCfg;
  insight?: Insight;
  onCfg: (c: NetCfg, restart?: boolean) => void;
  onResetCfg: () => void;
  onVariant: (expId: string, key: string) => void;
  onExitExp: () => void;
  onStart: () => void;
  onNext: () => void;
  onClearSelection: () => void;
}

function Sec({ icon: I, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <I size={15} className="mt-[3px] shrink-0 text-accent" />
      <div className="min-w-0">
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-mute">{title}</div>
        <div className="mt-0.5 text-[13px] leading-relaxed text-ink">{children}</div>
      </div>
    </div>
  );
}

const TONE: Record<string, string> = {
  good: 'text-emerald-600 dark:text-emerald-400',
  bad: 'text-rose-600 dark:text-rose-400',
  warn: 'text-amber-600 dark:text-amber-400',
};

function Metrics({ items }: { items: Metric[] }) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-1.5">
        {items.map((m) => (
          <div key={m.label} className="rounded-lg border border-line bg-soft px-2.5 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-mute">{m.label}</div>
            <div className={`text-[13px] font-bold ${m.tone ? TONE[m.tone] : 'text-ink'}`}>{m.value}</div>
          </div>
        ))}
      </div>
      <div className="mt-1 text-[10.5px] italic text-mute">Simulated estimates for illustration — not measured production data.</div>
    </div>
  );
}

const KIND: Record<Variant['kind'], string> = {
  without: 'border-slate-400/60 text-slate-600 dark:text-slate-300 data-[on=true]:bg-slate-500 data-[on=true]:text-white',
  bad: 'border-amber-500/60 text-amber-700 dark:text-amber-300 data-[on=true]:bg-amber-500 data-[on=true]:text-white',
  good: 'border-emerald-500/60 text-emerald-700 dark:text-emerald-300 data-[on=true]:bg-emerald-600 data-[on=true]:text-white',
  alt: 'border-violet-500/60 text-violet-700 dark:text-violet-300 data-[on=true]:bg-violet-600 data-[on=true]:text-white',
};

export function InfoPanel(p: Props) {
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [p.idx, p.node?.id]);

  if (!p.open) {
    return (
      <button
        onClick={p.onToggle}
        className="absolute right-3 top-3 z-10 flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-[13px] font-medium shadow-lg hover:border-accent"
      >
        <PanelRightOpen size={15} /> Explain
      </button>
    );
  }

  const { node, step, zone, cfg } = p;
  const Icon = node ? ICONS[node.icon] : undefined;
  const showStep = step && !p.browsing;
  const atEnd = p.idx === p.total - 1;
  const knobs = p.activeExp ? undefined : p.scenario.knobs;
  const editor = node?.editor && !p.activeExp ? node.editor : undefined;

  return (
    <aside className="absolute bottom-3 right-3 top-3 z-10 flex w-[384px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-line bg-panel/95 shadow-2xl backdrop-blur">
      {/* header */}
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
        {node && Icon ? (
          <>
            <div
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg"
              style={{ color: CAT_COLOR[node.cat], background: `color-mix(in srgb, ${CAT_COLOR[node.cat]} 15%, transparent)` }}
            >
              <Icon size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-bold">{node.label}</div>
              <div className="truncate text-[11.5px] text-mute">{node.sub}</div>
            </div>
          </>
        ) : zone ? (
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-bold">{zone.title}</div>
            <div className="truncate text-[11.5px] text-mute">{zone.sub}</div>
          </div>
        ) : (
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-accent">
              {p.pack.label} · Level {p.level}
            </div>
            <div className="truncate text-[14px] font-bold">{p.levelDef.name}</div>
          </div>
        )}
        {p.browsing && step && (
          <button onClick={p.onClearSelection} title="Back to the current step" className="grid h-8 w-8 place-items-center rounded-lg text-mute hover:bg-soft hover:text-ink">
            <X size={15} />
          </button>
        )}
        <button onClick={p.onToggle} title="Collapse panel" className="grid h-8 w-8 place-items-center rounded-lg text-mute hover:bg-soft hover:text-ink">
          <PanelRightClose size={15} />
        </button>
      </div>

      <div className="rl-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {/* active experiment */}
        {p.activeExp && p.activeVariant && (
          <div className="space-y-2.5 rounded-xl border border-violet-500/40 bg-violet-500/[0.07] p-3">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-300">
              <FlaskConical size={13} /> Experiment · {p.activeExp.title}
              <button onClick={p.onExitExp} className="ml-auto rounded-md px-1.5 py-0.5 text-[10.5px] normal-case tracking-normal hover:bg-violet-500/20">
                Exit
              </button>
            </div>
            <div className="text-[13px] font-semibold">{p.activeVariant.label}</div>
            <div className="text-[13px] leading-relaxed">{p.activeVariant.summary}</div>
            <Metrics items={p.activeVariant.metrics} />
            <div className="flex gap-2 rounded-lg bg-panel/70 p-2.5 text-[12.5px] leading-relaxed">
              <Lightbulb size={14} className="mt-0.5 shrink-0 text-amber-500" />
              <div>
                <b>Engineer’s view: </b>
                {p.activeVariant.note}
              </div>
            </div>
          </div>
        )}

        {/* level overview before starting */}
        {!step && !node && !zone && (
          <div className="space-y-4">
            <div>
              <div className="text-[18px] font-bold leading-tight">{p.levelDef.question}</div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-mute">{p.levelDef.intro}</p>
            </div>
            <div className="rounded-xl border border-line bg-soft p-3">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-mute">Scenario</div>
              <div className="mt-0.5 text-[13.5px] font-semibold">{p.scenario.name}</div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-mute">{p.scenario.blurb}</p>
              <button onClick={p.onStart} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-semibold text-white hover:opacity-90">
                <Play size={14} /> Start
              </button>
            </div>
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-mute">You will learn</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {p.levelDef.topics.map((t) => (
                  <span key={t} className="rounded-md border border-line px-2 py-0.5 text-[11.5px] text-ink">
                    {t}
                  </span>
                ))}
              </div>
            </div>
            <p className="text-[12px] leading-relaxed text-mute">
              Drag to pan, scroll to zoom, click any component to inspect it. Use <b>Next</b> (or the → key) to follow the packet.
              {p.hasExperiments && ' Components with a purple flask offer configuration experiments.'}
            </p>
          </div>
        )}

        {/* current step */}
        {showStep && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="mono rounded-md bg-accent px-1.5 py-0.5 text-[10.5px] font-bold text-white">
                {p.idx + 1}/{p.total}
              </span>
              <span className="text-[14.5px] font-bold leading-snug">{step.title}</span>
            </div>
            <Sec icon={Radio} title="What is happening">
              {step.what}
            </Sec>
            {step.callout && (
              <div className="flex gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-2.5 text-[12.5px] leading-relaxed">
                <Lightbulb size={14} className="mt-0.5 shrink-0 text-amber-500" />
                <div>{step.callout}</div>
              </div>
            )}
            {step.facts && <Facts items={step.facts} />}
            {step.table && <TableView table={step.table} />}
            {step.layers && (
              <div>
                <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-mute">On the wire · green = encrypted (simulated)</div>
                <LayerStack layers={step.layers} />
              </div>
            )}
            {step.metrics && <Metrics items={step.metrics} />}
            {step.log && <LogView lines={step.log} title={step.logTitle} />}
            {step.more && (
              <>
                <button onClick={() => setMore((m) => !m)} className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-accent hover:underline">
                  <Info size={13} /> {more ? 'Hide detail' : 'More detail'}
                </button>
                {more && <div className="rounded-lg border border-line bg-soft p-2.5 text-[12.5px] leading-relaxed">{step.more}</div>}
              </>
            )}
            <div className="flex items-center gap-2 pt-0.5">
              {atEnd ? (
                <span className="text-[12px] text-mute">End of this run. Restart, change the configuration, or pick another scenario.</span>
              ) : (
                <button onClick={p.onNext} className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-white hover:opacity-90">
                  Next <ChevronRight size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* rule / route editor of the active or selected policy object */}
        {node && editor === 'rt' && <RouteEditor title={`${node.label} · user-defined routes`} routes={cfg.rt[node.id] ?? []} onChange={(r) => p.onCfg({ ...cfg, rt: { ...cfg.rt, [node.id]: r } })} />}
        {node && (editor === 'nsg' || editor === 'fw') && (
          <RuleEditor
            title={`${node.label} · rules`}
            fw={editor === 'fw'}
            rules={cfg.nsg[node.id] ?? []}
            hit={showStep ? step.hit : undefined}
            onChange={(r) => p.onCfg({ ...cfg, nsg: { ...cfg.nsg, [node.id]: r } })}
          />
        )}

        {/* scenario switches */}
        {knobs && knobs.length > 0 && !p.browsing && <Knobs knobs={knobs} cfg={cfg} onCfg={p.onCfg} onReset={p.onResetCfg} />}

        {/* production analysis, once the run has reached its outcome */}
        {p.insight && showStep && atEnd && <InsightCard insight={p.insight} />}

        {/* selected zone (VNet, subnet…) */}
        {zone && (
          <div className="space-y-3">
            <div className="text-[13px] leading-relaxed">{zone.about}</div>
            <Facts items={zone.facts} />
          </div>
        )}

        {/* component reference */}
        {node && (
          <div className={`space-y-3 ${showStep ? 'border-t border-line pt-4' : ''}`}>
            {showStep && <div className="text-[10.5px] font-bold uppercase tracking-wider text-mute">About this component</div>}
            <Sec icon={HelpCircle} title={p.pack.whyTitle}>
              {p.level === 1 && node.plain ? node.plain : node.why}
            </Sec>
            {node.not && (
              <Sec icon={Ban} title="What it does not do">
                {node.not}
              </Sec>
            )}
            {node.facts && (
              <div className="pl-[25px]">
                <Facts items={node.facts} />
              </div>
            )}
            {(node.dataIn || node.dataOut) && (
              <Sec icon={ArrowLeftRight} title="Data in → out">
                <div>
                  <span className="text-mute">In: </span>
                  {node.dataIn}
                </div>
                <div>
                  <span className="text-mute">Out: </span>
                  {node.dataOut}
                </div>
              </Sec>
            )}
            <div className="flex flex-wrap gap-1.5 pl-[25px]">
              {node.protocols.map((t) => (
                <span key={t} className="mono rounded-md bg-soft px-1.5 py-0.5 text-[11px] text-ink">
                  {t}
                </span>
              ))}
            </div>
            {node.azure && (
              <Sec icon={Cloud} title="Azure equivalent">
                {node.azure}
              </Sec>
            )}
            {node.security && (
              <Sec icon={ShieldHalf} title="Security considerations">
                {node.security}
              </Sec>
            )}
            {p.level >= p.pack.socFrom && node.soc && (
              <Sec icon={Eye} title="What a SOC analyst watches">
                {node.soc}
              </Sec>
            )}
            {node.deep && (p.level >= 2 || p.pack.id !== 'request') && !showStep && (
              <>
                <button onClick={() => setMore((m) => !m)} className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-accent hover:underline">
                  <Info size={13} /> {more ? 'Hide detail' : 'More detail'}
                </button>
                {more && <div className="rounded-lg border border-line bg-soft p-2.5 text-[12.5px] leading-relaxed">{node.deep}</div>}
              </>
            )}

            {/* experiment selector */}
            {p.experiments.map((e) => (
              <div key={e.id} className="rounded-xl border border-line bg-soft p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-300">
                  <FlaskConical size={13} /> {e.variants.some((v) => v.kind === 'alt' && variantAt(e, v, p.level)) ? 'Design decision' : 'Experiment'}
                </div>
                <div className="mt-0.5 text-[13px] font-semibold">{e.title}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {e.variants
                    .filter((v) => variantAt(e, v, p.level))
                    .map((v) => (
                      <button
                        key={v.key}
                        data-on={p.activeExp?.id === e.id && p.activeVariant?.key === v.key}
                        onClick={() => p.onVariant(e.id, v.key)}
                        className={`rounded-lg border bg-panel px-2.5 py-1.5 text-[12px] font-semibold transition hover:brightness-110 ${KIND[v.kind]}`}
                      >
                        {v.label}
                      </button>
                    ))}
                </div>
                <div className="mt-2 text-[11.5px] text-mute">Pick one to replay the request with that design and compare the consequences.</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
