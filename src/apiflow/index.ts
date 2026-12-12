import type { Pack } from '../data/types';
import { API_FILES } from './files';
import { API_LEVELS } from './levels';
import { API_NODES, API_ZONES } from './nodes';

export const API_PACK: Pack = {
  id: 'api',
  label: 'API Flow',
  nodes: API_NODES,
  zones: API_ZONES,
  levels: API_LEVELS,
  experiments: [],
  socFrom: 9,
  primer: true,
  whyTitle: 'What it does',
  files: API_FILES,
};
