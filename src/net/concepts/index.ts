import { CONCEPTS_1 } from './data1';
import { CONCEPTS_2 } from './data2';
import { CONCEPTS_3 } from './data3';
import type { Group, Primer } from '../../concepts/types';

const GROUPS: Group[] = [
  { id: 'addr', name: 'Addresses', blurb: 'How a device or a program is identified.' },
  { id: 'local', name: 'Moving data around', blurb: 'How data gets from one device to another.' },
  { id: 'names', name: 'Names', blurb: 'Words that point at addresses.' },
  { id: 'guards', name: 'Protection', blurb: 'What decides who and what gets through.' },
  { id: 'middle', name: 'Things in the middle', blurb: 'Machines that sit between you and the servers.' },
  { id: 'private', name: 'Private connections', blurb: 'Reaching things without going over the open internet.' },
  { id: 'cloud', name: 'Cloud building blocks', blurb: 'The pieces a cloud network is made of.' },
];

export const NET_PRIMER: Primer = { concepts: [...CONCEPTS_1, ...CONCEPTS_2, ...CONCEPTS_3], groups: GROUPS, placeholder: 'Search: VPN, DNS, WAF, subnet…' };
