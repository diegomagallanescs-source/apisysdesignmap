import type { Pack } from '../data/types';
import { AI_LEVEL_1 } from './level1';
import { AI_LEVEL_2 } from './level2';
import { AI_LEVEL_3 } from './level3';
import { AI_NODES, AI_ZONES } from './nodes';

export const AI_PACK: Pack = {
  id: 'ai',
  label: 'AI Flow',
  nodes: AI_NODES,
  zones: AI_ZONES,
  levels: [AI_LEVEL_1, AI_LEVEL_2, AI_LEVEL_3],
  experiments: [],
  socFrom: 3,
  primer: true,
  whyTitle: 'What it does',
};
