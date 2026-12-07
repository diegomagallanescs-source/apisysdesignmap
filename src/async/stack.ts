/** One request written with regular methods and with async methods, step by step. */

export interface Side {
  /** oldest call first */
  stack: string[];
  heap: string[];
  thread: 'run' | 'blocked' | 'free' | 'other';
  cpu: string;
  /** text on the code line to highlight */
  line?: string;
}

export interface StackStep {
  title: string;
  what: string;
  sync: Side;
  async: Side;
}

export const STACK_CODE = {
  sync: `// OrdersController
public ActionResult Get(int id)
{
    var dto = service.Get(id);
    return Ok(dto);
}
// OrderService
public OrderDto Get(int id)
{
    var order = repo.Find(id);
    return Map(order);        // a regular function: just CPU
}
// OrderRepository
public Order Find(int id)
{
    return db.Orders.Find(id);
}`,
  async: `// OrdersController
public async Task<ActionResult> Get(int id)
{
    var dto = await service.GetAsync(id);
    return Ok(dto);
}
// OrderService
public async Task<OrderDto> GetAsync(int id)
{
    var order = await repo.FindAsync(id);
    return Map(order);        // a regular function: just CPU
}
// OrderRepository
public async Task<Order?> FindAsync(int id)
{
    return await db.Orders.FindAsync(id);
}`,
};

const C = 'Controller.Get';
const S = 'Service.Get';
const R = 'Repository.Find';
const CA = 'Controller.Get (async)';
const SA = 'Service.GetAsync';
const RA = 'Repository.FindAsync';

const HR = 'Repository: id, waiting for db';
const HS = 'Service: id, waiting for repo';
const HC = 'Controller: waiting for service';

const YOUR = 'running your code';
const ELSE = 'given to some other thread, or idle';

export const STACK_STEPS: StackStep[] = [
  {
    title: 'A request arrives',
    what: 'A pool thread starts running the controller method. Its frame (parameters and local variables) goes on the thread’s call stack.',
    sync: { stack: [C], heap: [], thread: 'run', cpu: YOUR, line: 'var dto = service.Get(id);' },
    async: { stack: [CA], heap: [], thread: 'run', cpu: YOUR, line: 'var dto = await service.GetAsync(id);' },
  },
  {
    title: 'A call pushes a frame, in both versions',
    what: 'The controller calls the service. Calling an async method is an ordinary call on the same thread. The word async does not start a thread or run anything in the background.',
    sync: { stack: [C, S], heap: [], thread: 'run', cpu: YOUR, line: 'var order = repo.Find(id);' },
    async: { stack: [CA, SA], heap: [], thread: 'run', cpu: YOUR, line: 'var order = await repo.FindAsync(id);' },
  },
  {
    title: 'Down to the repository',
    what: 'One more frame each. So far the two versions are identical.',
    sync: { stack: [C, S, R], heap: [], thread: 'run', cpu: YOUR, line: 'return db.Orders.Find(id);' },
    async: { stack: [CA, SA, RA], heap: [], thread: 'run', cpu: YOUR, line: 'return await db.Orders.FindAsync(id);' },
  },
  {
    title: 'The query leaves: here they part',
    what: 'Both send the query to the database. The regular call does not return until the answer is here, so the thread goes to sleep inside it. The async call returns at once with an unfinished Task.',
    sync: { stack: [C, S, R, 'db.Orders.Find'], heap: [], thread: 'blocked', cpu: ELSE, line: 'return db.Orders.Find(id);' },
    async: { stack: [CA, SA, RA], heap: [], thread: 'run', cpu: 'running your code: got an unfinished Task back', line: 'return await db.Orders.FindAsync(id);' },
  },
  {
    title: 'await: the repository steps off the stack',
    what: 'The Task is not finished, so await saves where this method was (and its variables) in a small object on the heap, and returns an unfinished Task to its caller.',
    sync: { stack: [C, S, R, 'db.Orders.Find'], heap: [], thread: 'blocked', cpu: ELSE, line: 'return db.Orders.Find(id);' },
    async: { stack: [CA, SA], heap: [HR], thread: 'run', cpu: YOUR, line: 'var order = await repo.FindAsync(id);' },
  },
  {
    title: '…then the service, then the controller',
    what: 'Each caller sees an unfinished Task at its own await and does the same. This chain is why every level has to be async: each one needs to be able to step aside.',
    sync: { stack: [C, S, R, 'db.Orders.Find'], heap: [], thread: 'blocked', cpu: ELSE, line: 'return db.Orders.Find(id);' },
    async: { stack: [], heap: [HR, HS, HC], thread: 'free', cpu: 'free for any other work', line: 'var dto = await service.GetAsync(id);' },
  },
  {
    title: 'The 20 ms wait',
    what: 'Neither version burns CPU while waiting. The difference is the thread. The blocked one still holds its stack (typically 1 MB reserved) and cannot serve anyone. The freed one starts request B.',
    sync: { stack: [C, S, R, 'db.Orders.Find'], heap: [], thread: 'blocked', cpu: 'switched to another thread. A request B would need a second thread.', line: 'return db.Orders.Find(id);' },
    async: { stack: ['B: Controller.Get', 'B: Service.GetAsync'], heap: [HR, HS, HC], thread: 'other', cpu: 'running request B on this same thread' },
  },
  {
    title: 'The database answers',
    what: 'The network card receives the bytes and interrupts the CPU. The operating system then either wakes the sleeping thread, or tells the thread pool that a Task has finished so its continuation can be queued.',
    sync: { stack: [C, S, R, 'db.Orders.Find'], heap: [], thread: 'blocked', cpu: 'handling the interrupt; the OS marks Thread 1 ready to run', line: 'return db.Orders.Find(id);' },
    async: { stack: [], heap: [HR, HS, HC], thread: 'free', cpu: 'handling the interrupt; “resume request A” joins the pool queue' },
  },
  {
    title: 'Carry on where you left off',
    what: 'The regular version simply returns up its stack. The async version rebuilds the position from the saved object and continues after the await, on whichever pool thread is free (it may not be Thread 1).',
    sync: { stack: [C, S], heap: [], thread: 'run', cpu: 'switched back to Thread 1, running your code', line: 'return Map(order);' },
    async: { stack: [RA, 'resume → ' + SA], heap: [HC], thread: 'run', cpu: YOUR, line: 'return Map(order);' },
  },
  {
    title: 'Back up to the controller',
    what: 'Each finished method completes its Task, which resumes the one that was awaiting it. Map(order) never needed to be async: it only computes.',
    sync: { stack: [C], heap: [], thread: 'run', cpu: YOUR, line: 'return Ok(dto);' },
    async: { stack: ['resume → ' + CA], heap: [], thread: 'run', cpu: YOUR, line: 'return Ok(dto);' },
  },
  {
    title: 'Same answer, same wait, different cost',
    what: 'Both responses are identical and took about as long. For roughly 99% of that time the regular version kept a thread asleep, and the async version kept only a few small objects. With one user it hardly matters; with a thousand at once it decides how many threads the server needs.',
    sync: { stack: [], heap: [], thread: 'free', cpu: 'response sent' },
    async: { stack: [], heap: [], thread: 'free', cpu: 'response sent' },
  },
];
