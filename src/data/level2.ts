import { st, type LevelDef } from './types';

export const LEVEL_2: LevelDef = {
  level: 2,
  name: 'Backend & Distributed Processing',
  question: 'How does it work?',
  intro:
    'The same map, opened up. Step inside the ASP.NET Core application, then compare a request that waits for its answer with one that hands slow work to a queue.',
  topics: ['API gateway', 'Kestrel', 'Middleware pipeline', 'Controllers and services', 'async / await', 'Concurrency vs parallelism', 'Message queues', 'Producers and consumers', 'Background workers', 'Retries and idempotency', 'Worker scaling'],
  extraEdges: [
    ['client', 'dns'],
    ['client', 'internet'],
    ['internet', 'cdn'],
    ['cdn', 'lb'],
    ['service', 'nosql'],
    ['queue', 'worker2'],
    ['kestrel', 'middleware'],
  ],
  scenarios: [
    {
      id: 'sync',
      name: 'Synchronous read · GET /api/orders/42',
      blurb: 'The client waits on an open connection until the backend has the final answer. Watch which code runs, and when a thread is actually in use.',
      steps: [
        st('client', 'Same request, closer look', 'GET /api/orders/42 again. DNS, the internet and the CDN behave as in Level 1, so this time the camera goes straight to the data center.', { packet: 'GET /api/orders/42', zoom: 0.9 }),
        st('lb', 'Load balancer', 'Chooses a healthy instance of the API gateway and backend. Nothing new here.', { packet: 'GET /api/orders/42', jump: true }),
        st('apigw', 'API gateway routes the call', 'The gateway matches the path /api/orders/* to the orders backend. On the way it can verify that a token is present and well-formed, count the call against a rate limit and add a correlation ID header for tracing.', {
          packet: '/api/orders/* → orders-api',
          more: 'A gateway and a load balancer overlap but are not the same thing. The load balancer spreads traffic over identical instances. The gateway understands APIs: products, versions, consumers, policies.',
        }),
        st('kestrel', 'Kestrel accepts the request', 'Kestrel, the web server inside the app process, reads the bytes from the connection and builds an HttpContext object. A thread from the .NET thread pool is assigned to run the request code.', {
          packet: 'HttpContext created',
          zoom: 1.45,
          more: 'The thread is borrowed, not owned. As soon as the code has to wait for something (database, cache, another service) the thread can go back to the pool.',
        }),
        st('middleware', 'Middleware pipeline', 'The HttpContext passes through a chain of middleware. Routing finds the matching endpoint. Authentication reads the bearer token and fills in HttpContext.User. Authorization checks the endpoint’s [Authorize] policy. Any of them can stop the request, for example with 401.', {
          packet: 'routing → authN → authZ',
          tone: 'auth',
          zoom: 1.45,
          more: 'app.UseExceptionHandler(); app.UseRouting(); app.UseAuthentication(); app.UseAuthorization(); app.MapControllers();  The order of these lines is the order of execution.',
        }),
        st('controller', 'Controller action', 'Routing selected OrdersController.Get(int id). Model binding converts “42” from the URL into an int and validates it. The controller stays thin: it calls the service and will turn the result into an HTTP response.', { packet: 'OrdersController.Get(42)', zoom: 1.45 }),
        st('service', 'Service: business logic', 'OrderService.GetAsync(42) contains the rules: check the cache, load the order, confirm it belongs to the caller, map it to a DTO. Each I/O call is awaited.', { packet: 'await GetAsync(42)', zoom: 1.45 }),
        st('redis', 'Cache lookup', 'await cache.GetAsync("order:42"). A sub-millisecond network round trip inside the data center. Result: miss.', { packet: 'GET order:42 → miss', tone: 'async' }),
        st('service', 'Back in the service', 'The method resumes after the await and decides to query the database.', { packet: 'miss → query database', zoom: 1.45 }),
        st('sql', 'Database query: nobody is blocked', 'await db.Orders.FirstOrDefaultAsync(o => o.Id == 42). The query goes out over a pooled connection. While the database works (about 12 ms, simulated) no thread waits: await handed the thread back to the pool, where it serves other requests. When the rows arrive, any pool thread continues the method.', {
          packet: 'SELECT … WHERE Id = @id',
          more: 'This request is still synchronous for the client: it waits for the answer on an open connection. Asynchronous programming (async/await) is about not tying up a thread while waiting. It needs no message queue. Even fully blocking code would only block its own thread, not the server; the danger is that under load all pool threads end up blocked and new requests wait (thread-pool starvation).',
        }),
        st('service', 'Resume, cache, map', 'The service stores the result in Redis with a 60-second TTL and maps the entity to an OrderDto so internal columns are not exposed.', { packet: 'SET order:42 EX 60', zoom: 1.45 }),
        st('controller', 'return Ok(dto)', 'The controller returns Ok(dto). ASP.NET Core serialises it to JSON with System.Text.Json and the response flows back out through the middleware in reverse order.', { packet: '200 OK  {"id":42,…}', tone: 'res', zoom: 1.45 }),
        st('apigw', 'Back through the gateway', 'The gateway records status and duration for this call and forwards the response.', { packet: '200 OK', tone: 'res', jump: true }),
        st('client', 'Response received', 'The client waited the whole time and now has the final result. That is what “synchronous request/response” means at the system level, even though the server code inside was asynchronous.', {
          packet: '200 OK',
          tone: 'res',
          jump: true,
          zoom: 0.9,
          metrics: [
            { label: 'Total time', value: '≈ 60 ms' },
            { label: 'Thread busy for', value: '≈ 2 ms', tone: 'good' },
          ],
        }),
      ],
    },
    {
      id: 'queued',
      name: 'Queued background work · POST /api/orders',
      blurb: 'Placing an order involves slow, failure-prone steps (charge the card, send email). The API stores the order, queues the rest and answers immediately.',
      steps: [
        st('client', 'Place an order', 'POST /api/orders with the basket as JSON. Completing an order means charging a card through a payment provider and sending a confirmation email. That can take seconds and either step can fail.', { packet: 'POST /api/orders', zoom: 0.9 }),
        st('apigw', 'Gateway', 'Routes the POST to the orders backend, as before.', { packet: 'POST /api/orders', jump: true }),
        st('controller', 'OrdersController.Create', 'Kestrel and the middleware run as in the previous scenario. Model binding turns the JSON body into a CreateOrderRequest and validates it.', { packet: 'Create(request)', jump: true, zoom: 1.45 }),
        st('service', 'Do the essential part now', 'The service checks stock and prices, then does only what must be true before answering: the order has to be stored safely.', { packet: 'await PlaceAsync(…)', zoom: 1.45 }),
        st('sql', 'INSERT the order (synchronous step)', 'INSERT INTO Orders … with status Pending, inside a transaction. The request awaits this because the client must not be told “accepted” unless the order really exists. New id: 43.', { packet: 'INSERT order 43 (Pending)' }),
        st('service', 'Order stored', 'The transaction is committed. The slow steps are still open.', { packet: 'order 43 committed', zoom: 1.45 }),
        st('queue', 'Publish a message', 'The service (the producer) sends OrderPlaced { orderId: 43 } to the queue. It does not know or care which process will handle it, or when. The queue stores the message durably.', {
          packet: 'OrderPlaced { 43 }',
          tone: 'async',
          more: 'What if the app crashes between the INSERT and the publish? Production systems often use the transactional outbox pattern: write the message to an Outbox table in the same database transaction, and let a relay publish it afterwards.',
        }),
        st('controller', '202 Accepted', 'The controller returns 202 Accepted with a Location header pointing at /api/orders/43. Meaning: “received, not finished yet”.', { packet: '202 Accepted', tone: 'res', jump: true, zoom: 1.45 }),
        st('client', 'The user is free after ≈ 50 ms', 'The page shows “Order received”. The client can poll GET /api/orders/43 or be notified when the status changes. Meanwhile, in the data center…', {
          packet: '202 Accepted',
          tone: 'res',
          jump: true,
          zoom: 0.9,
          metrics: [
            { label: 'Response time', value: '≈ 50 ms', tone: 'good' },
            { label: 'Order status', value: 'Pending', tone: 'warn' },
          ],
        }),
        st('queue', 'The message waits', 'Queue depth: 1. The queue decouples the two sides in time. The worker might be busy, restarting or scaled down to zero; the message stays until someone processes it.', { packet: 'depth: 1', tone: 'async', jump: true }),
        st('worker', 'A consumer picks it up', 'A background worker receives the message in peek-lock mode: the message becomes invisible to other consumers but is not deleted until the worker confirms success.', { packet: 'receive (peek-lock)', tone: 'async' }),
        st('worker', 'Attempt 1 fails', 'The payment provider times out. The worker abandons the message, which makes it visible again. The queue raises its delivery count to 2 and redelivers it after a delay.', {
          packet: 'payment timeout ✗',
          tone: 'err',
          states: { worker: 'warn' },
          more: 'Delivery is at-least-once, so a message can be processed twice (for example if the worker crashed after charging but before confirming). The handler must be idempotent: here it passes orderId 43 as an idempotency key so the payment provider charges only once.',
        }),
        st('worker', 'Attempt 2 succeeds', 'The retry goes through. The worker completes the message, which finally removes it from the queue. The user never saw the failure.', { packet: 'charged ✓ · complete', tone: 'res', states: { worker: 'good' } }),
        st('sql', 'UPDATE the order', 'The worker sets the order status to Confirmed. The next GET /api/orders/43 shows the new status.', { packet: 'UPDATE order 43 → Confirmed', tone: 'async' }),
        st('worker2', 'More orders than one worker can handle', 'During a sale, messages arrive faster than one worker processes them and the queue grows. More worker instances are started. They compete for messages; each message goes to exactly one worker. Workers scale independently of the web API.', {
          packet: 'scale out: 1 → 2 workers',
          tone: 'async',
          jump: true,
          states: { worker2: 'good' },
          metrics: [
            { label: 'Queue depth', value: '1 200 → 0', tone: 'good' },
            { label: 'Workers', value: '2' },
          ],
        }),
        st('queue', 'What the queue bought, and what it cost', 'Gained: a fast response, automatic retries, and a buffer that absorbs bursts. Paid: the order is “Pending” for a while (eventual consistency), handlers must be idempotent, and there is a new component to run and monitor.', { packet: 'trade-off', tone: 'async', jump: true }),
      ],
    },
    {
      id: 'conc',
      name: 'Two requests at once · concurrency vs parallelism',
      blurb: 'Why one request waiting on the database does not hold up everyone else.',
      steps: [
        st('kestrel', 'Two requests arrive together', 'Request A (order 42) and request B (order 77) reach the same backend instance in the same millisecond. Kestrel hands each to the thread pool.', { packet: 'A + B', count: 2, zoom: 1.45 }),
        st('service', 'A runs, then awaits', 'Thread T1 runs request A through middleware, controller and service until it hits await on the database call. The query is sent. T1 is released back to the pool.', { packet: 'A: await db…', zoom: 1.45, jump: true }),
        st('sql', 'A’s query is in flight', 'The database is working on A’s query. On the web server, nothing is waiting for it: there is only a small record saying “continue method A when this I/O completes”.', { packet: 'A: SELECT … (12 ms)' }),
        st('service', 'B runs on the freed thread', 'T1 (or any other pool thread) picks up request B and runs it to its own await. Two requests are now in progress at once on one thread. That is concurrency: overlapping in time by taking turns at the waiting points.', {
          packet: 'B: await db…',
          zoom: 1.45,
          more: 'Concurrency is about structure: many tasks in progress. Parallelism is about execution: several tasks running at the same instant on different CPU cores. A single-core machine can be highly concurrent but never parallel.',
        }),
        st('service', 'Parallelism: several cores', 'This server has several cores, so when both results arrive, threads T1 and T2 can run the remaining code for A and B at exactly the same time. Web requests are mostly waiting on I/O, so they profit from concurrency (async). CPU-heavy work such as image resizing profits from parallelism (more cores).', {
          packet: 'A ∥ B on 2 cores',
          zoom: 1.45,
          count: 2,
        }),
        st('kestrel', 'So what does blocking code do?', 'With blocking calls (.Result, .Wait(), synchronous drivers) each waiting request keeps its thread. One slow request still blocks only itself. Under load, though, hundreds of threads sit idle waiting, the pool grows slowly, and new requests queue up even though the CPU is nearly idle.', {
          packet: 'A ✓  B ✓',
          tone: 'res',
          zoom: 1.45,
          jump: true,
          metrics: [
            { label: 'Async · threads for 1 000 waits', value: '≈ 10–20', tone: 'good' },
            { label: 'Blocking · threads for 1 000 waits', value: '1 000', tone: 'bad' },
          ],
        }),
      ],
    },
  ],
};
