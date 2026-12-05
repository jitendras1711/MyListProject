namespace backend.Models;

/// <summary>Payload for sending a friend request by email.</summary>
public sealed record CreateFriendRequestRequest(string FriendEmail);

/// <summary>Represents a user involved in a pending friend request.</summary>
public sealed record FriendRequestUserResponse(string Id, string Email, string? Name);

/// <summary>Represents a pending friend request and the other participant.</summary>
public sealed record FriendRequestResponse(
    int RequestId,
    FriendRequestUserResponse User,
    DateTimeOffset CreatedAt);

/// <summary>Contains pending friend requests sent to and by the current user.</summary>
public sealed record FriendRequestsResponse(
    IReadOnlyList<FriendRequestResponse> Incoming,
    IReadOnlyList<FriendRequestResponse> Outgoing);
