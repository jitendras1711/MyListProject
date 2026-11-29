import AsyncStorage from '@react-native-async-storage/async-storage';
import { getToken } from './storage';

const CACHE_PREFIX = '@atomize/list-cache/v1';
const MAX_CACHE_AGE_MS = 24 * 60 * 60 * 1000;

type CacheEntry<T> = {
  cachedAt: number;
  value: T;
};

const getUserScope = async (): Promise<string | null> => {
  const token = await getToken('userToken');
  if (!token) return null;

  if (token.startsWith('demo_')) return 'demo-user';

  try {
    const payload = token.split('.')[1];
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(base64)) as { sub?: string };
    return parsed.sub ? encodeURIComponent(parsed.sub) : null;
  } catch {
    return null;
  }
};

const getCacheKey = async (name: string): Promise<string | null> => {
  const userScope = await getUserScope();
  return userScope ? `${CACHE_PREFIX}/${userScope}/${name}` : null;
};

export const readCachedList = async <T>(name: string): Promise<T | null> => {
  try {
    const key = await getCacheKey(name);
    if (!key) return null;

    const rawEntry = await AsyncStorage.getItem(key);
    if (!rawEntry) return null;

    const entry = JSON.parse(rawEntry) as CacheEntry<T>;
    if (!entry || Date.now() - entry.cachedAt > MAX_CACHE_AGE_MS) {
      await AsyncStorage.removeItem(key);
      return null;
    }

    return entry.value;
  } catch {
    return null;
  }
};

export const writeCachedList = async <T>(name: string, value: T): Promise<void> => {
  try {
    const key = await getCacheKey(name);
    if (!key) return;

    const entry: CacheEntry<T> = { cachedAt: Date.now(), value };
    await AsyncStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Caching must never prevent the live API workflow from continuing.
  }
};

export const clearCurrentUserListCache = async (): Promise<void> => {
  try {
    const userScope = await getUserScope();
    if (!userScope) return;

    const keys = await AsyncStorage.getAllKeys();
    const userPrefix = `${CACHE_PREFIX}/${userScope}/`;
    const userKeys = keys.filter(key => key.startsWith(userPrefix));
    await Promise.all(userKeys.map(key => AsyncStorage.removeItem(key)));
  } catch {
    // Cache cleanup is best-effort; authentication cleanup still takes precedence.
  }
};
