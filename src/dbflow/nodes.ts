import type { Level, NodeDef, ZoneDef } from '../data/types';

export const DB_ZONES: ZoneDef[] = [
  // level 1
  { id: 'you', short: 'You', label: 'You', cat: 'client' },
  { id: 'svc', short: 'App', label: 'Your application', labels: { 2: 'Application' }, cat: 'compute' },
  { id: 'ops', short: 'Live data', label: 'Where the live data is kept', cat: 'data' },
  { id: 'ana', short: 'Analytics', label: 'Analytics (for reports)', cat: 'async' },
  { id: 'rep', short: 'Reports', label: 'Reports', cat: 'client' },
  // level 2
  { id: 'cachez', short: 'Cache', label: 'Cache', cat: 'hardware' },
  { id: 'pg', short: 'PostgreSQL', label: 'PostgreSQL server (one machine)', cat: 'data' },
  { id: 'repz', short: 'Replica', label: 'Replica server', cat: 'compute' },
  { id: 'shz', short: 'Shards', label: 'A sharded database', cat: 'data' },
  { id: 'nosql', short: 'NoSQL', label: 'Document database', cat: 'edge' },
  { id: 'obj', short: 'Blob storage', label: 'Object storage (Azure Blob)', cat: 'edge' },
  { id: 'orc', short: 'Schedule', label: 'Orchestrator', cat: 'async' },
  { id: 'sparkz', short: 'Spark', label: 'Spark cluster', cat: 'compute' },
  { id: 'lakez', short: 'Lake', label: 'Data lake storage', cat: 'edge' },
  // level 3
  { id: 'src', short: 'Sources', label: 'Source systems', cat: 'client' },
  { id: 'ing', short: 'Ingestion', label: 'Ingestion', cat: 'edge' },
  { id: 'lake', short: 'Lakehouse', label: 'Lakehouse · Delta tables on object storage', cat: 'data' },
  { id: 'comp', short: 'Compute', label: 'Processing · Spark', cat: 'compute' },
  { id: 'srv', short: 'Serving', label: 'Serving', cat: 'async' },
  { id: 'use', short: 'Consumers', label: 'Consumers', cat: 'client' },
  { id: 'gov', short: 'Governance', label: 'Governance', cat: 'security' },
];

type X = Partial<NodeDef>;
const nd = (level: Level, id: string, label: string, sub: string, icon: NodeDef['icon'], cat: NodeDef['cat'], col: number, row: number, zone: string, why: string, x: X = {}): NodeDef => ({
  id,
  label,
  sub,
  icon,
  cat,
  col,
  row,
  zone,
  min: level,
  max: level,
  why,
  protocols: [],
  ...x,
});

// ---------------------------------------------------------------- level 1
const L1: NodeDef[] = [
  nd(1, 'user', 'You', 'using the app', 'user', 'client', 0, 1, 'you', 'The person using the website or app. Everything they see is read from, or saved into, some store of data behind it.', {
    plain: 'You tap, search and buy. Every screen you see is data that was fetched from somewhere, and every button you press saves something.',
  }),
  nd(1, 'app', 'Backend', 'your server code', 'server', 'compute', 1.4, 1, 'svc', 'The server code. It decides which store to ask for what: the fast cache, the main database, or file storage. It is the only part that is allowed to talk to the data.', {
    plain: 'The app’s brain. It receives your request, asks the right place for the data, and sends back an answer.',
    protocols: ['HTTPS', 'SQL', 'Redis protocol'],
  }),
  nd(1, 'cache', 'Cache', 'fast memory', 'ram', 'hardware', 2.8, 0, 'ops', 'A small, very fast copy of recently used data, held in memory. It answers most repeated reads in about a millisecond and keeps load off the database.', {
    plain: 'A sticky note of answers the app has needed lately. Looking at it is much faster than going to the filing cabinet.',
    protocols: ['Redis'],
  }),
  nd(1, 'db', 'Database', 'tables and rows', 'database', 'data', 2.8, 1, 'ops', 'The system of record: structured data (customers, orders, payments) in tables, with rules and transactions, saved safely on disk. This is the one source of truth.', {
    plain: 'The main filing cabinet. It holds the records that must always be correct, such as orders and accounts.',
    protocols: ['SQL', 'TCP 5432 / 1433'],
  }),
  nd(1, 'blob', 'File storage', 'photos · documents', 'cloud', 'edge', 2.8, 2, 'ops', 'Object storage for big files such as images, videos and PDFs. It is cheap and huge, but it only does “store this file” and “give me that file”.', {
    plain: 'The warehouse for big things like photos and documents. It is cheap and enormous, and you fetch items by name.',
    protocols: ['HTTPS'],
  }),
  nd(1, 'pipe', 'Pipeline', 'copy · clean · reshape', 'workflow', 'async', 4.2, 1, 'ana', 'A scheduled job that copies data out of the live systems, cleans it and loads it into the analytics store, so reports never run against the live database.', {
    plain: 'A night shift worker that copies the day’s records over to the reporting area and tidies them on the way.',
    protocols: ['batch', 'Spark', 'SQL'],
  }),
  nd(1, 'wh', 'Warehouse / lakehouse', 'history for analysis', 'grid', 'compute', 5.6, 1, 'ana', 'A store designed for questions over years of history. Data is laid out in columns and compressed, so a query can add up millions of rows quickly.', {
    plain: 'The archive room built for research. It is slower for single records but excellent at “how much did we sell last quarter?”',
    protocols: ['SQL', 'Parquet'],
  }),
  nd(1, 'dash', 'Dashboard', 'charts and reports', 'gauge', 'client', 7.0, 1, 'rep', 'The charts and reports that people in the business look at. They run queries against the warehouse, never against the live database.', {
    plain: 'The charts managers look at to see how the business is doing.',
    protocols: ['SQL'],
  }),
];

// ---------------------------------------------------------------- level 2
const L2: NodeDef[] = [
  nd(2, 'app2', 'App code', 'issues queries', 'code', 'compute', 0, 1, 'svc', 'Your service. It builds a query (parameterised, never pasted together from user input) and asks the driver to send it.', { protocols: ['driver / ORM'] }),
  nd(2, 'pool2', 'Connection pool', 'reused connections', 'cable', 'compute', 1.4, 1, 'svc', 'A small set of already-open, already-authenticated connections to the database. A request borrows one and returns it, avoiding a new TCP, TLS and login handshake every time.', { protocols: ['TCP', 'TLS'], security: 'Managed identity, TLS, private endpoint only.' }),
  nd(2, 'redis2', 'Redis cache', 'key → value in RAM', 'ram', 'hardware', 1.4, 0, 'cachez', 'An in-memory key-value store. The app checks it before the database and keeps results in it for a time-to-live. A hit costs a fraction of a millisecond.', { protocols: ['Redis protocol'] }),
  nd(2, 'parse2', 'Parser & planner', 'SQL → plan', 'brain', 'async', 2.8, 1, 'pg', 'Checks the SQL is valid and the user may run it, then chooses the cheapest way to answer it. Using statistics about the tables, it decides whether to use an index or scan, and in which order to join.', { protocols: ['SQL'] }),
  nd(2, 'exec2', 'Executor', 'runs the plan', 'cog', 'compute', 4.2, 1, 'pg', 'Carries out the plan step by step: look up in the index, fetch the table rows, filter, join, sort, and stream the result back. It asks the buffer pool for every page it needs.'),
  nd(2, 'idx2', 'B-tree index', 'sorted lookup', 'split', 'data', 4.2, 0, 'pg', 'A sorted tree of keys pointing to where rows live. A lookup takes about three or four page reads even in a table with hundreds of millions of rows.'),
  nd(2, 'buf2', 'Buffer pool', 'pages cached in RAM', 'ram', 'hardware', 5.6, 1, 'pg', 'The database’s own memory cache of 8 KB pages. A page found here costs microseconds. Pages not here are read from SSD. Changed (“dirty”) pages wait here until flushed.', { protocols: ['shared_buffers'] }),
  nd(2, 'wal2', 'Write-ahead log', 'append-only journal', 'history', 'security', 5.6, 2, 'pg', 'Every change is written here first, sequentially, and flushed to disk before the commit is acknowledged. After a crash the database replays it. Replicas and backups also consume it.', { protocols: ['fsync'], security: 'Archived for point-in-time restore.' }),
  nd(2, 'heap2', 'Table files on SSD', 'heap pages', 'disk', 'data', 7.0, 1, 'pg', 'The data files: the table cut into 8 KB pages, plus the index files. They are updated lazily in the background (checkpoints), not on each commit.', { protocols: ['NVMe SSD'] }),
  nd(2, 'router2', 'Shard router', 'picks the shard', 'signpost', 'edge', 1.4, 3.4, 'shz', 'Hashes the partition key (such as user ID) to decide which shard owns the row, and sends the query there. Queries without the key must be sent to every shard and merged.', { protocols: ['hash(key) mod N'] }),
  nd(2, 'sha2', 'Shard A', 'users 0–4,999', 'database', 'data', 2.8, 3.4, 'shz', 'One independent database holding part of the data. Smaller tables mean smaller indexes, more of them cached in RAM, and parallel capacity.'),
  nd(2, 'shb2', 'Shard B', 'users 5,000–9,999', 'database', 'data', 4.2, 3.4, 'shz', 'Another shard, on a different machine. Each shard is usually replicated for failover.'),
  nd(2, 'mongo2', 'MongoDB', 'documents', 'boxes', 'edge', 5.6, 3.4, 'nosql', 'A document database. A product document with nested options and reviews sits together on disk, so one read returns the whole thing, with no join.', { protocols: ['BSON over TCP'] }),
  nd(2, 'repl2', 'Read replica', 'copy via the log', 'copy', 'compute', 7.0, 3.4, 'repz', 'A second server that continuously replays the primary’s write-ahead log. It can serve reads and take over if the primary fails. Its data lags slightly behind.', { protocols: ['streaming replication'] }),
  nd(2, 'blobfe2', 'Storage front end', 'auth · routing', 'door', 'edge', 1.4, 4.8, 'obj', 'The HTTPS endpoint of the storage account. It checks the key, role or signed URL, finds which storage nodes hold the object, and streams it.', { protocols: ['HTTPS', 'SAS'] }),
  nd(2, 'blobst2', 'Storage nodes', '3 copies of every object', 'disk', 'data', 2.8, 4.8, 'obj', 'Many servers with disks, holding each object several times across zones. Data is split into blocks, and a lost disk is silently rebuilt from the copies.', { protocols: ['replicated blocks'] }),
  nd(2, 'orch2', 'Orchestrator', 'ADF / Workflows', 'bell', 'async', 4.2, 4.8, 'orc', 'Starts the job on a schedule (every night) or when a new file arrives. It runs steps in order, retries failures and raises alerts.', { protocols: ['schedule', 'events'] }),
  nd(2, 'drv2', 'Spark driver', 'plans the job', 'cog', 'compute', 5.6, 4.8, 'sparkz', 'Reads your PySpark code, builds a plan, splits it into stages and tasks and hands tasks to executors. It never holds the full dataset.', { protocols: ['PySpark'] }),
  nd(2, 'exe2', 'Spark executors', 'work in parallel', 'cpu', 'hardware', 7.0, 4.8, 'sparkz', 'Worker processes on several machines. Each processes one partition of the data per core, so ten executors do roughly ten times the work of one.', { protocols: ['partitions', 'shuffle'] }),
  nd(2, 'lake2', 'Parquet / Delta files', 'in the data lake', 'archive', 'data', 7.0, 6.2, 'lakez', 'Columnar files in object storage, partitioned into folders such as date=2026-03-04/. Spark reads only the folders and columns it needs, and writes new files for the result.', { protocols: ['Parquet', 'Delta'] }),
];

// ---------------------------------------------------------------- level 3
const L3: NodeDef[] = [
  nd(3, 'oltp3', 'App databases', 'PostgreSQL · Azure SQL', 'database', 'data', 0, 0, 'src', 'The operational databases that run the business. They are optimised for fast transactions, and must not be slowed by reporting.', { protocols: ['SQL', 'WAL'] }),
  nd(3, 'saas3', 'SaaS & business apps', 'CRM · ERP · tickets', 'building', 'hardware', 1.4, 0, 'src', 'Third-party and internal systems with data you need, available through APIs or exports. They have their own rate limits and quirks.', { protocols: ['REST', 'files'] }),
  nd(3, 'evt3', 'Event producers', 'apps · devices · clicks', 'activity', 'observe', 2.8, 0, 'src', 'Things that emit a continuous stream of small events: clicks, sensor readings, transactions, logs.', { protocols: ['AMQP', 'Kafka'] }),
  nd(3, 'files3', 'Files & media', 'exports · images · PDFs', 'file', 'client', 4.2, 0, 'src', 'Files dropped by partners and staff, and unstructured content such as images, audio and documents.', { protocols: ['SFTP', 'HTTPS'] }),
  nd(3, 'cdc3', 'CDC connector', 'reads the change log', 'cable', 'async', 0, 1.5, 'ing', 'Reads each source database’s transaction log and emits every insert, update and delete as an event, with almost no load on the source.', { protocols: ['logical replication'], security: 'Read-only replication user, TLS.' }),
  nd(3, 'adf3', 'Orchestrator', 'ADF · Workflows', 'workflow', 'async', 1.4, 1.5, 'ing', 'Schedules and coordinates batch loads and the whole pipeline: pull from APIs, copy files, start Spark jobs, check results, retry and alert.', { protocols: ['REST', 'schedule'] }),
  nd(3, 'bus3', 'Event stream', 'Kafka · Event Hubs', 'waves', 'async', 2.8, 1.5, 'ing', 'A durable, partitioned log of events. Producers append, many consumers read independently, and events can be replayed.', { protocols: ['Kafka', 'AMQP'] }),
  nd(3, 'bronze3', 'Bronze', 'raw, as received', 'archive', 'hardware', 0, 3, 'lake', 'The raw landing layer. Everything arrives here untouched with load time and source recorded, so any later step can be re-run from the original.', { protocols: ['Delta', 'Parquet'] }),
  nd(3, 'silver3', 'Silver', 'cleaned and joined', 'filter', 'compute', 1.4, 3, 'lake', 'Bad rows removed or quarantined, duplicates dropped, types fixed, current state maintained with MERGE. A trustworthy, detailed copy of each entity.', { protocols: ['Delta'] }),
  nd(3, 'gold3', 'Gold', 'business-ready tables', 'sparkles', 'identity', 2.8, 3, 'lake', 'Aggregated, well-named tables designed for questions: daily sales by region, customer lifetime value, features for ML.', { protocols: ['Delta'] }),
  nd(3, 'log3', 'Delta log', '_delta_log', 'history', 'security', 4.2, 3, 'lake', 'The ordered set of JSON commit files that records which Parquet files make up each version of a table. It is what gives the lake transactions, time travel and safe concurrent writers.', { protocols: ['JSON commits', 'checkpoints'] }),
  nd(3, 'spark3', 'Spark (batch)', 'Databricks · Fabric', 'flame', 'compute', 0, 4.5, 'comp', 'The cluster that runs the transformations bronze → silver → gold in parallel across many machines.', { protocols: ['PySpark', 'Spark SQL'] }),
  nd(3, 'strm3', 'Spark (streaming)', 'seconds-fresh', 'flame', 'async', 1.4, 4.5, 'comp', 'The same engine processing the event stream continuously in micro-batches, writing to Delta tables a few seconds after the events happen.', { protocols: ['Structured Streaming'] }),
  nd(3, 'dq3', 'Quality checks', 'tests on the data', 'shieldCheck', 'security', 2.8, 4.5, 'comp', 'Automated expectations on every layer: no null keys, valid ranges, expected volume, fresh enough. Failures quarantine rows or stop the run and alert.', { security: 'Fails closed before bad data reaches gold.' }),
  nd(3, 'wh3', 'SQL warehouse', 'serving queries', 'grid', 'compute', 5.6, 3, 'srv', 'A SQL endpoint over the gold tables, with elastic compute, result caching and file skipping. Analysts and BI tools query it with plain SQL.', { protocols: ['SQL', 'ODBC'] }),
  nd(3, 'bi3', 'Dashboards', 'Power BI', 'gauge', 'client', 7.0, 3, 'use', 'Reports and dashboards for the business. They query the warehouse, often with cached or pre-aggregated data.', { protocols: ['SQL', 'HTTPS'] }),
  nd(3, 'ml3', 'ML & AI', 'models · features', 'brain', 'async', 7.0, 4.5, 'use', 'Data science and AI workloads read the same governed tables for training and for features, rather than copying data into private silos.', { protocols: ['Python', 'Spark'] }),
  nd(3, 'gov3', 'Catalog & policy', 'Unity Catalog · Purview', 'book', 'security', 5.6, 4.5, 'gov', 'One place that knows every table, its owner, its lineage and who may read which columns. It applies masking and row filters on every engine that reads the data.', { protocols: ['RBAC', 'lineage'], security: 'Column masking, row filters, audit log.', soc: 'Access to sensitive columns and bulk exports are audited and alerted.' }),
];

export const DB_NODES: NodeDef[] = [...L1, ...L2, ...L3];
