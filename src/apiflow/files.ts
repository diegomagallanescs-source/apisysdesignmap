import type { CodeFile } from '../data/types';

/** String.raw keeps backslashes and lets the samples be pasted as they would appear on disk. */
const file = (path: string, source: string, tag?: string): CodeFile => ({ path, source: source.trim(), tag });

export const API_FILES: CodeFile[] = [
  file(
    'shop-web/src/pages/OrderPage.tsx',
    String.raw`
import { useEffect, useState } from 'react';
import { getOrder, type Order } from '../api/orders';

export function OrderPage({ id }: { id: number }) {
  const [order, setOrder] = useState<Order>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    async function load() {
      try {
        const data = await getOrder(id);   // wait for the API
        setOrder(data);                    // React re-renders
      } catch (e) {
        setError((e as Error).message);
      }
    }
    load();
  }, [id]);

  if (error) return <p role="alert">{error}</p>;
  if (!order) return <p>Loading…</p>;
  return <h1>Order #{order.id}: {order.status}</h1>;
}
`,
    'React',
  ),
  file(
    'shop-web/src/api/orders.ts',
    String.raw`
const API = import.meta.env.VITE_API_URL; // https://api.shop.example.com

export interface Order { id: number; status: string; total: number; }

export async function getOrder(id: number): Promise<Order> {
  const res = await fetch(API + '/api/orders/' + id, {
    headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
  });
  // fetch only throws when the network fails. 401, 404 and 500 arrive here.
  if (!res.ok) throw new Error('Request failed: ' + res.status);
  return res.json();
}

export async function createOrder(productId: number, quantity: number) {
  const res = await fetch(API + '/api/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + localStorage.getItem('token'),
    },
    body: JSON.stringify({ productId, quantity }),
  });
  if (!res.ok) throw new Error('Request failed: ' + res.status);
  return res.json();
}
`,
  ),
  file(
    'Shop.Api/Program.cs',
    String.raw`
using Shop.Api.Extensions;
using Shop.Api.Middleware;

// ---- 1. BUILD: register everything the app can use (runs once) ----
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();            // finds the Controllers/ classes
builder.Services.AddSwaggerDocs();            // Extensions/
builder.Services.AddDatabase(builder.Configuration);
builder.Services.AddShopServices();           // services + repositories
builder.Services.AddJwtAuth(builder.Configuration);
builder.Services.AddWebCors(builder.Configuration);

var app = builder.Build();

// ---- 2. PIPELINE: every request passes through these, in order ----
app.UseMiddleware<ExceptionHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();       // serves /swagger/v1/swagger.json
    app.UseSwaggerUI();     // serves the /swagger test page
}

app.UseHttpsRedirection();
app.UseCors("web");
app.UseAuthentication();    // who are you?
app.UseAuthorization();     // are you allowed?

// ---- 3. ENDPOINTS: build the route table from [HttpGet], [HttpPost]… ----
app.MapControllers();

// ---- 4. LISTEN: open the port and wait. This line never returns ----
app.Run();
`,
    'entry point',
  ),
  file(
    'Shop.Api/appsettings.json',
    String.raw`
{
  "ConnectionStrings": {
    "Shop": "Server=tcp:shop-sql.example.net,1433;Database=shop"
  },
  "Jwt": {
    "Authority": "https://login.example.com/",
    "Audience": "shop-api"
  },
  "Cors": {
    "WebOrigin": "https://shop.example.com"
  }
}
`,
  ),
  file(
    'Shop.Api/Properties/launchSettings.json',
    String.raw`
{
  "profiles": {
    "http": {
      "commandName": "Project",
      "applicationUrl": "http://localhost:5000",
      "launchUrl": "swagger",
      "environmentVariables": {
        "ASPNETCORE_ENVIRONMENT": "Development"
      }
    }
  }
}
`,
  ),
  file(
    'Shop.Api/Extensions/ServiceCollectionExtensions.cs',
    String.raw`
namespace Shop.Api.Extensions;

// An "extension method" adds a method to a type you do not own.
// It exists only to keep Program.cs short and readable.
public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddShopServices(this IServiceCollection services)
    {
        // Scoped = one new instance per HTTP request
        services.AddScoped<IOrderService, OrderService>();
        services.AddScoped<IOrderRepository, OrderRepository>();
        return services;
    }

    public static IServiceCollection AddDatabase(this IServiceCollection services, IConfiguration config)
    {
        services.AddDbContext<ShopDbContext>(o => o.UseSqlServer(config.GetConnectionString("Shop")));
        return services;
    }

    public static IServiceCollection AddJwtAuth(this IServiceCollection services, IConfiguration config)
    {
        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(o =>
            {
                o.Authority = config["Jwt:Authority"];  // where the signing keys come from
                o.Audience = config["Jwt:Audience"];    // the token must be meant for us
            });
        services.AddAuthorization();
        return services;
    }

    public static IServiceCollection AddWebCors(this IServiceCollection services, IConfiguration config)
    {
        services.AddCors(o => o.AddPolicy("web", p => p
            .WithOrigins(config["Cors:WebOrigin"]!)
            .AllowAnyHeader()
            .AllowAnyMethod()));
        return services;
    }

    public static IServiceCollection AddSwaggerDocs(this IServiceCollection services)
    {
        services.AddEndpointsApiExplorer();
        services.AddSwaggerGen();   // NuGet package: Swashbuckle.AspNetCore
        return services;
    }
}
`,
  ),
  file(
    'Shop.Api/Middleware/ExceptionHandlingMiddleware.cs',
    String.raw`
namespace Shop.Api.Middleware;

public class ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> log)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);   // run the REST of the pipeline and the controller
        }
        catch (NotFoundException ex)
        {
            await Problem(context, StatusCodes.Status404NotFound, ex.Message);
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Unhandled error on {Path}", context.Request.Path);
            // never send the stack trace to the client
            await Problem(context, StatusCodes.Status500InternalServerError, "Something went wrong");
        }
    }

    private static Task Problem(HttpContext context, int status, string title)
    {
        context.Response.StatusCode = status;
        return context.Response.WriteAsJsonAsync(new { title, status });
    }
}
`,
  ),
  file(
    'Shop.Api/Controllers/OrdersController.cs',
    String.raw`
namespace Shop.Api.Controllers;

[ApiController]                       // automatic model validation → 400
[Route("api/orders")]                 // first half of the URL path
[Authorize]                           // every action needs a signed-in user
public class OrdersController(IOrderService orders) : ControllerBase
{
    private string UserId => User.FindFirstValue(ClaimTypes.NameIdentifier)!;

    [HttpGet("{id:int}")]             // GET /api/orders/42
    public async Task<ActionResult<OrderDto>> GetById(int id, CancellationToken ct)
    {
        var order = await orders.GetAsync(id, UserId, ct);
        return Ok(order);             // 200 + JSON
    }

    [HttpPost]                        // POST /api/orders
    public async Task<ActionResult<OrderDto>> Create(CreateOrderRequest request, CancellationToken ct)
    {
        var order = await orders.CreateAsync(request, UserId, ct);
        return CreatedAtAction(nameof(GetById), new { id = order.Id }, order);   // 201
    }

    [HttpDelete("{id:int}")]          // DELETE /api/orders/42
    [Authorize(Roles = "Admin")]      // …and this one needs the Admin role
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        await orders.DeleteAsync(id, ct);
        return NoContent();           // 204
    }
}
`,
  ),
  file(
    'Shop.Api/Services/IOrderService.cs',
    String.raw`
namespace Shop.Api.Services;

// The controller depends on this interface, not on the class,
// so a test can hand it a fake.
public interface IOrderService
{
    Task<OrderDto> GetAsync(int id, string userId, CancellationToken ct);
    Task<OrderDto> CreateAsync(CreateOrderRequest request, string userId, CancellationToken ct);
    Task DeleteAsync(int id, CancellationToken ct);
}
`,
  ),
  file(
    'Shop.Api/Services/OrderService.cs',
    String.raw`
namespace Shop.Api.Services;

// Business rules live here: no HTTP, no SQL.
public class OrderService(IOrderRepository repo) : IOrderService
{
    public async Task<OrderDto> GetAsync(int id, string userId, CancellationToken ct)
    {
        var order = await repo.FindAsync(id, ct);

        // you may only see your own order; 404 does not reveal that it exists
        if (order is null || order.CustomerId != userId)
            throw new NotFoundException("Order not found");

        return OrderDto.From(order);  // entity → DTO
    }

    public async Task<OrderDto> CreateAsync(CreateOrderRequest request, string userId, CancellationToken ct)
    {
        var price = await repo.GetPriceAsync(request.ProductId, ct)
            ?? throw new NotFoundException("Product not found");

        var order = new Order
        {
            CustomerId = userId,                    // from the token, never from the body
            ProductId = request.ProductId,
            Quantity = request.Quantity,
            Total = price * request.Quantity,       // the server decides the price
            Status = "Pending",
        };
        await repo.AddAsync(order, ct);
        return OrderDto.From(order);
    }

    public async Task DeleteAsync(int id, CancellationToken ct)
    {
        var order = await repo.FindAsync(id, ct) ?? throw new NotFoundException("Order not found");
        await repo.RemoveAsync(order, ct);
    }
}
`,
  ),
  file(
    'Shop.Api/Repositories/IOrderRepository.cs',
    String.raw`
namespace Shop.Api.Repositories;

public interface IOrderRepository
{
    Task<Order?> FindAsync(int id, CancellationToken ct);
    Task<decimal?> GetPriceAsync(int productId, CancellationToken ct);
    Task AddAsync(Order order, CancellationToken ct);
    Task RemoveAsync(Order order, CancellationToken ct);
}
`,
  ),
  file(
    'Shop.Api/Repositories/OrderRepository.cs',
    String.raw`
namespace Shop.Api.Repositories;

// The only layer that knows how data is stored.
public class OrderRepository(ShopDbContext db) : IOrderRepository
{
    public Task<Order?> FindAsync(int id, CancellationToken ct) =>
        db.Orders.FirstOrDefaultAsync(o => o.Id == id, ct);

    public Task<decimal?> GetPriceAsync(int productId, CancellationToken ct) =>
        db.Products.Where(p => p.Id == productId)
                   .Select(p => (decimal?)p.Price)
                   .FirstOrDefaultAsync(ct);

    public async Task AddAsync(Order order, CancellationToken ct)
    {
        db.Orders.Add(order);                 // only tracked in memory so far
        await db.SaveChangesAsync(ct);        // INSERT happens here
    }

    public async Task RemoveAsync(Order order, CancellationToken ct)
    {
        db.Orders.Remove(order);
        await db.SaveChangesAsync(ct);
    }
}
`,
  ),
  file(
    'Shop.Api/Data/ShopDbContext.cs',
    String.raw`
namespace Shop.Api.Data;

// Entity Framework Core: turns C# queries into SQL.
public class ShopDbContext(DbContextOptions<ShopDbContext> options) : DbContext(options)
{
    public DbSet<Order> Orders => Set<Order>();        // table Orders
    public DbSet<Product> Products => Set<Product>();  // table Products

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Order>().Property(o => o.Total).HasPrecision(18, 2);
        model.Entity<Product>().Property(p => p.Price).HasPrecision(18, 2);
    }
}
`,
  ),
  file(
    'Shop.Api/Models/Entities/Order.cs',
    String.raw`
namespace Shop.Api.Models.Entities;

// An ENTITY mirrors a database table. It never leaves the server.
public class Order
{
    public int Id { get; set; }
    public required string CustomerId { get; set; }
    public int ProductId { get; set; }
    public int Quantity { get; set; }
    public decimal Total { get; set; }
    public required string Status { get; set; }
    public string? InternalFraudNote { get; set; }   // must not reach the browser
}

public class Product
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public decimal Price { get; set; }
}
`,
  ),
  file(
    'Shop.Api/Models/Dtos/OrderDtos.cs',
    String.raw`
namespace Shop.Api.Models.Dtos;

// A DTO (data transfer object) is the public shape of the JSON.
public record OrderDto(int Id, string Status, decimal Total)
{
    public static OrderDto From(Order o) => new(o.Id, o.Status, o.Total);
}

// What a client may send. [ApiController] checks these before your code runs.
public class CreateOrderRequest
{
    [Range(1, int.MaxValue)]
    public int ProductId { get; set; }

    [Range(1, 100)]
    public int Quantity { get; set; }
}
`,
  ),
  file(
    'Shop.Api/Exceptions/NotFoundException.cs',
    String.raw`
namespace Shop.Api.Exceptions;

// Thrown by services; the middleware turns it into HTTP 404.
public class NotFoundException(string message) : Exception(message);
`,
  ),
];

const P = 'Shop.Api/';
/** Short names for the files, so steps stay readable. */
export const F = {
  page: 'shop-web/src/pages/OrderPage.tsx',
  fetch: 'shop-web/src/api/orders.ts',
  program: `${P}Program.cs`,
  settings: `${P}appsettings.json`,
  launch: `${P}Properties/launchSettings.json`,
  ext: `${P}Extensions/ServiceCollectionExtensions.cs`,
  errors: `${P}Middleware/ExceptionHandlingMiddleware.cs`,
  controller: `${P}Controllers/OrdersController.cs`,
  service: `${P}Services/OrderService.cs`,
  repo: `${P}Repositories/OrderRepository.cs`,
  context: `${P}Data/ShopDbContext.cs`,
  entity: `${P}Models/Entities/Order.cs`,
  dto: `${P}Models/Dtos/OrderDtos.cs`,
  exception: `${P}Exceptions/NotFoundException.cs`,
};
