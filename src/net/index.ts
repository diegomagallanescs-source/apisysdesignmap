import type { Pack } from '../data/types';
import { NET_NODES, NET_ZONES } from './nodes';
import { NET_LEVEL_1 } from './level1';
import { NET_LEVEL_2 } from './level2';
import { NET_LEVEL_3 } from './level3';
import { zoneInfo } from './topo';

export const NETWORK_PACK: Pack = {
  id: 'network',
  label: 'Network Mode',
  nodes: NET_NODES,
  zones: NET_ZONES,
  levels: [NET_LEVEL_1, NET_LEVEL_2, NET_LEVEL_3],
  experiments: [],
  socFrom: 3,
  primer: true,
  whyTitle: 'What it is and when it is used',
  zoneInfo,
};
