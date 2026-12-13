import { AI_1 } from './data1';
import { AI_2 } from './data2';
import type { Group, Primer } from '../../concepts/types';

const GROUPS: Group[] = [
  { id: 'basics', name: 'How AI learns', blurb: 'The ideas everything else is built on.' },
  { id: 'models', name: 'Language models', blurb: 'How an LLM reads, thinks and writes.' },
  { id: 'retrieval', name: 'Knowledge & retrieval (RAG)', blurb: 'Giving a model your own information.' },
  { id: 'agents', name: 'Agents & tools', blurb: 'Letting a model act, and keeping it safe.' },
  { id: 'memory', name: 'Memory', blurb: 'How an assistant remembers you and your past chats.' },
  { id: 'running', name: 'Running it', blurb: 'Cost, speed and quality in production.' },
  { id: 'enterprise', name: 'AI in a company', blurb: 'Work-aware assistants with permissions and boundaries.' },
];

export const AI_PRIMER: Primer = { concepts: [...AI_1, ...AI_2], groups: GROUPS, placeholder: 'Search: RAG, vectors, memory, agents…' };
