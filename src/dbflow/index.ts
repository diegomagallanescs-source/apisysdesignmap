import type { Pack } from '../data/types';
import { DB_LEVEL_1 } from './level1';
import { DB_LEVEL_2 } from './level2';
import { DB_LEVEL_3 } from './level3';
import { DB_NODES, DB_ZONES } from './nodes';

export const DB_PACK: Pack = {
  id: 'db',
  label: 'Data Flow',
  nodes: DB_NODES,
  zones: DB_ZONES,
  levels: [DB_LEVEL_1, DB_LEVEL_2, DB_LEVEL_3],
  experiments: [],
  socFrom: 3,
  primer: true,
  whyTitle: 'What it does',
};
