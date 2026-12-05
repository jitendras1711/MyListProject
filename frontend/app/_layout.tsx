import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, usePathname, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import 'react-native-reanimated';
import { getToken, removeToken } from '../utils/storage';
import { ThemeProvider as AppThemeProvider, useThemeContext } from '@/hooks/theme-context';
import { isDemoToken, isTokenExpired, refreshAuthToken } from '@/utils/auth';
import Toast from '@/components/ui/toast';
import { subscribeToToasts } from '@/utils/notifications';



export const unstable_settings = {
  anchor: '(tabs)',
};
export default function RootLayout() {
  return (
    <AppThemeProvider>
      <InnerRootLayout />
    </AppThemeProvider>
  );
}

function InnerRootLayout() {
  const { theme: contextTheme } = useThemeContext();
  const segments = useSegments();
  const pathname = usePathname();
  const rootNavigationState = useRootNavigationState();
  const router = useRouter();
  const [isReady, setIsReady] = useState(false);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);

  useEffect(() => subscribeToToasts(message => {
    setToast(current => ({ id: (current?.id ?? 0) + 1, message }));
  }), []);

  useEffect(() => {
    const browserPathname = Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.location.pathname
      : pathname;

    if (!rootNavigationState?.key || !browserPathname) return;

    const checkLogin = async () => {
      const token = await getToken('userToken');
      const currentSegment = (segments[0] as string) ?? '';
      const nextSegment = (segments[1] as string) ?? '';
      const inAuthGroup = currentSegment === 'login';
      const inAuthCallback = currentSegment === 'auth' && nextSegment === 'callback';
      const publicPaths = [
        'privacy-policy',
        'terms',
        'delete-account',
        'calendar-notes-privacy-policy',
      ];
      const inPublicRoute = inAuthCallback || publicPaths.some((path) =>
        browserPathname === `/${path}` || browserPathname.startsWith(`/${path}/`)
      );

      if (inPublicRoute) {
        setIsReady(true);
        return;
      }

      if (token) {
        if (!isDemoToken(token) && Platform.OS === 'web' && isTokenExpired(token)) {
          const refreshedToken = await refreshAuthToken();
          if (!refreshedToken) {
            await removeToken('userToken');
            router.replace('/login');
            return;
          }
        }

        if (inAuthGroup) router.replace('/');
      } else if (!inAuthGroup && !inPublicRoute) {
        router.replace('/login');
      }

      setIsReady(true);
    };

    checkLogin();
  }, [rootNavigationState?.key, pathname, segments, router]);

  // Don't render anything until we know the auth state
  if (!isReady) return null;

//   const handleLogout = async () => {
//   await removeToken('userToken');
//   router.replace('/login');
// };

  return (
    <ThemeProvider value={contextTheme === 'dark' ? DarkTheme : DefaultTheme}>
      <View style={{ flex: 1 }}>
        <Stack>
          {/* We add the login screen to the stack */}
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="privacy-policy" options={{ title: 'Privacy Policy' }} />
          <Stack.Screen name="terms" options={{ title: 'Terms and Conditions' }} />
          <Stack.Screen name="delete-account" options={{ title: 'Delete Account' }} />
          <Stack.Screen name="calendar-notes-privacy-policy" options={{ title: 'CalandarNotes Privacy Policy' }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="task/[id]" options={{ title: 'Sub-tasks' }} />
          <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
        </Stack>
        <Toast
          key={toast?.id}
          message={toast?.message ?? ''}
          visible={!!toast}
          onHide={() => setToast(null)}
        />
        <StatusBar style="auto" />
      </View>
    </ThemeProvider>
  );
}
