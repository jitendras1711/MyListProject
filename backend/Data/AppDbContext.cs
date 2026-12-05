using Microsoft.EntityFrameworkCore;
using backend.Core.Entities;

namespace backend.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<TodoItem> Items => Set<TodoItem>();
    public DbSet<TodoUser> Users => Set<TodoUser>();
    public DbSet<SharedTodo> SharedTodos => Set<SharedTodo>();
    public DbSet<UserFriend> UserFriends => Set<UserFriend>();
    public DbSet<FriendRequest> FriendRequests => Set<FriendRequest>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<UserFriend>()
            .HasOne(uf => uf.User)
            .WithMany(u => u.Friends)
            .HasForeignKey(uf => uf.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<UserFriend>()
            .HasOne(uf => uf.Friend)
            .WithMany(u => u.FriendOf)
            .HasForeignKey(uf => uf.FriendId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<FriendRequest>()
            .HasOne(request => request.Requester)
            .WithMany(user => user.SentFriendRequests)
            .HasForeignKey(request => request.RequesterId)
            .OnDelete(DeleteBehavior.NoAction);

        modelBuilder.Entity<FriendRequest>()
            .HasOne(request => request.Addressee)
            .WithMany(user => user.ReceivedFriendRequests)
            .HasForeignKey(request => request.AddresseeId)
            .OnDelete(DeleteBehavior.NoAction);

        modelBuilder.Entity<FriendRequest>()
            .HasIndex(request => new { request.RequesterId, request.AddresseeId })
            .IsUnique();

        modelBuilder.Entity<FriendRequest>()
            .HasIndex(request => request.AddresseeId);
    }
}