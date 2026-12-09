import { CONCEPTS_1 } from './data1';
import { CONCEPTS_2 } from './data2';
import { CONCEPTS_3 } from './data3';
import type { Concept } from './types';

export const CONCEPTS: Concept[] = [...CONCEPTS_1, ...CONCEPTS_2, ...CONCEPTS_3];
export const CONCEPT_BY_ID = new Map(CONCEPTS.map((c) => [c.id, c]));
export { GROUPS } from './types';
export type { Concept } from './types';
