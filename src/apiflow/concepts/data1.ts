import { dg } from '../../concepts/diagram';
import type { Concept } from '../../concepts/types';

/** The big picture, and the language features the rest of the code is written in. */
export const API_1: Concept[] = [
  // ------------------------------------------------------ start here
  {
    id: 'big-picture',
    name: 'One request through a handler',
    group: 'big',
    tagline: 'Almost every idea in this level shows up in one ordinary method: a handler that receives a context, checks a switch, calls a service and tells others what happened.',
    aka: ['overview', 'start here', 'handler', 'service class', 'business logic'],
    does: [
      'A controller turns HTTP into a method call. The handler (a plain class) holds the business logic: it decides what the request means and what to do about it.',
      'The handler does not build its own helpers. Its feature-flag checker, its client for another service and its message bus are handed in when it is created (dependency injection), and each is typed as an interface so a test can swap in a fake.',
      'Every call carries a context: who is calling (auth context) and details of this one run (execution context). They travel as parameters, never as globals.',
      'Almost every call that leaves the process (database, other services, flags) is async. The method returns a Task, and await lets the thread serve other requests while it waits.',
      'Work the caller does not need to wait for is pushed off to the side, either fire-and-forget in the same process or as a message on a bus or queue that another process handles.',
    ],
    diagram: dg(
      [
        ['a', 'Admin', 'user', 0, 1, { sub: 'clicks “Refresh order”', cat: 'client' }],
        ['c', 'Controller', 'door', 1.4, 1, { sub: 'HTTP in, HTTP out', cat: 'edge' }],
        ['h', 'OrderActionHandler', 'cog', 2.8, 1, { sub: 'the business logic', cat: 'compute' }],
        ['f', 'IFeatureFlags', 'zap', 4.4, 0, { sub: 'is it switched on?', cat: 'edge' }],
        ['p', 'IProviderProxy<Tax>', 'link', 4.4, 1, { sub: 'calls another service', cat: 'network' }],
        ['m', 'IMessageBus', 'inbox', 4.4, 2, { sub: 'tells everyone else', cat: 'async' }],
        ['x', 'IExecutionContext', 'key', 1.4, 2, { sub: 'who is calling, which run', cat: 'identity' }],
      ],
      ['a>c:HTTP', 'c>h:invoke', 'h>f', 'h>p', 'h>m', 'c>x~:builds', 'x>h~:passed in'],
      { packets: [['a,c,h,f'], ['a,c,h,p', 'req', 1.4], ['a,c,h,m', 'req', 2.8]] },
    ),
    steps: [
      'The controller receives the HTTP request, checks the token, and builds the contexts for this call (“Auth context”, “Execution context”).',
      'It calls the handler and passes the context in as a parameter (“Context as a parameter”). The call is async, so it returns a Task (“Task and Task<T>”).',
      'The handler was created earlier with its helpers handed in, each typed as an interface (“Dependency injection”, “Interfaces”).',
      'First it awaits the feature-flag check (“Feature flags and early returns”, “async and await”).',
      'To reach another service it uses a client that a factory builds for this context (“Factory”).',
      'The slow follow-up is not awaited. It runs fire-and-forget, or goes on a message bus or queue (“Fire and forget”, “Message bus”, “Message queue”).',
      'In a test the same handler is built with fakes, and the test checks which of them were called (“Mocks”).',
    ],
    why: 'When code like this looks like a wall of unfamiliar words, it is nearly always these same few ideas combined. Learn each one separately and the wall turns into a story.',
    example: 'A restaurant kitchen. The head chef (handler) does not grow vegetables or wash plates; suppliers and staff are brought in. Each order ticket (context) says which table and which customer it is for, and the chef passes slow jobs to other stations without waiting.',
    related: ['interface', 'di', 'auth-context', 'exec-context', 'async-await', 'actions', 'message-bus', 'mocks'],
    see: [[1, 'api-get'], [1, 'api-tour']],
  },

  // ------------------------------------------------------ types and contracts
  {
    id: 'interface',
    name: 'Interfaces (the I-names)',
    group: 'types',
    tagline: 'An interface is a promise: a list of what something can do, with no code inside. Whoever signs the promise has to provide all of it.',
    aka: ['IOrderService', 'contract', 'abstraction', 'implements', 'I prefix', 'abstract', 'loose coupling'],
    does: [
      'IFeatureFlags lists the members (here one method) that any flag checker must have. FeatureFlags is the real class that “implements” it. FakeFlags in a test implements the same list.',
      'Code that uses the interface only knows the promise, not who keeps it. That is what lets you swap the real thing for a fake, or one provider for another, without touching the caller.',
      'By convention the name starts with I. A class can implement many interfaces, but it can extend only one base class.',
      'An interface has no state and (almost always) no code. It only describes. The class that implements it holds the real fields and logic.',
    ],
    diagram: dg(
      [
        ['h', 'OrderActionHandler', 'cog', 0, 1, { sub: 'only knows the promise', cat: 'compute' }],
        ['i', 'IFeatureFlags', 'book', 1.6, 1, { sub: 'the contract', cat: 'edge' }],
        ['r', 'FeatureFlags', 'cloud', 3.2, 0, { sub: 'real: asks the service', cat: 'compute' }],
        ['t', 'FakeFlags', 'wrench', 3.2, 2, { sub: 'test: always “off”', cat: 'observe' }],
      ],
      ['h>i:uses', 'r>i~:implements', 't>i~:implements'],
      { packets: [['h,i,r'], ['h,i,t', 'req', 1.6]] },
    ),
    steps: [
      'The handler is written against IFeatureFlags and calls IsRecalcEnabledAsync on it.',
      'In production the object behind the interface is the real FeatureFlags class, which asks a remote service.',
      'In a test the object behind the interface is a fake that returns a fixed answer. The handler’s code did not change.',
    ],
    compare: {
      title: 'Testing the handler',
      without: dg(
        [
          ['h', 'Handler', 'cog', 0, 1, { sub: 'new FeatureFlags() inside', cat: 'compute' }],
          ['r', 'FeatureFlags', 'cloud', 1.8, 1, { sub: 'must reach the network', cat: 'network', state: 'bad' }],
        ],
        ['h>r!:hard-wired'],
        { packets: [['h,r!', 'bad']] },
      ),
      with: dg(
        [
          ['h', 'Handler', 'cog', 0, 1, { sub: 'takes IFeatureFlags', cat: 'compute' }],
          ['i', 'IFeatureFlags', 'book', 1.5, 1, { sub: 'the contract', cat: 'edge' }],
          ['t', 'Fake', 'wrench', 3, 1, { sub: 'no network needed', cat: 'observe', state: 'ok' }],
        ],
        ['h>i', 't>i~'],
        { packets: [['h,i,t']] },
      ),
      withoutNote: 'The handler builds the real checker itself, so you cannot run it, or test it, without the real service being reachable.',
      withNote: 'The handler only depends on the promise. A test hands it a fake and runs in milliseconds with no network.',
    },
    code: [
      {
        title: 'The promise, the real class, the fake',
        source: String.raw`// 1. The promise: what a flag checker can do. No code inside.
public interface IFeatureFlags
{
    Task<bool> IsRecalcOnDemandEnabledAsync(IExecutionContext executionContext);
}

// 2. The real thing: keeps the promise by asking a remote service.
public class FeatureFlags : IFeatureFlags
{
    public async Task<bool> IsRecalcOnDemandEnabledAsync(IExecutionContext executionContext)
        => await this.flagService.IsEnabledAsync("RecalcOnDemand", executionContext.TenantId);
}

// 3. A fake for tests: keeps the same promise with a fixed answer.
public class AlwaysOffFlags : IFeatureFlags
{
    public Task<bool> IsRecalcOnDemandEnabledAsync(IExecutionContext executionContext)
        => Task.FromResult(false);
}`,
        note: 'The handler declares a field of type IFeatureFlags. It cannot tell which of the two classes it was given.',
      },
    ],
    why: 'Interfaces are the seam that makes dependency injection, fakes and mocks possible. They also make a codebase easier to change: callers depend on a stable promise, not on one specific class.',
    example: 'A power socket. Appliances only care that the socket gives them the right shape and voltage. It does not matter whether the power comes from the grid, a generator or a battery.',
    watch: 'An interface with exactly one implementation and no fake is sometimes just noise. Add one where you actually need a seam: at a boundary (network, database, clock, flags) or where behaviour really varies.',
    related: ['iface-members', 'di', 'mocks', 'generics'],
    see: [[1, 'api-get'], [1, 'api-tour']],
  },
  {
    id: 'iface-members',
    name: 'Interface properties and methods',
    group: 'types',
    tagline: 'An interface lists methods (things it does) and properties (things it exposes). A property is a value with a getter and, optionally, a setter.',
    aka: ['property', 'get set', 'getter', 'setter', 'auto property', 'accessor', 'member', 'init', 'read only'],
    does: [
      'A method does work, may take arguments and may be async: Task<bool> IsEnabledAsync(...). Call it with parentheses.',
      'A property looks like a field but is really a pair of tiny methods: string TenantId { get; } says “you can read it”. Add set; and callers can also write it. Use it without parentheses: ctx.TenantId.',
      '{ get; } in an interface is a requirement, not an implementation. The class must provide at least a getter. It may also add a setter.',
      'Rule of thumb: a property is cheap, quick and has no side effects (an ID, a flag, a name). Anything slow, async or that changes things should be a method, so the cost is visible at the call site.',
      'init (instead of set) means “can be set when the object is created, then never again”. It is common for contexts and DTOs.',
    ],
    diagram: dg(
      [
        ['u', 'Handler', 'cog', 0, 1, { sub: 'reads the context', cat: 'compute' }],
        ['i', 'IExecutionContext', 'key', 1.6, 1, { sub: 'properties only', cat: 'identity' }],
        ['a', 'TenantId', 'building', 3.4, 0, { sub: 'string { get; }', cat: 'identity' }],
        ['b', 'CorrelationId', 'pin', 3.4, 1, { sub: 'Guid { get; }', cat: 'observe' }],
        ['c', 'CancellationToken', 'zap', 3.4, 2, { sub: 'CancellationToken { get; }', cat: 'async' }],
      ],
      ['u>i', 'i>a', 'i>b', 'i>c'],
      { packets: [['u,i,a'], ['u,i,b', 'req', 0.8], ['u,i,c', 'req', 1.6]] },
    ),
    steps: [
      'The interface declares three read-only properties. It says nothing about where the values come from.',
      'The real class (built by the controller from the token and the request) fills them in once, when it is created.',
      'The handler reads executionContext.TenantId whenever it needs it. A test can pass a fake context with fixed values.',
    ],
    code: [
      {
        title: 'Properties and methods in an interface',
        source: String.raw`public interface IExecutionContext
{
    string TenantId { get; }                  // read-only
    Guid CorrelationId { get; }               // read-only
    CancellationToken CancellationToken { get; }
}

public interface IOrderRepository
{
    // methods: they do work, so they are Task-returning and named ...Async
    Task<Order?> FindAsync(int id, CancellationToken ct);
    Task AddAsync(Order order, CancellationToken ct);
}

// the class decides how to store it; "init" = set once, at creation
public class ShopExecutionContext : IExecutionContext
{
    public string TenantId { get; init; } = "";
    public Guid CorrelationId { get; init; } = Guid.NewGuid();
    public CancellationToken CancellationToken { get; init; }
}

// using it: no parentheses for a property, parentheses for a method
var tenant = executionContext.TenantId;
var order = await repo.FindAsync(42, executionContext.CancellationToken);`,
        note: '{ get; } with nothing after it is an auto-property: the compiler adds the hidden field for you.',
      },
    ],
    why: 'Properties are how an object shares small facts about itself (who, which run, which setting) without a function call. Methods are how it does work. Knowing which is which tells you at a glance whether a call is cheap or could be slow.',
    example: 'A car’s dashboard (properties: speed, fuel) versus its pedals (methods: accelerate, brake). You read the first and you act through the second.',
    watch: 'Do not hide slow or failing work inside a property getter. A property that secretly calls a database surprises everyone who reads it.',
    related: ['interface', 'exec-context', 'generics'],
  },
  {
    id: 'generics',
    name: 'Generics (the <T> angle brackets)',
    group: 'types',
    tagline: 'The <...> fills in a blank. List<int> is “a list where the blank is int”, and Task<bool> is “a promise of a bool”.',
    aka: ['generic', 'type parameter', '<T>', 'angle brackets', 'diamond', 'TEntity', 'template', 'Task<T>', 'List<T>'],
    does: [
      'A generic type is written once with a placeholder (T, TEntity) and used many times with different real types. IProviderProxy<TEntity> is one interface for “a client to the service that owns TEntity”.',
      'IProviderProxy<OrderEntity> and IProviderProxy<TaxEntity> are different, fully checked types built from the same recipe.',
      'Read nested ones from the inside out. Func<IContext, IProviderProxy<TaxEntity>> is “a function that takes an IContext and gives back a client for TaxEntity”.',
      'Brackets can also appear on a call: AddScoped<IOrderService, OrderService>() and proxy.ActionAsync<TaxEntity>(...) pass the types as arguments to a generic method.',
      'More than one blank is separated by commas: Dictionary<string, object> is a dictionary from strings to anything. For Func<…>, the last one is what comes out.',
    ],
    diagram: dg(
      [
        ['t', 'IProviderProxy<T>', 'braces', 0, 1, { sub: 'one recipe, blank = T', cat: 'compute' }],
        ['a', '…<OrderEntity>', 'package', 1.9, 0, { sub: 'client for orders', cat: 'data' }],
        ['b', '…<TaxEntity>', 'package', 1.9, 1, { sub: 'client for tax', cat: 'data' }],
        ['c', '…<InvoiceEntity>', 'package', 1.9, 2, { sub: 'client for invoices', cat: 'data' }],
      ],
      ['t>a:T = Order', 't>b:T = Tax', 't>c:T = Invoice'],
      { packets: [['t,a'], ['t,b', 'req', 0.7], ['t,c', 'req', 1.4]] },
    ),
    steps: [
      'Someone writes the interface once, with a placeholder for the entity type.',
      'Each user fills in the blank with the type they care about. The compiler produces a checked version for each.',
      'From then on the compiler stops you from mixing them up: you cannot hand an Order client to code that wants a Tax client.',
    ],
    compare: {
      title: 'Reusing one type for many entities',
      without: dg(
        [
          ['p', 'Proxy', 'link', 0, 1, { sub: 'returns object', cat: 'network' }],
          ['c', 'Cast (TaxEntity)', 'wrench', 1.8, 1, { sub: 'wrong type → crash', cat: 'compute', state: 'bad' }],
        ],
        ['p>c!:runtime error'],
        { packets: [['p,c!', 'bad']] },
      ),
      with: dg(
        [
          ['p', 'Proxy<TaxEntity>', 'link', 0, 1, { sub: 'returns TaxEntity', cat: 'network' }],
          ['c', 'Your code', 'cog', 1.8, 1, { sub: 'no cast needed', cat: 'compute', state: 'ok' }],
        ],
        ['p>c'],
        { packets: [['p,c']] },
      ),
      withoutNote: 'Without generics you must use object everywhere and cast. A wrong cast is only found when it runs, in production.',
      withNote: 'With generics the compiler knows the exact type and refuses to build code that mixes them up.',
    },
    code: [
      {
        title: 'Defining and reading generics',
        source: String.raw`// Defining: TEntity is a placeholder for "some type"
public interface IProviderProxy<TEntity>
{
    Task<TEntity> GetAsync(string key);
    Task ActionAsync<T>(string key, string actionName);   // a generic METHOD: <T> on the call
}

// Using: fill in the blank
IProviderProxy<TaxEntity> taxProxy = ...;
Task<bool> pending = flags.IsEnabledAsync(ctx);               // a promise of a bool
List<string> names = new();                                   // a list of strings
Dictionary<string, object> args = new();                      // two blanks: key and value

// Nested: read from the INSIDE out
Func<IContext, IProviderProxy<TaxEntity>> makeProxy;
//   IProviderProxy<TaxEntity>                  a client for tax
//   Func<IContext, ...that client>             a function: IContext in, client out`,
        note: 'T is only a convention. TEntity, TKey, TResult and so on are the same idea with a friendlier name.',
      },
    ],
    why: 'One definition works for any type and is still fully checked at compile time. That is why you see <> on Task, List, Func, IProviderProxy, Mock and on the dependency-injection calls.',
    example: 'A cookie cutter with a swappable shape plate. The cutter body is written once. Put in the “star” plate and you get stars, or the “tree” plate and you get trees.',
    related: ['delegates', 'task', 'interface', 'mocks'],
  },
  {
    id: 'delegates',
    name: 'Func<> and lambdas',
    group: 'types',
    tagline: 'A Func<> is a function stored in a variable. A lambda (x => …) is the short way to write one on the spot.',
    aka: ['func', 'action', 'delegate', 'lambda', 'arrow', '=>', 'callback', 'closure', 'predicate'],
    does: [
      'Func<A, B, R> is “a function that takes A and B and returns R”. The last type is always the return type. Func<int> takes nothing and returns an int.',
      'Action<A> is the same with no return value (void). Predicate-style Func<T, bool> answers yes/no questions.',
      'A lambda is an unnamed function: (a, b) => a + b. The arrow means “goes to”. _ => something ignores its argument; _ is a throwaway name.',
      'You can pass one to another method, store it in a field, and call it later like a method: factory(context).',
      'A lambda can use variables from the method around it (a closure). It keeps them alive, which is useful but can also keep objects alive for longer than you expect.',
    ],
    diagram: dg(
      [
        ['i', 'IContext', 'key', 0, 1, { sub: 'goes in', cat: 'identity' }],
        ['f', 'Func<IContext, T>', 'cog', 1.7, 1, { sub: 'a function in a variable', cat: 'compute' }],
        ['o', 'IProviderProxy<T>', 'link', 3.4, 1, { sub: 'comes out', cat: 'network' }],
      ],
      ['i>f:argument', 'f>o:returns'],
      { packets: [['i,f,o']] },
    ),
    steps: [
      'Func<IContext, IProviderProxy<TaxEntity>> declares a variable that holds “IContext in, tax client out”.',
      'You assign it a lambda: ctx => new TaxProxy(ctx). Nothing runs yet. You only stored the recipe.',
      'Later, when you have the context you call taxProxyFactory(ctx), and only then is the client built.',
    ],
    code: [
      {
        title: 'Func, Action and lambdas',
        source: String.raw`// Func<in..., out>: the LAST type is what it returns
Func<int, int, int> add = (a, b) => a + b;        // two ints in, int out
int five = add(2, 3);                              // call it like a method

Action<string> log = message => Console.WriteLine(message);   // returns nothing
Func<IContext, IProviderProxy<TaxEntity>> factory = ctx => new TaxProxy(ctx);

// _ means "I have to accept an argument but I do not use it" (common in tests)
Func<IContext, IProviderProxy<TaxEntity>> fake = _ => mockProxy.Object;

var proxy = factory(startupContext);              // run it when you actually need it`,
        note: 'The real work of building the proxy happens at the line that calls factory(…), not where the lambda is written.',
      },
    ],
    why: 'Passing behaviour as a value is how factories, callbacks and test seams are written in C#. Once Func<…> reads as “a function”, whole constructors and signatures become easy to follow.',
    example: 'A recipe card instead of a finished meal. You can hand someone the card now and they cook when they are hungry, with ingredients (arguments) they have at that point.',
    watch: 'A lambda that uses a variable from the enclosing method keeps it alive and sees later changes to it. In background work, copy what you need into local variables first.',
    related: ['factory', 'generics', 'fire-forget', 'mocks'],
  },
  {
    id: 'null-defaults',
    name: 'Optional parameters, null and ??',
    group: 'types',
    tagline: 'A parameter can have a default (= null), and ?? says “use this one, or if it is null, use that one”.',
    aka: ['null coalescing', '??', '?.', 'null conditional', 'optional parameter', 'default argument', 'ArgumentNullException', 'nullable', '?', '!'],
    does: [
      'IFeatureFlags flags = null in a parameter list makes it optional. Callers that leave it out get null, and the code decides what to do with it.',
      'a ?? b means “a, unless a is null, then b”. It is the usual way to apply a default: flags ?? FeatureFlags.Instance.',
      '_ = context ?? throw new ArgumentNullException(nameof(context)) is a guard: fail immediately and clearly if a required value is missing, instead of crashing later with a confusing error.',
      'logger?.LogMessage(…) (null-conditional) means “only call it if logger is not null”, which avoids a NullReferenceException.',
      'A ? after a type (Order?) marks that null is allowed there; a ! after a value (User.FindFirst(…)!) tells the compiler “trust me, it is not null”.',
    ],
    diagram: dg(
      [
        ['p', 'Production', 'server', 0, 0, { sub: 'new Handler(ctx)', cat: 'compute' }],
        ['t', 'Test', 'wrench', 0, 2, { sub: 'new Handler(ctx, fake)', cat: 'observe' }],
        ['q', 'flags ?? default', 'filter', 1.8, 1, { sub: 'is it null?', cat: 'edge' }],
        ['r', 'Real flags', 'cloud', 3.6, 0, { sub: 'the default', cat: 'compute' }],
        ['f', 'The fake', 'wrench', 3.6, 2, { sub: 'what the test passed', cat: 'observe' }],
      ],
      ['p>q:null', 't>q:a fake', 'q>r:use default', 'q>f:use theirs'],
      { packets: [['p,q,r'], ['t,q,f', 'req', 1.2]] },
    ),
    steps: [
      'Production code builds the handler without the optional arguments, so they arrive as null.',
      'The constructor applies ?? and falls back to the real implementation.',
      'A test passes a fake. It is not null, so ?? keeps it and the real one is never created.',
    ],
    code: [
      {
        title: 'The null operators you will meet',
        source: String.raw`public OrderActionHandler(IContext context, IFeatureFlags flags = null)
//                                          ^ optional: callers may leave it out
{
    // guard: a required argument must not be missing
    _ = context ?? throw new ArgumentNullException(nameof(context));

    // fallback: use what was passed in, else the real one
    this.flags = flags ?? FeatureFlags.Instance;

    // ??= means "assign only if still null"
    this.log ??= new ConsoleLog();
}

// ?. : call only if not null
logger?.LogMessage("recalculation failed");

// ? : this value may be null.  ! : I promise it is not.
Order? order = await repo.FindAsync(id, ct);
string userId = User.FindFirstValue(ClaimTypes.NameIdentifier)!;`,
        note: 'These are small operators, but together they are how the “optional dependency with a real default” pattern is written.',
      },
    ],
    why: 'They let one constructor serve production (use the real helpers automatically) and tests (override just what you need). They also turn silent null bugs into clear, early errors.',
    example: 'A form with a “Your name for the badge” box. Leave it blank and it uses your legal name (the default); fill it in and it uses yours.',
    watch: 'Optional dependencies with a hidden default mean the real service can be used by accident in a test. If a test must never reach the network, pass an explicit fake for each one.',
    related: ['ctor-injection', 'di', 'interface'],
  },
];
