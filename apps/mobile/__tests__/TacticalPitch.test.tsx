import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { TacticalPitch, type PitchTeam } from '../components/TacticalPitch';

// The pitch does not read the theme; an empty object stands in for it.
const t = {} as never;

const team = (side: 'home' | 'away', prefix: string): PitchTeam => ({
  name: prefix,
  formation: '4-2-3-1',
  side,
  players: [
    { name: `${prefix}-gk`, position: 'حارس مرمى', shirtNumber: 1 },
    ...Array.from({ length: 10 }, (_, i) => ({
      name: `${prefix}-p${i + 2}`,
      position: null,
      shirtNumber: i + 2,
    })),
  ],
});

/** Names in the order they are laid out, top of the pitch first. */
function layoutOrder(): string[] {
  return screen
    .getAllByText(/^(home|away)-/)
    .map((n) => String(n.props.children));
}

describe('TacticalPitch', () => {
  it('puts each keeper on his own goal line: away at the top, home at the bottom', () => {
    render(<TacticalPitch t={t} home={team('home', 'home')} away={team('away', 'away')} />);
    const order = layoutOrder();
    // Away attacks down: keeper first, its striker last before the halfway line.
    expect(order[0]).toBe('away-gk');
    expect(order[10]).toBe('away-p11');
    // Home attacks up: its striker sits by the halfway line and its keeper is the
    // very last node, at the bottom edge — not on the halfway line (the reported bug).
    expect(order[11]).toBe('home-p11');
    expect(order[order.length - 1]).toBe('home-gk');
  });
});
