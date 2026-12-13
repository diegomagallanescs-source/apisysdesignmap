import { st, type LevelDef } from '../data/types';

// ---------------------------------------------------------------- a SELECT inside PostgreSQL
const select = [
  st('app2', 'The app builds a query with parameters', 'The code asks for one customer’s recent orders. The user ID is sent as a separate parameter, never pasted into the SQL text, so a hostile input cannot become code (that is how SQL injection is avoided).', {
    packet: 'SELECT … WHERE customer_id = $1',
    zoom: 1,
    log: ['SELECT id, total, placed_at', 'FROM orders', 'WHERE customer_id = $1   -- $1 = 42', 'ORDER BY placed_at DESC', 'LIMIT 20;'],
    logTitle: 'The query',
  }),
  st('redis2', 'First, ask the cache', 'The app checks Redis for a stored answer under the key orders:42. Redis is a hash table in RAM, so the answer comes back in a fraction of a millisecond. This time it is a miss.', { packet: 'GET orders:42 → nil', tone: 'err', metrics: [{ label: 'Redis', value: '≈ 0.3 ms' }, { label: 'Result', value: 'miss', tone: 'warn' }] }),
  st('pool2', 'It borrows a database connection', 'Opening a new connection would cost a TCP handshake, TLS and a login (tens of milliseconds). Instead the pool hands over one that is already open and authenticated, and takes it back when the query finishes.', { packet: 'borrow connection 3 of 10', metrics: [{ label: 'Borrow', value: '< 0.1 ms', tone: 'good' }] }),
  st('parse2', 'The planner chooses a strategy', 'The database parses the text, checks the user is allowed to read the table, and then picks the cheapest route. It estimates that “customer_id = 42” matches about 30 of 20 million rows, so using the index is far cheaper than reading the whole table.', {
    packet: 'plan: index scan',
    tone: 'async',
    log: ['Limit  (cost=0.56..48.20 rows=20)', '  -> Index Scan Backward using orders_cust_date_idx', '       Index Cond: (customer_id = 42)'],
    logTitle: 'EXPLAIN',
    callout: 'Slow query? Run EXPLAIN. If it says “Seq Scan” on a big table, you probably need an index.',
  }),
  st('idx2', 'The index finds the rows', 'The B-tree has a root page, a branch page and a leaf page: just three page reads to find all of customer 42’s rows, even though the table has 20 million. The leaf holds pointers to where each row lives.', {
    packet: 'customer 42 → 30 row locations',
    tone: 'async',
    table: { title: 'B-tree lookup', cols: ['Level', 'Page', 'Action'], rows: [{ cells: ['root', 'page 1', 'go to key range 40–50'] }, { cells: ['branch', 'page 218', 'go to leaf for 42'] }, { cells: ['leaf', 'page 9,114', 'row pointers found'], mark: 'pick' }] },
  }),
  st('buf2', 'Is the table page already in memory?', 'The executor needs table page 41,822. It asks the buffer pool first. If the page is there (a hit), it is read in microseconds. If not, it must be loaded from the SSD.', { packet: 'page 41,822?', tone: 'async', jump: true, metrics: [{ label: 'Hit rate (typical)', value: '99%', tone: 'good' }] }),
  st('heap2', 'A miss: read the page from SSD', 'The 8 KB page is read from the data file on NVMe, which takes about 100 microseconds (a thousand times slower than RAM). A spinning hard disk would take about 8 ms.', { packet: 'read 8 KB', tone: 'async', metrics: [{ label: 'SSD read', value: '≈ 100 µs' }, { label: 'RAM read', value: '≈ 0.1 µs', tone: 'good' }, { label: 'HDD read', value: '≈ 8,000 µs', tone: 'warn' }] }),
  st('buf2', 'The page is kept in the buffer pool', 'The page stays in memory, so the next query touching this customer’s orders skips the disk. Popular pages stay, and rarely used ones are evicted. This is why a database with enough RAM for its busy data is so much faster.', { packet: 'cached page 41,822', tone: 'async', jump: true, callout: '“Working set fits in RAM” is the most important performance fact about a database.' }),
  st('exec2', 'The executor picks out the rows', 'It reads the 20 newest rows from the page, filters, sorts if needed, and builds the result. Only the requested columns are returned.', { packet: '20 rows', tone: 'async', jump: true }),
  st('pool2', 'Rows stream back, and the connection is released', 'The result travels back over the connection in the database’s wire protocol. The connection returns to the pool for the next request.', { packet: '20 rows (id, total, date)', tone: 'res', jump: true, metrics: [{ label: 'Query time', value: '≈ 1.4 ms' }] }),
  st('redis2', 'The answer is cached', 'The app writes the result to Redis with a 60-second time-to-live. The next 500 identical requests will never reach the database.', { packet: 'SET orders:42 (60 s)', tone: 'async', jump: true, callout: 'The write path must delete this key, or users see stale data.' }),
  st('app2', 'The app maps rows to objects', 'The rows become objects or JSON for the response. Total time: about 3 ms. Without the index it would be several seconds and the whole server would feel it.', { packet: 'Done', tone: 'res', jump: true }),
];

// ---------------------------------------------------------------- an INSERT and durability
const insert = [
  st('app2', 'The app sends an INSERT in a transaction', 'A new order is being saved. The app starts a transaction so that the order and the stock change either both happen or neither does.', { packet: 'BEGIN; INSERT INTO orders …', zoom: 1, log: ['BEGIN;', 'INSERT INTO orders (customer_id, total) VALUES ($1, $2);', 'UPDATE products SET stock = stock - 1 WHERE id = $3;', 'COMMIT;'], logTitle: 'The transaction' }),
  st('pool2', 'It uses a pooled connection', 'The same connection stays pinned to this transaction until it commits or rolls back.', { packet: 'connection 5' }),
  st('parse2', 'The statement is parsed and checked', 'The planner checks columns, types, permissions and constraints such as NOT NULL and foreign keys.', { packet: 'plan: insert', tone: 'async' }),
  st('exec2', 'A new row version is created', 'PostgreSQL never overwrites a row in place. It writes a new version stamped with this transaction’s ID, and old readers keep seeing the old version until you commit (MVCC). This is why readers do not block writers.', { packet: 'new row version', tone: 'async', callout: 'Old versions pile up until VACUUM removes them, which is why “autovacuum” matters.' }),
  st('buf2', 'The page is changed in memory only', 'The target page is loaded into the buffer pool and the row is added there. The page is now “dirty”. It is not written to disk yet, because random disk writes would be slow.', { packet: 'page 41,822 (dirty)', tone: 'async' }),
  st('wal2', 'The change is appended to the write-ahead log', 'Instead, a compact record of the change is appended to the log. Sequential appends are fast, and the log is flushed (fsync) to the SSD before anything is acknowledged.', {
    packet: 'WAL record · fsync',
    tone: 'async',
    jump: true,
    metrics: [{ label: 'fsync', value: '≈ 0.5–2 ms' }, { label: 'Order', value: 'log first, data later', tone: 'good' }],
    callout: 'The commit is real the moment the log is on disk.',
  }),
  st('wal2', 'COMMIT: durable', 'The log record for COMMIT is flushed. Now the transaction cannot be lost: even if the server crashes this instant, replaying the log recreates the order.', { packet: 'COMMIT ✓', tone: 'res', states: { wal2: 'good' } }),
  st('pool2', 'The app is told “OK”', 'Only after the log is safe does the database reply. The connection goes back to the pool.', { packet: 'COMMIT OK', tone: 'res', jump: true, metrics: [{ label: 'Client waited', value: '≈ 3 ms' }] }),
  st('repl2', 'A replica replays the log', 'The log is also streamed to a read replica, which applies the same change to its own copy. This is asynchronous, so the replica is typically a few milliseconds to a second behind.', { packet: 'WAL stream', tone: 'async', jump: true, metrics: [{ label: 'Replication lag', value: '≈ 40 ms' }] }),
  st('heap2', 'Later, a checkpoint writes the page', 'In the background, dirty pages are written to the data files in efficient batches. Once the checkpoint completes, older log files are no longer needed for crash recovery.', { packet: 'checkpoint: 12,000 pages', tone: 'async', jump: true }),
  st('redis2', 'The stale cache entry is deleted', 'The app removes orders:42 from Redis. Otherwise the next read would show a list without the new order.', { packet: 'DEL orders:42', tone: 'async', jump: true }),
  st('app2', 'Done', 'Four things made it safe: a transaction, a log, copies and a clean cache. Backups and the log together also allow “restore to 14:07:31”, in case someone later makes a mistake.', { packet: 'order saved', tone: 'res', jump: true }),
];

// ---------------------------------------------------------------- partitioning, sharding, replicas
const scale = [
  st('app2', 'One server is no longer enough', 'The app now has 10 million users. A single database can no longer hold all the data in RAM, and one server cannot take all the writes. The data must be split.', { packet: 'GET user 8472 · SEARCH all users', zoom: 1 }),
  st('router2', 'The router picks a shard from the key', 'Users are split by a partition key (user ID). The router computes hash(8472) mod 2 = 1 and knows that shard B owns this user. It only needs to send the query to one machine.', {
    packet: 'hash(8472) → shard B',
    tone: 'async',
    table: { title: 'Routing by key', cols: ['User ID', 'hash mod 2', 'Shard'], rows: [{ cells: ['8470', '0', 'A'], dim: true }, { cells: ['8471', '0', 'A'], dim: true }, { cells: ['8472', '1', 'B'], mark: 'pick' }, { cells: ['8473', '0', 'A'], dim: true }] },
  }),
  st('shb2', 'Only shard B does any work', 'It holds half the data, so its tables and indexes are smaller, and more of them fit in RAM. Shard A is not disturbed. Adding more shards adds capacity almost linearly for queries like this one.', { packet: 'user 8472 found', tone: 'res', metrics: [{ label: 'Shards touched', value: '1 of 2', tone: 'good' }, { label: 'Time', value: '≈ 2 ms' }] }),
  st('shb2', 'Inside a shard, tables are partitioned by date', 'Orders are also partitioned by month. A query for March only opens the March partition and skips the rest (partition pruning). Old months can be moved to cheaper storage or dropped quickly.', { packet: 'orders_2026_03 only', tone: 'async', table: { title: 'Partitions of orders', cols: ['Partition', 'Rows', 'Read?'], rows: [{ cells: ['orders_2026_01', '4.1 M', 'skipped'], dim: true }, { cells: ['orders_2026_02', '3.8 M', 'skipped'], dim: true }, { cells: ['orders_2026_03', '4.4 M', 'read'], mark: 'pick' }] } }),
  st('router2', 'A query without the key must ask everyone', 'Now: “find all users named Smith”. The partition key is not part of the query, so the router cannot know where they are. It sends the query to every shard (scatter) and waits.', { packet: 'name = "Smith" → all shards', tone: 'err', jump: true, callout: 'This is the cost of sharding: any query not aligned to the key becomes a fan-out.' }),
  st('sha2', 'Shard A scans its part', 'It runs the query on its own half of the data.', { packet: '131 matches', tone: 'async' }),
  st('shb2', 'Shard B scans its part', 'Same query, in parallel on a different machine.', { packet: '127 matches', tone: 'async' }),
  st('router2', 'The router merges the answers', 'It gathers all the partial results, sorts and limits them, and returns one answer. The response is only as fast as the slowest shard.', { packet: '258 matches', tone: 'res', jump: true, metrics: [{ label: 'Shards touched', value: '2 of 2', tone: 'warn' }, { label: 'Time', value: '≈ 40 ms' }] }),
  st('repl2', 'Reads are spread over replicas', 'Each shard also has read replicas. Heavy read traffic (browsing, search) goes to replicas, while writes go to the primary. This scales reads, but the replicas lag slightly behind.', { packet: 'read from replica', tone: 'async', jump: true }),
  st('app2', 'The app must handle “eventual” consistency', 'You change your display name and reload at once. If the reload goes to a replica that has not caught up, you see the old name. The common fix is read-your-writes: for a few seconds after a write, send that user’s reads to the primary.', { packet: 'route own reads to primary', tone: 'res', jump: true, callout: 'Faster and bigger always costs some simplicity or consistency.' }),
];

// ---------------------------------------------------------------- a Spark job
const spark = [
  st('orch2', 'The orchestrator starts the job', 'At 02:00 the schedule fires, or a new file lands. The orchestrator starts a Spark cluster (or wakes an existing one) and passes the date to process as a parameter.', { packet: 'run daily_sales(date=2026-03-04)', zoom: 1, facts: [['Trigger', 'schedule 02:00'], ['Retries', '3 with back-off'], ['On failure', 'alert the data team']] }),
  st('drv2', 'The driver turns code into a plan', 'The PySpark code only describes the work (lazy evaluation). The driver combines it into an optimised plan with stages: read, filter, shuffle, aggregate, write. Nothing has been read yet.', {
    packet: 'plan: 3 stages',
    tone: 'async',
    log: ['df = spark.read.format("delta").load("lake/silver/orders")', 'out = (df', '  .filter(col("order_date") == "2026-03-04")', '  .groupBy("region")', '  .agg(sum("total").alias("revenue")))', 'out.write.format("delta").mode("append").save("lake/gold/daily_sales")'],
    logTitle: 'PySpark',
  }),
  st('lake2', 'It prunes what it does not need to read', 'The files are in folders by date. The filter on order_date means only one of 1,460 daily folders is read, and inside each Parquet file only the “region”, “total” and “order_date” columns, thanks to the columnar layout.', {
    packet: '1 folder · 3 columns',
    tone: 'async',
    jump: true,
    metrics: [{ label: 'Data on disk', value: '2.1 TB' }, { label: 'Actually read', value: '1.4 GB', tone: 'good' }],
    callout: 'The fastest data to process is the data you skip.',
  }),
  st('exe2', 'Executors read partitions in parallel', 'The 1.4 GB is split into 128 MB partitions, so there are about 11 of them. Each executor core takes one partition at a time and reads from object storage over the network. More cores means more partitions processed at once.', { packet: '11 partitions on 4 executors', tone: 'async', jump: true, metrics: [{ label: 'Cores', value: '16' }, { label: 'Partitions', value: '11' }] }),
  st('exe2', 'A shuffle brings equal keys together', 'To sum revenue per region, every row for “North” must be on the same machine. Executors exchange data over the network so that each region’s rows meet. Shuffles are the most expensive part of a Spark job.', { packet: 'shuffle by region', tone: 'async', callout: 'If one region has 90% of the rows, one executor does almost all the work (data skew).' }),
  st('exe2', 'Each executor aggregates its keys', 'Now each machine sums its regions. The result is tiny (a few rows), compared with the billions of rows read.', { packet: '8 rows', tone: 'res' }),
  st('lake2', 'The result is written as new files, then committed', 'Executors write new Parquet files in parallel, and then the driver adds a single entry to the Delta log. If the job dies halfway, the log is not updated, so readers never see half a result.', { packet: 'write + commit v412', tone: 'res', jump: true, facts: [['Format', 'Delta (Parquet + log)'], ['Mode', 'append'], ['Atomic', 'one log commit']] }),
  st('drv2', 'The driver reports success', 'Job statistics are logged: bytes read, shuffle size, duration.', { packet: 'job ok · 3 min 12 s', tone: 'res', jump: true }),
  st('orch2', 'The orchestrator runs the next step', 'It marks the task succeeded, triggers the downstream step (refresh the dashboard dataset), and checks the freshness expectation. If something had failed, it would retry, then alert.', { packet: 'next: refresh dashboard', tone: 'res', jump: true, callout: 'Make jobs idempotent: re-running the same day must not double-count.' }),
];

// ---------------------------------------------------------------- document store and object store
const object = [
  st('app2', 'A product page needs details and a picture', 'Two different kinds of data are needed: a flexible, nested description (a document) and a large image (a blob). They are stored in two different systems, each suited to its shape.', { packet: 'GET /products/p-77', zoom: 1 }),
  st('mongo2', 'MongoDB returns one document', 'The product’s variants, specs and the latest three reviews were stored together in a single document, so one read by _id returns everything. In a relational design that would be joins over five tables.', {
    packet: 'find({ _id: "p-77" })',
    tone: 'async',
    log: ['{', '  "_id": "p-77",', '  "name": "Trail Jacket",', '  "variants": [ { "size": "M", "stock": 14 }, { "size": "L", "stock": 3 } ],', '  "specs": { "waterproof": true, "weight_g": 540 },', '  "image": "https://shop.blob.core.windows.net/img/p-77.jpg"', '}'],
    logTitle: 'The document',
    metrics: [{ label: 'Reads', value: '1' }, { label: 'Time', value: '≈ 2 ms' }],
  }),
  st('app2', 'The response contains the document and a link', 'The app does not carry the image. It returns the product data with the picture’s address, and the browser fetches the image itself.', { packet: 'product JSON + image URL', tone: 'res', jump: true }),
  st('blobfe2', 'The browser requests the image from storage', 'The request goes to the storage account’s front end over HTTPS. It checks that the URL is valid (public, or carries a signed token that has not expired).', { packet: 'GET /img/p-77.jpg', jump: true, callout: 'Signed URLs let you share a private file temporarily without handing out a password.' }),
  st('blobst2', 'A storage node reads the bytes', 'Objects are split into blocks and stored three times across different servers and buildings. The front end picks a healthy copy and reads it. A failed disk is rebuilt from the other copies without anyone noticing.', { packet: '3 blocks · copy from zone 2', tone: 'async', metrics: [{ label: 'Copies', value: '3' }, { label: 'Durability', value: '99.999999999%', tone: 'good' }], more: 'Object stores cannot edit part of a file. To change an object, you upload a new version of the whole thing.' }),
  st('blobfe2', 'The bytes are streamed back, with caching headers', 'The image is returned with headers telling the browser (and any CDN) to keep it for a day. The next visitor near that CDN will not touch the storage account at all.', { packet: '184 KB · cache-control 1 day', tone: 'res', jump: true, metrics: [{ label: 'Size', value: '184 KB' }, { label: 'Storage cost', value: '≈ £0.0000036 / month', tone: 'good' }] }),
  st('app2', 'The page is assembled', 'Two stores, each doing what it is best at: a document database for flexible structured content, and an object store for large files. The app’s job was only to point from one to the other.', { packet: 'Done', tone: 'res', jump: true, callout: 'Pick storage by the shape of the data and how it is read.' }),
];

export const DB_LEVEL_2: LevelDef = {
  level: 2,
  name: 'Inside the Storage',
  question: 'What happens on disk and in memory when data is read, written, split up and processed?',
  intro: 'Open the boxes from Level 1. Follow a query through the planner, index and buffer pool down to the SSD; a write through the log; data split across shards and partitions; a Spark job over a lake; and a document and an image fetched from MongoDB and Blob Storage.',
  topics: ['Queries, plans and indexes', 'Buffer pool, SSD and caching', 'Write-ahead log and durability', 'Partitioning, sharding and replicas', 'PySpark and parallel processing', 'Document and object storage'],
  scenarios: [
    { id: 'select', name: '1 · A SELECT inside PostgreSQL', blurb: 'Cache, connection pool, planner, index, buffer pool and SSD. See where the milliseconds go.', steps: select },
    { id: 'insert', name: '2 · An INSERT and the write-ahead log', blurb: 'How a write becomes durable: log first, data later, replica after that.', steps: insert },
    { id: 'scale', name: '3 · Partitions, shards and replicas', blurb: 'What happens when one server is not enough, and what splitting the data costs.', steps: scale },
    { id: 'spark', name: '4 · A PySpark job over a data lake', blurb: 'Driver, executors, partitions, shuffle and an atomic Delta write.', steps: spark },
    { id: 'object', name: '5 · A MongoDB document and a Blob image', blurb: 'How a product page is built from a document store and an object store.', steps: object },
  ],
};
