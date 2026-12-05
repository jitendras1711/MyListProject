import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

interface SyncStatusProps {
  color: string;
  visible: boolean;
}

export default function SyncStatus({ color, visible }: SyncStatusProps) {
  if (!visible) return null;

  return (
    <View style={styles.container} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={color} />
      <Text style={[styles.text, { color }]}>Fetching latest updates…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  text: {
    fontSize: 12,
  },
});
