using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using backend.Core.Entities;
using backend.Core.Interfaces;
using backend.Application.Services;
using backend.Data;
using backend.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// 1. Add Authentication Services
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Authority = "https://accounts.google.com";
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateAudience = true,
            ValidAudiences = new[] {
                "192788138454-6cvomopeu4lg6ppvbm288bqcrejgcibe.apps.googleusercontent.com", // Web
                "192788138454-dk8gf75h5kuiia9346enup99ub9i7inn.apps.googleusercontent.com"                  // Android
            },
            ValidateIssuer = true,
            ValidIssuer = "https://accounts.google.com"
        };
    });

builder.Services.AddAuthorization();

// Add services to the container.
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

var allowedOrigins = builder.Configuration.GetSection("AllowedOrigins").Get<string[]>() ?? [];
var defaultOrigins = new[] {
    "http://localhost:8081",
    "http://localhost:3000",
    "http://127.0.0.1:8081",
    "http://127.0.0.1:3000",
    "https://localhost:8081",
    "https://localhost:3000",
    "https://jolly-beach-0f8530e10.7.azurestaticapps.net",
    "https://www.atomize.online",
    "https://atomize.online"
};
var configuredOrigins = defaultOrigins
    .Concat(allowedOrigins)
    .Where(origin => !string.IsNullOrWhiteSpace(origin))
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToArray();

builder.Services.AddCors(options => {
    options.AddDefaultPolicy(policy => {
        policy.SetIsOriginAllowed(origin =>
        {
            if (string.IsNullOrWhiteSpace(origin))
                return false;

            if (origin.StartsWith("http://localhost", StringComparison.OrdinalIgnoreCase) ||
                origin.StartsWith("https://localhost", StringComparison.OrdinalIgnoreCase) ||
                origin.StartsWith("http://127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
                origin.StartsWith("https://127.0.0.1", StringComparison.OrdinalIgnoreCase))
                return true;

            if (origin.EndsWith(".azurestaticapps.net", StringComparison.OrdinalIgnoreCase))
                return true;

            return configuredOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase);
        })
        .AllowAnyMethod()
        .AllowAnyHeader()
        .WithExposedHeaders("Authorization");
    });
});

// In Azure, the connection string is often injected as 'AZURE_SQL_CONNECTIONSTRING' 
// or mapped to 'ConnectionStrings:DefaultConnection' in the App Service settings.
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
builder.Services.AddDbContext<AppDbContext>(opt =>
    opt.UseSqlServer(connectionString));
//builder.Services.AddDbContext<AppDbContext>(opt =>
//    opt.UseSqlite("Data Source=MyList.db"));

builder.Services.AddScoped<ITodoRepository, TodoRepository>();
builder.Services.AddScoped<TodoService>();


var app = builder.Build();

// Basic route to verify the API is live
app.MapGet("/", () => "Atomize API is running successfully!");

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors();
//app.UseHttpsRedirection();

app.UseAuthentication();
app.UseAuthorization();

//app.MapGet("/items", async (AppDbContext db) =>
//    await db.Items.ToListAsync());
string? GetClaimValue(ClaimsPrincipal user, string claimType) => user.FindFirst(claimType)?.Value;

// GET Items for the logged-in user
app.MapGet("/items", async (ClaimsPrincipal user, int? parentId, TodoService todoService) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    var email = GetClaimValue(user, ClaimTypes.Email);
    var name = GetClaimValue(user, ClaimTypes.Name) ?? GetClaimValue(user, "name");
    if (string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(email))
        return Results.Unauthorized();

    await todoService.EnsureUserAsync(userId, email, name);
    var items = await todoService.GetItemsAsync(userId, parentId);
    return Results.Ok(items);
}).RequireAuthorization();
//app.MapGet("/items", async (ClaimsPrincipal user, int? parentId, AppDbContext db) =>
//{
//    var userId = user.FindFirst(ClaimTypes.NameIdentifier)?.Value;
//    if (string.IsNullOrEmpty(userId))
//        return Results.Unauthorized();

//    var items = await db.Items
//        .Where(i => i.UserId == userId && i.ParentId == parentId)
//        .ToListAsync();
//    return Results.Ok(items);
//}).RequireAuthorization();

// POST new item for the logged-in user
app.MapPost("/items", async (TodoItem item, ClaimsPrincipal user, TodoService todoService) => {
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    var email = GetClaimValue(user, ClaimTypes.Email);
    var name = GetClaimValue(user, ClaimTypes.Name) ?? GetClaimValue(user, "name");
    if (string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(email))
        return Results.Unauthorized();

    await todoService.EnsureUserAsync(userId, email, name);
    item.UserId = userId;
    var created = await todoService.AddItemAsync(item);
    return Results.Created($"/items/{created.Id}", created);
}).RequireAuthorization();

// TOGGLE completion status
app.MapPut("/items/{id}/toggle", async (int id, ClaimsPrincipal user, TodoService todoService) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    var email = GetClaimValue(user, ClaimTypes.Email);
    var name = GetClaimValue(user, ClaimTypes.Name) ?? GetClaimValue(user, "name");
    if (string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(email))
        return Results.Unauthorized();

    await todoService.EnsureUserAsync(userId, email, name);
    var toggled = await todoService.ToggleAsync(id, userId);
    if (toggled is null)
        return Results.NotFound("Item not found or access denied.");

    return Results.Ok(toggled);
}).RequireAuthorization();

// SHARE a task with another user
app.MapPost("/items/{id}/share", async (int id, ShareRequest request, ClaimsPrincipal user, TodoService todoService) =>
{
    var ownerId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    var email = GetClaimValue(user, ClaimTypes.Email);
    var name = GetClaimValue(user, ClaimTypes.Name) ?? GetClaimValue(user, "name");
    if (string.IsNullOrEmpty(ownerId) || string.IsNullOrEmpty(email))
        return Results.Unauthorized();

    await todoService.EnsureUserAsync(ownerId, email, name);

    // Verify user owns the task
    var task = await todoService.GetByIdAsync(id, ownerId);
    if (task == null)
        return Results.Forbid();

    if (request.Emails == null || request.Emails.Count == 0)
        return Results.BadRequest("Recipient emails are required.");

    var success = await todoService.ShareTaskAsync(id, ownerId, request.Emails);
    if (!success)
        return Results.BadRequest("Could not share task. Ensure the recipient is on your friends list and you own the task.");

    return Results.Ok(new { message = "Shared successfully" });
}).RequireAuthorization();

// GET users who have access to a shared task
app.MapGet("/items/{id}/shared-users", async (int id, ClaimsPrincipal user, TodoService todoService) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    var email = GetClaimValue(user, ClaimTypes.Email);
    var name = GetClaimValue(user, ClaimTypes.Name) ?? GetClaimValue(user, "name");
    if (string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(email))
        return Results.Unauthorized();

    await todoService.EnsureUserAsync(userId, email, name);

    // Check if user has access to the task (owns it or has it shared with them)
    var hasAccess = await todoService.HasAccessToTaskAsync(id, userId);
    if (!hasAccess)
        return Results.NotFound("Task not found or access denied.");

    var sharedUsers = await todoService.GetSharedUsersAsync(id, userId);
    return Results.Ok(sharedUsers);
}).RequireAuthorization();

// UPDATE an item title
app.MapPut("/items/{id}", async (int id, UpdateTodoRequest request, ClaimsPrincipal user, TodoService todoService) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    var email = GetClaimValue(user, ClaimTypes.Email);
    var name = GetClaimValue(user, ClaimTypes.Name) ?? GetClaimValue(user, "name");
    if (string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(email))
        return Results.Unauthorized();

    await todoService.EnsureUserAsync(userId, email, name);
    var updated = await todoService.UpdateItemAsync(id, request.Title, userId);
    if (updated is null)
        return Results.NotFound("Item not found or access denied.");

    return Results.Ok(updated);
}).RequireAuthorization();

// DELETE an item
app.MapDelete("/items/{id}", async (int id, ClaimsPrincipal user, TodoService todoService) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    var email = GetClaimValue(user, ClaimTypes.Email);
    var name = GetClaimValue(user, ClaimTypes.Name) ?? GetClaimValue(user, "name");
    if (string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(email))
        return Results.Unauthorized();

    await todoService.EnsureUserAsync(userId, email, name);
    var deleted = await todoService.DeleteAsync(id, userId);
    if (!deleted)
        return Results.NotFound("Item not found or access denied.");

    return Results.NoContent();
}).RequireAuthorization();

// SEARCH for users
app.MapGet("/users/search", async (string q, ClaimsPrincipal user, TodoService todoService) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    if (string.IsNullOrEmpty(userId))
        return Results.Unauthorized();

    if (string.IsNullOrWhiteSpace(q) || q.Length < 2)
        return Results.BadRequest("Query must be at least 2 characters");

    var users = await todoService.SearchUsersAsync(q, userId);
    return Results.Ok(users);
}).RequireAuthorization();

// GET friends list
app.MapGet("/friends", async (ClaimsPrincipal user, TodoService todoService) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    if (string.IsNullOrEmpty(userId))
        return Results.Unauthorized();

    var friends = await todoService.GetFriendsAsync(userId);
    return Results.Ok(friends);
}).RequireAuthorization();

// GET pending friend requests
app.MapGet("/friends/requests/{requestId:int}", async (
    int requestId,
    ClaimsPrincipal user,
    TodoService todoService,
    CancellationToken cancellationToken) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    if (string.IsNullOrEmpty(userId))
        return Results.Unauthorized();

    var request = await todoService.GetFriendRequestAsync(userId, requestId, cancellationToken);
    return request is null ? Results.NotFound() : Results.Ok(request);
})
    .WithName("GetFriendRequest")
    .WithSummary("Get a pending friend request")
    .WithDescription("Returns a pending request only to its sender or recipient.")
    .Produces(StatusCodes.Status200OK)
    .Produces(StatusCodes.Status404NotFound)
    .RequireAuthorization();

app.MapGet("/friends/requests", async (
    ClaimsPrincipal user,
    TodoService todoService,
    CancellationToken cancellationToken) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    if (string.IsNullOrEmpty(userId))
        return Results.Unauthorized();

    var requests = await todoService.GetFriendRequestsAsync(userId, cancellationToken);
    return Results.Ok(requests);
})
    .WithName("GetFriendRequests")
    .WithSummary("Get pending friend requests")
    .WithDescription("Returns incoming requests and requests sent by the authenticated user.")
    .Produces(StatusCodes.Status200OK)
    .RequireAuthorization();

// SEND a friend request
app.MapPost("/friends/requests", async (
    backend.Models.CreateFriendRequestRequest request,
    ClaimsPrincipal user,
    TodoService todoService,
    CancellationToken cancellationToken) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    var email = GetClaimValue(user, ClaimTypes.Email);
    var name = GetClaimValue(user, ClaimTypes.Name) ?? GetClaimValue(user, "name");
    if (string.IsNullOrEmpty(userId) || string.IsNullOrEmpty(email))
        return Results.Unauthorized();

    await todoService.EnsureUserAsync(userId, email, name, cancellationToken);

    if (string.IsNullOrWhiteSpace(request.FriendEmail))
        return Results.BadRequest("Friend email is required");

    var created = await todoService.CreateFriendRequestAsync(userId, request.FriendEmail, cancellationToken);
    if (created is null)
        return Results.Conflict("Could not send request. The user may not exist, may already be your friend, or may already have a pending request.");

    return Results.Created($"/friends/requests/{created.Id}", new { requestId = created.Id, message = "Friend request sent" });
})
    .WithName("SendFriendRequest")
    .WithSummary("Send a friend request")
    .WithDescription("Creates a pending request; it does not create a friendship until accepted.")
    .Produces(StatusCodes.Status201Created)
    .Produces(StatusCodes.Status409Conflict)
    .RequireAuthorization();

// ACCEPT an incoming friend request
app.MapPost("/friends/requests/{requestId:int}/accept", async (
    int requestId,
    ClaimsPrincipal user,
    TodoService todoService,
    CancellationToken cancellationToken) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    if (string.IsNullOrEmpty(userId))
        return Results.Unauthorized();

    var accepted = await todoService.AcceptFriendRequestAsync(userId, requestId, cancellationToken);
    if (!accepted)
        return Results.NotFound("Incoming friend request not found.");

    return Results.Ok(new { message = "Friend request accepted" });
})
    .WithName("AcceptFriendRequest")
    .WithSummary("Accept an incoming friend request")
    .WithDescription("Accepts a request addressed to the authenticated user and creates a mutual friendship.")
    .Produces(StatusCodes.Status200OK)
    .Produces(StatusCodes.Status404NotFound)
    .RequireAuthorization();

// DECLINE an incoming friend request
app.MapPost("/friends/requests/{requestId:int}/decline", async (
    int requestId,
    ClaimsPrincipal user,
    TodoService todoService,
    CancellationToken cancellationToken) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    if (string.IsNullOrEmpty(userId))
        return Results.Unauthorized();

    var declined = await todoService.DeclineFriendRequestAsync(userId, requestId, cancellationToken);
    if (!declined)
        return Results.NotFound("Incoming friend request not found.");

    return Results.Ok(new { message = "Friend request declined" });
})
    .WithName("DeclineFriendRequest")
    .WithSummary("Decline an incoming friend request")
    .WithDescription("Removes a pending request addressed to the authenticated user.")
    .Produces(StatusCodes.Status200OK)
    .Produces(StatusCodes.Status404NotFound)
    .RequireAuthorization();

// CANCEL an outgoing friend request
app.MapDelete("/friends/requests/{requestId:int}", async (
    int requestId,
    ClaimsPrincipal user,
    TodoService todoService,
    CancellationToken cancellationToken) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    if (string.IsNullOrEmpty(userId))
        return Results.Unauthorized();

    var cancelled = await todoService.CancelFriendRequestAsync(userId, requestId, cancellationToken);
    if (!cancelled)
        return Results.NotFound("Outgoing friend request not found.");

    return Results.NoContent();
})
    .WithName("CancelFriendRequest")
    .WithSummary("Cancel an outgoing friend request")
    .WithDescription("Cancels a pending request sent by the authenticated user.")
    .Produces(StatusCodes.Status204NoContent)
    .Produces(StatusCodes.Status404NotFound)
    .RequireAuthorization();

// REMOVE a friend
app.MapDelete("/friends/{friendEmail}", async (string friendEmail, ClaimsPrincipal user, TodoService todoService) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    if (string.IsNullOrEmpty(userId))
        return Results.Unauthorized();

    if (string.IsNullOrEmpty(friendEmail))
        return Results.BadRequest("Friend email is required");

    var success = await todoService.RemoveFriendAsync(userId, friendEmail);
    if (!success)
        return Results.BadRequest("Could not remove friend");

    return Results.NoContent();
}).RequireAuthorization();

// DELETE User Account (Required for Play Store/App Store compliance)
app.MapDelete("/users/me", async (ClaimsPrincipal user, TodoService todoService) =>
{
    var userId = GetClaimValue(user, ClaimTypes.NameIdentifier);
    if (string.IsNullOrEmpty(userId)) return Results.Unauthorized();

    var deleted = await todoService.DeleteUserAccountAsync(userId);
    if (!deleted) return Results.NotFound();

    return Results.NoContent();
}).RequireAuthorization();

app.Run();

public record ShareRequest(List<string> Emails);
public record UpdateTodoRequest(string Title);