/**
 * The battery-optimisation card on the notifications screen (Samsung fix).
 * Restricted -> warning card whose button opens the app's system settings;
 * unrestricted -> green row; not Android -> nothing.
 */

import React from 'react';
import { Linking, Platform } from 'react-native';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';

const mockOptimized = jest.fn();
jest.mock('expo-battery', () => ({
  isBatteryOptimizationEnabledAsync: () => mockOptimized(),
}));

import { BatteryOptimizationCard } from '../components/BatteryOptimizationCard';
import { getBatteryOptimizationState } from '../lib/batteryOptimization';
import { palette } from '../constants/colors';

const t = palette.light;

describe('battery optimisation', () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    mockOptimized.mockReset();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });
  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  });

  it('shows the warning card and opens the app settings when optimised', async () => {
    mockOptimized.mockResolvedValue(true);
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    render(<BatteryOptimizationCard t={t} dark={false} />);
    await waitFor(() => expect(screen.getByTestId('battery-restricted')).toBeTruthy(), { timeout: 5000 });
    fireEvent.press(screen.getByText('فتح إعدادات البطارية'));
    expect(open).toHaveBeenCalled();
  });

  it('shows the green row when the app is exempt', async () => {
    mockOptimized.mockResolvedValue(false);
    render(<BatteryOptimizationCard t={t} dark={false} />);
    await waitFor(() => expect(screen.getByText('التطبيق يعمل في الخلفية')).toBeTruthy(), { timeout: 5000 });
  });

  it('is unknown off Android and when the check throws', async () => {
    mockOptimized.mockRejectedValue(new Error('no module'));
    expect(await getBatteryOptimizationState()).toBe('unknown');
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    mockOptimized.mockResolvedValue(true);
    expect(await getBatteryOptimizationState()).toBe('unknown');
  });
});
