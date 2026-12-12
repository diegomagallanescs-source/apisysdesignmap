import { dg } from '../../concepts/diagram';
import type { Concept } from '../../concepts/types';

/** Work that waits, work that happens later, and how it is tested. */
export const API_3: Concept[] = [
  // ------------------------------------------------------ async work and messages
  {
    id: 'task',
    name: 'Task and Task<T>',
    group: 'async',
    tagline: 'A Task is a receipt for work that is in progress. Task<bool> is a receipt that will turn into a bool.',
    aka: ['Task', 'Task<T>', 'promise', 'future', 'Task.Run', 'Task.WhenAll', 'Task.FromResult', 'async method', 'return type', 'ValueTask'],
    does: [
      'Calling an async method does not give you the answer. It gives you a Task: an object that stands for “this is running, and here is where the result will appear”.',
      'Task means “will finish, no result” (like void). Task<bool> means “will finish with a bool”. Writing await turns the receipt into the real value.',
      'You can hold a Task without awaiting it, start several, and then wait for all of them: await Task.WhenAll(a, b, c). That is how independent calls run in parallel.',
      'Task.FromResult(false) and Task.CompletedTask make an already-finished Task. They are what a fake returns when the real method would have been async.',
      'Task.Run(…) is different: it hands a piece of CPU work to a thread-pool thread. It is not needed for ordinary awaiting of I/O, which does not use a thread while it waits.',
      'By convention, methods that return a Task end in Async: GetAsync, InvokeActionAsync.',
    ],
    diagram: dg(
      [
        ['c', 'Caller', 'cog', 0, 1, { sub: 'calls IsEnabledAsync()', cat: 'compute' }],
        ['t', 'Task<bool>', 'package', 1.5, 1, { sub: 'receipt: pending…', cat: 'async' }],
        ['w', 'The work', 'cloud', 3, 1, { sub: 'flag service call', cat: 'network' }],
        ['v', 'true / false', 'zap', 4.5, 1, { sub: 'after await', cat: 'edge', state: 'ok' }],
      ],
      ['c>t:returns now', 't>w~:tracks', 'w>v:completes'],
      { packets: [['c,t'], ['w,t,v', 'res', 1.3]] },
    ),
    steps: [
      'The caller calls the method. It starts the work and returns a Task straight away, usually before the work has finished.',
      'The Task is “pending”. The caller can carry on, or await it.',
      'When the work finishes, the Task completes with a result (or an exception).',
      'await reads the result, and the code after it continues with the real value.',
    ],
    code: [
      {
        title: 'Reading Task signatures and combining Tasks',
        source: String.raw`Task                     // will finish, gives nothing back     (like void)
Task<bool>               // will finish, gives a bool
Task<OrderDto>           // will finish, gives an OrderDto

bool on = await flags.IsEnabledAsync(ctx);       // await: wait for the result without blocking a thread

// start two independent calls, then wait for both: they run at the same time
Task<Order>   orderTask = repo.FindAsync(id, ct);
Task<decimal> priceTask = repo.GetPriceAsync(productId, ct);
await Task.WhenAll(orderTask, priceTask);
var order = orderTask.Result;                    // safe now: it is already finished

// a fake for an async method returns an already-finished Task
Task<bool> off = Task.FromResult(false);`,
        note: 'Reading .Result on a Task that has not finished blocks the thread. Only do it after an await has completed it.',
      },
    ],
    why: 'Tasks are how C# represents “this will take a while” without freezing a thread. Nearly every call that touches a database, another service or a queue returns one.',
    example: 'A dry-cleaning ticket. You hand in the shirt and walk away with a slip. The slip is not the shirt, but it is how you get the shirt later.',
    watch: 'If you call an async method and neither await nor store the Task, it still runs, but any exception is lost and you cannot tell when it finished. That is the accidental version of fire-and-forget.',
    related: ['async-await', 'generics', 'fire-forget', 'mocks'],
    see: [[1, 'api-get']],
  },
  {
    id: 'async-await',
    name: 'async and await (what happens in a request)',
    group: 'async',
    tagline: 'await does not block. At that point the method steps aside and gives its thread back, and it picks up again, on any free thread, when the answer arrives.',
    aka: ['async', 'await', 'thread pool', 'blocking', 'non-blocking', 'state machine', 'continuation', 'deadlock', '.Result', '.Wait()', 'I/O bound', 'thread starvation', 'asynchronous'],
    does: [
      'A web server has a limited pool of threads, and each in-flight request needs one while its code runs. Most of a request’s time is not running code, though. It is waiting for the database or another service.',
      'When your code reaches await on a call that is not finished yet, three things happen: the rest of the method is saved (the compiler turns the method into a state machine that remembers where it was and its local variables), the method returns an unfinished Task to its caller, and the thread goes back to the pool to serve someone else.',
      'No thread is used while the database works. When the answer arrives, the runtime picks any free thread and resumes the method right after the await, with its variables intact.',
      'If the awaited call has already finished (a cache hit, say), execution just continues on the same thread with no pause at all.',
      'The caller of an async method must be async too (or ignore the Task), so it spreads up the chain: controller → handler → service → repository. It is often called “async all the way”.',
      'Errors are rethrown at the await, so try/catch works as normal.',
    ],
    diagram: dg(
      [
        ['r1', 'Request 1', 'user', 0, 0, { sub: 'waiting on the database', cat: 'client' }],
        ['th', 'Thread pool', 'cpu', 1.8, 1, { sub: 'a few threads', cat: 'compute' }],
        ['db', 'Database', 'database', 3.7, 0, { sub: 'working on it…', cat: 'data' }],
        ['r2', 'Request 2', 'user', 0, 2, { sub: 'served while 1 waits', cat: 'client' }],
      ],
      ['r1>th:await', 'th<>db:query / answer', 'r2>th:runs now'],
      { packets: [['r1,th,db'], ['r2,th', 'req', 0.9], ['db,th,r1', 'res', 2.0]] },
    ),
    steps: [
      'Request 1 reaches await repo.FindAsync(…). The query is sent to the database. The result is not ready.',
      'The method saves its place and returns an unfinished Task. Its thread is released immediately.',
      'The same thread picks up Request 2 and runs its code. While the database works, no thread is waiting for it.',
      'The database answers. A free thread resumes Request 1 right after the await, with its variables restored, and the code carries on.',
      'The method finishes, and the controller sends the response.',
    ],
    compare: {
      title: 'Waiting for the database',
      without: dg(
        [
          ['r', 'Request 1', 'user', 0, 1, { sub: '.Result / blocking call', cat: 'client' }],
          ['t', 'Thread', 'cpu', 1.8, 1, { sub: 'stuck, doing nothing', cat: 'compute', state: 'bad' }],
          ['d', 'Database', 'database', 3.6, 1, { sub: 'still working', cat: 'data' }],
        ],
        ['r>t', 't>d!:thread blocked'],
        { packets: [['r,t,d!', 'bad']] },
      ),
      with: dg(
        [
          ['r', 'Request 1', 'user', 0, 1, { sub: 'await', cat: 'client' }],
          ['t', 'Thread', 'cpu', 1.8, 1, { sub: 'free for others', cat: 'compute', state: 'ok' }],
          ['d', 'Database', 'database', 3.6, 1, { sub: 'working', cat: 'data' }],
        ],
        ['r>t', 't>d'],
        { packets: [['r,t,d']] },
      ),
      withoutNote: 'A blocked thread sits idle while it waits. With enough slow requests, every thread is stuck and new requests queue up, even though the CPU is almost idle.',
      withNote: 'The thread is returned to the pool while the call is in progress, so the same few threads can serve thousands of waiting requests.',
    },
    code: [
      {
        title: 'What the same code does at each line',
        source: String.raw`public async Task<OrderDto> GetAsync(int id, string userId, CancellationToken ct)
{
    // runs on thread A (from the pool)

    var order = await repo.FindAsync(id, ct);
    //          ^ query sent. Not finished: this method returns an unfinished Task
    //            and thread A goes back to serving other requests.
    //            ...time passes, no thread is used for this request...
    //            The database answers: some free thread (maybe B) resumes HERE,
    //            with id, userId and ct still intact (saved by the compiler).

    if (order is null || order.CustomerId != userId)
        throw new NotFoundException("Order not found");   // surfaces at the caller's await

    return OrderDto.From(order);                        // completes the Task with this value
}

// DO NOT do this: it blocks a thread until the task finishes (and can deadlock)
var order = repo.FindAsync(id, ct).Result;`,
        note: 'The marker “async” does not make anything run in parallel. It only lets the method pause at an await and continue later.',
      },
    ],
    why: 'This is why an API can serve a huge number of requests with a tiny number of threads. It is also why one blocking call in the wrong place can bring a busy service to a standstill.',
    example: 'A waiter who takes your order, hands it to the kitchen and goes to serve other tables, then returns when the dish is ready. A waiter who stands at the pass staring at the kitchen until your dish appears could only serve one table.',
    watch: 'Never call .Result or .Wait() on a Task in request code. Also, async void methods cannot be awaited and their exceptions can crash the process, so use async Task.',
    azure: 'ASP.NET Core’s Kestrel web server and the .NET thread pool do this for you. Azure database and storage SDKs expose …Async methods so that your calls never tie up a thread while waiting.',
    related: ['task', 'pass-params', 'fire-forget', 'message-queue'],
    see: [[1, 'api-get'], [1, 'api-post']],
  },
  {
    id: 'actions',
    name: 'Action calls',
    group: 'async',
    tagline: 'An action is a command: “do this thing to that item” (refresh, cancel, wipe). It is a record that moves through states while a handler performs it.',
    aka: ['action', 'command', 'ActionName', 'InvokeActionAsync', 'ActionAsync', 'remote action', 'verb', 'operation', 'RPC', 'action state', 'bulk action'],
    does: [
      'Most APIs mostly create, read, update and delete data. An action is the other kind of call: it makes something happen (sync this device, cancel this order, resend this receipt) rather than just storing a value.',
      'It is usually modelled as an object: which action (ActionName), which target, who asked, and its state (Pending, InProgress, Done, Failed). The record is stored so you can show progress and history.',
      'A handler’s InvokeActionAsync(action, executionContext, …) looks at the name, usually with a switch, and runs the logic for that action. Each case can update the state and call other services.',
      'Calling another service’s action goes through a proxy: proxy.ActionAsync<TEntity>(key, actionName, …) says “run this named action on this item over there”. The reply may be immediate or may come back later.',
      'Some actions only change state on a record, and others kick off work somewhere else (a message, a background job, a call). Slow or optional parts are best done in the background.',
      'The word is used in three ways in C#: this kind of command, an “action method” in an ASP.NET controller, and the Action<T> delegate type. Context tells you which.',
    ],
    diagram: dg(
      [
        ['a', 'Admin', 'user', 0, 1, { sub: 'clicks “Refresh”', cat: 'client' }],
        ['r', 'Action record', 'inbox', 1.25, 1, { sub: 'name, target, state', cat: 'data' }],
        ['h', 'Handler', 'cog', 2.5, 1, { sub: 'switch (ActionName)', cat: 'compute' }],
        ['p', 'Proxy', 'link', 3.75, 0, { sub: 'ActionAsync(…)', cat: 'network' }],
        ['s', 'Other service', 'server', 5, 0, { sub: 'does the work', cat: 'compute' }],
        ['b', 'Message bus', 'inbox', 3.75, 2, { sub: 'tells subscribers', cat: 'async' }],
      ],
      ['a>r:creates', 'r>h:invoke', 'h>p', 'p>s', 'h>b~'],
      { packets: [['a,r,h,p,s'], ['h,b', 'req', 2.0]] },
    ),
    steps: [
      'The admin triggers an action. The API creates an action record in the Pending state.',
      'The handler’s InvokeActionAsync receives it, together with the execution context.',
      'The switch picks the branch for that ActionName and runs the logic.',
      'The branch may call another service through its proxy, and may publish a message.',
      'The record’s state is set (Done, Failed, or Pending if the work is not finished yet), and the caller can see it.',
    ],
    code: [
      {
        title: 'An action record and the handler that runs it',
        source: String.raw`public enum ActionName { Cancel, Refund, ResendReceipt, Refresh }
public enum ActionState { Pending = 0, InProgress = 1, Done = 2, Failed = 3 }

public class OrderAction
{
    public ActionName Name { get; init; }
    public int OrderId { get; init; }
    public int ActionState { get; set; }          // changes as the work progresses
}

public async Task InvokeActionAsync(OrderAction action, IExecutionContext executionContext, ...)
{
    switch (action.Name)
    {
        case ActionName.Cancel:
            await this.orders.CancelAsync(action.OrderId, executionContext.CancellationToken);
            action.ActionState = (int)ActionState.Done;
            break;

        case ActionName.Refresh:
            action.ActionState = (int)ActionState.Done;
            // follow-up work the caller should not wait for (see "Fire and forget")
            break;
    }
}

// calling another service's action through a proxy
await taxProxy.ActionAsync<TaxEntity>(key, "Recalculate", correlationId, args, queryContext);`,
        note: 'The handler returns a Task, so the caller awaits the whole action. Anything the branch starts without awaiting it carries on after that.',
      },
    ],
    why: 'It gives “do something” requests a place in the API: a name, a target, a status you can show in the UI, and one handler that decides what each does.',
    example: 'A work order for a repair crew. It says what to do and to what, it moves through “open → in progress → done”, and the foreman reads the type and sends the right person.',
    watch: 'Decide if the call should wait for the work (synchronous, 200) or only accept it and report back later (asynchronous, 202 plus a state the client can poll).',
    related: ['fire-forget', 'message-bus', 'task', 'exec-context'],
    see: [[1, 'api-post']],
  },
  {
    id: 'fire-forget',
    name: 'Fire and forget (Task.Run)',
    group: 'async',
    tagline: 'Start some work and do not wait for it: the caller carries on, and any failure is handled by a callback instead of by the caller.',
    aka: ['ExecuteFireAndForget', 'Task.Run', 'background', 'not awaited', 'detached', 'discard', 'unobserved exception', 'background task', 'async void'],
    does: [
      'Normally you await a Task and the caller waits. Fire and forget starts the Task and returns immediately. The user gets their response without waiting for a slow, non-essential follow-up.',
      'Because nobody is awaiting it, nobody sees its exception. A helper such as ExecuteFireAndForget(onError) wraps the task in a try/catch and calls your callback (usually a log line) when it fails.',
      'Task.Run(…) moves the work onto a thread-pool thread so it does not run in the request’s flow.',
      'The background work can outlive the request. The request’s scoped services and execution context may be gone by the time it runs, so copy what you need into local variables before starting it.',
      'It is not guaranteed. If the process restarts or crashes, the work vanishes. For work that must not be lost, publish a message to a queue instead.',
    ],
    diagram: dg(
      [
        ['r', 'Request', 'door', 0, 1, { sub: 'returns 200 now', cat: 'edge' }],
        ['h', 'Handler', 'cog', 1.5, 1, { sub: 'starts it, no await', cat: 'compute' }],
        ['b', 'Background task', 'workflow', 3, 0, { sub: 'recalculates tax', cat: 'async' }],
        ['l', 'Error callback', 'eye', 4.5, 0, { sub: 'logs, nobody waits', cat: 'observe' }],
        ['u', 'User', 'user', 3, 2, { sub: 'already has the answer', cat: 'client', state: 'ok' }],
      ],
      ['r>h', 'h>b~:fire', 'b>l!:on failure', 'h>u:response'],
      { packets: [['r,h,u', 'res'], ['h,b', 'req', 0.8]] },
    ),
    steps: [
      'The handler finishes the main job and sets the action to Done.',
      'It starts the follow-up work (not awaited) and attaches an error callback.',
      'The handler returns, and the user gets their response.',
      'The follow-up carries on in the background. If it throws, the callback logs it. If it succeeds, nobody has to be told.',
    ],
    compare: {
      title: 'A slow follow-up the user does not need',
      without: dg(
        [
          ['u', 'User', 'user', 0, 1, { sub: 'waits 3 seconds', cat: 'client', state: 'bad' }],
          ['h', 'Handler', 'cog', 1.8, 1, { sub: 'await recalculation', cat: 'compute' }],
          ['t', 'Recalculation', 'activity', 3.6, 1, { sub: 'slow', cat: 'async' }],
        ],
        ['u>h', 'h>t:awaited'],
        { packets: [['u,h,t']] },
      ),
      with: dg(
        [
          ['u', 'User', 'user', 0, 1, { sub: 'answered at once', cat: 'client', state: 'ok' }],
          ['h', 'Handler', 'cog', 1.8, 1, { sub: 'fires it, moves on', cat: 'compute' }],
          ['t', 'Recalculation', 'activity', 3.6, 1, { sub: 'runs on its own', cat: 'async' }],
        ],
        ['h>u:200', 'h>t~:fire'],
        { packets: [['h,u', 'res'], ['h,t', 'req', 0.6]] },
      ),
      withoutNote: 'The response waits for work the user did not ask to see, so the whole request is as slow as its slowest step.',
      withNote: 'The user gets the answer immediately. The extra work happens afterwards, and a failure is logged rather than shown.',
    },
    code: [
      {
        title: 'Starting it, handling its errors, and staying safe',
        source: String.raw`// the call site: not awaited. The lambda is the error callback.
TriggerRecalculationAsync(action, executionContext, logger, this.startupContext)
    .ExecuteFireAndForget((exception) =>
        logger?.LogMessage($"Failed to trigger recalculation: {exception}"));

// a typical shape of the helper (yours may differ)
public static void ExecuteFireAndForget(this Task task, Action<Exception> onError)
{
    _ = Observe(task, onError);                       // discard: we deliberately do not await
    static async Task Observe(Task t, Action<Exception> handle)
    {
        try { await t; }
        catch (Exception ex) { handle(ex); }          // otherwise the exception disappears
    }
}

// inside the method that does the background work:
// Capture injected dependencies BEFORE Task.Run to avoid lifetime issues
var makeProxy = this.taxProxyFactory;`,
        note: 'Without the wrapper, an unobserved failed Task is silently swallowed, and a mistyped call looks identical to success.',
      },
    ],
    why: 'It trades a promise (“this finished”) for speed (“the user did not wait”). That is the right trade for non-critical follow-ups such as refreshing a cache, recalculating a derived value or sending a notification.',
    example: 'A shop assistant who takes your order, hands you the receipt and then restocks the shelf. You do not wait for the shelf, and if a box is missing someone makes a note.',
    watch: 'If the work really matters (money, legal records, anything that must happen exactly once), do not fire and forget. Put it on a queue so it survives a restart and can be retried.',
    related: ['task', 'lifetimes', 'exec-context', 'message-queue', 'actions'],
  },
  {
    id: 'message-queue',
    name: 'Message queue (a request handed to a worker)',
    group: 'async',
    tagline: 'The API drops a message into a queue and answers at once. A worker takes it from the queue later and does the job.',
    aka: ['queue', 'worker', 'consumer', 'producer', 'Service Bus', 'Azure Storage Queue', 'SQS', 'RabbitMQ', 'dead letter', '202 Accepted', 'background job', 'at least once'],
    does: [
      'Producer: the API puts a message (“refund order 42”) into the queue, then replies 202 Accepted (“received, being processed”) without doing the work.',
      'The queue stores messages durably, in order, until something takes them. A restart of the API or the worker does not lose them.',
      'Consumer: a worker (a separate process) takes one message, does the job, and acknowledges it. If it crashes before acknowledging, the queue offers the message again.',
      'Each message goes to one worker, so adding workers shares the load. A spike simply makes the queue longer and the work takes longer, instead of overloading everything.',
      'A message that keeps failing is moved to a dead-letter queue to be looked at, instead of blocking the line.',
      'Delivery is usually “at least once”, so a worker may see the same message twice. The handler must be safe to repeat (idempotent).',
    ],
    diagram: dg(
      [
        ['a', 'API', 'server', 0, 1, { sub: 'replies 202 at once', cat: 'compute' }],
        ['q', 'Queue', 'inbox', 1.5, 1, { sub: 'messages wait here', cat: 'async' }],
        ['w1', 'Worker 1', 'cog', 3, 0, { sub: 'takes one message', cat: 'compute' }],
        ['w2', 'Worker 2', 'cog', 3, 1, { sub: 'takes the next', cat: 'compute' }],
        ['d', 'Dead-letter queue', 'mailx', 3, 2, { sub: 'keeps failing: parked', cat: 'security' }],
        ['db', 'Database', 'database', 4.5, 0, { sub: 'result saved', cat: 'data' }],
      ],
      ['a>q:publish', 'q>w1', 'q>w2', 'q>d!', 'w1>db'],
      { packets: [['a,q,w1,db'], ['a,q,w2', 'req', 1.1]] },
    ),
    steps: [
      'The API validates the request, records it, and puts a message on the queue.',
      'It returns 202 Accepted straight away with an ID the client can check later.',
      'A free worker receives the message and does the real work, maybe taking minutes.',
      'The worker acknowledges the message, and the queue deletes it. If it fails, the queue redelivers it, and after too many tries the message goes to the dead-letter queue.',
    ],
    code: [
      {
        title: 'Producer and consumer',
        source: String.raw`// PRODUCER: in the API. Publish, then answer immediately.
[HttpPost("{id:int}/refund")]
public async Task<IActionResult> Refund(int id, CancellationToken ct)
{
    await messageBus.PublishAsync(new RefundRequested(id, correlationId), ct);
    return Accepted(new { status = "queued", id });       // 202
}

// CONSUMER: in a worker process. Must be safe to run twice.
public async Task HandleAsync(RefundRequested message, CancellationToken ct)
{
    if (await repo.AlreadyRefundedAsync(message.OrderId, ct)) return;   // idempotent
    await payments.RefundAsync(message.OrderId, ct);
    // returning without throwing = acknowledged and removed from the queue
}`,
        note: 'The check at the top of the consumer is what makes “delivered twice” harmless.',
      },
    ],
    why: 'It separates “accept the request” from “do the work”. The API stays fast and available, bursts are absorbed, and failures are retried without the user having to resubmit.',
    example: 'A takeaway counter with a ticket rail. The cashier clips the order on the rail and takes the next customer. Cooks take tickets from the rail one at a time, and a lost ticket cannot happen because it stays on the rail until someone finishes it.',
    watch: 'The client now only knows “accepted”, not “done”. Give it an ID and a way to check the status, and monitor the queue length: a growing backlog means the workers are too slow.',
    azure: 'Azure Service Bus queues (rich features: sessions, dead-lettering, duplicate detection) or Azure Storage Queues (simple and cheap). On AWS the equivalent is SQS.',
    related: ['message-bus', 'fire-forget', 'actions', 'async-await'],
  },
  {
    id: 'message-bus',
    name: 'Message bus (publish and subscribe)',
    group: 'async',
    tagline: 'A bus is a shared channel: a service announces “this happened”, and every service that cares receives its own copy.',
    aka: ['message bus', 'IMessageBus', 'pub sub', 'publish subscribe', 'topic', 'event', 'subscriber', 'publisher', 'event bus', 'Event Grid', 'Service Bus topic', 'integration event'],
    does: [
      'A queue gives each message to one worker. A bus (topic) gives each message to every subscriber. The publisher does not know, or care, who is listening.',
      'It is typically used for events (“OrderRefunded”): something happened, and email, inventory, analytics and the audit log each react independently.',
      'In code you meet it as an injected IMessageBus (or similar). You create it with a name that identifies the publisher, and call PublishAsync(message).',
      'Adding a new reaction means adding a new subscriber. The publisher’s code does not change.',
      'A “bus” in the broad sense is the infrastructure that provides both models: queues for work, topics for events.',
      'For a request, the API publishes, replies, and subscribers act on their own schedule. If a subscriber is down, its copy waits for it.',
    ],
    diagram: dg(
      [
        ['h', 'Handler', 'cog', 0, 1, { sub: 'PublishAsync(event)', cat: 'compute' }],
        ['b', 'Message bus', 'inbox', 1.8, 1, { sub: 'topic: order events', cat: 'async' }],
        ['s1', 'Email service', 'bell', 3.6, 0, { sub: 'sends receipt', cat: 'client' }],
        ['s2', 'Inventory', 'boxes', 3.6, 1, { sub: 'restocks', cat: 'data' }],
        ['s3', 'Analytics', 'activity', 3.6, 2, { sub: 'counts refunds', cat: 'observe' }],
      ],
      ['h>b:publish', 'b>s1', 'b>s2', 'b>s3'],
      { packets: [['h,b,s1'], ['h,b,s2', 'req', 0.5], ['h,b,s3', 'req', 1.0]] },
    ),
    steps: [
      'Something happens, and the handler publishes an event to the bus: “order 42 was refunded”.',
      'The bus keeps a copy for every subscription on that topic.',
      'Each subscriber receives its copy and reacts in its own way, at its own pace.',
      'The handler never waited for any of them, and does not know how many there are.',
    ],
    compare: {
      title: 'Telling three other services',
      without: dg(
        [
          ['h', 'Handler', 'cog', 0, 1, { sub: 'calls each one itself', cat: 'compute' }],
          ['a', 'Email', 'bell', 1.8, 0, { sub: 'must be up', cat: 'client', state: 'bad' }],
          ['b', 'Inventory', 'boxes', 1.8, 1, { sub: 'must be up', cat: 'data' }],
          ['c', 'Analytics', 'activity', 1.8, 2, { sub: 'must be up', cat: 'observe' }],
        ],
        ['h>a!', 'h>b', 'h>c'],
        { packets: [['h,a!', 'bad']] },
      ),
      with: dg(
        [
          ['h', 'Handler', 'cog', 0, 1, { sub: 'publishes once', cat: 'compute' }],
          ['m', 'Bus', 'inbox', 1.6, 1, { sub: 'delivers to all', cat: 'async', state: 'ok' }],
          ['s', 'Subscribers', 'boxes', 3.2, 1, { sub: 'any number', cat: 'client' }],
        ],
        ['h>m', 'm>s'],
        { packets: [['h,m,s']] },
      ),
      withoutNote: 'The handler knows every service and calls each in turn. If one is down or slow, the handler is slow or fails, and every new reaction means changing it.',
      withNote: 'The handler publishes once. The bus holds each copy until its subscriber is ready, and new subscribers do not touch the handler.',
    },
    code: [
      {
        title: 'The bus as an injected dependency, with a default',
        source: String.raw`// the name identifies this publisher; a default is built if none is injected
this.messageBus = messageBus ?? new MessageBus("OrderEventsPublisher", context);

// publish: describe what happened, then carry on
await this.messageBus.PublishAsync(new OrderRefunded
{
    OrderId = action.OrderId,
    TenantId = executionContext.TenantId,
    CorrelationId = executionContext.CorrelationId,   // lets logs be joined up later
});

// a test replaces the bus with a mock and verifies the call (or its absence)
var bus = new Mock<IMessageBus>();
...
bus.Verify(b => b.PublishAsync(It.IsAny<OrderRefunded>()), Times.Once);`,
      },
    ],
    why: 'It lets services react to each other without being tied together. The handler stays small, and the system can grow new behaviour by adding subscribers.',
    example: 'A town noticeboard. You pin the notice once. Anyone who is interested reads it when they pass, and you do not need to know who they are.',
    watch: 'A message is a promise about the past, so give it a clear, stable shape and include IDs (tenant, correlation). Do not assume order or exactly-once delivery.',
    azure: 'Azure Service Bus topics and subscriptions for business events; Event Grid for lightweight notifications; Event Hubs for very high-volume streams.',
    related: ['message-queue', 'actions', 'di', 'mocks'],
  },

  // ------------------------------------------------------ testing it
  {
    id: 'mocks',
    name: 'Mocks, fakes and Verify',
    group: 'test',
    tagline: 'A mock is a stand-in for a dependency that you control and can question afterwards: “what should you return?” and “were you called?”.',
    aka: ['Mock', 'Moq', 'NSubstitute', 'Setup', 'Returns', 'ReturnsAsync', 'Verify', 'Times.Never', 'It.IsAny', 'stub', 'fake', 'test double', 'spy'],
    does: [
      'new Mock<IFeatureFlags>() makes an object that implements the interface but does whatever you tell it to. mock.Object is that object, to pass into your code.',
      'Setup says what it does when called: mock.Setup(x => x.IsEnabledAsync(It.IsAny<IExecutionContext>())).ReturnsAsync(false).',
      'It.IsAny<T>() means “any argument of this type”, so the setup matches regardless of the exact value.',
      'Verify asks afterwards whether it was called: Times.Never (it must not have been), Times.Once (exactly once), and so on.',
      'A fake is a hand-written stand-in class, such as the AlwaysOffFlags. A mock is generated by a library and can be verified. People use the words loosely.',
      'Mocking libraries need an interface (or a virtual method) to build on, which is why code written against interfaces is easy to test.',
      'Moq (Mock<T>, Setup, Verify) and NSubstitute (Substitute.For<T>(), .Returns(…)) both exist and both do this job. Many codebases use more than one.',
    ],
    diagram: dg(
      [
        ['t', 'Test', 'wrench', 0, 1, { sub: 'arrange, act, assert', cat: 'observe' }],
        ['h', 'Handler', 'cog', 1.9, 1, { sub: 'the real code under test', cat: 'compute' }],
        ['f', 'Mock<IFeatureFlags>', 'zap', 3.9, 0, { sub: 'returns false', cat: 'edge' }],
        ['p', 'Mock<IProviderProxy>', 'link', 3.9, 2, { sub: 'must never be called', cat: 'network', ghost: true }],
      ],
      ['t>h:runs', 'h>f:asks flag', 'h>p!:never reached'],
      { packets: [['t,h,f'], ['h,p!', 'bad', 1.3]] },
    ),
    steps: [
      'The test creates the mocks and tells them what to return (Setup).',
      'It builds the handler with the mocks in place of the real helpers, and calls the method (the act).',
      'The handler runs for real, but every helper it touches is a mock that gives the prepared answers.',
      'The test asserts on the outcome and then uses Verify to check which helpers were called, and how often.',
    ],
    code: [
      {
        title: 'Setup, pass in, Verify',
        source: String.raw`// ARRANGE: a flag checker that says "off"
var flags = new Mock<IFeatureFlags>();
flags.Setup(x => x.IsRecalcOnDemandEnabledAsync(It.IsAny<IExecutionContext>()))
     .ReturnsAsync(false);

var taxProxy = new Mock<IProviderProxy<TaxEntity>>();

// pass .Object: the fake instance that implements the interface
var handler = new OrderActionHandler(context, ..., flags.Object);

// ... act ...

// ASSERT: the proxy was never called, and the flag was asked exactly once
taxProxy.Verify(x => x.ActionAsync<TaxEntity>(It.IsAny<string>(), It.IsAny<string>()), Times.Never);
flags.Verify(x => x.IsRecalcOnDemandEnabledAsync(It.IsAny<IExecutionContext>()), Times.Once);

// NSubstitute reads a bit differently:
//   var behavior = Substitute.For<IActionBehavior>();
//   behavior.ShouldPersistAction().Returns(false);`,
        note: '“Times.Never” on a mock is how you prove that nothing happened, which is the whole point of a flag-off test.',
      },
    ],
    why: 'Mocks let you test one class on its own, fast and with no network. They also let you cover cases that are hard to create for real, such as “the flag is off” or “the other service fails”.',
    example: 'A crash-test dummy and a stunt double. You can put the dummy in any situation, and the sensors in it report afterwards exactly what happened to it.',
    watch: 'A test that mocks everything and checks every call can end up testing the implementation, not the behaviour. Verify the calls that matter and assert on the results.',
    related: ['interface', 'di', 'test-walk', 'factory', 'delegates'],
  },
  {
    id: 'test-walk',
    name: 'Reading a test, line by line',
    group: 'test',
    tagline: 'Arrange the situation, act by calling the code, assert what should have happened. Here is a flag-off test taken apart.',
    aka: ['unit test', 'arrange act assert', 'AAA', 'TestMethod', 'async test', 'Should().Be', 'FluentAssertions', 'MSTest', 'xUnit', 'flight disabled'],
    does: [
      'The name reads in three parts: the method under test (InvokeActionAsync), the scenario (Refresh, FlagDisabled) and the expected outcome (ShouldNotTriggerRecalculation).',
      'Arrange: build the mocks and the object under test. Act: call the one method you are testing. Assert: check the result and the calls.',
      'The test is async Task so it can await the method under test. An async void test would finish before the work does.',
      'The constructor receives the mock factory as _ => mockProxy.Object (a Func), the mock flags as mockFlags.Object, and nulls for the dependencies this test does not care about.',
      'It asserts twice. First, that the main job still completed (the state is Done), because the flag must not break the normal path. Second, that the feature’s dependency was never called.',
      'The last Verify (Times.Once) proves the flag really was consulted. Otherwise the test could pass simply because the code never reached that branch.',
    ],
    diagram: dg(
      [
        ['a', 'Arrange', 'wrench', 0, 1, { sub: 'mocks + handler', cat: 'observe' }],
        ['b', 'Act', 'zap', 1.5, 1, { sub: 'await InvokeActionAsync', cat: 'compute' }],
        ['c', 'Assert', 'shieldCheck', 3, 1, { sub: 'state Done, proxy Never', cat: 'security' }],
        ['d', 'Verify', 'eye', 4.5, 1, { sub: 'flag asked Times.Once', cat: 'edge', state: 'ok' }],
      ],
      ['a>b', 'b>c', 'c>d'],
      { packets: [['a,b,c,d']] },
    ),
    steps: [
      'Arrange: flags that say “off”, a mock tax proxy, and a factory that returns it. Build the handler with them and make a Refresh action.',
      'Act: await handler.InvokeActionAsync(action, executionContext, …).',
      'Assert 1: the action’s state is Done, so the normal job was unaffected.',
      'Assert 2: the proxy’s ActionAsync was never called, so the feature really was skipped.',
      'Assert 3: the flag was consulted exactly once, which proves the test hit the branch it is about.',
    ],
    code: [
      {
        title: 'The whole test (names changed to the shop example)',
        source: String.raw`[TestMethod]
public async Task InvokeActionAsync_Refresh_FlagDisabled_ShouldNotTriggerRecalculation()
{
    // ARRANGE: a flag checker that says the feature is OFF
    var mockFlags = new Mock<IFeatureFlags>();
    mockFlags.Setup(x => x.IsRecalcOnDemandEnabledAsync(It.IsAny<IExecutionContext>()))
             .ReturnsAsync(false);

    var mockTaxProxy = new Mock<IProviderProxy<TaxEntity>>();

    // a factory (Func) that ignores its argument and returns the mock
    Func<IContext, IProviderProxy<TaxEntity>> mockFactory = _ => mockTaxProxy.Object;

    var handler = new OrderActionHandler(
        this.context, this.tokenManager, true, this.client,
        this.messageBus.Object, this.behaviorFactory,
        null, null,                     // dependencies this test does not care about
        mockFactory,                    // the tax-proxy factory
        mockFlags.Object);              // the flag checker (last parameter)

    var action = this.GetOrderAction(ActionName.Refresh);
    this.behavior.ShouldPersistAction().Returns(false);       // NSubstitute-style

    // ACT
    await handler.InvokeActionAsync(action, this.executionContext, this.orderRepo);

    // ASSERT: the normal job still completed
    action.ActionState.Should().Be((int)ActionState.Done);

    // ASSERT: the feature's dependency was never called
    mockTaxProxy.Verify(x => x.ActionAsync<TaxEntity>(
        It.IsAny<string>(), It.IsAny<string>(), It.IsAny<Dictionary<string, object>>()), Times.Never);

    // ASSERT: and the flag really was consulted, once
    mockFlags.Verify(x => x.IsRecalcOnDemandEnabledAsync(It.IsAny<IExecutionContext>()), Times.Once);
}`,
        note: 'Every earlier idea appears here: interfaces and generics (Mock<IProviderProxy<TaxEntity>>), a Func factory, constructor injection with nulls, a Task-returning method awaited, an execution context passed as a parameter, and a flag.',
      },
    ],
    why: 'Tests like this are the safety net that lets you add a flag, a dependency or a background call to existing code without fear. They document, in runnable form, what the code promises.',
    example: 'A pre-flight checklist: set up the aircraft, run one manoeuvre, then check every gauge, including the one that must show nothing happened.',
    watch: 'Passing true for a flag such as useMock, or leaving optional arguments as null, can quietly use real defaults. Check what each null falls back to before trusting that a test is isolated.',
    related: ['mocks', 'flights', 'ctor-injection', 'factory', 'actions'],
  },
];
