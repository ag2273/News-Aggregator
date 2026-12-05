// Whether Android's battery optimisation can stop this app's notifications.
//
// Samsung (One UI) and several other vendors put an optimised app to sleep, and a
// "deep sleeping" app is treated like a force-stopped one: FCM cannot reach it at
// all, whatever priority the server uses. The only fix is the user setting the
// app's battery usage to "Unrestricted", so the settings screen explains that and
// opens the system page (see components/BatteryOptimizationCard.tsx).

import { Linking, Platform } from 'react-native';
import * as Battery from 'expo-battery';

/**
 * 'restricted'   the system may put the app to sleep (show the warning card),
 * 'unrestricted' the app is exempt (show the green row),
 * 'unknown'      not Android, or the check failed (show nothing).
 */
export type BatteryOptimizationState = 'restricted' | 'unrestricted' | 'unknown';

export async function getBatteryOptimizationState(): Promise<BatteryOptimizationState> {
  if (Platform.OS !== 'android') return 'unknown';
  try {
    return (await Battery.isBatteryOptimizationEnabledAsync()) ? 'restricted' : 'unrestricted';
  } catch {
    return 'unknown';
  }
}

/**
 * Open this app's page in the system settings, where "Battery" is one tap away.
 * The direct "ignore battery optimisation" request needs a permission Google
 * Play only grants to a few app categories, so we send the user to the page.
 */
export async function openAppBatterySettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch {
    // Nothing else to try; the card's steps still tell the user where to go.
  }
}
