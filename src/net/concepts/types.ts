import type { Diagram } from './diagram';

export type GroupId = 'addr' | 'local' | 'names' | 'guards' | 'middle' | 'private' | 'cloud';

export interface Group {
  id: GroupId;
  name: string;
  blurb: string;
}

export const GROUPS: Group[] = [
  { id: 'addr', name: 'Addresses', blurb: 'How a device or a program is identified.' },
  { id: 'local', name: 'Moving data around', blurb: 'How data gets from one device to another.' },
  { id: 'names', name: 'Names', blurb: 'Words that point at addresses.' },
  { id: 'guards', name: 'Protection', blurb: 'What decides who and what gets through.' },
  { id: 'middle', name: 'Things in the middle', blurb: 'Machines that sit between you and the servers.' },
  { id: 'private', name: 'Private connections', blurb: 'Reaching things without going over the open internet.' },
  { id: 'cloud', name: 'Cloud building blocks', blurb: 'The pieces a cloud network is made of.' },
];

export interface Concept {
  id: string;
  name: string;
  group: GroupId;
  /** one plain sentence */
  tagline: string;
  /** other words people use for it, so search finds it */
  aka?: string[];
  /** what it does, as short points */
  does: string[];
  /** the diagram and the numbered story that goes with it */
  diagram: Diagram;
  steps?: string[];
  /** a picture of life with and without it */
  compare?: { title: string; without: Diagram; with: Diagram; withoutNote: string; withNote: string };
  why: string;
  /** an everyday comparison */
  example: string;
  /** a common confusion or mistake */
  watch?: string;
  azure?: string;
  /** ids of other concepts */
  related: string[];
  /** scenarios in the simulator: [level, scenario id] */
  see?: [level: 1 | 2 | 3, scenario: string][];
}
