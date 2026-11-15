import { createContext, useContext } from 'react';
import type { ReactFlowState } from '@xyflow/react';
import type { Level, NodeState } from './data/types';
import type { Rect } from './lib/layout';

/** Live simulation state shared with every node and edge on the map. */
export interface Sim {
  level: Level;
  rects: Record<string, Rect>;
  activeId?: string;
  selectedId: string | null;
  visited: Set<string>;
  visitedEdges: Set<string>;
  states: Record<string, NodeState>;
  /** nodes that offer a configuration experiment at this level */
  expNodes: Set<string>;
  from?: string;
  to?: string;
}

export const SimCtx = createContext<Sim>(null!);
export const useSim = () => useContext(SimCtx);

export const edgeKey = (a: string, b: string) => [a, b].sort().join('|');

/** Semantic zoom tier: 0 = overview, 1 = normal, 2 = close-up. */
export const tierOf = (s: ReactFlowState) => (s.transform[2] < 0.42 ? 0 : s.transform[2] < 1.3 ? 1 : 2);
