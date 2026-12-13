import { st, type LevelDef } from '../data/types';

// ---------------------------------------------------------------- change data capture
const cdc = [
  st('oltp3', 'A customer changes their address', 'In the live app, one row of the customers table is updated. The app and its database do exactly what they always do. The analytics platform will learn about this change without anyone querying the table.', { packet: 'UPDATE customers SET city = "Leeds"', zoom: 1, log: ['UPDATE customers', '   SET city = \'Leeds\'', ' WHERE id = 42;'], logTitle: 'In the app’s database' }),
  st('cdc3', 'The connector reads the change from the log', 'Every committed change is already recorded in the database’s write-ahead log. The CDC connector reads that log (like a replica would) and converts the change to an event with the old and new values. The tables themselves are never queried, so the app is not slowed.', {
    packet: 'event: update customers 42',
    tone: 'async',
    log: ['{ "op": "u", "table": "customers", "key": 42,', '  "before": { "city": "York" },', '  "after":  { "city": "Leeds" },', '  "lsn": 8841220, "ts": "2026-03-04T09:12:44Z" }'],
    logTitle: 'The change event',
    callout: 'Reading the log means no load on the tables, and deletes are captured too.',
  }),
  st('bus3', 'The event goes onto a durable stream', 'The event is appended to a partitioned log (a Kafka topic or Azure Event Hub), with the customer ID as the partition key so all changes to one customer stay in order. It is kept for days, so consumers can catch up or replay.', { packet: 'topic customers · partition 3 · offset 1,204,551', tone: 'async', facts: [['Topic', 'app.customers'], ['Partition key', 'customer id (keeps order)'], ['Retention', '7 days']] }),
  st('strm3', 'A streaming job picks it up', 'A Spark streaming job reads events in small batches every few seconds, remembering its position (offset) in a checkpoint. After a crash it resumes from the checkpoint without losing or duplicating anything.', { packet: 'micro-batch · 1,800 events', tone: 'async', jump: true, metrics: [{ label: 'Batch interval', value: '10 s' }, { label: 'Lag', value: '≈ 12 s', tone: 'good' }] }),
  st('bronze3', 'It lands unchanged in the bronze layer', 'Every event is appended to a bronze Delta table exactly as received, together with the time it arrived. Nothing is cleaned or rejected here, so the full history of every change is preserved and any later step can be re-run from it.', {
    packet: 'append to bronze.customers_cdc',
    tone: 'async',
    table: { title: 'bronze.customers_cdc (append-only)', cols: ['key', 'op', 'city (after)', 'received'], rows: [{ cells: ['42', 'u', 'Leeds', '09:12:56'], mark: 'pick' }, { cells: ['42', 'u', 'York', '2026-01-09'], dim: true }, { cells: ['42', 'i', 'York', '2024-06-02'], dim: true }] },
  }),
  st('log3', 'The write is committed in the Delta log', 'New Parquet files are written first. Then one entry is added to the table’s log, listing them. Only at that moment do readers see the new rows.', { packet: 'commit v 9,317 (+1 file)', tone: 'res', states: { log3: 'good' }, callout: 'Atomic: readers see all of a batch or none of it.' }),
  st('bronze3', 'Minutes after the change, analytics knows', 'About 15 seconds end to end. Silver will later fold these events into a “current state” customer table. Compared with a nightly full copy, the source is untouched, deletes are not missed, and the data is fresh.', { packet: 'Done', tone: 'res', jump: true, metrics: [{ label: 'Source load', value: 'none', tone: 'good' }, { label: 'End-to-end delay', value: '≈ 15 s', tone: 'good' }] }),
];

// ---------------------------------------------------------------- bronze to silver to gold
const medallion = [
  st('adf3', 'The nightly run begins', 'At 02:00 the orchestrator starts the pipeline for “yesterday”. It passes the date, checks the upstream tables arrived, and runs the layers in order.', { packet: 'run medallion(date=2026-03-04)', zoom: 1, facts: [['Layers', 'bronze → silver → gold'], ['Re-runnable', 'yes (idempotent)'], ['SLA', 'ready by 06:00']] }),
  st('bronze3', 'Read only what is new', 'Bronze holds raw events and files. The job reads just the rows added since its last successful run (a watermark), not the whole history.', { packet: '1.2 M new rows', tone: 'async', jump: true }),
  st('spark3', 'Spark cleans and conforms the data', 'Across a cluster of machines in parallel: parse timestamps, cast types, remove duplicate events, standardise country names, drop test accounts, and join to reference tables.', { packet: 'dedupe · cast · join', tone: 'async', log: ['clean = (bronze', '  .dropDuplicates(["order_id", "event_ts"])', '  .withColumn("amount", col("amount").cast("decimal(12,2)"))', '  .join(customers, "customer_id", "left"))'], logTitle: 'A silver transformation' }),
  st('dq3', 'Quality checks run before anything is published', 'Expectations are tested on the result: keys not null, amounts positive, row count within 20% of normal, no future dates. Rows that fail are moved to a quarantine table with the reason, not silently dropped.', {
    packet: '1,198,330 pass · 1,670 quarantined',
    tone: 'auth',
    table: { title: 'Expectations', cols: ['Check', 'Result', 'Action'], rows: [{ cells: ['order_id not null', 'pass', ''] }, { cells: ['amount > 0', '1,670 fail', 'quarantine'], mark: 'deny' }, { cells: ['row count within ±20%', 'pass', ''] }, { cells: ['dates not in future', 'pass', ''] }] },
  }),
  st('silver3', 'The clean rows are merged into silver', 'Silver keeps one current row per order. A MERGE inserts new orders and updates changed ones, so re-running the same night does not duplicate anything.', { packet: 'MERGE INTO silver.orders', tone: 'async', jump: true, log: ['MERGE INTO silver.orders t', 'USING updates s ON t.order_id = s.order_id', 'WHEN MATCHED THEN UPDATE SET *', 'WHEN NOT MATCHED THEN INSERT *;'], logTitle: 'Upsert' }),
  st('log3', 'One atomic commit publishes the new version', 'The new and replaced Parquet files become visible together in a single log entry. A dashboard querying during the run sees the previous complete version, never a half-updated one.', { packet: 'silver.orders v 2,044', tone: 'res', states: { log3: 'good' } }),
  st('spark3', 'Aggregate for the business', 'A second step reads silver and builds the summary tables that reports need: revenue per day per region, per product, per customer segment.', { packet: 'groupBy(date, region)', tone: 'async', jump: true }),
  st('gold3', 'Gold tables are written, partitioned by date', 'Small, well-named tables with business meaning. Partitioned by date, so a report for last week reads only 7 folders of the lake.', { packet: 'gold.daily_sales +8 rows', tone: 'res', metrics: [{ label: 'Gold rows', value: '8 (this run)' }, { label: 'Partition', value: 'date=2026-03-04' }] }),
  st('gov3', 'Lineage and statistics are recorded', 'The catalog notes that gold.daily_sales came from silver.orders, which came from bronze.orders, with the run ID. If a source column is later found to be wrong, you can see every report it affects.', { packet: 'lineage: bronze → silver → gold', tone: 'async', jump: true }),
  st('adf3', 'The run finishes and publishes freshness', 'The orchestrator records success and the data’s “as of” time. If any step had failed, gold would stay on yesterday’s version, the data team would be alerted, and re-running would be safe.', { packet: 'done · fresh as of 02:47', tone: 'res', jump: true, callout: 'Fix a bug once in silver, and re-run gold. Bronze never changes.' }),
];

// ---------------------------------------------------------------- how Delta handles updates
const delta = [
  st('spark3', 'A correction: the price of product 7 was wrong', 'Parquet files are immutable: you cannot edit a value inside one. So how does a lake do an UPDATE? That is what the Delta layer adds.', { packet: 'UPDATE products SET price = 24.99 WHERE id = 7', zoom: 1, log: ['UPDATE silver.products', '   SET price = 24.99', ' WHERE id = 7;'], logTitle: 'Spark SQL on a Delta table' }),
  st('log3', 'Find which files hold the row', 'It reads the log to learn the current file list, and uses the min/max statistics stored for each file to decide which one could contain product 7. Only part-0003 can.', {
    packet: 'files at v 7: 0001, 0002, 0003',
    tone: 'async',
    table: { title: 'Table version 7 (from the log)', cols: ['File', 'id min', 'id max', 'Could contain 7?'], rows: [{ cells: ['part-0001', '100', '4,999', 'no'], dim: true }, { cells: ['part-0002', '5,000', '9,999', 'no'], dim: true }, { cells: ['part-0003', '1', '99', 'yes'], mark: 'pick' }] },
  }),
  st('silver3', 'Rewrite just that file', 'Spark reads part-0003 (50 MB), changes the one row, and writes a complete new file, part-0007. The old file is not touched. Data is never edited in place.', { packet: 'write part-0007', tone: 'async', jump: true, metrics: [{ label: 'Files rewritten', value: '1 of 3', tone: 'good' }, { label: 'Bytes written', value: '50 MB' }] }),
  st('log3', 'A single log entry makes it official', 'Delta appends version 8 to the log: “add part-0007, remove part-0003”. That one small file write is atomic on object storage, so the change takes effect all at once or not at all.', {
    packet: 'commit v 8',
    tone: 'res',
    states: { log3: 'good' },
    log: ['{ "remove": { "path": "part-0003.parquet" } }', '{ "add":    { "path": "part-0007.parquet", "stats": { "minId": 1, "maxId": 99 } } }', '{ "commitInfo": { "operation": "UPDATE", "version": 8 } }'],
    logTitle: '_delta_log/00000000000000000008.json',
  }),
  st('wh3', 'A reader that started earlier is unaffected', 'A report that began a moment ago is reading version 7, so it sees a consistent table (old price throughout). A report started after the commit reads version 8. Nobody ever sees a half-changed table.', { packet: 'reader pinned to v 7 → v 8 after', tone: 'async', jump: true, callout: 'Snapshot isolation: every query reads one consistent version.' }),
  st('spark3', 'Two writers at once: the second retries', 'Another job tried to change the same file at the same moment. Delta uses optimistic concurrency: both write, but only the first commit of version 8 wins. The second sees the conflict, re-reads the new state and retries (or fails if it truly conflicts).', { packet: 'conflict on v 8 → retry as v 9', tone: 'err', jump: true }),
  st('log3', 'Time travel and rollback', 'Because the old file is still on disk, the log can reconstruct any earlier version. You can query “as of yesterday” to investigate, or restore the table to version 7 if the correction was a mistake.', { packet: 'SELECT … VERSION AS OF 7', tone: 'async', log: ['SELECT * FROM silver.products VERSION AS OF 7;', 'RESTORE TABLE silver.products TO VERSION AS OF 7;'], logTitle: 'Time travel' }),
  st('silver3', 'Housekeeping: compact and clean up', 'Many small updates leave many small files, which is slow. OPTIMIZE merges them into larger ones (and can sort by a column to improve skipping). VACUUM later deletes files no longer referenced by any version within the retention window.', { packet: 'OPTIMIZE · VACUUM', tone: 'async', jump: true, metrics: [{ label: 'Files before', value: '1,820' }, { label: 'Files after', value: '64', tone: 'good' }, { label: 'Retention', value: '7 days' }], callout: 'The trade-off for time travel: old files cost storage until you vacuum.' }),
];

// ---------------------------------------------------------------- streaming
const stream = [
  st('evt3', 'Card payments happen all day', 'Thousands of payment events a second. Waiting for the nightly batch to spot a stolen card would be far too late, so these are processed as a stream.', { packet: 'payment event · card ••4821 · £912 · Lagos', zoom: 1 }),
  st('bus3', 'Events are appended to the stream', 'Each event is written to a partition of the topic, chosen from the card number so that one card’s events stay in order. The log keeps them for a week.', { packet: 'partition 9 · offset 88,120,331', tone: 'async', metrics: [{ label: 'Throughput', value: '12,000 events/s' }, { label: 'Partitions', value: '24' }] }),
  st('strm3', 'A streaming job windows and enriches', 'The Spark streaming job reads the events, joins each with the customer’s usual behaviour from silver, and counts the card’s transactions in a sliding 5-minute window. It uses state and checkpoints so a restart loses nothing.', { packet: '3 payments in 5 min from 2 countries', tone: 'async', jump: true, callout: 'Late events are handled with a watermark: wait up to N minutes before closing a window.' }),
  st('dq3', 'Duplicates and bad events are filtered', 'Networks retry, so the same event can arrive twice. The job de-duplicates on event ID so each payment is counted once.', { packet: '14 duplicates dropped', tone: 'auth' }),
  st('ml3', 'A model scores each transaction', 'Features (amount, country change, window count) are passed to a fraud model. The score is high, so an alert is raised and the payment is held for review, within seconds of the purchase.', { packet: 'fraud score 0.97', tone: 'err', jump: true, metrics: [{ label: 'Detection delay', value: '≈ 3 s', tone: 'good' }] }),
  st('silver3', 'The events are also saved for history', 'The same stream is appended to a Delta table, so the history is available for reports, retraining and audit. One pipeline serves live action and long-term analysis.', { packet: 'append silver.payments', tone: 'res', jump: true }),
  st('bi3', 'A live dashboard refreshes', 'The operations dashboard reads from the table every few seconds: payments per minute, held payments, fraud rate.', { packet: 'tiles update', tone: 'res', jump: true }),
  st('bus3', 'A bug is fixed, and the stream is replayed', 'A scoring bug is found. Because the events are still in the log, the job rewinds its offset to yesterday and reprocesses them with the corrected code. This is why a durable log is so valuable.', { packet: 'rewind to offset 87,300,000', tone: 'async', jump: true, callout: 'Batch is simple and cheap. Streaming adds freshness and complexity. Use it where minutes matter.' }),
];

// ---------------------------------------------------------------- analyst query
const analyst = [
  st('bi3', 'An analyst opens the sales dashboard', 'The Power BI report asks “revenue by region and month for the last 12 months”. It sends a SQL query to the warehouse.', { packet: 'SELECT region, month, SUM(revenue) …', zoom: 1 }),
  st('wh3', 'The warehouse plans the query', 'It checks a result cache for an identical query that is still valid (miss), then plans a parallel scan. It starts a compute cluster if one is not running (which can add a few seconds).', { packet: 'plan · result cache miss', tone: 'async', facts: [['Compute', 'SQL warehouse (medium)'], ['Result cache', 'miss'], ['Table', 'gold.daily_sales']] }),
  st('gov3', 'Permissions are applied to the query', 'The catalog checks that this analyst may read the table. For this person, customer emails are masked and only rows for their region are visible. The policy is applied inside the engine, so it cannot be bypassed from the BI tool.', { packet: 'allow · mask email · filter region = EMEA', tone: 'auth', jump: true, table: { title: 'Policy for role “analyst-emea”', cols: ['Rule', 'Effect'], rows: [{ cells: ['table gold.daily_sales', 'SELECT allowed'], mark: 'allow' }, { cells: ['column customer_email', 'masked (****@…)'], mark: 'pick' }, { cells: ['row filter', 'region = "EMEA"'], mark: 'pick' }, { cells: ['table silver.payments', 'no access'], mark: 'deny' }] } }),
  st('log3', 'The Delta log gives a consistent file list', 'The engine reads the table’s current version from the log: 2,140 Parquet files and the min/max statistics of each. This consistent snapshot means a refresh during the query cannot change the answer.', { packet: 'snapshot v 2,044 · 2,140 files', tone: 'async', jump: true }),
  st('gold3', 'It skips almost all of the data', 'The query needs 12 months of one region. Partition pruning drops the other years, and file statistics drop files whose region range does not match. Only 3 of the 4 columns are read, thanks to the columnar format.', {
    packet: '38 of 2,140 files · 3 of 12 columns',
    tone: 'async',
    jump: true,
    metrics: [{ label: 'Files read', value: '38 of 2,140', tone: 'good' }, { label: 'Columns read', value: '3 of 12', tone: 'good' }, { label: 'Data scanned', value: '0.9 GB of 410 GB' }],
    callout: 'Fast analytics is mostly about not reading what you do not need.',
  }),
  st('wh3', 'Workers scan and aggregate in parallel', 'Each worker reads some files (cached on local SSD after the first read), aggregates its own part, and the partial sums are merged. The result is 144 rows. The answer is stored in the result cache.', { packet: '144 rows', tone: 'res', jump: true, metrics: [{ label: 'Query time', value: '≈ 3.2 s' }, { label: 'Next identical query', value: '≈ 0.2 s (cached)', tone: 'good' }] }),
  st('bi3', 'The chart appears', 'The next analyst to open the same report within the cache lifetime gets the stored answer immediately, without any scanning.', { packet: 'Done', tone: 'res', callout: 'Columnar files + pruning + parallel workers + caching = billions of rows in seconds.' }),
];

// ---------------------------------------------------------------- governance
const govern = [
  st('gov3', 'A new table is registered', 'A team publishes silver.customers. It is added to the catalog with an owner, a description and tags. A scanner finds columns that look like personal data (name, email, date of birth) and classifies them.', { packet: 'register silver.customers', zoom: 1, table: { title: 'Auto-classification', cols: ['Column', 'Detected', 'Tag'], rows: [{ cells: ['customer_id', 'identifier', 'internal'], dim: true }, { cells: ['email', 'email address', 'PII'], mark: 'pick' }, { cells: ['date_of_birth', 'date of birth', 'PII (sensitive)'], mark: 'pick' }, { cells: ['city', 'location', 'internal'], dim: true }] } }),
  st('gov3', 'Policies attach to the tags, not to each table', 'A single rule says “PII columns are masked unless the role is ‘pii-approved’”. Every new table with PII-tagged columns follows it automatically, in every engine that uses the catalog.', { packet: 'policy: mask PII', tone: 'auth' }),
  st('spark3', 'A data scientist reads the table', 'The notebook asks the catalog for access. The engine receives short-lived credentials limited to what this user is allowed, and not the permanent storage keys.', { packet: 'SELECT * FROM silver.customers', jump: true, callout: 'Direct access to the files in storage is blocked, so the catalog cannot be bypassed.' }),
  st('ml3', 'They see masked values', 'The scientist is not PII-approved, so the email and birth date columns come back masked. They can still build features on everything else, and join on the ID.', { packet: 'email = ****@****, dob = ****', tone: 'res', jump: true }),
  st('gov3', 'Lineage answers “what depends on this?”', 'An engineer wants to remove the column “region_code”. The lineage graph lists every downstream table, dashboard and model that reads it, with owners, before anything breaks.', { packet: 'impact: 4 tables · 3 dashboards · 1 model', tone: 'async', jump: true }),
  st('gov3', 'A customer asks to be erased', 'Under GDPR a person has the right to have their personal data deleted. The catalog’s lineage and tags show every table that holds their identity, including bronze copies and ML features.', { packet: 'erase customer 42', tone: 'err', metrics: [{ label: 'Tables holding PII', value: '9' }] }),
  st('silver3', 'The data is deleted, including old versions', 'A DELETE removes the rows (writing new files without them). But the old files remain for time travel, so VACUUM must remove them after a short window. Bronze rows are redacted by rewriting the files. Caches and extracts are cleared as well.', { packet: 'DELETE · VACUUM · redact bronze', tone: 'async', jump: true, callout: 'In an immutable lake, “delete” is a process, not one command.' }),
  st('gov3', 'The action is audited', 'Every read of sensitive columns, every policy change and the erasure itself are logged with who, when and what. This is the evidence an auditor asks for.', { packet: 'audit log updated', tone: 'res', jump: true, callout: 'Governance is what lets you open the data up to more people safely.' }),
];

// ---------------------------------------------------------------- schema drift
const quality = [
  st('saas3', 'The CRM changes its export', 'A vendor update renames the column “phone” to “mobile” and adds a new field. Nobody told the data team. This kind of silent change is one of the most common causes of broken reports.', { packet: 'phone → mobile (new field: consent)', tone: 'err', zoom: 1 }),
  st('adf3', 'The nightly extract runs as usual', 'The orchestrator pulls the CRM export on schedule, unaware that the shape has changed.', { packet: 'copy crm_export_0304.csv', tone: 'async' }),
  st('bronze3', 'Bronze accepts it, unchanged', 'Bronze is schema-on-read: raw data is never rejected at the door. The new file is stored as is, so no data is lost, and the problem is caught at the next stage instead.', { packet: 'raw file saved', tone: 'async', callout: 'Keeping the raw copy means you can fix the pipeline and replay.' }),
  st('dq3', 'The schema check catches the drift', 'Before silver, the job compares the file’s columns with the expected schema. “phone” is missing and “mobile” and “consent” are unexpected. The check fails.', { packet: 'expected phone · got mobile, consent', tone: 'err', jump: true, states: { dq3: 'block' }, table: { title: 'Schema check', cols: ['Column', 'Expected', 'Found'], rows: [{ cells: ['customer_id', 'yes', 'yes'], dim: true }, { cells: ['phone', 'yes', 'MISSING'], mark: 'deny' }, { cells: ['mobile', 'no', 'NEW'], mark: 'deny' }, { cells: ['consent', 'no', 'NEW'], mark: 'deny' }] } }),
  st('silver3', 'Silver is left untouched', 'The pipeline stops before the merge. Silver and gold keep yesterday’s correct data instead of filling the phone column with nulls. A visible, honest “stale” is better than silently wrong.', { packet: 'merge skipped', tone: 'err', jump: true, states: { dq3: 'block' }, callout: 'Fail closed: stop and alert rather than publish bad data.' }),
  st('adf3', 'The owner is alerted', 'The run is marked failed and the data team gets an alert with the exact difference. Downstream tasks do not run, and the dashboard shows “data as of yesterday”.', { packet: 'alert: schema drift in CRM export', tone: 'err', jump: true, states: { dq3: 'block' } }),
  st('spark3', 'The mapping is fixed and the day is replayed', 'An engineer maps “mobile” to “phone” and adds “consent” to the schema. Because bronze still has the original file and the job is idempotent, the day is simply re-run.', { packet: 'rerun 2026-03-04', tone: 'async', jump: true, states: { dq3: 'good' }, log: ['.withColumnRenamed("mobile", "phone")', '.withColumn("consent", coalesce(col("consent"), lit(False)))'], logTitle: 'The fix' }),
  st('silver3', 'Silver catches up', 'The merge completes, the new column is added to the Delta schema (schema evolution, deliberately enabled), and old rows get null for it.', { packet: 'merge ok · v 2,045', tone: 'res', jump: true }),
  st('bi3', 'The dashboards are current again', 'Total delay: a few hours, no wrong numbers published, and no data lost. The cost of the problem was bounded by the checks and by keeping the raw layer.', { packet: 'Done', tone: 'res', jump: true, callout: 'Plan for sources to change without warning.' }),
];

export const DB_LEVEL_3: LevelDef = {
  level: 3,
  name: 'The Data Platform',
  question: 'How does a company move data from its apps to trusted reports, models and real-time actions?',
  intro: 'A modern lakehouse platform end to end: change data capture and streams feed bronze, silver and gold Delta tables on object storage; Spark transforms them; a SQL warehouse serves analysts; and a catalog governs who sees what. Follow each part in action.',
  topics: ['Change data capture', 'Medallion layers', 'How Delta Lake updates and time travel work', 'Streaming vs batch', 'Fast analytical queries', 'Governance and privacy', 'Quality and schema drift'],
  scenarios: [
    { id: 'cdc', name: '1 · Capturing changes from the app database', blurb: 'An UPDATE in PostgreSQL reaches the lakehouse in seconds, without querying the table.', steps: cdc },
    { id: 'medallion', name: '2 · Bronze → silver → gold', blurb: 'A nightly pipeline: clean, check, merge and aggregate, with an atomic commit at each layer.', steps: medallion },
    { id: 'delta', name: '3 · How Delta Lake updates a table', blurb: 'Immutable files, a transaction log, snapshots, conflicts, time travel and housekeeping.', steps: delta },
    { id: 'stream', name: '4 · Real-time events (streaming)', blurb: 'Card payments scored for fraud within seconds, then replayed after a bug fix.', steps: stream },
    { id: 'analyst', name: '5 · An analyst queries the warehouse', blurb: 'Permissions, snapshot, file skipping and parallel scans over hundreds of gigabytes.', steps: analyst },
    { id: 'govern', name: '6 · Governance, masking and erasure', blurb: 'Classification, policies, lineage and a right-to-be-forgotten request.', steps: govern },
    { id: 'quality', name: '7 · A source changes its schema', blurb: 'Drift is caught, bad data is held back, and the day is replayed from bronze.', steps: quality },
  ],
};
