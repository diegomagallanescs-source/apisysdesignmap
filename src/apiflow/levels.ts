import { st, type LevelDef, type Step } from '../data/types';
import { F } from './files';

const code = (file: string, from?: string, to?: string) => ({ file, from, to });

/** Request direction along the map, shared by levels 1 and 2. */
const CODE_EDGES: [string, string][] = [
  ['page', 'fetch'],
  ['fetch', 'kestrel'],
  ['kestrel', 'routing'],
  ['routing', 'errors'],
  ['errors', 'cors'],
  ['cors', 'authn'],
  ['authn', 'authz'],
  ['authz', 'controller'],
  ['controller', 'service'],
  ['service', 'repo'],
  ['repo', 'dbctx'],
  ['dbctx', 'db'],
];

const CODE_ASSOC: [string, string][] = [
  ['program', 'ext'],
  ['ext', 'settings'],
  ['controller', 'dtos'],
  ['service', 'exceptions'],
  ['dbctx', 'entities'],
];

// ---------- steps shared by several walkthroughs ----------
const inKestrel = (line: string) =>
  st('kestrel', 'The bytes arrive at the web server', 'Kestrel, the web server inside your ASP.NET Core process, has been listening on a port. It reads the bytes, parses them into an HttpContext (request + response) and starts the pipeline.', {
    packet: line,
    jump: true,
    code: code(F.program, 'app.Run();'),
  });

const inRouting = (line: string, target: string, attr: string) =>
  st('routing', 'Routing picks the endpoint', `The method and path are matched against the route table. The winner is ${target}. Nothing in it runs yet: the pipeline first has to let the request through.`, {
    packet: line,
    code: code(F.controller, attr),
  });

const inErrors = st('errors', 'Exception middleware wraps the rest', 'The first middleware calls next() inside a try/catch. Everything that happens from here on, controller and database included, runs inside that try.', {
  packet: 'try { await next(context); }',
  code: code(F.errors, 'try', 'await next(context);'),
});

const inCors = st('cors', 'CORS: is this website allowed?', 'The Origin header says the page came from https://shop.example.com, which is on the allowed list. The response will carry Access-Control-Allow-Origin so the browser lets the page read it.', {
  packet: 'Origin ✓',
  code: code(F.ext, 'AddWebCors', '.AllowAnyMethod()));'),
});

const inAuthn = st('authn', 'Authentication: who are you?', 'The JWT in the Authorization header is checked: signature, issuer, audience and expiry. It is good, so HttpContext.User now holds Ana’s id and roles.', {
  packet: 'Bearer eyJhbGci… → User = ana',
  tone: 'auth',
  code: code(F.ext, 'services.AddAuthentication', 'o.Audience'),
  facts: [
    ['sub (user id)', 'ana-123'],
    ['aud', 'shop-api'],
    ['roles', '(none)'],
    ['exp', 'in 58 minutes'],
  ],
});

const inAuthz = st('authz', 'Authorization: may you do this?', 'The endpoint is marked [Authorize] (on the controller class), which requires a signed-in user. Ana is one, so the request is let through to the controller.', {
  packet: '[Authorize] ✓',
  tone: 'auth',
  code: code(F.controller, '[Authorize]'),
});

const middle = [inErrors, inCors, inAuthn, inAuthz];

// ---------- Level 1: the full journey ----------
const GET_STEPS: Step[] = [
  st('page', 'The component asks for data', 'OrderPage mounts and useEffect runs load(). It calls getOrder(42) and waits. The screen shows "Loading…" and stays responsive, because waiting does not freeze the browser.', {
    packet: 'getOrder(42)',
    code: code(F.page, 'async function load()', 'setError'),
  }),
  st('fetch', 'await fetch() builds an HTTP request', 'fetch turns your arguments into a real HTTP request and the browser sends it over HTTPS. await pauses this function (not the page) until the response arrives.', {
    packet: 'GET /api/orders/42',
    code: code(F.fetch, 'const res = await fetch(API + \'/api/orders/\'', '});'),
    logTitle: 'What is actually sent',
    log: ['GET /api/orders/42 HTTP/1.1', 'Host: api.shop.example.com', 'Origin: https://shop.example.com', 'Authorization: Bearer eyJhbGciOiJSUzI1NiIs…'],
    callout: 'Because the page and the API are on different origins and the request has an Authorization header, the browser first sends an OPTIONS "preflight". Level 2 walks through it.',
  }),
  inKestrel('GET /api/orders/42'),
  inRouting('GET + /api/orders/42', 'OrdersController.GetById with id = 42', '[HttpGet("{id:int}")]'),
  ...middle,
  st('controller', 'The controller action finally runs', 'ASP.NET Core creates an OrdersController, and the dependency-injection container hands it an OrderService. The 42 in the path is converted to int id. The action just calls the service.', {
    packet: 'GetById(42)',
    code: code(F.controller, 'public async Task<ActionResult<OrderDto>> GetById', 'return Ok(order);'),
    callout: 'You never write "new OrderService()". Program.cs registered it (through Extensions/), and the container builds the whole chain: controller → service → repository → DbContext.',
  }),
  st('service', 'The service applies the rules', 'OrderService asks the repository for order 42. It does not know or care that the request came over HTTP.', {
    packet: 'GetAsync(42, "ana-123")',
    code: code(F.service, 'public async Task<OrderDto> GetAsync', 'var order = await repo.FindAsync'),
  }),
  st('repo', 'The repository describes the query', 'A single line of LINQ says what is wanted: the first order whose Id is 42.', {
    packet: 'FindAsync(42)',
    code: code(F.repo, 'FindAsync(int id', 'db.Orders.FirstOrDefaultAsync'),
  }),
  st('dbctx', 'EF Core turns it into SQL', 'The DbContext translates the LINQ into a parameterized SQL statement and borrows a connection from the pool.', {
    packet: 'LINQ → SQL',
    code: code(F.context, 'public DbSet<Order> Orders'),
    logTitle: 'Generated SQL (simplified)',
    log: ['SELECT TOP(1) Id, CustomerId, ProductId, Quantity, Total, Status, InternalFraudNote', 'FROM Orders', 'WHERE Id = @id        -- @id = 42'],
  }),
  st('db', 'The database does the work', 'The database finds the row and sends it back over the network. While it does, the server thread is not sitting idle: await has released it to serve other requests (see the Sync vs Async mode).', {
    packet: '1 row',
    tone: 'async',
    code: code(F.repo, 'db.Orders.FirstOrDefaultAsync'),
  }),
  st('dbctx', 'The row becomes an Order object', 'EF Core copies the columns into the properties of an Order entity.', {
    packet: 'Order { Id = 42 }',
    tone: 'res',
    code: code(F.entity, 'public class Order', 'InternalFraudNote'),
  }),
  st('repo', 'Handed back up', 'The awaited task completes and the repository returns the entity to the service.', {
    packet: 'Order',
    tone: 'res',
    code: code(F.repo, 'db.Orders.FirstOrDefaultAsync'),
  }),
  st('service', 'Ownership check, then entity → DTO', 'The order belongs to ana-123, so she may see it. Only Id, Status and Total are copied into an OrderDto. The fraud note stays on the server.', {
    packet: 'OrderDto',
    tone: 'res',
    code: code(F.service, 'if (order is null', 'return OrderDto.From(order);'),
  }),
  st('controller', 'The controller picks the status code', 'return Ok(order) means "200 OK, with this object as the body". ASP.NET Core serializes it to JSON with camelCase names.', {
    packet: 'return Ok(order)',
    tone: 'res',
    code: code(F.controller, 'return Ok(order);'),
  }),
  st('kestrel', 'Back out through the pipeline', 'The response returns through the same middleware in reverse order (the exception handler’s try block ends successfully) and Kestrel writes the bytes to the open connection.', {
    packet: '200 OK',
    tone: 'res',
    jump: true,
    code: code(F.errors, 'await next(context);'),
    logTitle: 'What comes back',
    log: ['HTTP/1.1 200 OK', 'Content-Type: application/json; charset=utf-8', 'Access-Control-Allow-Origin: https://shop.example.com', '', '{"id":42,"status":"Shipped","total":39.90}'],
  }),
  st('fetch', 'fetch resolves', 'The awaited fetch finishes with a Response. res.ok is true, so res.json() parses the body.', {
    packet: 'res.ok → res.json()',
    tone: 'res',
    jump: true,
    code: code(F.fetch, 'if (!res.ok)', 'return res.json();'),
  }),
  st('page', 'React re-renders', 'setOrder stores the data, React draws the heading, and the round trip is complete.', {
    packet: 'Order #42: Shipped',
    tone: 'res',
    code: code(F.page, 'setOrder(data);'),
    metrics: [
      { label: 'Layers crossed', value: 'Page → DB → page' },
      { label: 'Status', value: '200 OK', tone: 'good' },
    ],
  }),
];

const POST_STEPS: Step[] = [
  st('page', 'The user clicks "Buy"', 'A click handler calls createOrder(881, 2). Creating something is a POST, and the data travels in the request body instead of the URL.', {
    packet: 'createOrder(881, 2)',
    code: code(F.fetch, 'export async function createOrder', 'export async function createOrder'),
  }),
  st('fetch', 'JSON goes into the body', 'JSON.stringify turns the object into text, and Content-Type tells the server how to read it.', {
    packet: 'POST /api/orders',
    code: code(F.fetch, "method: 'POST'", 'body: JSON.stringify'),
    logTitle: 'What is actually sent',
    log: ['POST /api/orders HTTP/1.1', 'Host: api.shop.example.com', 'Content-Type: application/json', 'Authorization: Bearer eyJhbGciOiJSUzI1NiIs…', '', '{"productId":881,"quantity":2}'],
  }),
  inKestrel('POST /api/orders'),
  inRouting('POST + /api/orders', 'OrdersController.Create', '[HttpPost]'),
  ...middle,
  st('dtos', 'Model binding and validation', 'Before your method runs, the JSON body is turned into a CreateOrderRequest and its [Range] rules are checked. Valid, so the action is called. Invalid would be an automatic 400.', {
    packet: 'JSON → CreateOrderRequest ✓',
    jump: true,
    code: code(F.dto, 'public class CreateOrderRequest', 'public int Quantity'),
  }),
  st('controller', 'Create() is called', 'The action receives a ready-made C# object. The user id comes from the verified token, never from the body, so nobody can order on someone else’s behalf.', {
    packet: 'Create(request)',
    jump: true,
    code: code(F.controller, 'public async Task<ActionResult<OrderDto>> Create', 'return CreatedAtAction'),
  }),
  st('service', 'The server decides the price', 'The service looks up the product’s price and computes the total itself. A price sent by the browser could be anything.', {
    packet: 'CreateAsync(…)',
    code: code(F.service, 'public async Task<OrderDto> CreateAsync', 'await repo.AddAsync'),
  }),
  st('repo', 'Add, then SaveChanges', 'Add only marks the object as new in memory. SaveChangesAsync is the moment something is written.', {
    packet: 'AddAsync(order)',
    code: code(F.repo, 'public async Task AddAsync', 'await db.SaveChangesAsync(ct);'),
  }),
  st('dbctx', 'INSERT is generated', 'EF Core writes the INSERT statement and asks the database for the new Id.', {
    packet: 'INSERT',
    code: code(F.repo, 'await db.SaveChangesAsync(ct);'),
    logTitle: 'Generated SQL (simplified)',
    log: ['INSERT INTO Orders (CustomerId, ProductId, Quantity, Total, Status)', 'OUTPUT INSERTED.Id', 'VALUES (@p0, @p1, @p2, @p3, @p4)'],
  }),
  st('db', 'The row is stored', 'The database commits the row and returns Id 43. The order now survives restarts.', { packet: 'Id = 43', tone: 'res' }),
  st('dbctx', 'The entity learns its Id', 'EF Core puts 43 into order.Id.', { packet: 'order.Id = 43', tone: 'res', code: code(F.entity, 'public int Id') }),
  st('repo', 'Saved', 'The repository’s task completes.', { packet: 'done', tone: 'res', code: code(F.repo, 'public async Task AddAsync') }),
  st('service', 'Return a DTO', 'The new entity is mapped to the public shape.', { packet: 'OrderDto', tone: 'res', code: code(F.service, 'await repo.AddAsync', 'return OrderDto.From(order);') }),
  st('controller', '201 Created', 'CreatedAtAction answers 201 and adds a Location header pointing at the new order.', {
    packet: '201 Created',
    tone: 'res',
    code: code(F.controller, 'return CreatedAtAction'),
  }),
  st('fetch', 'The browser gets the new order', 'res.ok covers every 2xx status, so 201 counts as success.', {
    packet: '201 Created',
    tone: 'res',
    jump: true,
    code: code(F.fetch, 'body: JSON.stringify', 'return res.json();'),
    logTitle: 'What comes back',
    log: ['HTTP/1.1 201 Created', 'Location: https://api.shop.example.com/api/orders/43', 'Content-Type: application/json; charset=utf-8', '', '{"id":43,"status":"Pending","total":59.80}'],
  }),
];

const TOUR_STEPS: Step[] = [
  st('program', 'Start here: Program.cs', 'This is the main file of an ASP.NET Core Web API. When the app starts, it runs from top to bottom exactly once.', {
    packet: 'dotnet run',
    code: code(F.program, 'var builder = WebApplication.CreateBuilder'),
    callout: 'Read Program.cs first in any .NET repo. It has four parts: register services, build, arrange the pipeline, then listen.',
  }),
  st('program', 'Part 1: register services', 'Nothing handles requests yet. These lines fill a catalogue of "when someone needs X, create Y".', { packet: 'builder.Services.Add…', code: code(F.program, 'builder.Services.AddControllers', 'builder.Services.AddWebCors') }),
  st('ext', 'Extensions/ holds the details', 'Each Add… method lives here, so Program.cs reads like a table of contents.', { packet: 'AddShopServices()', code: code(F.ext, 'public static IServiceCollection AddShopServices', 'return services;') }),
  st('settings', 'appsettings.json supplies values', 'Connection string, token issuer and allowed origin are read from configuration, so the same build runs on a laptop and in the cloud.', { packet: 'config["Jwt:Authority"]', code: code(F.settings, '"ConnectionStrings"', '"WebOrigin"') }),
  st('program', 'Part 2: arrange the pipeline', 'The order of these app.Use… lines is the order every request will pass through them.', { packet: 'app.Use…', jump: true, code: code(F.program, 'app.UseMiddleware<ExceptionHandlingMiddleware>', 'app.UseAuthorization();') }),
  st('swagger', 'Where Swagger is switched on', 'AddSwaggerGen registered the generator; these two lines publish the description and the test page, in Development only.', {
    packet: '/swagger',
    jump: true,
    code: code(F.program, 'if (app.Environment.IsDevelopment())', 'app.UseSwaggerUI();'),
    callout: 'Swagger is a side door for developers. It reads your controllers to document them. Your React app’s requests never go through it, though "Try it out" on the page sends real requests down the normal pipeline.',
  }),
  st('program', 'Part 3: map the endpoints', 'MapControllers scans every controller for [HttpGet], [HttpPost] and friends and builds the route table.', {
    packet: 'app.MapControllers()',
    jump: true,
    code: code(F.program, 'app.MapControllers();'),
    facts: [
      ['GET', '/api/orders/{id}'],
      ['POST', '/api/orders'],
      ['DELETE', '/api/orders/{id}'],
    ],
  }),
  st('program', 'Part 4: listen', 'app.Run() opens the port and waits. The process stays here for days or weeks, handling requests as they arrive.', { packet: 'app.Run()', code: code(F.program, 'app.Run();') }),
];

// ---------- Level 2: rejections ----------
const arrive = (packet: string, extra: Partial<Step> = {}) =>
  st('fetch', 'The request is sent', 'The React app calls the API.', { packet, code: code(F.fetch, 'const res = await fetch', '});'), ...extra });

const back = (status: string, what: string) =>
  st('fetch', `The browser receives ${status}`, what, {
    packet: status,
    tone: 'err',
    jump: true,
    code: code(F.fetch, 'fetch only throws', 'if (!res.ok)'),
  });

const FAIL_401: Step[] = [
  arrive('GET /api/orders/42 (expired token)', { what: 'Ana left the tab open overnight. Her token expired, and the app sends it anyway.' }),
  inKestrel('GET /api/orders/42'),
  inRouting('GET + /api/orders/42', 'OrdersController.GetById', '[HttpGet("{id:int}")]'),
  inErrors,
  inCors,
  st('authn', 'The token fails the check', 'The expiry time is in the past. Authentication does not answer the request; it just leaves HttpContext.User anonymous and moves on.', {
    packet: 'token expired → anonymous',
    tone: 'err',
    states: { authn: 'warn' },
    code: code(F.ext, 'services.AddAuthentication', 'o.Audience'),
  }),
  st('authz', '401: the controller never runs', 'The endpoint requires a signed-in user and there is none, so authorization stops the request here.', {
    packet: '401 Unauthorized',
    tone: 'err',
    states: { authz: 'block' },
    code: code(F.controller, '[Authorize]'),
    callout: '401 means "I do not know who you are". The name says Unauthorized, but it is an authentication failure.',
    logTitle: 'What comes back',
    log: ['HTTP/1.1 401 Unauthorized', 'WWW-Authenticate: Bearer error="invalid_token", error_description="The token expired…"'],
  }),
  back('401', 'fetch does not throw. Your code sees res.ok === false and should send Ana to sign in again.'),
];

const FAIL_403: Step[] = [
  arrive('DELETE /api/orders/42', { what: 'Ana is signed in with a valid token and tries to delete an order. Deleting is for admins only.', code: undefined }),
  inKestrel('DELETE /api/orders/42'),
  inRouting('DELETE + /api/orders/42', 'OrdersController.Delete', '[HttpDelete("{id:int}")]'),
  inErrors,
  inCors,
  inAuthn,
  st('authz', '403: signed in, but not allowed', 'The action requires the Admin role. Ana’s token carries no roles, so the request stops here.', {
    packet: '403 Forbidden',
    tone: 'err',
    states: { authz: 'block' },
    code: code(F.controller, '[HttpDelete("{id:int}")]', '[Authorize(Roles = "Admin")]'),
    callout: '403 means "I know who you are, and the answer is no". Signing in again will not help.',
  }),
  back('403', 'Hiding the Delete button in React is good manners, not security. This server-side check is the security.'),
];

const FAIL_400: Step[] = [
  arrive('POST {"productId":881,"quantity":500}', {
    what: 'Someone posts an order for 500 items. The form would not allow it, but anyone can call the API directly.',
    code: code(F.fetch, "method: 'POST'", 'body: JSON.stringify'),
  }),
  inKestrel('POST /api/orders'),
  inRouting('POST + /api/orders', 'OrdersController.Create', '[HttpPost]'),
  ...middle,
  st('dtos', '400: validation fails before your code', 'Model binding builds CreateOrderRequest and checks the attributes. Quantity must be 1–100. [ApiController] answers 400 by itself and Create() is never called.', {
    packet: '400 Bad Request',
    tone: 'err',
    jump: true,
    states: { dtos: 'block' },
    code: code(F.dto, '[Range(1, 100)]', 'public int Quantity'),
    logTitle: 'What comes back (shortened)',
    log: ['HTTP/1.1 400 Bad Request', '', '{"title":"One or more validation errors occurred.","status":400,', ' "errors":{"Quantity":["The field Quantity must be between 1 and 100."]}}'],
  }),
  back('400', 'The error list says which field was wrong, so the form can show it next to the input.'),
];

const FAIL_404: Step[] = [
  arrive('GET /api/orders/99', { what: 'Ana changes the number in the URL, hoping to see order 99. It belongs to someone else.' }),
  inKestrel('GET /api/orders/99'),
  inRouting('GET + /api/orders/99', 'OrdersController.GetById with id = 99', '[HttpGet("{id:int}")]'),
  ...middle,
  st('controller', 'Authorization passed, so the action runs', 'Ana is signed in, which is all [Authorize] asks. The middleware cannot know who owns order 99.', { packet: 'GetById(99)', code: code(F.controller, 'var order = await orders.GetAsync') }),
  st('service', 'The service loads the order', 'To know the owner, the order has to be read first.', { packet: 'GetAsync(99)', code: code(F.service, 'var order = await repo.FindAsync') }),
  st('repo', 'Query', 'The repository runs the same lookup as before.', { packet: 'FindAsync(99)', code: code(F.repo, 'db.Orders.FirstOrDefaultAsync') }),
  st('service', 'Not yours: throw', 'The row exists but CustomerId is ben-456. The service throws NotFoundException.', {
    packet: 'throw NotFoundException',
    tone: 'err',
    states: { service: 'block' },
    jump: true,
    code: code(F.service, 'if (order is null', 'throw new NotFoundException'),
    callout: 'Skipping this check is one of the most common API holes: "broken object level authorization". A valid login must not be enough to read any id.',
  }),
  st('errors', 'The middleware catches it', 'The exception travels up through the service and controller until it reaches the try/catch that wrapped them, which writes a 404.', {
    packet: 'catch → 404',
    tone: 'err',
    jump: true,
    code: code(F.errors, 'catch (NotFoundException ex)', 'await Problem(context, StatusCodes.Status404NotFound'),
  }),
  back('404', 'Ana cannot tell the difference between "does not exist" and "not yours", which is the point.'),
];

const FAIL_500: Step[] = [
  arrive('GET /api/orders/42', { what: 'A normal request, but the database is down.' }),
  inKestrel('GET /api/orders/42'),
  inRouting('GET + /api/orders/42', 'OrdersController.GetById', '[HttpGet("{id:int}")]'),
  ...middle,
  st('controller', 'The action runs', 'Nothing looks wrong yet.', { packet: 'GetById(42)', code: code(F.controller, 'var order = await orders.GetAsync') }),
  st('service', 'The service asks for the order', 'It calls the repository.', { packet: 'GetAsync(42)', code: code(F.service, 'var order = await repo.FindAsync') }),
  st('repo', 'The query is attempted', 'EF Core tries to open a connection.', { packet: 'FindAsync(42)', code: code(F.repo, 'db.Orders.FirstOrDefaultAsync') }),
  st('db', 'Connection timeout', 'No answer. After the timeout, an exception is thrown inside the repository call.', { packet: 'timeout ✗', tone: 'err', states: { db: 'down' }, jump: true }),
  st('errors', 'One place handles every surprise', 'Nobody below catches it, so it bubbles to the middleware. The full details are logged; the client gets a plain 500.', {
    packet: 'catch → 500',
    tone: 'err',
    jump: true,
    code: code(F.errors, 'catch (Exception ex)', 'await Problem(context, StatusCodes.Status500InternalServerError'),
    logTitle: 'Server log vs response',
    log: ['fail: Unhandled error on /api/orders/42', '      SqlException: A network-related error occurred…', '', 'HTTP/1.1 500 Internal Server Error', '{"title":"Something went wrong","status":500}'],
  }),
  back('500', 'The app can offer "try again". It learns nothing about your servers.'),
];

const PREFLIGHT: Step[] = [
  st('fetch', 'The browser asks permission first', 'Before sending the real GET to another origin with an Authorization header, the browser itself sends an OPTIONS request. You did not write this call.', {
    packet: 'OPTIONS /api/orders/42',
    code: code(F.fetch, 'const res = await fetch', '});'),
    logTitle: 'Preflight request',
    log: ['OPTIONS /api/orders/42 HTTP/1.1', 'Origin: https://shop.example.com', 'Access-Control-Request-Method: GET', 'Access-Control-Request-Headers: authorization'],
  }),
  st('kestrel', 'It arrives like any request', 'Kestrel parses it and starts the pipeline.', { packet: 'OPTIONS', jump: true }),
  st('routing', 'Routing', 'Routing notes which endpoint the browser is asking about.', { packet: 'OPTIONS', code: code(F.controller, '[HttpGet("{id:int}")]') }),
  st('errors', 'Through the exception handler', 'Nothing to catch.', { packet: 'OPTIONS', code: code(F.errors, 'await next(context);') }),
  st('cors', 'CORS answers on its own', 'The origin, method and header are allowed, so the CORS middleware replies 204 immediately. Authentication, authorization and your controller are skipped (a preflight carries no token).', {
    packet: '204 No Content',
    tone: 'res',
    states: { cors: 'allow' },
    code: code(F.program, 'app.UseCors("web");', 'app.UseAuthentication();'),
    callout: 'This is why UseCors must come before UseAuthentication and UseAuthorization.',
    logTitle: 'Preflight response',
    log: ['HTTP/1.1 204 No Content', 'Access-Control-Allow-Origin: https://shop.example.com', 'Access-Control-Allow-Methods: GET', 'Access-Control-Allow-Headers: authorization'],
  }),
  st('fetch', 'Now the real request goes', 'The browser is satisfied and sends GET /api/orders/42. If the origin were not allowed, the GET would never be sent and the console would show a CORS error.', {
    packet: 'GET /api/orders/42',
    jump: true,
    code: code(F.settings, '"Cors"', '"WebOrigin"'),
  }),
];

// ---------- Level 3: endpoints and hosting ----------
const URL_STEPS: Step[] = [
  st('h-browser', 'A URL is an address in parts', 'https://api.shop.example.com:443/api/orders/42. Each part is used by a different thing along the way. 443 is the default for https, so you do not see it.', {
    packet: 'https://api.shop…/api/orders/42',
    code: code(F.fetch, 'const API ='),
    facts: [
      ['https', 'encrypt the conversation'],
      ['api.shop.example.com', 'which computer (via DNS)'],
      [':443', 'which program on it'],
      ['/api/orders/42', 'what to ask that program'],
    ],
  }),
  st('h-dns', 'Name → IP address', 'DNS answers with a public IP address that belongs to the cloud provider.', { packet: '→ 203.0.113.10' }),
  st('h-browser', 'Open a connection to IP:port', 'The browser opens a TCP connection to 203.0.113.10 port 443 and sets up TLS. The path has not been used yet.', { packet: '203.0.113.10:443' }),
  st('h-front', 'Yes, something is listening', 'The provider’s front-end servers listen on 443 around the clock. They are shared by many customers, so they read the Host header to work out that this request is for your app.', {
    packet: 'Host: api.shop.example.com',
    jump: true,
    callout: 'In the cloud, your app is usually not directly on the internet. The front end is the public door; your process sits behind it on a private port.',
  }),
  st('h-os', 'Forwarded to your machine’s port', 'The front end forwards the request to a machine or container running your app, on port 8080. The operating system looks at the port number and hands the data to whichever process asked for it: yours.', { packet: '→ :8080' }),
  st('h-kestrel', 'Your process reads it', 'Kestrel was waiting on that socket. It parses the HTTP text, and now the path /api/orders/42 matters for the first time.', { packet: 'GET /api/orders/42', code: code(F.program, 'app.Run();') }),
  st('h-routes', 'Match the path in a list', 'The route table has a row for GET /api/orders/{id}. 42 fills the {id} slot.', {
    packet: 'GET /api/orders/{id}',
    code: code(F.controller, '[Route("api/orders")]'),
    facts: [
      ['[Route]', 'api/orders'],
      ['[HttpGet]', '{id:int}'],
      ['Together', 'GET /api/orders/{id:int}'],
    ],
  }),
  st('h-action', 'That is all an endpoint is', 'A C# method that an HTTP method + path leads to. Hundreds of endpoints share one process, one port and one host name.', {
    packet: 'GetById(42)',
    code: code(F.controller, '[HttpGet("{id:int}")]', 'return Ok(order);'),
    callout: 'Not one port per endpoint, and not one server per URL. One listening port per process, and a lookup table inside it.',
  }),
];

const BOOT_STEPS: Step[] = [
  st('h-platform', 'You deploy; the platform starts a process', 'After deployment the platform runs something like "dotnet Shop.Api.dll" on one or more machines.', { packet: 'dotnet Shop.Api.dll', code: code(F.program, 'var builder = WebApplication.CreateBuilder') }),
  st('h-program', 'Program.cs runs once', 'Services are registered, the app is built, middleware is arranged and controllers are mapped.', { packet: 'startup', code: code(F.program, 'var builder = WebApplication.CreateBuilder', 'app.MapControllers();') }),
  st('h-routes', 'The route table is built', 'MapControllers fills the list of endpoints in memory.', { packet: 'MapControllers()', code: code(F.program, 'app.MapControllers();') }),
  st('h-program', 'app.Run() opens the port', 'The app asks the operating system to give it every connection arriving on its port, then waits. This line does not return until shutdown.', { packet: 'app.Run()', code: code(F.program, 'app.Run();') }),
  st('h-os', 'The port is now open', 'On your laptop this is localhost:5000, taken from launchSettings.json, and only your machine can reach it. In a container it is typically 8080, reachable by the platform’s front end.', {
    packet: 'LISTEN :8080',
    code: code(F.launch, '"applicationUrl"'),
    logTitle: 'Startup log',
    log: ['info: Now listening on: http://[::]:8080', 'info: Application started. Press Ctrl+C to shut down.'],
  }),
  st('h-kestrel', 'Waiting costs almost nothing', 'Listening is not a loop asking "anything yet?". The process sleeps; the network card and OS wake it when data arrives.', { packet: 'idle…', tone: 'async', jump: true }),
  st('h-platform', 'Is it really on 24/7?', 'Yes, if the plan keeps it warm: the platform keeps at least one instance running, health-checks it and restarts it if it dies. Cheaper options shut an idle app down and start it again on the next request.', {
    packet: 'GET /health',
    jump: true,
    facts: [
      ['Always On', 'process stays loaded'],
      ['Without it', 'App Service unloads an idle app'],
      ['Scale to zero', 'no process, no idle cost'],
      ['Cold start', 'first request waits for startup'],
    ],
  }),
];

export const API_LEVELS: LevelDef[] = [
  {
    level: 1,
    name: 'A request through the code',
    question: 'Where does my fetch() go?',
    intro:
      'Follow a React fetch call into an ASP.NET Core Web API: web server, middleware, controller, service, repository, database and back. The left panel shows the file and lines running at each step. The zones on the map are the folders of the project.',
    topics: ['React fetch', 'Program.cs', 'Middleware', 'Authentication', 'Authorization', 'Controller', 'Service', 'Repository', 'EF Core', 'DTO vs entity', 'Swagger'],
    explicitEdges: true,
    extraEdges: CODE_EDGES,
    assocEdges: CODE_ASSOC,
    scenarios: [
      { id: 'api-get', name: 'GET an order (the full journey)', blurb: 'Ana opens order #42. One request from a React component to a SQL row and back.', steps: GET_STEPS },
      { id: 'api-post', name: 'POST a new order', blurb: 'Creating data: a JSON body, validation, an INSERT and 201 Created.', steps: POST_STEPS },
      { id: 'api-tour', name: 'Tour of Program.cs (the main file)', blurb: 'What happens once at startup: services, Extensions/, configuration, middleware, Swagger and listening.', steps: TOUR_STEPS },
    ],
  },
  {
    level: 2,
    name: 'When a request is rejected',
    question: 'Why did I get that status code?',
    intro: 'The same project, but things go wrong. See which layer stops the request and which code never runs.',
    topics: ['401 vs 403', '400 validation', '404 ownership check', '500 handling', 'CORS preflight'],
    explicitEdges: true,
    extraEdges: CODE_EDGES,
    assocEdges: CODE_ASSOC,
    scenarios: [
      { id: 'api-401', name: '401 · expired token', blurb: 'The caller cannot be identified.', steps: FAIL_401 },
      { id: 'api-403', name: '403 · not an admin', blurb: 'The caller is known but not allowed.', steps: FAIL_403 },
      { id: 'api-400', name: '400 · invalid body', blurb: 'Validation rejects the data before the controller runs.', steps: FAIL_400 },
      { id: 'api-404', name: '404 · someone else’s order', blurb: 'The ownership check that [Authorize] cannot do.', steps: FAIL_404 },
      { id: 'api-500', name: '500 · database is down', blurb: 'An unexpected exception and the one place that catches it.', steps: FAIL_500 },
      { id: 'api-cors', name: 'CORS preflight (OPTIONS)', blurb: 'The extra request your browser sends on its own.', steps: PREFLIGHT },
    ],
  },
  {
    level: 3,
    name: 'Endpoints and hosting',
    question: 'What is actually listening?',
    intro: 'Why is an API a URL? Is a port open somewhere? Is a computer waiting all day? Follow the address from the browser to a single C# method.',
    topics: ['URL anatomy', 'DNS', 'IP and port', 'TLS', 'Reverse proxy', 'Kestrel', 'Route table', 'Always on vs scale to zero'],
    explicitEdges: true,
    extraEdges: [
      ['h-browser', 'h-dns'],
      ['h-browser', 'h-front'],
      ['h-front', 'h-os'],
      ['h-os', 'h-kestrel'],
      ['h-kestrel', 'h-routes'],
      ['h-routes', 'h-action'],
    ],
    assocEdges: [
      ['h-platform', 'h-program'],
      ['h-program', 'h-kestrel'],
      ['h-platform', 'h-front'],
    ],
    scenarios: [
      { id: 'api-url', name: 'Why is it a URL? (address → method)', blurb: 'Take apart the URL and see what each piece is used for.', steps: URL_STEPS },
      { id: 'api-boot', name: 'Is something listening 24/7?', blurb: 'From deployment to an open port, and what the cloud does to keep it open.', steps: BOOT_STEPS },
    ],
  },
];
