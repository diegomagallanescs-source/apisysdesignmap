import { REQ_1 } from './data1';
import { REQ_2 } from './data2';
import { REQ_3 } from './data3';
import type { Group, Primer } from '../concepts/types';

const GROUPS: Group[] = [
  { id: 'find', name: 'From URL to code', blurb: 'How a request finds the code that answers it.' },
  { id: 'api', name: 'API styles', blurb: 'The different ways programs talk to each other.' },
  { id: 'auth', name: 'Identity & access', blurb: 'Who you are, and what you may do.' },
  { id: 'data', name: 'Where data lives', blurb: 'Databases, files and caches.' },
  { id: 'work', name: 'How the work gets done', blurb: 'The machinery behind an API.' },
];

export const REQ_PRIMER: Primer = { concepts: [...REQ_1, ...REQ_2, ...REQ_3], groups: GROUPS, placeholder: 'Search: webhook, Redis, JWT, SQL…' };
