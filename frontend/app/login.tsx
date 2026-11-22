import { Ionicons } from '@expo/vector-icons';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import * as Google from 'expo-auth-session/providers/google';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { Colors } from '@/constants/theme';
import { saveToken } from '../utils/storage'; // Adjusted path
import { useThemeContext } from '@/hooks/theme-context';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const router = useRouter();
  const { theme: contextTheme } = useThemeContext();
  const theme = Colors[contextTheme];
  const isDark = contextTheme === 'dark';
  const [isLoading, setIsLoading] = useState(false);
  const webRedirectUri = typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}/auth/callback`
    : undefined;

  const [request, response, promptAsync] = Google.useAuthRequest({
    androidClientId: '192788138454-dk8gf75h5kuiia9346enup99ub9i7inn.apps.googleusercontent.com',
    webClientId: '192788138454-6cvomopeu4lg6ppvbm288bqcrejgcibe.apps.googleusercontent.com',
    responseType: 'id_token',
    scopes: ['openid', 'profile', 'email'],
    redirectUri: webRedirectUri,
  });

  useEffect(() => {
    const handleWebSignIn = async () => {
      if (Platform.OS !== 'web' || !response) return;

      if (response.type === 'success') {
        const token = response.params?.id_token || response.authentication?.idToken;

        if (token) {
          await saveToken('userToken', token);
          router.replace('/(tabs)');
        } else {
          console.error("ID Token missing. Ensure 'responseType: id_token' is in useAuthRequest.");
          Alert.alert('Sign in failed', 'Google did not return a valid sign-in token. Please try again.');
          setIsLoading(false);
        }
        return;
      }

      setIsLoading(false);
    };

    handleWebSignIn();
  }, [response, router]);

  const nativeSignIn = async () => {
    try {
      setIsLoading(true);
      await GoogleSignin.hasPlayServices();
      const res = await GoogleSignin.signIn();
      // LOG THIS: Ensure it starts with 'eyJ...' and NOT 'ya29'
      console.log("Android ID Token:", res.data?.idToken);
      const token = res.data?.idToken;
      if (token) {
        await saveToken('userToken', token);
        router.replace('/(tabs)');
      } else {
        Alert.alert('Sign in failed', 'Google did not return a valid sign-in token. Please try again.');
        setIsLoading(false);
      }
    } catch (error) {
      console.error("Native Login Error:", error);
      Alert.alert('Sign in failed', 'Unable to sign in with Google. Please try again.');
      setIsLoading(false);
    }
  };

  const openLegalPage = (page: string) => {
    const url = `https://www.atomize.online/${page}`;
    Linking.openURL(url).catch(() => {
      Alert.alert('Unable to open link', 'Please try again in a moment.');
    });
  };

  const handleGooglePress = async () => {
    if (isLoading) return;

    if (Platform.OS === 'web') {
      if (!request) {
        Alert.alert('Please wait', 'Google sign-in is still loading. Try again in a moment.');
        return;
      }

      console.log('Auth URL:', request.url);
      console.log('Forced redirectUri:', webRedirectUri);
      setIsLoading(true);
      const result = await promptAsync();
      if (result.type !== 'success') {
        setIsLoading(false);
      }
      return;
    }

    nativeSignIn();
  };

  const handleDemoAccess = async () => {
    try {
      setIsLoading(true);
      const demoToken = 'demo_' + Date.now();
      await saveToken('userToken', demoToken);
      router.replace('/(tabs)');
    } catch (error) {
      console.error('Demo access error:', error);
      Alert.alert('Demo access failed', 'Unable to enter demo mode. Please try again.');
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}> 
      <View style={styles.content}>
        {/* Logo Section */}
        <View style={styles.logoContainer}>
          <View
            style={[
              styles.logoCircle,
              {
                backgroundColor: '#FFFFFF',
                borderColor: isDark ? theme.border : 'transparent',
                borderWidth: isDark ? 1 : 0,
              },
            ]}
          >
            <Image
              source={require('../assets/images/icon-login-new.png')}
              style={{ width: 56, height: 56, resizeMode: 'contain' }}
            />
          </View>
          <Text style={[styles.title, { color: theme.text }]}>Atomize</Text>
          <Text style={[styles.subtitle, { color: isDark ? '#A8B0BB' : '#6C757D' }]}>Micro tasks. Massive results.</Text>
        </View>

        {/* Login Card */}
        <View style={[styles.card, { backgroundColor: theme.card }]}> 
          <Text style={[styles.cardHeader, { color: theme.text }]}>Welcome back</Text>
          <Text style={[styles.cardSub, { color: isDark ? '#A8B0BB' : '#ADB5BD' }]}>Sign in to continue your streak</Text>
          
          <TouchableOpacity 
            style={[
              styles.googleButton,
              (isLoading || (Platform.OS === 'web' && !request)) && styles.googleButtonDisabled
            ]}
            onPress={handleGooglePress}
            disabled={isLoading}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
          >
            {isLoading ? (
              <ActivityIndicator size="small" color="white" />
            ) : (
              <>
                <Ionicons name="logo-google" size={20} color="white" />
                <Text style={styles.buttonText}>Continue with Google</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.demoButton,
              isLoading && styles.demoButtonDisabled
            ]}
            onPress={handleDemoAccess}
            disabled={isLoading}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Demo Mode for reviewers"
          >
            <Text style={styles.demoButtonText}>Demo Mode</Text>
          </TouchableOpacity>
        </View>

        <View pointerEvents="box-none" style={styles.footerContainer}>
          <Text style={[styles.disclaimer, { color: isDark ? '#A8B0BB' : '#ADB5BD' }]}>By signing up with Google, you agree to our Terms.</Text>
          <View style={styles.footerLinks}>
            <TouchableOpacity onPress={() => openLegalPage('privacy-policy')} style={styles.footerLinkTouchable}>
              <Text style={[styles.footerLink, { color: isDark ? '#A8B0BB' : '#ADB5BD' }]}>Privacy Policy</Text>
            </TouchableOpacity>
            <Text style={[{ color: isDark ? '#A8B0BB' : '#ADB5BD' }]}>|</Text>
            <TouchableOpacity onPress={() => openLegalPage('terms')} style={styles.footerLinkTouchable}>
              <Text style={[styles.footerLink, { color: isDark ? '#A8B0BB' : '#ADB5BD' }]}>Terms</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity onPress={() => openLegalPage('delete-account')} style={styles.deleteLinkTouchable}>
            <Text style={[styles.deleteLink, { color: isDark ? '#8FA1B4' : '#6C757D' }]}>Delete account and data</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  content: { 
    flex: 1, 
    justifyContent: 'center', 
    alignItems: 'center', 
    paddingHorizontal: 30 
  },
  logoContainer: { alignItems: 'center', marginBottom: 50 },
  logoCircle: { 
    width: 80, 
    height: 80, 
    borderRadius: 25, 
    backgroundColor: 'white', 
    justifyContent: 'center', 
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    marginBottom: 20
  },
  title: { fontSize: 36, fontWeight: '800', color: '#1A1A1B', letterSpacing: -1 },
  subtitle: { fontSize: 16, color: '#6C757D', marginTop: 5 },
  card: { 
    backgroundColor: 'white', 
    width: '100%', 
    maxWidth: 400, 
    borderRadius: 30, 
    padding: 30, 
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
  },
  cardHeader: { fontSize: 22, fontWeight: '700', color: '#1A1A1B' },
  cardSub: { fontSize: 14, color: '#ADB5BD', marginBottom: 25, marginTop: 5 },
  googleButton: { 
    flexDirection: 'row', 
    backgroundColor: '#4361EE', 
    width: '100%', 
    height: 56, 
    borderRadius: 18, 
    justifyContent: 'center', 
    alignItems: 'center', 
    gap: 12 
  },
  googleButtonDisabled: {
    opacity: 0.6,
    backgroundColor: '#8B9EEE',
  },
  buttonText: { color: 'white', fontSize: 16, fontWeight: '600' },
  demoButton: {
    marginTop: 12,
    borderWidth: 2,
    borderColor: '#4361EE',
    width: '100%',
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  demoButtonDisabled: {
    opacity: 0.5,
    borderColor: '#8B9EEE',
  },
  demoButtonText: {
    color: '#4361EE',
    fontSize: 14,
    fontWeight: '600',
  },
  footerContainer: {
    position: 'absolute',
    bottom: 24,
    alignItems: 'center',
    gap: 8,
  },
  disclaimer: { fontSize: 12, textAlign: 'center', maxWidth: 280 },
  footerLinks: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerLinkTouchable: {
    paddingVertical: 8,
    paddingHorizontal: 8,
    minHeight: 48,
    justifyContent: 'center',
  },
  footerLink: { fontSize: 12, textDecorationLine: 'underline' },
  deleteLinkTouchable: {
    paddingVertical: 12,
    paddingHorizontal: 8,
    minHeight: 48,
    justifyContent: 'center',
  },
  deleteLink: { fontSize: 11, textAlign: 'center', marginTop: 2, textDecorationLine: 'underline' }
});
