import type { Experiment, Level, LevelDef, NodeDef, Pack, Variant } from './types';
import { NODES_1, ZONES } from './nodes1';
import { NODES_2 } from './nodes2';
import { NODES_3 } from './nodes3';
import { LEVEL_1 } from './level1';
import { LEVEL_2 } from './level2';
import { LEVEL_3 } from './level3';
import { LEVEL_4 } from './level4';
import { LEVEL_5 } from './level5';
import { EXPERIMENTS_A } from './experiments';
import { EXPERIMENTS_B } from './experiments2';

export { ZONES };
export const NODES: NodeDef[] = [...NODES_1, ...NODES_2, ...NODES_3];
export const LEVELS: LevelDef[] = [LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5];
export const EXPERIMENTS: Experiment[] = [...EXPERIMENTS_A, ...EXPERIMENTS_B];

/** Is this variant offered at the given level? */
export const variantAt = (e: Experiment, v: Variant, level: Level) => level >= (v.min ?? e.min) && level <= (v.max ?? 5);

export const REQUEST_PACK: Pack = {
  id: 'request',
  label: 'Request Flow',
  nodes: NODES,
  zones: ZONES,
  levels: LEVELS,
  experiments: EXPERIMENTS,
  socFrom: 4,
  whyTitle: 'Why it is necessary',
};

/** Development check: every step, link and experiment must point at components that exist at that level. */
export function validate(pack: Pack): string[] {
  const { nodes: NODES, levels: LEVELS, experiments: EXPERIMENTS } = pack;
  const problems: string[] = [];
  const visible = (id: string, level: number) => NODES.some((n) => n.id === id && level >= n.min && (!n.max || level <= n.max));
  const ids = NODES.map((n) => n.id);
  ids.forEach((id, i) => ids.indexOf(id) !== i && problems.push(`duplicate node id "${id}"`));
  for (const l of LEVELS) {
    for (const sc of l.scenarios)
      for (const s of sc.steps) {
        if (!visible(s.node, l.level)) problems.push(`L${l.level} ${sc.id}: unknown node "${s.node}"`);
        for (const id of Object.keys(s.states ?? {})) if (!visible(id, l.level)) problems.push(`L${l.level} ${sc.id}: state for unknown node "${id}"`);
      }
    for (const [a, b] of [...(l.extraEdges ?? []), ...(l.assocEdges ?? [])]) if (!visible(a, l.level) || !visible(b, l.level)) problems.push(`L${l.level} extra edge ${a}–${b} has a missing node`);
    for (const e of EXPERIMENTS)
      for (const v of e.variants) {
        if (!variantAt(e, v, l.level)) continue;
        const used = [e.node, ...v.steps.map((s) => s.node), ...Object.keys(v.states ?? {}), ...v.steps.flatMap((s) => Object.keys(s.states ?? {}))];
        for (const id of used) if (!visible(id, l.level)) problems.push(`experiment ${e.id}/${v.key}: unknown node "${id}" at L${l.level}`);
      }
  }
  return problems;
}
