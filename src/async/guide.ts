export interface GuideCard {
  title: string;
  text: string;
  code: string;
}

export interface GuideSection {
  title: string;
  cards: GuideCard[];
}

export const GUIDE: GuideSection[] = [
  {
    title: 'The core words',
    cards: [
      {
        title: 'Task and Task<T>',
        text: 'An object that stands for work that may not be finished yet. Task has no value (like void); Task<T> will produce a T. A Task is not a thread.',
        code: `Task<Order?> pending = repo.FindAsync(42);  // started, maybe not done
Order? order = await pending;               // now you have the value
Task save = db.SaveChangesAsync();          // no result you care about
await save;`,
      },
      {
        title: 'async',
        text: 'A label on a method that lets you use await inside it. By itself it makes nothing run in the background: an async method with no await runs like any other method.',
        code: `public async Task<OrderDto> GetAsync(int id)
{
    var order = await repo.FindAsync(id);
    return OrderDto.From(order);   // you return T; callers see Task<T>
}`,
      },
      {
        title: 'await',
        text: '"If this is not finished, give the thread back and continue from here later." If the Task is already finished, execution simply carries on. It also rethrows the Task’s exception, so try/catch works normally.',
        code: `try
{
    var order = await repo.FindAsync(id);
}
catch (SqlException ex)
{
    // an error from the async work lands here
}`,
      },
      {
        title: 'Why both words?',
        text: 'async changes how the compiler builds the method; await marks the exact spots where it may pause. Because the caller gets a Task back at the first pause, callers must await too. That is why async spreads from the repository all the way to the controller.',
        code: `Controller:  var dto   = await service.GetAsync(id);
Service:     var order = await repo.FindAsync(id);
Repository:  return await db.Orders.FindAsync(id);`,
      },
    ],
  },
  {
    title: 'Working with several tasks',
    cards: [
      {
        title: 'Task.WhenAll',
        text: 'One task that completes when all of them have. For independent calls that can overlap.',
        code: `var a = client.GetStringAsync(urlA);
var b = client.GetStringAsync(urlB);
string[] both = await Task.WhenAll(a, b);`,
      },
      {
        title: 'Task.WhenAny',
        text: 'Completes as soon as the first one does. The others keep running unless you cancel them.',
        code: `Task<string> first = await Task.WhenAny(primary, backup);
string answer = await first;`,
      },
      {
        title: 'Task.Run',
        text: 'Queues CPU work to a thread pool thread. Good for keeping a UI responsive; of little use inside an ASP.NET request.',
        code: `var thumbnail = await Task.Run(() => Resize(photo));`,
      },
      {
        title: 'Task.Delay vs Thread.Sleep',
        text: 'Both pause. Delay releases the thread and uses a timer; Sleep holds the thread hostage.',
        code: `await Task.Delay(1000);   // no thread used while waiting
Thread.Sleep(1000);       // one thread frozen for a second`,
      },
      {
        title: 'Already finished: FromResult, CompletedTask, ValueTask',
        text: 'For when an interface demands a Task but you have the answer already. ValueTask is a lighter variant for results that are usually ready; await it only once.',
        code: `return Task.FromResult(cachedOrder);  // Task<Order>
return Task.CompletedTask;            // Task
ValueTask<Order?> t = db.Orders.FindAsync(id);`,
      },
    ],
  },
  {
    title: 'Mistakes to avoid',
    cards: [
      {
        title: '.Result, .Wait(), GetAwaiter().GetResult()',
        text: 'Block the thread until the Task finishes. Causes starvation on servers and deadlocks in UI apps. Use await.',
        code: `var order = repo.FindAsync(id).Result;   // ✗
var order = await repo.FindAsync(id);    // ✓`,
      },
      {
        title: 'async void',
        text: 'The caller cannot await it or catch its exceptions; an unhandled one can crash the process. Return Task. The exception is UI event handlers.',
        code: `public async void SaveAsync() { }   // ✗
public async Task SaveAsync() { }   // ✓`,
      },
      {
        title: 'Forgetting to await',
        text: 'The method carries on, errors vanish, and the request may finish (disposing the DbContext) before the work does.',
        code: `repo.AddAsync(order, ct);         // ✗ fire and forget
await repo.AddAsync(order, ct);   // ✓`,
      },
      {
        title: 'CancellationToken',
        text: 'ASP.NET Core can hand your action a token that fires when the client disconnects. Pass it down so abandoned queries stop.',
        code: `public async Task<ActionResult> Get(int id, CancellationToken ct)
{
    var order = await db.Orders.FirstOrDefaultAsync(o => o.Id == id, ct);
    return Ok(order);
}`,
      },
      {
        title: 'ConfigureAwait(false)',
        text: '"I do not need to come back to the original context." Useful in reusable libraries. ASP.NET Core has no such context, so application code there usually omits it.',
        code: `var json = await http.GetStringAsync(url).ConfigureAwait(false);`,
      },
    ],
  },
  {
    title: 'Under the hood',
    cards: [
      {
        title: 'The compiler builds a state machine',
        text: 'Your method is rewritten into an object that remembers which await it stopped at and what the local variables were. This is a simplified picture of it.',
        code: `switch (state)
{
    case 0:
        userId = User.GetId();
        task = db.Orders.FindAsync(id);
        state = 1;
        task.OnCompleted(MoveNext);  // "call me back"
        return;                      // thread is free now
    case 1:
        order = task.Result;         // safe: it has finished
        Finish(Ok(order));
        return;
}`,
      },
      {
        title: 'Who is waiting, if not a thread?',
        text: 'The query is sent through the network card and the operating system is asked to signal when the reply arrives (I/O completion ports on Windows, epoll on Linux). The signal puts your continuation on the thread pool queue.',
        code: `thread:   send query ──► back to the pool
OS + NIC:             ··· waiting, no thread ···
reply:                          data arrives ──► queue
thread:                                       resume after await`,
      },
      {
        title: 'The same idea in React',
        text: 'JavaScript runs your code on a single thread, so await there also means "let other things happen". The page stays clickable while fetch is in flight.',
        code: `const res = await fetch('/api/orders/42');
const order = await res.json();`,
      },
    ],
  },
];
