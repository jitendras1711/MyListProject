namespace backend.Core.Entities;

public class FriendRequest
{
    public int Id { get; set; }
    public string RequesterId { get; set; } = string.Empty;
    public string AddresseeId { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public TodoUser? Requester { get; set; }
    public TodoUser? Addressee { get; set; }
}
