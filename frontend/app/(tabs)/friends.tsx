import React, { useState, useEffect, useLayoutEffect } from 'react';
import { ActivityIndicator, View, Text, TextInput, FlatList, TouchableOpacity, Alert, Image, RefreshControl, StyleSheet } from 'react-native';
import { ThemedView } from '@/components/themed-view';
import { ThemedText } from '@/components/themed-text';
import ConfirmationModal from '@/components/ui/confirmation-modal';
import SyncStatus from '@/components/ui/sync-status';
import { api } from '@/utils/api';
import { useNavigation } from 'expo-router';
import { Colors } from '@/constants/theme';
import { useThemeContext } from '@/hooks/theme-context';
import { readCachedList, writeCachedList } from '@/utils/list-cache';

interface User {
  id: string;
  email: string;
  name?: string;
}

interface FriendRequest {
  requestId: number;
  user: User;
  createdAt: string;
}

interface FriendRequests {
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}

const FRIENDS_LIST_CACHE_KEY = 'friends';

const formatUserDisplay = (user: User): string => {
  if (user.name && user.name.trim().length > 0) {
    return `${user.name} <${user.email}>`;
  }
  return user.email;
};

export default function FriendsScreen() {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [friends, setFriends] = useState<User[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [friendRequestsStatus, setFriendRequestsStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [processingIds, setProcessingIds] = useState<string[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [syncingRequests, setSyncingRequests] = useState(0);
  const [removeConfirm, setRemoveConfirm] = useState<{ visible: boolean; friendEmail: string | null }>({ visible: false, friendEmail: null });
  const navigation = useNavigation();
  const { theme: contextTheme } = useThemeContext();
  const theme = Colors[contextTheme];

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <View style={styles.navTitleContainer}>
          <Image source={require('@/assets/images/icon.png')} style={styles.navLogo} />
          <Text style={[styles.navHeader, { color: theme.text }]}>Atomize</Text>
        </View>
      ),
      headerTitleAlign: 'left',
      headerShadowVisible: false,
      headerStyle: { backgroundColor: theme.background },
    });
  }, [navigation, theme]);

  useEffect(() => {
    const loadInitialFriends = async () => {
      const cachedFriends = await readCachedList<User[]>(FRIENDS_LIST_CACHE_KEY);
      const hasCachedFriends = Array.isArray(cachedFriends);

      if (hasCachedFriends) {
        setFriends(cachedFriends);
        setLoadingFriends(false);
      }

      await loadFriends(!hasCachedFriends);
    };

    void loadInitialFriends();
  }, []);

  const loadFriends = async (showLoading = true) => {
    if (showLoading) setLoadingFriends(true);
    else setSyncingRequests(count => count + 1);
    try {
      await Promise.all([loadAcceptedFriends(), loadFriendRequests()]);
    } finally {
      if (showLoading) setLoadingFriends(false);
      else setSyncingRequests(count => Math.max(0, count - 1));
    }
  };

  const loadAcceptedFriends = async () => {
    try {
      const response = await api.get('/friends');
      const freshFriends = Array.isArray(response) ? response : [];
      setFriends(currentFriends =>
        JSON.stringify(currentFriends) === JSON.stringify(freshFriends) ? currentFriends : freshFriends
      );
      void writeCachedList(FRIENDS_LIST_CACHE_KEY, freshFriends);
    } catch (error) {
      console.error('Failed to load friends:', error);
    }
  };

  const loadFriendRequests = async () => {
    setFriendRequestsStatus('loading');
    try {
      const response = await api.get('/friends/requests') as FriendRequests;
      setIncomingRequests(Array.isArray(response.incoming) ? response.incoming : []);
      setOutgoingRequests(Array.isArray(response.outgoing) ? response.outgoing : []);
      setFriendRequestsStatus('loaded');
    } catch (error) {
      console.error('Failed to load friend requests:', error);
      setFriendRequestsStatus('error');
    }
  };

  const searchUsers = async (query: string) => {
    if (!query || query.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    try {
      const response = await api.get(`/users/search?q=${encodeURIComponent(query)}`);
      setSearchResults(Array.isArray(response) ? response : []);
    } catch (error) {
      console.error('Failed to search users:', error);
      setSearchResults([]);
    }
  };

  const sendFriendRequest = async (friendEmail: string) => {
    const processingId = `send:${friendEmail.toLowerCase()}`;
    if (processingIds.includes(processingId)) return;
    setProcessingIds(ids => [...ids, processingId]);
    try {
      await api.post('/friends/requests', { friendEmail });
      await loadFriends(false);
      Alert.alert('Request sent', `A friend request was sent to ${friendEmail}.`);
    } catch (error) {
      console.error('Failed to send friend request:', error);
      await loadFriends(false);
    } finally {
      setProcessingIds(ids => ids.filter(id => id !== processingId));
    }
  };

  const handleFriendRequest = async (
    request: FriendRequest,
    action: 'accept' | 'decline' | 'cancel',
  ) => {
    const processingId = `request:${request.requestId}`;
    if (processingIds.includes(processingId)) return;
    setProcessingIds(ids => [...ids, processingId]);
    try {
      if (action === 'cancel') {
        await api.delete(`/friends/requests/${request.requestId}`);
      } else {
        await api.post(`/friends/requests/${request.requestId}/${action}`);
      }
      await loadFriends(false);
    } catch (error) {
      console.error(`Failed to ${action} friend request:`, error);
      await loadFriends(false);
    } finally {
      setProcessingIds(ids => ids.filter(id => id !== processingId));
    }
  };

  const removeFriend = async (friendEmail: string) => {
    try {
      await api.delete(`/friends/${encodeURIComponent(friendEmail)}`);
      void loadFriends(false);
      Alert.alert('Success', 'Friend removed!');
    } catch (error) {
      console.error('Failed to remove friend:', error);
      Alert.alert('Error', 'Failed to remove friend');
    }
  };

  const handleRemovePress = (friendEmail: string) => {
    setRemoveConfirm({ visible: true, friendEmail });
  };

  const handleConfirmRemove = async () => {
    if (removeConfirm.friendEmail) {
      await removeFriend(removeConfirm.friendEmail);
    }
    setRemoveConfirm({ visible: false, friendEmail: null });
  };

const renderSearchResult = ({ item }: { item: User }) => {
    const alreadyFriend = friends.some(friend => friend.id === item.id);
    const incomingRequest = incomingRequests.find(request => request.user.id === item.id);
    const outgoingRequest = outgoingRequests.find(request => request.user.id === item.id);
    const processingId = `send:${item.email.toLowerCase()}`;

    return (
      <View style={[styles.listItem, { borderBottomColor: theme.border }]}> 
        <View style={styles.listItemTextWrapper}>
          <ThemedText style={styles.listItemText}>{formatUserDisplay(item)}</ThemedText>
        </View>
        {alreadyFriend ? (
          <View style={[styles.friendLabel, { borderColor: theme.tint }]}> 
            <Text style={[styles.friendLabelText, { color: theme.tint }]}>Friend</Text>
          </View>
        ) : friendRequestsStatus === 'loading' ? (
          <ThemedText style={[styles.pendingLabel, { color: theme.icon }]}>Checking…</ThemedText>
        ) : friendRequestsStatus === 'error' ? (
          <ThemedText style={[styles.pendingLabel, { color: theme.icon }]}>Status unavailable</ThemedText>
        ) : incomingRequest ? (
          <View style={[styles.friendLabel, { borderColor: theme.tint }]}>
            <Text style={[styles.friendLabelText, { color: theme.tint }]}>Request received</Text>
          </View>
        ) : outgoingRequest ? (
          <TouchableOpacity
            onPress={() => handleFriendRequest(outgoingRequest, 'cancel')}
            style={[styles.removeButton, { borderColor: theme.tint }]}
            disabled={processingIds.includes(`request:${outgoingRequest.requestId}`)}
          >
            <Text style={[styles.removeButtonText, { color: theme.tint }]}>Cancel</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={() => sendFriendRequest(item.email)}
            style={[styles.addButton, { backgroundColor: theme.tint }]}
            disabled={processingIds.includes(processingId)}
          >
            <Text style={styles.buttonText}>
              {processingIds.includes(processingId) ? 'Sending…' : 'Send request'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const renderIncomingRequest = (request: FriendRequest) => {
    const processing = processingIds.includes(`request:${request.requestId}`);
    return (
      <View key={request.requestId} style={[styles.listItem, { borderBottomColor: theme.border }]}>
        <View style={styles.listItemTextWrapper}>
          <ThemedText style={styles.listItemText}>{formatUserDisplay(request.user)}</ThemedText>
        </View>
        <View style={styles.requestActions}>
          <TouchableOpacity
            onPress={() => handleFriendRequest(request, 'accept')}
            style={[styles.acceptButton, { backgroundColor: theme.tint }]}
            disabled={processing}
          >
            <Text style={styles.buttonText}>{processing ? 'Working…' : 'Accept'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleFriendRequest(request, 'decline')}
            style={[styles.removeButton, { borderColor: theme.tint }]}
            disabled={processing}
          >
            <Text style={[styles.removeButtonText, { color: theme.tint }]}>Decline</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderOutgoingRequest = (request: FriendRequest) => {
    const processing = processingIds.includes(`request:${request.requestId}`);
    return (
      <View key={request.requestId} style={[styles.listItem, { borderBottomColor: theme.border }]}>
        <View style={styles.listItemTextWrapper}>
          <ThemedText style={styles.listItemText}>{formatUserDisplay(request.user)}</ThemedText>
          <ThemedText style={[styles.pendingLabel, { color: theme.icon }]}>Pending</ThemedText>
        </View>
        <TouchableOpacity
          onPress={() => handleFriendRequest(request, 'cancel')}
          style={[styles.removeButton, { borderColor: theme.tint }]}
          disabled={processing}
        >
          <Text style={[styles.removeButtonText, { color: theme.tint }]}>{processing ? 'Canceling…' : 'Cancel'}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderFriend = ({ item }: { item: User }) => (
    <View style={[styles.listItem, { borderBottomColor: theme.border }]}>
      <View style={styles.listItemTextWrapper}>
        <ThemedText style={styles.listItemText}>{formatUserDisplay(item)}</ThemedText>
      </View>
      <TouchableOpacity onPress={() => handleRemovePress(item.email)} style={[styles.removeButton, { borderColor: theme.tint }]}> 
        <Text style={[styles.removeButtonText, { color: theme.tint }]}>Remove</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <ThemedView style={{ flex: 1, padding: 20, backgroundColor: theme.background }}>
      <ThemedText type="title">Find Friends</ThemedText>

      <TextInput
        placeholder="Search users by email"
        value={searchQuery}
        onChangeText={(text) => {
          setSearchQuery(text);
          searchUsers(text);
        }}
        placeholderTextColor={theme.tabIconDefault}
        style={[styles.searchInput, { color: theme.text, borderColor: theme.tabIconDefault, backgroundColor: theme.card }]}
      />

      {searchResults.length > 0 && (
        <FlatList
          data={searchResults}
          keyExtractor={(item) => item.id}
          renderItem={renderSearchResult}
          style={{ maxHeight: 200, marginBottom: 10 }}
          scrollEnabled={true}
        />
      )}

      <ThemedText type="subtitle" style={{ marginTop: 16 }}>Incoming requests</ThemedText>
      {friendRequestsStatus === 'loading' ? (
        <ThemedText style={styles.emptyRequestText}>Loading requests…</ThemedText>
      ) : friendRequestsStatus === 'error' ? (
        <View style={styles.requestError}>
          <ThemedText style={styles.emptyRequestText}>
            Couldn’t load friend requests. Check that the backend is updated and its database migration is applied.
          </ThemedText>
          <TouchableOpacity onPress={loadFriendRequests} style={styles.retryRequestButton}>
            <Text style={[styles.removeButtonText, { color: theme.tint }]}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : incomingRequests.length > 0 ? (
        <FlatList
          data={incomingRequests}
          keyExtractor={request => request.requestId.toString()}
          renderItem={({ item }) => renderIncomingRequest(item)}
          style={{ maxHeight: 160 }}
        />
      ) : (
        <ThemedText style={styles.emptyRequestText}>No new friend requests.</ThemedText>
      )}

      {friendRequestsStatus === 'loaded' && outgoingRequests.length > 0 && (
        <>
          <ThemedText type="subtitle" style={{ marginTop: 16 }}>Sent requests</ThemedText>
          <FlatList
            data={outgoingRequests}
            keyExtractor={request => request.requestId.toString()}
            renderItem={({ item }) => renderOutgoingRequest(item)}
            style={{ maxHeight: 120 }}
          />
        </>
      )}

      <ThemedText type="subtitle" style={{ marginTop: 20 }}>Your Friends</ThemedText>
      {loadingFriends ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.tint} />
        </View>
      ) : (
        <>
          <SyncStatus color={theme.icon} visible={syncingRequests > 0} />
          <FlatList
            data={friends}
            keyExtractor={(item) => item.id}
            renderItem={renderFriend}
            ListEmptyComponent={<ThemedText>No friends yet. Search and add some!</ThemedText>}
            contentContainerStyle={{ flexGrow: 1 }}
            refreshControl={
              <RefreshControl
                refreshing={false}
                onRefresh={() => loadFriends(false)}
                tintColor={theme.tint}
                colors={[theme.tint]}
              />
            }
            scrollEnabled={true}
          />
        </>
      )}

      <ConfirmationModal
        visible={removeConfirm.visible}
        title="Remove Friend"
        message={`Are you sure you want to remove ${removeConfirm.friendEmail} from your friends list?`}
        confirmText="Remove"
        cancelText="Cancel"
        showCancel={true}
        onConfirm={handleConfirmRemove}
        onCancel={() => setRemoveConfirm({ visible: false, friendEmail: null })}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  navTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navLogo: {
    width: 24,
    height: 24,
  },
  navHeader: {
    fontSize: 18,
    fontWeight: '600',
  },
  searchInput: {
    borderWidth: 1,
    padding: 10,
    marginVertical: 10,
    borderRadius: 5,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    padding: 12,
    borderBottomWidth: 1,
  },
  listItemTextWrapper: {
    flex: 1,
    marginRight: 10,
  },
  listItemText: {
    flexShrink: 1,
  },
  addButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 5,
  },
  buttonText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 12,
  },
  removeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 5,
    borderWidth: 1.5,
    backgroundColor: 'transparent',
  },
  removeButtonText: {
    fontWeight: '600',
    fontSize: 12,
  },
  requestActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  acceptButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 5,
  },
  pendingLabel: {
    fontSize: 12,
    marginTop: 3,
  },
  emptyRequestText: {
    fontSize: 13,
    marginTop: 8,
    marginLeft: 12,
    color: '#808080',
  },
  requestError: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  retryRequestButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  friendLabel: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 5,
  },
  friendLabelText: {
    fontWeight: '600',
    fontSize: 12,
  },
});
