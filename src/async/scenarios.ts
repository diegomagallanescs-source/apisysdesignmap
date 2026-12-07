import type { Seg, Setup } from './engine';

export interface AsyncVariant {
  label: string;
  kind: 'bad' | 'good' | 'alt';
  code: string;
  program: Seg[];
}

export interface AsyncScenario {
  id: string;
  name: string;
  question: string;
  intro: string;
  threads: Setup['threads'];
  arrivals: Setup['arrivals'];
  variants: [AsyncVariant, AsyncVariant];
  takeaway: string;
}

const cpu = (line: string, label: string, ticks = 1): Seg => ({ kind: 'cpu', line, label, ticks });

// ---------- one database query, blocking or awaited ----------
const SYNC_GET: AsyncVariant = {
  label: 'Blocking (sync)',
  kind: 'bad',
  code: `[HttpGet("{id:int}")]
public ActionResult<OrderDto> GetById(int id)
{
    var userId = User.GetId();
    var order = db.Orders.Find(id);   // the thread waits here
    return Ok(OrderDto.From(order));
}`,
  program: [cpu('var userId', 'reading the user'), { kind: 'block', line: 'db.Orders.Find(id)', ticks: 4, call: 'the database' }, cpu('return Ok', 'building the response')],
};

const ASYNC_GET: AsyncVariant = {
  label: 'async / await',
  kind: 'good',
  code: `[HttpGet("{id:int}")]
public async Task<ActionResult<OrderDto>> GetById(int id)
{
    var userId = User.GetId();
    var order = await db.Orders.FindAsync(id);   // thread released
    return Ok(OrderDto.From(order));
}`,
  program: [cpu('var userId', 'reading the user'), { kind: 'await', line: 'await db.Orders.FindAsync', calls: [{ call: 'database query', ticks: 4 }] }, cpu('return Ok', 'building the response')],
};

export const ASYNC_SCENARIOS: AsyncScenario[] = [
  {
    id: 'one',
    name: '1 · One request: what await does',
    question: 'Where does my code go while it waits?',
    intro:
      'One request, one database query, two threads. With only one request, both versions take the same time: await does not make a query faster. Watch what the thread does during the wait.',
    threads: 2,
    arrivals: [0],
    variants: [SYNC_GET, ASYNC_GET],
    takeaway:
      'await splits your method in two. The first half runs and gives the thread back. When the data arrives, the second half is queued and any free pool thread runs it, with your local variables intact. During the wait, no thread at all belongs to this request.',
  },
  {
    id: 'many',
    name: '2 · Six requests, two threads',
    question: 'Why is async used everywhere on servers?',
    intro:
      'Six users ask for their orders at the same moment and the server starts with two threads (like .NET, it adds more if they all get stuck). A web request spends most of its life waiting for something else: a database, another API, a file. Compare the two versions.',
    threads: 2,
    arrivals: [0, 0, 0, 0, 0, 0],
    variants: [SYNC_GET, ASYNC_GET],
    takeaway:
      'Blocking threads are like waiters who stand in the kitchen until each dish is cooked. Async waiters hand in the order and serve another table. The same two threads finish far sooner, because the waiting overlaps. async buys throughput (more requests per server), not a faster single query.',
  },
  {
    id: 'whenall',
    name: '3 · await one by one vs Task.WhenAll',
    question: 'Does await run things in parallel?',
    intro:
      'A dashboard needs data from three separate services. Calling a method that returns a Task starts the work; await only waits for it. Where you put the await decides whether the calls overlap.',
    threads: 2,
    arrivals: [0],
    variants: [
      {
        label: 'One after another',
        kind: 'alt',
        code: `public async Task<ActionResult<Dashboard>> Get(int id)
{
    var user   = await users.GetAsync(id);    // 3 ticks
    var orders = await orderApi.GetAsync(id); // 4 ticks
    var tips   = await tipApi.GetAsync(id);   // 3 ticks
    return Ok(new Dashboard(user, orders, tips));
}`,
        program: [
          cpu('public async Task', 'starting'),
          { kind: 'await', line: 'await users.GetAsync', calls: [{ call: 'users service', ticks: 3 }] },
          cpu('await users.GetAsync', 'reading user'),
          { kind: 'await', line: 'await orderApi.GetAsync', calls: [{ call: 'orders service', ticks: 4 }] },
          cpu('await orderApi.GetAsync', 'reading orders'),
          { kind: 'await', line: 'await tipApi.GetAsync', calls: [{ call: 'tips service', ticks: 3 }] },
          cpu('return Ok', 'building the response'),
        ],
      },
      {
        label: 'Task.WhenAll',
        kind: 'good',
        code: `public async Task<ActionResult<Dashboard>> Get(int id)
{
    // calling the method STARTS the work and returns a Task
    Task<User> userTask         = users.GetAsync(id);
    Task<List<Order>> orderTask = orderApi.GetAsync(id);
    Task<List<Tip>> tipTask     = tipApi.GetAsync(id);

    await Task.WhenAll(userTask, orderTask, tipTask);

    // already finished, so these awaits return at once
    return Ok(new Dashboard(await userTask, await orderTask, await tipTask));
}`,
        program: [
          cpu('Task<User> userTask', 'starting 3 calls'),
          {
            kind: 'await',
            line: 'await Task.WhenAll',
            calls: [
              { call: 'users service', ticks: 3 },
              { call: 'orders service', ticks: 4 },
              { call: 'tips service', ticks: 3 },
            ],
          },
          cpu('return Ok', 'building the response'),
        ],
      },
    ],
    takeaway:
      'Sequential awaits cost the sum of the waits; WhenAll costs about the longest one. Use WhenAll only for independent calls. Do not run two queries on the same EF Core DbContext at once: it is not thread-safe and will throw.',
  },
  {
    id: 'result',
    name: '4 · The .Result trap (sync over async)',
    question: 'Why not just call .Result?',
    intro:
      'The method returns a Task, and .Result or .Wait() looks like an easy way to get the value without making your method async. It freezes the thread, and the Task may need a thread to finish. Watch what happens when every thread is frozen.',
    threads: 2,
    arrivals: [0, 0, 1],
    variants: [
      {
        label: '.Result',
        kind: 'bad',
        code: `[HttpGet("{id:int}")]
public ActionResult<OrderDto> GetById(int id)
{
    var userId = User.GetId();
    var order = repo.FindAsync(id).Result;   // freeze until done
    return Ok(OrderDto.From(order));
}`,
        program: [cpu('var userId', 'reading the user'), { kind: 'result', line: '.Result', ticks: 3, call: 'the database' }, cpu('return Ok', 'building the response')],
      },
      {
        label: 'await',
        kind: 'good',
        code: `[HttpGet("{id:int}")]
public async Task<ActionResult<OrderDto>> GetById(int id)
{
    var userId = User.GetId();
    var order = await repo.FindAsync(id);    // thread released
    return Ok(OrderDto.From(order));
}`,
        program: [cpu('var userId', 'reading the user'), { kind: 'await', line: 'await repo.FindAsync', calls: [{ call: 'database query', ticks: 3 }] }, cpu('return Ok', 'building the response')],
      },
    ],
    takeaway:
      'This is thread pool starvation: the data has arrived, but the threads that should handle it are all waiting for it. The pool adds threads only gradually, so the app looks hung under load while the CPU sits idle. In desktop apps and old ASP.NET the same mistake can deadlock outright. Rule: async all the way up.',
  },
  {
    id: 'cpu',
    name: '5 · CPU work: async is not magic',
    question: 'Can async speed up heavy calculations?',
    intro:
      'Four users each ask for a PDF that takes real computation. There is nothing to wait for: a thread must do the work. Try wrapping it in Task.Run and compare.',
    threads: 2,
    arrivals: [0, 0, 0, 0],
    variants: [
      {
        label: 'Just run it',
        kind: 'alt',
        code: `[HttpGet("{id:int}/pdf")]
public ActionResult GetPdf(int id)
{
    var order = cache.Get(id);
    var pdf = BuildPdf(order);               // pure CPU
    return File(pdf, "application/pdf");
}`,
        program: [cpu('var order', 'loading from memory'), cpu('var pdf', 'building the PDF', 4), cpu('return File', 'sending the file')],
      },
      {
        label: 'await Task.Run',
        kind: 'bad',
        code: `[HttpGet("{id:int}/pdf")]
public async Task<ActionResult> GetPdf(int id)
{
    var order = cache.Get(id);
    var pdf = await Task.Run(() => BuildPdf(order));
    return File(pdf, "application/pdf");
}`,
        program: [cpu('var order', 'loading from memory'), { kind: 'offload', line: 'await Task.Run', ticks: 4, label: 'building the PDF' }, cpu('return File', 'sending the file')],
      },
    ],
    takeaway:
      'Task.Run borrows another thread from the same pool, so on a server it adds hand-offs and no capacity. async helps with waiting (I/O-bound), not with computing (CPU-bound). For heavy CPU work, add cores or instances, or put the job on a queue for a background worker. Task.Run is useful in desktop and mobile apps, to keep the UI thread free.',
  },
];
