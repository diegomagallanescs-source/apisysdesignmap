import { st, type LevelDef } from './types';

export const LEVEL_1: LevelDef = {
  level: 1,
  name: 'Basic Request Flow',
  question: 'What is it?',
  intro:
    'Follow one request from a click in the browser to the database and back. Each stop explains, in plain English, what the component is for.',
  topics: ['Client requests', 'DNS', 'HTTP request / response', 'CDN', 'Load balancer', 'Backend server', 'Authentication vs authorization', 'Redis cache hit / miss', 'SQL and NoSQL', 'JSON'],
  scenarios: [
    {
      id: 'order-miss',
      name: 'View an order (first time · cache miss)',
      blurb: 'Ana opens order #42 in an online shop. Nothing is cached yet, so the request goes all the way to the databases.',
      steps: [
        st('client', 'You click “View order”', 'The browser builds an HTTP request: GET https://shop.example.com/api/orders/42. GET means “give me this”. Before it can send anything, it must find out which computer answers for shop.example.com.', {
          packet: 'GET /api/orders/42',
          more: 'An HTTP request is text with four parts: a method (GET, POST…), a path, headers (extra information such as who you are) and sometimes a body. The response has a status code (200 = OK, 404 = not found), headers and a body.',
        }),
        st('dns', 'Look up the address', 'DNS is the phone book of the internet. The browser asks “what is the IP address of shop.example.com?” and gets a number back: 203.0.113.10. The answer is remembered for a few minutes, so later requests skip this stop.', {
          packet: 'shop.example.com = ?',
          more: 'Only the name lookup goes to DNS. The order request itself is never sent through the DNS server.',
        }),
        st('client', 'Address found', 'The browser now knows where to send the request. It opens a secure (HTTPS) connection to 203.0.113.10 so nobody on the way can read or change what is sent.', { packet: '→ 203.0.113.10' }),
        st('internet', 'Across the internet', 'The request leaves your network and is passed from router to router, across networks owned by different companies, until it reaches that address. Each router only knows the next hop, not the whole route.', { packet: 'GET /api/orders/42' }),
        st('cdn', 'The edge: nearest door into the system', 'The address belongs to a CDN server close to you. It keeps copies of files that are identical for everyone, such as images and scripts. Your order is personal, so the CDN does not answer from a copy. It forwards the request to the origin.', {
          packet: 'not cacheable → origin',
          more: 'This is the first of two caches in the system. The CDN caches complete responses near users. Redis (later) caches data next to the backend. They solve different problems.',
        }),
        st('lb', 'Pick a healthy server', 'Several identical backend servers run the shop. The load balancer chooses one that is healthy and not overloaded. If a server crashes, the load balancer notices and stops sending requests to it.', { packet: '→ server 2 of 3' }),
        st('api', 'Authentication: who are you?', 'The backend server runs the application code. First it checks the proof of identity sent with the request: a token the browser received when Ana logged in. The token is valid, so the server knows the caller is Ana.', {
          packet: 'Authorization: Bearer …',
          tone: 'auth',
          more: 'No token, or a fake or expired one, ends the request here with 401 Unauthorized.',
        }),
        st('api', 'Authorization: are you allowed?', 'Knowing who you are is not enough. The server checks that Ana may see order 42: it must be her own order. Authentication answers “who are you?”. Authorization answers “may you do this?”.', {
          packet: 'Ana may read order 42 ✓',
          tone: 'auth',
          more: 'If Ana asked for somebody else’s order, the answer would be 403 Forbidden (or 404, to avoid revealing that the order exists).',
        }),
        st('redis', 'Check the cache first', 'Redis keeps recent answers in memory, which is extremely fast. The server asks for the key order:42. Nothing is stored yet. That is a cache miss, so the server has to ask the database.', {
          packet: 'GET order:42 → miss',
          tone: 'async',
        }),
        st('sql', 'Read the order from SQL', 'The SQL database is the permanent record of orders. Data is stored in tables of rows and columns. The server runs a query and gets the row for order 42 back.', { packet: 'SELECT … WHERE id = 42' }),
        st('nosql', 'Read product details from NoSQL', 'Product descriptions differ a lot from product to product, so this shop keeps them as flexible JSON documents in a NoSQL database. The server fetches the documents for the items in the order.', {
          packet: 'read product:881',
          more: 'Not every system has both kinds of database. Many work well with only SQL. This one uses both so you can see the difference.',
        }),
        st('redis', 'Save the answer for next time', 'The server stores the assembled order in Redis and tells it to forget the entry after 60 seconds (a TTL, “time to live”). For the next minute, order 42 can be answered from memory.', { packet: 'SET order:42 EX 60' }),
        st('api', 'Build the JSON response', 'The server turns the order into JSON, a simple text format every programming language understands, and replies with status 200 OK.', {
          packet: '200 OK  {"id":42,…}',
          tone: 'res',
          more: 'Example: {"id": 42, "status": "Shipped", "items": [{"name": "Desk lamp", "qty": 1}]}',
        }),
        st('lb', 'Back the way it came', 'The response travels back over the same open connections: backend → load balancer → CDN → internet.', { packet: '200 OK', tone: 'res' }),
        st('client', 'The page updates', 'The browser receives the JSON and draws the order on screen. The whole trip usually takes tens to a few hundred milliseconds.', {
          packet: '200 OK',
          tone: 'res',
          jump: true,
          metrics: [
            { label: 'Total time', value: '≈ 120 ms' },
            { label: 'Cache', value: 'Miss', tone: 'warn' },
          ],
        }),
      ],
    },
    {
      id: 'order-hit',
      name: 'View the same order again (cache hit)',
      blurb: 'Ana refreshes the page ten seconds later. The answer is still in Redis, so the databases are never asked.',
      steps: [
        st('client', 'Refresh the page', 'Same request: GET /api/orders/42. The browser still remembers the DNS answer and the secure connection is still open, so it can send immediately.', { packet: 'GET /api/orders/42' }),
        st('internet', 'Across the internet', 'The request travels over the already-open connection to the edge.', { packet: 'GET /api/orders/42' }),
        st('cdn', 'Still not a CDN job', 'Personal data is not cached at the edge, so the CDN forwards the request again.', { packet: 'not cacheable → origin' }),
        st('lb', 'Pick a healthy server', 'It may be a different server than last time. That is fine: the servers keep no memory of you, and the cache is shared by all of them.', { packet: '→ server 1 of 3' }),
        st('api', 'Who are you, and may you?', 'Authentication and authorization run on every request, cached or not. A cache must never be a way around permission checks.', { packet: 'Ana may read order 42 ✓', tone: 'auth' }),
        st('redis', 'Cache hit', 'The server asks Redis for order:42 and this time the answer is there. No database is needed.', { packet: 'GET order:42 → hit', tone: 'res' }),
        st('api', 'Build the JSON response', 'The server returns the cached order as JSON with 200 OK.', { packet: '200 OK  {"id":42,…}', tone: 'res' }),
        st('client', 'Faster answer', 'The response arrives sooner and the databases did no work. The cost: for up to 60 seconds the answer might be slightly out of date.', {
          packet: '200 OK',
          tone: 'res',
          jump: true,
          metrics: [
            { label: 'Total time', value: '≈ 45 ms', tone: 'good' },
            { label: 'Cache', value: 'Hit', tone: 'good' },
          ],
        }),
      ],
    },
    {
      id: 'static',
      name: 'Load the shop logo (CDN hit)',
      blurb: 'The page also needs logo.png. It is the same file for every visitor, which is exactly what a CDN is for.',
      steps: [
        st('client', 'The page needs an image', 'The browser requests GET /static/logo.png.', { packet: 'GET /static/logo.png' }),
        st('internet', 'A short trip', 'The request only has to reach the nearest CDN location, often in the same city.', { packet: 'GET /static/logo.png' }),
        st('cdn', 'CDN cache hit', 'The CDN already holds a copy of logo.png and returns it at once. The load balancer, the backend and the databases never see this request.', {
          packet: 'HIT → 200 OK',
          tone: 'res',
          more: 'The origin decides what may be cached with a response header such as Cache-Control: public, max-age=86400 (one day).',
        }),
        st('client', 'Image shown', 'The logo appears in a few milliseconds. Most of the bytes of a typical page are static files like this one, so the CDN removes most of the load from the origin.', {
          packet: '200 OK',
          tone: 'res',
          jump: true,
          metrics: [
            { label: 'Total time', value: '≈ 15 ms', tone: 'good' },
            { label: 'Origin work', value: 'None', tone: 'good' },
          ],
        }),
      ],
    },
  ],
};
