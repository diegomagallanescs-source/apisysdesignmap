import { st, type LevelDef } from '../data/types';

const read = [
  st('user', 'You open your order history', 'You tap “My orders”. The screen needs data that is not on your phone, so the app must fetch it from wherever it lives.', { packet: 'GET /orders', zoom: 1 }),
  st('app', 'The backend decides where to look', 'The server does not hold your orders in its own memory. It knows two places to ask: a fast cache, and the main database. It always tries the cheaper, faster one first.', { packet: 'who is this user? what do they need?', callout: 'Rule of thumb: ask the nearest, fastest store first.' }),
  st('cache', 'First visit: the cache has nothing', 'The cache is a small, very fast memory that holds recent answers. Nobody has asked for your orders lately, so this is a miss. A miss only costs about a millisecond.', {
    packet: 'orders:ana → not found',
    tone: 'err',
    metrics: [{ label: 'Cache lookup', value: '≈ 0.3 ms' }, { label: 'Result', value: 'miss', tone: 'warn' }],
  }),
  st('db', 'The database finds your rows', 'The backend sends a SQL query. The database uses an index to jump straight to your rows instead of reading every order ever placed, and returns them. Most of this time is spent reading from disk or memory pages.', {
    packet: 'SELECT … WHERE customer = 42',
    log: ['SELECT id, total, placed_at', 'FROM orders', 'WHERE customer_id = 42', 'ORDER BY placed_at DESC LIMIT 20;'],
    logTitle: 'The query',
    metrics: [{ label: 'Rows returned', value: '20' }, { label: 'Time', value: '≈ 8 ms' }],
  }),
  st('cache', 'The answer is saved in the cache for next time', 'Before replying, the backend stores the result in the cache for, say, 60 seconds. This pattern is called cache-aside.', { packet: 'save orders:ana (60 s)', tone: 'async', jump: true, callout: 'The price: for up to 60 seconds you might see slightly old data.' }),
  st('app', 'The backend builds the response', 'It turns the rows into JSON and sends them back.', { packet: '20 orders (JSON)', tone: 'res', jump: true }),
  st('user', 'You see your orders', 'About 15 milliseconds in total. If you refresh a few seconds later, the cache answers directly and the database is not touched at all.', { packet: 'Done', tone: 'res' }),
  st('cache', 'Second visit: a cache hit', 'You open the page again. This time the answer is already in fast memory. It returns in well under a millisecond and the database does nothing.', {
    packet: 'orders:ana → hit',
    tone: 'res',
    jump: true,
    metrics: [{ label: 'Total time', value: '≈ 2 ms', tone: 'good' }, { label: 'Database work', value: 'none', tone: 'good' }],
    callout: 'If 95 of every 100 requests are hits, the database only sees 5% of the traffic.',
  }),
];

const write = [
  st('user', 'You place an order', 'You press “Pay”. This is a write: it changes data that other people and systems will rely on, so it must be saved correctly, once, and permanently.', { packet: 'POST /orders', zoom: 1 }),
  st('app', 'The backend starts a transaction', 'It checks the input, then asks the database to begin a transaction: a bundle of changes that will either all succeed or all be undone.', { packet: 'BEGIN', callout: 'Never trust the screen: validate on the server.' }),
  st('db', 'It writes the order and takes the stock', 'Inside one transaction: insert the order, insert its lines, reduce the stock, record the payment. If anything fails, such as stock running out, everything is rolled back, and nothing is left half-done.', {
    packet: 'INSERT order · UPDATE stock',
    log: ['BEGIN;', 'INSERT INTO orders (…) VALUES (…);', 'UPDATE products SET stock = stock - 1 WHERE id = 7 AND stock > 0;', 'INSERT INTO payments (…) VALUES (…);', 'COMMIT;'],
    logTitle: 'One transaction',
    more: 'The database writes the change to a log on disk before it confirms. That log is why a power cut after “COMMIT” cannot lose your order.',
  }),
  st('db', 'COMMIT: the order is now durable', 'Once the log entry is safely on disk, the database tells the backend “done”. Your order will survive a crash. The tables themselves are tidied up on disk a little later.', { packet: 'COMMIT ✓', tone: 'res', jump: true, metrics: [{ label: 'Commit time', value: '≈ 3 ms' }] }),
  st('cache', 'The old cached answer is thrown away', 'Your “My orders” list in the cache is now wrong, because it does not include this order. The backend deletes it, so the next read goes to the database and gets fresh data.', { packet: 'delete orders:ana', tone: 'async', callout: 'Writing is easy. Keeping every copy of the data in step is the hard part.' }),
  st('app', 'The backend confirms', 'Only now does it tell you the order was placed.', { packet: '201 Created', tone: 'res', jump: true }),
  st('user', 'You see “Order placed”', 'Behind that one tap: a transaction, a durable log write, and a cache invalidation. A copy of the order will also be picked up later by the analytics pipeline.', { packet: 'Done', tone: 'res' }),
];

const upload = [
  st('user', 'You upload a profile photo', 'A 3 MB image. Photos are unstructured data: there are no columns to put it in, just a long list of bytes.', { packet: 'photo.jpg (3 MB)', zoom: 1 }),
  st('app', 'The backend does not carry the bytes', 'Pushing every file through your server wastes its time and memory. Instead, it asks the storage service for a short-lived, signed upload link and passes that link to your phone.', { packet: 'signed URL (valid 5 min)', callout: 'The link is a temporary key that allows only this one upload.' }),
  st('blob', 'The file goes straight to file storage', 'Your phone uploads the bytes directly to object storage (Azure Blob Storage). The storage service saves several copies in separate buildings, so a disk failure cannot lose your photo.', { packet: 'PUT photo.jpg', jump: true, metrics: [{ label: 'Stored copies', value: '3' }, { label: 'Cost', value: '≈ £0.02 / GB / month', tone: 'good' }], more: 'There are no real folders. “users/42/avatar.jpg” is just a name that contains slashes.' }),
  st('app', 'The upload is confirmed', 'The storage service tells the backend (through an event) that the file arrived and how big it is.', { packet: 'file saved · 3,145,728 bytes', tone: 'res', jump: true }),
  st('db', 'The database stores a small record about the file', 'Only a few facts are saved in the database: who owns it, its name, size, type and where it lives. The bytes stay in file storage. This is why photos do not slow down your database or bloat its backups.', {
    packet: 'INSERT avatar (user 42, url, size)',
    table: { title: 'Table: avatars', cols: ['user', 'url', 'size'], rows: [{ cells: ['42', 'blob://users/42/avatar.jpg', '3.1 MB'], mark: 'pick' }] },
  }),
  st('app', 'The backend returns the new profile', 'It sends back the photo’s address.', { packet: 'avatar url', tone: 'res', jump: true }),
  st('user', 'The app shows your photo', 'The app downloads the image straight from file storage (usually through a CDN near you). Your server never touched the bytes.', { packet: 'Done', tone: 'res', callout: 'Files in cheap object storage, a pointer in the database.' }),
];

const report = [
  st('db', 'Midnight: the day’s data is ready to copy', 'The live database is full of today’s orders. Management wants a report on years of orders. If someone ran that heavy query now, the shop would slow down for customers. So analytics gets its own copy.', { packet: 'nightly 02:00', zoom: 1, callout: 'Rule: never run big reports on the database that the app depends on.' }),
  st('pipe', 'The pipeline extracts the changes', 'A scheduled job reads only what changed since the last run, rather than copying everything again. It reads from a replica or the change log so the live system barely notices.', { packet: '48,000 new and changed rows', tone: 'async', facts: [['Schedule', 'every night, 02:00'], ['Reads', 'only changes since last run'], ['Source impact', 'minimal']] }),
  st('pipe', 'It cleans and reshapes the data', 'It removes duplicates and test orders, fixes dates, joins orders to customers and products, hides personal details that analysts should not see, and adds columns like “region”. This is the T of ETL: transform.', { packet: 'clean · join · mask', tone: 'async', callout: 'Bad data in means bad decisions out, so checks run here.' }),
  st('wh', 'The result is loaded into the warehouse', 'The tidy data is appended into big, column-based tables built for analysis. Years of history sit together, compressed to a fraction of their raw size.', { packet: 'append to sales_fact', tone: 'async', metrics: [{ label: 'History kept', value: '6 years' }, { label: 'Rows', value: '2.4 billion' }, { label: 'Layout', value: 'columns, compressed' }] }),
  st('dash', 'Next morning: someone opens the sales dashboard', 'The dashboard asks the warehouse “revenue by region by month”. This single question scans billions of rows.', { packet: 'SELECT region, month, SUM(revenue)', jump: true }),
  st('wh', 'The warehouse answers in seconds', 'Because it is stored in columns, it reads only the three columns it needs, and a cluster of machines scans in parallel. The same question on the live database could take an hour and disrupt the shop.', { packet: '120 rows', tone: 'res', metrics: [{ label: 'Scanned', value: '2.4 B rows' }, { label: 'Time', value: '≈ 4 s', tone: 'good' }] }),
  st('dash', 'The chart appears', 'The business sees yesterday’s numbers. The freshness of this data is whatever the pipeline schedule allows, so it is fine for reports, but not for “what is in stock right now”.', { packet: 'Done', tone: 'res', callout: 'Two databases, two jobs: one to run the business, one to understand it.' }),
];

export const DB_LEVEL_1: LevelDef = {
  level: 1,
  name: 'Where Data Lives',
  question: 'When an app reads, saves or reports on data, where does it actually go?',
  intro: 'Follow four everyday journeys: reading a page, saving an order, uploading a photo, and building a report. You will meet the five places data lives (cache, database, file storage, pipeline and warehouse) and see why each one exists.',
  topics: ['Reading with a cache', 'Saving safely (transactions)', 'Files vs database records', 'Pipelines and reporting', 'Operational vs analytical data'],
  scenarios: [
    { id: 'read', name: '1 · Read a page (cache vs database)', blurb: 'Open your order history twice: a cache miss that goes to the database, then a cache hit.', steps: read },
    { id: 'write', name: '2 · Save an order (a transaction)', blurb: 'A write that must be correct and permanent, and the cache that has to be cleaned up afterwards.', steps: write },
    { id: 'upload', name: '3 · Upload a photo (files vs records)', blurb: 'Why the picture goes to file storage and only a small record goes to the database.', steps: upload },
    { id: 'report', name: '4 · Build a report (pipeline to warehouse)', blurb: 'How the day’s orders reach the analytics store, and why reports do not run on the live database.', steps: report },
  ],
};
