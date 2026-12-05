import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Theme } from '../constants/colors';
import {
  getBatteryOptimizationState,
  openAppBatterySettings,
  type BatteryOptimizationState,
} from '../lib/batteryOptimization';

const AMBER_SOFT = 'rgba(245, 158, 11, 0.14)';
const AMBER_BORDER = 'rgba(245, 158, 11, 0.40)';

/**
 * Settings-screen card for Android battery optimisation (approved preview,
 * 2026-12-05). Restricted: explains why notifications may not arrive, lists the
 * steps and opens the app's system settings. Unrestricted: a short green row.
 * Re-checks whenever the app comes back to the foreground, so returning from the
 * system page updates it. Renders nothing off Android or when the check fails.
 */
export function BatteryOptimizationCard({ t, dark }: { t: Theme; dark: boolean }) {
  const [state, setState] = useState<BatteryOptimizationState>('unknown');

  const refresh = useCallback(async () => {
    setState(await getBatteryOptimizationState());
  }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  if (state === 'unknown') return null;

  if (state === 'unrestricted') {
    return (
      <View style={[styles.card, styles.okRow, { backgroundColor: t.surface }]} testID="battery-ok">
        <View style={[styles.iconBox, { backgroundColor: t.accentSoft }]}>
          <Ionicons name="checkmark" size={20} color={t.followedText} />
        </View>
        <View style={styles.text}>
          <Text style={[styles.title, { color: t.textPrimary }]}>التطبيق يعمل في الخلفية</Text>
          <Text style={[styles.sub, { color: t.textMuted }]}>البطارية لن توقف الإشعارات</Text>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[styles.card, styles.warn, { backgroundColor: t.surface, borderColor: AMBER_BORDER }]}
      testID="battery-restricted"
    >
      <View style={styles.head}>
        <View style={[styles.iconBox, { backgroundColor: AMBER_SOFT }]}>
          <Ionicons name="battery-half-outline" size={22} color={dark ? '#F59E0B' : '#B45309'} />
        </View>
        <View style={styles.text}>
          <Text style={[styles.titleBold, { color: t.textPrimary }]}>الإشعارات قد لا تصلك</Text>
          <Text style={[styles.sub, { color: t.textSecondary }]}>
            هاتفك يوقف التطبيق لتوفير البطارية، فتتأخر الإشعارات أو لا تصل. اسمح له بالعمل في الخلفية.
          </Text>
        </View>
      </View>
      <View style={[styles.steps, { backgroundColor: t.surfaceElevated }]}>
        <Text style={[styles.step, { color: t.textSecondary }]}>١. اضغط الزر بالأسفل</Text>
        <Text style={[styles.step, { color: t.textSecondary }]}>٢. اختر «البطارية»</Text>
        <Text style={[styles.step, { color: t.textSecondary }]}>٣. اختر «غير مقيّد»</Text>
      </View>
      <TouchableOpacity
        style={[styles.button, { backgroundColor: t.accent }]}
        onPress={openAppBatterySettings}
        accessibilityRole="button"
      >
        <Ionicons name="settings-outline" size={16} color="#FFFFFF" />
        <Text style={styles.buttonText}>فتح إعدادات البطارية</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    marginTop: 12,
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  okRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  warn: { padding: 16, gap: 12, borderWidth: 1 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
  title: { fontFamily: 'Cairo_600SemiBold', fontSize: 15, marginBottom: 2 },
  titleBold: { fontFamily: 'Cairo_700Bold', fontSize: 15, marginBottom: 2 },
  sub: { fontFamily: 'Cairo_400Regular', fontSize: 12, lineHeight: 20 },
  steps: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  step: { fontFamily: 'Cairo_400Regular', fontSize: 12, lineHeight: 22 },
  button: {
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: { fontFamily: 'Cairo_700Bold', fontSize: 14, color: '#FFFFFF' },
});
