import { DB_1 } from './data1';
import { DB_2 } from './data2';
import { DB_3 } from './data3';
import type { Group, Primer } from '../../concepts/types';

const GROUPS: Group[] = [
  { id: 'shapes', name: 'Shapes of data', blurb: 'Structured, semi-structured and unstructured, and how each is laid out.' },
  { id: 'storage', name: 'How data is stored', blurb: 'Disks, pages, indexes, logs, caches, copies and transactions.' },
  { id: 'databases', name: 'Kinds of database', blurb: 'PostgreSQL, Azure SQL, MongoDB, Blob Storage and more: when to use each.' },
  { id: 'analytics', name: 'Analytics & pipelines', blurb: 'Warehouses, lakes, Delta Lake, Spark, ETL and streaming.' },
  { id: 'apps', name: 'Apps and databases', blurb: 'How a backend connects, queries safely and changes the schema.' },
];

export const DB_PRIMER: Primer = { concepts: [...DB_1, ...DB_2, ...DB_3], groups: GROUPS, placeholder: 'Search: SQL, Parquet, Delta, Spark, cache…' };
