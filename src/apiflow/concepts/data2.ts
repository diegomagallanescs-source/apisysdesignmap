import { dg } from '../../concepts/diagram';
import type { Concept } from '../../concepts/types';

/** How the pieces get wired together, and how a call knows who it is for. */
export const API_2: Concept[] = [
  // ------------------------------------------------------ wiring things together
  {
    id: 'di',
    name: 'Dependency injection',
    group: 'wiring',
    tagline: 'A class does not build the things it needs. It asks for them, and whoever creates the class hands them in.',
    aka: ['DI', 'IoC', 'inversion of control', 'injection', 'inject', 'container', 'wiring', 'composition root', 'IServiceProvider'],
    does: [
      'A dependency is anything a class needs in order to do its job: a database repository, a flag checker, a client for another service, a clock, a logger.',
      '“Injection” just means the dependency arrives from the outside, usually as a constructor parameter, instead of the class writing new Something() itself.',
      'Because the parameter is typed as an interface, the one who creates the class decides which implementation to give: the real one in production, a fake in a test.',
      'A DI container (the one built into ASP.NET Core, for example) automates the creation. You register “IOrderService is implemented by OrderService” once at startup, and it builds each class with everything it needs.',
      'The class stops caring about how its helpers are made or how long they live. That is the point: it only does its own job.',
    ],
    diagram: dg(
      [
        ['c', 'Creator', 'wrench', 0, 1, { sub: 'container or a test', cat: 'edge' }],
        ['d1', 'IFeatureFlags', 'zap', 1.7, 0, { sub: 'a dependency', cat: 'edge' }],
        ['d2', 'IMessageBus', 'inbox', 1.7, 2, { sub: 'a dependency', cat: 'async' }],
        ['h', 'OrderActionHandler', 'cog', 3.4, 1, { sub: 'receives them ready-made', cat: 'compute' }],
      ],
      ['c>d1~:picks', 'c>d2~:picks', 'd1>h:injected', 'd2>h:injected'],
      { packets: [['c,d1,h'], ['c,d2,h', 'req', 0.9]] },
    ),
    steps: [
      'At startup you register which class answers to each interface (“IOrderService → OrderService”).',
      'A request arrives and needs an OrderActionHandler. The container looks at its constructor and sees what it needs.',
      'It creates (or reuses) each of those, then the handler, and passes them in.',
      'The handler uses them. It never wrote new and does not know which implementation it was given.',
    ],
    compare: {
      title: 'Where the helpers come from',
      without: dg(
        [
          ['h', 'Handler', 'cog', 0, 1, { sub: 'creates its own helpers', cat: 'compute' }],
          ['f', 'new FeatureFlags()', 'cloud', 1.8, 0, { sub: 'real network call', cat: 'network', state: 'bad' }],
          ['b', 'new MessageBus()', 'inbox', 1.8, 2, { sub: 'real queue', cat: 'async', state: 'bad' }],
        ],
        ['h>f!', 'h>b!'],
        { packets: [['h,f!', 'bad']] },
      ),
      with: dg(
        [
          ['h', 'Handler', 'cog', 0, 1, { sub: 'is given its helpers', cat: 'compute' }],
          ['f', 'IFeatureFlags', 'zap', 1.8, 0, { sub: 'real or fake', cat: 'edge', state: 'ok' }],
          ['b', 'IMessageBus', 'inbox', 1.8, 2, { sub: 'real or fake', cat: 'async', state: 'ok' }],
        ],
        ['h>f', 'h>b'],
        { packets: [['h,f']] },
      ),
      withoutNote: 'The handler is welded to the real services. To test it you need them running, and changing one means editing the handler.',
      withNote: 'The handler can be built with anything that keeps the promise, so it is easy to test and easy to change.',
    },
    code: [
      {
        title: 'Without and with injection',
        source: String.raw`// WITHOUT: the class creates what it needs. Hard to test, hard to change.
public class OrderActionHandler
{
    private readonly FeatureFlags flags = new FeatureFlags();      // welded to the real one
    private readonly MessageBus bus = new MessageBus("Orders");
}

// WITH: the class asks for what it needs, as interfaces.
public class OrderActionHandler
{
    private readonly IFeatureFlags flags;
    private readonly IMessageBus bus;

    public OrderActionHandler(IFeatureFlags flags, IMessageBus bus)
    {
        this.flags = flags;
        this.bus = bus;
    }
}

// the wiring, written once at startup (this repo: ServiceCollectionExtensions.cs)
services.AddScoped<IOrderService, OrderService>();
services.AddScoped<IOrderRepository, OrderRepository>();`,
      },
    ],
    why: 'It is what makes code testable (fakes), changeable (swap an implementation in one place) and understandable (the constructor lists everything the class relies on).',
    example: 'A chef who is given ingredients versus one who has to go and farm them. The first can cook anywhere and be tested with any ingredients. The second can only work on their own farm.',
    watch: 'DI is a pattern, not a library. You can do it by hand with no container at all. And a constructor with ten parameters is a sign the class is doing too much.',
    azure: 'ASP.NET Core ships with a built-in container (Microsoft.Extensions.DependencyInjection). You register services on builder.Services, and controllers, middleware and your own classes are created with them automatically.',
    related: ['ctor-injection', 'lifetimes', 'factory', 'di-vs-factory', 'interface', 'mocks'],
    see: [[1, 'api-tour'], [1, 'api-get']],
  },
  {
    id: 'ctor-injection',
    name: 'Constructor injection with fallbacks',
    group: 'wiring',
    tagline: 'A constructor that takes its helpers as optional parameters and falls back to the real ones when none are given.',
    aka: ['constructor', 'ctor', 'parameters', 'default dependency', 'poor man’s DI', 'optional dependency', 'add a parameter'],
    does: [
      'The first parameter (IContext context) is required, so it is guarded with ?? throw. Everything after it has = null, so it is optional.',
      'Each optional helper is applied with ??: androidBus ?? new MessageBus(…), flags ?? FeatureFlags.Instance. Production can call new Handler(context) and still get working defaults.',
      'A test passes fakes only for the ones it wants to control, and the others quietly keep their defaults.',
      'New dependencies go at the end of the parameter list, with = null. Every existing caller (and test) still compiles unchanged, because they do not mention the new one.',
      'The factory-typed parameter (Func<IContext, IProviderProxy<…>>) works the same way: pass your own to override, else a default factory method is used.',
    ],
    diagram: dg(
      [
        ['p', 'Production', 'server', 0, 0, { sub: 'new Handler(context)', cat: 'compute' }],
        ['t', 'Test', 'wrench', 0, 1, { sub: 'passes fakes it needs', cat: 'observe' }],
        ['k', 'Container', 'boxes', 0, 2, { sub: 'passes everything', cat: 'edge' }],
        ['c', 'Constructor', 'cog', 1.9, 1, { sub: 'x ?? default', cat: 'compute' }],
        ['f', 'Fields', 'box', 3.6, 1, { sub: 'ready to use', cat: 'data', state: 'ok' }],
      ],
      ['p>c', 't>c', 'k>c', 'c>f'],
      { packets: [['p,c,f'], ['t,c,f', 'req', 0.8], ['k,c,f', 'req', 1.6]] },
    ),
    steps: [
      'Whoever calls the constructor decides how much to pass: only the context, a few fakes, or everything.',
      'The required argument is checked. If it is null the constructor throws right away with a clear message.',
      'For each optional one, ?? picks the value passed in, or builds or looks up the default.',
      'The results are stored in private readonly fields. After that, the rest of the class only uses the fields.',
    ],
    code: [
      {
        title: 'A constructor like the one in the handler',
        source: String.raw`public OrderActionHandler(
    IContext context,                                            // required
    IMessageBus bus = null,                                      // optional ↓
    IOrderRepository repo = null,
    Func<IContext, IProviderProxy<TaxEntity>> taxProxyFactory = null,
    IFeatureFlags featureFlags = null)    // <-- the new parameter goes LAST, default null
{
    _ = context ?? throw new ArgumentNullException(nameof(context));

    this.bus = bus ?? new MessageBus("OrderEventsPublisher", context);
    this.repo = repo ?? new OrderRepository(context);

    // a factory, with a default one if none was passed
    this.taxProxyFactory = taxProxyFactory ?? this.DefaultTaxProxyFactory;

    // the new dependency, with the shared real instance as the default
    this.featureFlags = featureFlags ?? FeatureFlags.Instance;
}

// existing call sites do not change; they never mentioned featureFlags:
var handler = new OrderActionHandler(context);`,
        note: 'This is “poor man’s DI”: the constructor wires its own defaults, so it works with or without a container.',
      },
    ],
    why: 'It keeps old code working while letting you add dependencies one at a time, and it keeps tests short. They override only the one thing they care about.',
    example: 'Ordering a coffee with “the usual”. If you say nothing you get your usual order. If you say “oat milk” only that part changes.',
    watch: 'Hidden defaults can bite. A test that forgets to pass a fake silently uses the real thing. And a bool useMock parameter on a production constructor is a warning sign: the fake should be passed in, not switched on by a flag.',
    related: ['di', 'null-defaults', 'factory', 'di-vs-factory', 'mocks'],
  },
  {
    id: 'lifetimes',
    name: 'Service lifetimes',
    group: 'wiring',
    tagline: 'A container creates each service for a lifetime: one for the whole app, one per request, or a new one every time it is asked for.',
    aka: ['singleton', 'scoped', 'transient', 'AddScoped', 'AddSingleton', 'AddTransient', 'dispose', 'lifetime issues', 'captive dependency', 'ObjectDisposedException'],
    does: [
      'Singleton: created once and shared by every request until the app stops. It must be safe to use from many threads at once (flag caches, configuration, HTTP clients).',
      'Scoped: one new instance per HTTP request (per “scope”). Everything handling that request shares it. It is disposed when the request ends. Database contexts and request-bound services are scoped.',
      'Transient: a new instance every time somebody asks. Good for small, stateless helpers.',
      'A longer-lived service must not hold a shorter-lived one (a singleton holding a scoped service). It keeps using something that was disposed or that belongs to a request that is long gone.',
      'The same trap appears in background work. Once the request finishes its scoped services are disposed, so a task that outlives it must copy what it needs first, or create its own scope.',
    ],
    diagram: dg(
      [
        ['k', 'DI container', 'boxes', 0, 1, { sub: 'creates and tracks', cat: 'edge' }],
        ['s', 'Singleton', 'server', 1.9, 0, { sub: 'one for the whole app', cat: 'compute' }],
        ['c', 'Scoped', 'layers', 1.9, 1, { sub: 'one per request', cat: 'async' }],
        ['t', 'Transient', 'copy', 1.9, 2, { sub: 'new every time', cat: 'data' }],
      ],
      ['k>s', 'k>c', 'k>t'],
      { packets: [['k,s'], ['k,c', 'req', 0.8], ['k,t', 'req', 1.6]] },
    ),
    steps: [
      'You choose the lifetime when you register: AddSingleton, AddScoped or AddTransient.',
      'Request 1 arrives. The container creates its scoped services and reuses the singletons. Request 2 gets its own scoped services but the same singletons.',
      'When a request ends, the container disposes the scoped and transient services it created. Singletons live until shutdown.',
    ],
    compare: {
      title: 'Background work outliving the request',
      without: dg(
        [
          ['r', 'Request ends', 'door', 0, 1, { sub: 'scope disposed', cat: 'edge' }],
          ['b', 'Background task', 'workflow', 1.8, 1, { sub: 'uses this.repo later', cat: 'async', state: 'bad' }],
        ],
        ['r>b!:ObjectDisposed'],
        { packets: [['r,b!', 'bad']] },
      ),
      with: dg(
        [
          ['r', 'Request', 'door', 0, 1, { sub: 'copies what it needs', cat: 'edge' }],
          ['b', 'Background task', 'workflow', 1.8, 1, { sub: 'uses its own copies', cat: 'async', state: 'ok' }],
        ],
        ['r>b:locals'],
        { packets: [['r,b']] },
      ),
      withoutNote: 'The task reads a field that belongs to the finished request. The service behind it has been disposed and the call fails, sometimes only under load.',
      withNote: 'The values and factories the task needs are copied into locals before it starts, so it does not touch the request’s own objects afterwards.',
    },
    code: [
      {
        title: 'Registering lifetimes, and the capture-before-Task.Run habit',
        source: String.raw`// registration: pick the lifetime
services.AddSingleton<IFeatureCache, FeatureCache>();   // one forever
services.AddScoped<IOrderService, OrderService>();     // one per request
services.AddTransient<IPriceCalculator, PriceCalculator>();  // new each time

// in a method that starts background work:
private async Task RecalculateAsync(OrderAction action, IExecutionContext ctx, IContext startupContext)
{
    // Capture injected dependencies BEFORE Task.Run, so the background code
    // does not reach back into 'this' after the request has finished.
    var makeProxy = this.taxProxyFactory;
    var log = this.logger;

    await Task.Run(async () =>
    {
        var proxy = makeProxy(startupContext);      // a fresh client, built inside the task
        await proxy.ActionAsync<TaxEntity>(action.Key, "Recalculate", ...);
    });
}`,
        note: 'The background task uses only the locals it captured, plus a client built from the long-lived startup context.',
      },
    ],
    why: 'Wrong lifetimes cause some of the most confusing bugs in services: random disposed-object errors, one user’s data appearing in another’s request, memory that never stops growing.',
    example: 'A hotel. The building is a singleton, your room key is scoped to your stay, and the towel handed to you is transient. If someone keeps using your key after checkout it simply stops working.',
    watch: 'A singleton must never keep a reference to a scoped service. Shared state in a singleton must be thread-safe.',
    azure: 'In ASP.NET Core the “scope” is the HTTP request. IServiceScopeFactory.CreateScope() makes a new one by hand, which is the safe way to use scoped services in background work.',
    related: ['di', 'fire-forget', 'factory', 'exec-context'],
    see: [[1, 'api-tour']],
  },
  {
    id: 'factory',
    name: 'Factory (build it when you need it)',
    group: 'wiring',
    tagline: 'Instead of being handed a finished object, the class is handed a recipe and builds the object itself, at the moment it has what the recipe needs.',
    aka: ['factory', 'Func factory', 'IActionBehaviorFactory', 'lazy', 'create', 'builder', 'creation on demand'],
    does: [
      'Some objects cannot exist yet when the class is created, because they need information that only appears later, such as this request’s context. A factory is a function that makes the object once that information is there.',
      'It is injected like any other dependency. The type is often a Func<IContext, IProviderProxy<TaxEntity>>: “give me a context and I will give you a client”.',
      'Use one when you need a new instance per call, several instances, or when creation is expensive and may never be needed.',
      'A factory can also choose which implementation to return based on a value, for example IActionBehaviorFactory returning different behaviour for a Refund action than for a Cancel action.',
      'A test swaps the factory for _ => mock.Object, so the handler gets a mock without knowing it.',
    ],
    diagram: dg(
      [
        ['h', 'Handler', 'cog', 0, 1, { sub: 'holds the recipe', cat: 'compute' }],
        ['x', 'IContext', 'key', 1.7, 0, { sub: 'only known at call time', cat: 'identity' }],
        ['f', 'Factory', 'wrench', 1.7, 1, { sub: 'Func<IContext, T>', cat: 'edge' }],
        ['p', 'Tax client', 'link', 3.4, 1, { sub: 'built for this call', cat: 'network', state: 'ok' }],
      ],
      ['h>f:call', 'x>f~:argument', 'f>p:returns'],
      { packets: [['h,f,p'], ['x,f', 'req', 0.9]] },
    ),
    steps: [
      'The constructor stores the factory function. No client is created yet.',
      'The handler runs, has the right context, and calls factory(context).',
      'The factory builds a client tied to that context and returns it. The handler uses it for this call.',
      'The next call can build another one for a different context.',
    ],
    compare: {
      title: 'A client that depends on the context',
      without: dg(
        [
          ['s', 'Startup', 'server', 0, 1, { sub: 'builds one client, once', cat: 'compute' }],
          ['p', 'Shared client', 'link', 1.8, 1, { sub: 'startup context only', cat: 'network', state: 'bad' }],
        ],
        ['s>p!:wrong tenant later'],
        { packets: [['s,p!', 'bad']] },
      ),
      with: dg(
        [
          ['r', 'Each call', 'door', 0, 1, { sub: 'has its own context', cat: 'edge' }],
          ['f', 'Factory', 'wrench', 1.6, 1, { sub: 'builds from it', cat: 'edge' }],
          ['p', 'Client', 'link', 3.2, 1, { sub: 'right for this call', cat: 'network', state: 'ok' }],
        ],
        ['r>f', 'f>p'],
        { packets: [['r,f,p']] },
      ),
      withoutNote: 'A client created once at startup can only know about the startup context. It cannot represent each caller correctly.',
      withNote: 'Building from the factory at call time gives each call a client that matches its own context.',
    },
    code: [
      {
        title: 'Inject the factory, call it later, replace it in a test',
        source: String.raw`// the field: a recipe, not a finished object
private readonly Func<IContext, IProviderProxy<TaxEntity>> taxProxyFactory;

// default recipe, used when no one passes one in
private IProviderProxy<TaxEntity> DefaultTaxProxyFactory(IContext ctx)
    => new ProviderProxy<TaxEntity>(ctx);

// use it only when you have the context
var proxy = this.taxProxyFactory(startupContext);
await proxy.ActionAsync<TaxEntity>(key, "Recalculate", ...);

// in a test: a recipe that ignores its argument and returns a mock
Func<IContext, IProviderProxy<TaxEntity>> mockFactory = _ => mockTaxProxy.Object;`,
        note: 'The type reads from the inside out: a client for TaxEntity is the result, and the IContext is the input.',
      },
    ],
    why: 'It solves the case plain DI cannot: an object that depends on something that only exists when the work actually runs. It also keeps expensive objects from being built when they are not needed.',
    example: 'A pizza shop does not pre-make a pizza for every customer in town. It keeps the recipe and makes yours when you say what you want on it.',
    watch: 'A factory hides when the object is created. If building it is slow or can fail, that happens inside the call that uses it, not at startup.',
    related: ['delegates', 'di-vs-factory', 'ctor-injection', 'lifetimes', 'mocks'],
  },
  {
    id: 'di-vs-factory',
    name: 'DI vs factory vs static vs new',
    group: 'wiring',
    tagline: 'Four ways to get a helper object. Each is right in some cases, and the wrong choice shows up as untestable code or wrong-tenant bugs.',
    aka: ['when to use', 'singleton pattern', 'Instance', 'service locator', 'static', 'new', 'compare', 'which one'],
    does: [
      'Inject an interface (plain DI): the helper is the same for every call and does not need per-call data. This is the default choice: explicit, testable, and visible in the constructor.',
      'Inject a factory (Func<…>): the helper needs per-call data (a context), you need a fresh one each time, or it is expensive and might never be used.',
      'Static instance (FeatureFlags.Instance): a global shared object. It is convenient and works where no container is available, but the dependency is hidden, and tests cannot replace it unless you also allow an injected override. Used as the default for an optional parameter, it gives both.',
      'new inside the method: fine for plain data and tiny pure helpers (new List<string>(), a DTO). Wrong for anything that does I/O or that tests would want to fake.',
      'Service locator (asking the container for things in the middle of your code) looks like DI but hides the dependency list again. Avoid it unless you are at the edge where objects are created.',
    ],
    diagram: dg(
      [
        ['q', 'I need a helper', 'braces', 0, 1, { sub: 'what does it need?', cat: 'compute' }],
        ['a', 'Inject interface', 'book', 2, 0, { sub: 'same for every call', cat: 'edge', state: 'ok' }],
        ['b', 'Inject a factory', 'wrench', 2, 1, { sub: 'needs per-call data', cat: 'network', state: 'ok' }],
        ['c', 'Static .Instance', 'pin', 2, 2, { sub: 'legacy or fallback', cat: 'async' }],
        ['d', 'new inside', 'package', 2, 3, { sub: 'plain data only', cat: 'data' }],
      ],
      ['q>a', 'q>b', 'q>c~', 'q>d~'],
      { packets: [['q,a'], ['q,b', 'req', 0.7]] },
    ),
    steps: [
      'Ask: does it do I/O, call another service or read flags, or might a test want to fake it? If yes, it needs a seam: inject it.',
      'Does it need information that only exists when the work runs (the context)? Then inject a factory, not the object.',
      'Is there no container and a lot of existing callers? Keep a static .Instance as a fallback default, but still accept an injected one first.',
      'Is it only plain data or a pure calculation? new is fine.',
    ],
    code: [
      {
        title: 'The same helper, four ways',
        source: String.raw`// 1. Plain DI: same flag checker for everyone
public OrderActionHandler(IFeatureFlags flags) => this.flags = flags;

// 2. Factory: a client that needs this call's context
public OrderActionHandler(Func<IContext, IProviderProxy<TaxEntity>> taxProxyFactory) { ... }

// 3. Static instance as an optional fallback (works with or without a container)
this.flags = flags ?? FeatureFlags.Instance;      // tests pass their own; production gets the real one

// 4. new: only for plain, side-effect-free things
var args = new Dictionary<string, object>();`,
      },
    ],
    why: 'Most testing pain and many multi-tenant bugs come from choosing the wrong one of these. Knowing the four options lets you read an unfamiliar constructor and see why each parameter was shaped that way.',
    example: 'Getting a drink: the water cooler (static, same for everyone), a vending machine you configure per person (factory), a personal bottle delivered to your desk (injected), or filling a cup from the tap yourself (new).',
    watch: 'Static singletons feel convenient, but every class that reaches for one has a secret dependency, and the only way to fake it is to change global state.',
    related: ['di', 'factory', 'ctor-injection', 'lifetimes', 'null-defaults'],
  },
  {
    id: 'flights',
    name: 'Feature flags (flights) and early returns',
    group: 'wiring',
    tagline: 'A flag is a runtime switch for a feature. The code checks it first and returns early if the feature is off.',
    aka: ['flight', 'flighting', 'feature toggle', 'feature flag', 'kill switch', 'guard clause', 'early return', 'dark launch', 'rollout', 'ring'],
    does: [
      'The new behaviour is shipped with the code, but only runs when the flag says so. You can turn it on for one tenant, then 1 percent of traffic, then everyone, or switch it off again without redeploying.',
      'The check is async (Task<bool>) because the answer may come from a remote configuration service. That is why it is awaited, and why it takes the execution context: the answer depends on who and where.',
      'A guard clause (“early return”) puts the check at the top: if (!await flags.IsEnabledAsync(ctx)) return;. The code below never needs to know the flag exists.',
      'The check can appear twice on purpose: at the call site, so background work is not even started when the feature is off, and again inside the method, so every other caller is protected too.',
      'It is the natural thing to fake in a test. A test sets the flag to false and verifies that nothing downstream was called.',
    ],
    diagram: dg(
      [
        ['h', 'Handler', 'cog', 0, 1, { sub: 'await flags.IsEnabled…', cat: 'compute' }],
        ['f', 'IFeatureFlags', 'zap', 1.8, 1, { sub: 'on or off for this tenant', cat: 'edge' }],
        ['n', 'Tax recalculation', 'activity', 3.6, 0, { sub: 'flag on: runs', cat: 'compute', state: 'ok' }],
        ['s', 'Return early', 'door', 3.6, 2, { sub: 'flag off: nothing happens', cat: 'edge', ghost: true }],
      ],
      ['h>f:ask', 'f>n:true', 'f>s~:false'],
      { packets: [['h,f,n'], ['h,f,s', 'req', 1.4]] },
    ),
    steps: [
      'The handler awaits the flag check and passes the execution context so the answer can depend on the caller.',
      'If it is on, execution continues into the new feature as normal.',
      'If it is off, the method returns immediately. Nothing else runs and nothing downstream is called.',
    ],
    code: [
      {
        title: 'The guard clause, and the same check at the call site',
        source: String.raw`private async Task TriggerRecalculationAsync(OrderAction action, IExecutionContext executionContext, ...)
{
    // Check the flag first: return early if the feature is disabled
    if (!await this.featureFlags.IsRecalcOnDemandEnabledAsync(executionContext))
    {
        return;   // feature off: nothing to do
    }

    // ...the rest of the existing logic runs only when the flag is on...
}

// at the call site: do not even start the background work if the flag is off
case ActionName.Refresh:
    action.ActionState = (int)ActionState.Done;
    if (!isBulkAction && await this.featureFlags.IsRecalcOnDemandEnabledAsync(executionContext))
    {
        TriggerRecalculationAsync(action, executionContext, logger, this.startupContext)
            .ExecuteFireAndForget(ex => logger?.LogMessage($"Recalculation failed: {ex}"));
    }
    break;`,
        note: 'Same check, two places: the outer one avoids launching the work, and the inner one protects any other caller.',
      },
    ],
    why: 'Flags let you ship code safely and change your mind after it is live. A bad rollout becomes a switch to flip rather than an emergency deployment.',
    example: 'A light switch wired to a new lamp. The lamp is installed in every room, but you decide room by room when it can be turned on.',
    watch: 'Old flags that nobody removes become permanent dead branches. Delete the flag and the old path once the rollout is finished.',
    azure: 'Azure App Configuration has feature management built in (Microsoft.FeatureManagement). Large products often have their own internal flighting service with the same idea.',
    related: ['exec-context', 'mocks', 'test-walk', 'async-await'],
  },

  // ------------------------------------------------------ who is calling, and where
  {
    id: 'auth-context',
    name: 'Auth context (who is calling)',
    group: 'context',
    tagline: 'The auth context is the object that answers “who is calling, for which tenant, and what may they do?” for this one request.',
    aka: ['auth', 'identity', 'claims', 'principal', 'user context', 'tenant', 'ClaimsPrincipal', 'caller', 'token', 'IContext', 'bearer'],
    does: [
      'It is built once, at the edge, from the validated token: user ID, tenant or organisation, roles or scopes, and sometimes the token itself for calling other services on the user’s behalf.',
      'Services read it (authContext.UserId, authContext.TenantId) instead of parsing tokens themselves. The token is validated in exactly one place.',
      'It drives authorisation (“may this caller do this?”), data filtering (“only this tenant’s rows”) and the audit trail (“who did it?”).',
      'It never comes from the request body. A caller can claim to be anyone in JSON; only the verified token can be trusted.',
      'When one service calls another it forwards the identity (the token, or one exchanged for it) so the next service can make its own decision.',
    ],
    diagram: dg(
      [
        ['t', 'Bearer token', 'key', 0, 1, { sub: 'in the Authorization header', cat: 'identity' }],
        ['m', 'Auth middleware', 'shieldCheck', 1.5, 1, { sub: 'validates the token', cat: 'security' }],
        ['a', 'Auth context', 'user', 3, 1, { sub: 'userId, tenantId, roles', cat: 'identity' }],
        ['s', 'Service / repo', 'database', 4.5, 1, { sub: 'filters by tenant', cat: 'data' }],
      ],
      ['t>m', 'm>a:builds', 'a>s:passed down'],
      { packets: [['t,m,a,s'], ['s,a,m,t', 'res', 2.2]] },
    ),
    steps: [
      'The request arrives with a token. The middleware checks its signature, expiry and audience.',
      'If it is valid, the claims become the auth context (user, tenant, roles). If not, the request is rejected with 401 before any of your code runs.',
      'The controller and services receive the context as a parameter.',
      'A repository adds “WHERE TenantId = ctx.TenantId” so one tenant can never read another’s rows.',
    ],
    code: [
      {
        title: 'Building it once, reading it everywhere',
        source: String.raw`public interface IAuthContext
{
    string UserId { get; }
    string TenantId { get; }
    IReadOnlyCollection<string> Roles { get; }
    bool IsAdmin => Roles.Contains("Admin");
}

// at the edge (controller / middleware): build from the VALIDATED token only
private IAuthContext Auth => new AuthContext(
    userId:   User.FindFirstValue(ClaimTypes.NameIdentifier)!,
    tenantId: User.FindFirstValue("tid")!,
    roles:    User.FindAll(ClaimTypes.Role).Select(r => r.Value).ToList());

// in a service: use it, never re-parse the token
public async Task<OrderDto> GetAsync(int id, IAuthContext auth, CancellationToken ct)
{
    var order = await repo.FindAsync(id, auth.TenantId, ct);
    if (order is null || order.CustomerId != auth.UserId)
        throw new NotFoundException("Order not found");     // 404: do not reveal that it exists
    return OrderDto.From(order);
}`,
        note: 'In this repo’s sample, OrderService.GetAsync takes a loose userId string. An auth context is that idea, bundled so more facts can travel with it.',
      },
    ],
    why: 'Almost every security bug in an API is a missing check of this context: a query not filtered by tenant, or an action not checked against the role. Passing one object around makes the check hard to forget.',
    example: 'A visitor badge. Reception checks your ID once and prints a badge with your name, company and which floors you may enter. Every door after that reads the badge, not your passport.',
    watch: 'Names differ between codebases. In your code the startup-time IContext and the per-request IExecutionContext may each hold some of this, so read their definitions. Either way, never take tenant or user from a request field the caller controls.',
    azure: 'With Microsoft Entra ID the access token carries claims such as oid (user), tid (tenant), roles and scp (scopes). ASP.NET Core turns them into a ClaimsPrincipal for you.',
    related: ['exec-context', 'pass-params', 'di'],
    see: [[2, 'api-401'], [2, 'api-403'], [2, 'api-404']],
  },
  {
    id: 'exec-context',
    name: 'Execution context (this run)',
    group: 'context',
    tagline: 'The execution context carries everything about this one run that is not business data: who and where, a correlation ID, cancellation, and the flag and tenant details.',
    aka: ['IExecutionContext', 'request context', 'operation context', 'correlation id', 'trace id', 'startup context', 'ambient', 'IContext', 'cancellation token'],
    does: [
      'It lives exactly as long as one operation (one request, one background job). When that ends, it is finished with.',
      'It typically holds the correlation ID (to find this request’s logs everywhere), the tenant and flag information, the cancellation token, timing, and often the auth context.',
      'Instead of ten extra parameters on every method, you pass one: handler.InvokeActionAsync(action, executionContext, …).',
      'A startup context (IContext startupContext) is different. It is created when the service starts and describes the service itself (settings, shared connections). It outlives any one request.',
      'That difference matters for background work. A fire-and-forget task started inside a request may keep running after the request’s execution context is finished, so it must not rely on it.',
    ],
    diagram: dg(
      [
        ['e', 'Execution context', 'key', 0, 1, { sub: 'one per call', cat: 'identity' }],
        ['h', 'Handler', 'cog', 1.9, 0, { sub: 'reads tenant, flags', cat: 'compute' }],
        ['r', 'Repository', 'database', 1.9, 1, { sub: 'honours cancellation', cat: 'data' }],
        ['l', 'Logger', 'eye', 1.9, 2, { sub: 'stamps correlation id', cat: 'observe' }],
        ['s', 'Startup context', 'cloud', 0, 3, { sub: 'one per process', cat: 'hardware' }],
      ],
      ['e>h', 'e>r', 'e>l', 's>e~:outlives'],
      { packets: [['e,h'], ['e,r', 'req', 0.7], ['e,l', 'req', 1.4]] },
    ),
    steps: [
      'The entry point creates the execution context from the incoming request (correlation ID, tenant, cancellation token).',
      'It is passed to every method that needs it. Each reads only what it needs: the logger the ID, the repository the cancellation token.',
      'The operation finishes and the context is dropped. The startup context is untouched and lives on.',
    ],
    code: [
      {
        title: 'One context, passed down, with a startup context kept apart',
        source: String.raw`// the signature from the handler: both contexts are explicit parameters
private async Task TriggerRecalculationAsync(
    OrderAction action,
    IExecutionContext executionContext,   // THIS run: dies when the request ends
    OperationLogger logger,               // writes lines stamped with the correlation id
    IContext startupContext)              // the service itself: lives for the whole process
{
    if (!await this.featureFlags.IsRecalcOnDemandEnabledAsync(executionContext))
        return;

    // background work: build clients from the long-lived startup context,
    // not from the request's execution context
    var proxy = this.taxProxyFactory(startupContext);
}`,
        note: 'Which object may a background task rely on after the request is over? Only the one that is still alive: the startup context.',
      },
    ],
    why: 'It keeps method signatures short, puts logging, tracing and cancellation in one place, and makes each operation’s data separate from every other one’s.',
    example: 'A job ticket stapled to a repair: customer, priority, reference number, “stop if the customer cancels”. Every person who touches the job reads the same ticket, and it is thrown away when the job is done.',
    watch: 'Do not store an execution context in a field or a static variable. Keep it as a parameter, so one request can never see another’s.',
    related: ['auth-context', 'pass-params', 'fire-forget', 'flights', 'lifetimes'],
  },
  {
    id: 'pass-params',
    name: 'Context as a parameter (not a global)',
    group: 'context',
    tagline: 'A server handles many requests at once, so “who is calling” cannot live in one shared place. Each call carries its own.',
    aka: ['why pass context', 'parameter', 'global', 'static', 'thread static', 'AsyncLocal', 'HttpContext', 'ambient context', 'thread safety', 'explicit'],
    does: [
      'At any moment hundreds of requests are in flight, for different users and tenants, on a small pool of threads.',
      'A global or static “current user” is shared by all of them. Request B overwrites it while request A is still using it, and A now acts as someone else.',
      'A thread-static variable looks safer but breaks with async: after an await, the method may resume on a different thread, so the value is gone or belongs to someone else.',
      'Passing the context as a parameter ties it to that call and nothing else. It is visible in the method signature, impossible to mix between requests, and trivial to fake in a test.',
      'Frameworks do have implicit options (HttpContext, AsyncLocal), and they work, but they hide a dependency. Explicit parameters cost a little typing and buy a lot of safety and clarity.',
    ],
    diagram: dg(
      [
        ['a', 'Request A', 'user', 0, 0, { sub: 'tenant: Contoso', cat: 'client' }],
        ['b', 'Request B', 'user', 0, 2, { sub: 'tenant: Fabrikam', cat: 'client' }],
        ['h', 'Handler', 'cog', 1.9, 1, { sub: 'shared code', cat: 'compute' }],
        ['xa', 'ctx A', 'key', 3.7, 0, { sub: 'Contoso data only', cat: 'identity', state: 'ok' }],
        ['xb', 'ctx B', 'key', 3.7, 2, { sub: 'Fabrikam data only', cat: 'identity', state: 'ok' }],
      ],
      ['a>h', 'b>h', 'h>xa', 'h>xb'],
      { packets: [['a,h,xa'], ['b,h,xb', 'req', 0.6]] },
    ),
    steps: [
      'Request A and request B reach the same handler code at the same time.',
      'Each brings its own context object, and the handler passes it into every call it makes.',
      'Each lookup uses the context it was given, so A reads Contoso’s data and B reads Fabrikam’s, even when the work is interleaved on the same threads.',
    ],
    compare: {
      title: 'Where “the current tenant” is kept',
      without: dg(
        [
          ['a', 'Request A', 'user', 0, 0, { sub: 'Contoso', cat: 'client' }],
          ['b', 'Request B', 'user', 0, 2, { sub: 'Fabrikam', cat: 'client' }],
          ['g', 'static Current', 'skull', 1.8, 1, { sub: 'one shared slot', cat: 'security', state: 'bad' }],
        ],
        ['a>g!:writes', 'b>g!:overwrites'],
        { packets: [['a,g!', 'bad'], ['b,g!', 'bad', 0.7]] },
      ),
      with: dg(
        [
          ['a', 'Request A', 'user', 0, 0, { sub: 'ctx A', cat: 'client' }],
          ['b', 'Request B', 'user', 0, 2, { sub: 'ctx B', cat: 'client' }],
          ['h', 'Handler(ctx)', 'cog', 1.8, 1, { sub: 'uses what it is given', cat: 'compute', state: 'ok' }],
        ],
        ['a>h:own ctx', 'b>h:own ctx'],
        { packets: [['a,h'], ['b,h', 'req', 0.6]] },
      ),
      withoutNote: 'One shared slot means the last request to write it wins. Under load, Contoso’s request can end up reading Fabrikam’s data.',
      withNote: 'Each call carries its own context, so there is nothing shared to overwrite.',
    },
    code: [
      {
        title: 'The risky global versus the explicit parameter',
        source: String.raw`// RISKY: one slot shared by every request
public static class CurrentTenant
{
    public static string Id;          // request B can overwrite this while A is mid-flight
}

// SAFE: the context is an argument. It belongs to this call only.
public async Task InvokeActionAsync(
    OrderAction action,
    IExecutionContext executionContext,    // <- passed by whoever started this request
    IOrderRepository repo,
    ...)
{
    var tenant = executionContext.TenantId;                 // always this request's tenant
    var order = await repo.FindAsync(action.OrderId, tenant, executionContext.CancellationToken);
    ...                                                     // still the same tenant after the await
}`,
        note: 'The parameter is typed as an interface (IExecutionContext), so a test can pass a fake with any tenant and flags it likes.',
      },
    ],
    why: 'It is how a multi-user service keeps users’ data apart. A shared slot would work in testing with one user and fail the first time two requests overlap.',
    example: 'Name tags at a conference. Everyone wears their own. A single tag on the front door that the last person to arrive writes on would be useless the moment two people arrive together.',
    watch: 'If a method deep in the code “needs” the context and you do not want to add a parameter, that is the moment to add the parameter, not a static.',
    related: ['auth-context', 'exec-context', 'async-await', 'mocks'],
  },
];
