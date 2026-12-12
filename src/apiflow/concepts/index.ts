import { API_1 } from './data1';
import { API_2 } from './data2';
import { API_3 } from './data3';
import type { Group, Primer } from '../../concepts/types';

const GROUPS: Group[] = [
  { id: 'big', name: 'Start here', blurb: 'Where every idea fits, in one request.' },
  { id: 'types', name: 'Types and contracts', blurb: 'Interfaces, angle brackets and the small bits of syntax around them.' },
  { id: 'wiring', name: 'Wiring things together', blurb: 'How a class gets the helpers it needs.' },
  { id: 'context', name: 'Who is calling, and where', blurb: 'The context that travels with every call.' },
  { id: 'async', name: 'Async work and messages', blurb: 'Waiting, background work, queues and buses.' },
  { id: 'test', name: 'Testing it', blurb: 'Swapping in fakes and checking what happened.' },
];

export const API_PRIMER: Primer = { concepts: [...API_1, ...API_2, ...API_3], groups: GROUPS, placeholder: 'Search: DI, Task, interface, <T>…' };
