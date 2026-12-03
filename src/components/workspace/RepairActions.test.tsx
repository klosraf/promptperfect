'use client';

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RepairActions } from './RepairActions';
import type { Failure } from '@/lib/repair';

const FAILURES: Failure[] = [
  { kind: 'lint', detail: 'No output format is specified.' },
  {
    kind: 'unmatched-span',
    detail: 'Change 1 quotes «brand new wording», which is absent.',
  },
];

describe('RepairActions', () => {
  it('renders nothing when no failures are flagged', () => {
    const { container } = render(
      <RepairActions failures={[]} isRepairing={false} onRepair={() => {}} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the failure count, the details, and fires onRepair once per click', () => {
    const onRepair = vi.fn();
    render(
      <RepairActions
        failures={FAILURES}
        isRepairing={false}
        onRepair={onRepair}
      />,
    );
    const btn = screen.getByRole('button', {
      name: 'Repair flagged issues (2)',
    });
    expect(screen.getByText('No output format is specified.')).toBeTruthy();
    expect(
      screen.getByText('Change 1 quotes «brand new wording», which is absent.'),
    ).toBeTruthy();
    fireEvent.click(btn);
    expect(onRepair).toHaveBeenCalledTimes(1);
  });

  it('disables the button and shows the repairing state while a repair runs', () => {
    render(
      <RepairActions
        failures={FAILURES}
        isRepairing={true}
        onRepair={() => {}}
      />,
    );
    const btn = screen.getByRole('button', { name: 'Repairing…' });
    expect(btn).toBeDisabled();
  });

  it('surfaces a repair error as an alert', () => {
    render(
      <RepairActions
        failures={FAILURES}
        isRepairing={false}
        error="Provider unavailable"
        onRepair={() => {}}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'Provider unavailable',
    );
  });
});
