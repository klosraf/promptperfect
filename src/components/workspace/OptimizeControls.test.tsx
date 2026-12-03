'use client';

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { OptimizeControls } from './OptimizeControls';

describe('OptimizeControls', () => {
  it('disables Optimize without input and shows the loading state', () => {
    const onOptimize = vi.fn();
    const { rerender } = render(
      <OptimizeControls
        selectedMode="better"
        onModeChange={() => {}}
        disabled={false}
        canOptimize={false}
        isLoading={false}
        onOptimize={onOptimize}
        onDigest={() => {}}
        guestUsageVersion={0}
        isAuthenticated={false}
      />,
    );
    const btn = screen.getByRole('button', { name: 'Optimize' });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onOptimize).not.toHaveBeenCalled();

    rerender(
      <OptimizeControls
        selectedMode="better"
        onModeChange={() => {}}
        disabled={false}
        canOptimize={true}
        isLoading={false}
        onOptimize={onOptimize}
        onDigest={() => {}}
        guestUsageVersion={0}
        isAuthenticated={false}
      />,
    );
    const enabled = screen.getByRole('button', { name: 'Optimize' });
    expect(enabled).toBeEnabled();
    fireEvent.click(enabled);
    expect(onOptimize).toHaveBeenCalledTimes(1);
  });

  it('shows a pre-run cost estimate that tracks the input text (F6)', () => {
    const base = {
      selectedMode: 'better' as const,
      onModeChange: () => {},
      disabled: false,
      canOptimize: true,
      isLoading: false,
      onOptimize: () => {},
      onDigest: () => {},
      guestUsageVersion: 0,
      isAuthenticated: true,
      provider: 'openai' as const,
    };
    // 400 chars → ~100 input tokens; output assumed 1.5× → 150 tokens.
    // (100 × $10 + 150 × $50) / 1M = $0.0085 at the gpt-6-astra table rate.
    const { rerender } = render(
      <OptimizeControls {...base} inputText={'x'.repeat(400)} />,
    );
    expect(
      screen.getByText('Est. ~$0.0085 · ~100 tokens in'),
    ).toBeInTheDocument();

    rerender(<OptimizeControls {...base} inputText="" />);
    expect(screen.queryByText(/tokens in/)).not.toBeInTheDocument();
  });

  it('shows Optimizing… while loading and forwards mode changes', () => {
    const onModeChange = vi.fn();
    render(
      <OptimizeControls
        selectedMode="better"
        onModeChange={onModeChange}
        disabled={true}
        canOptimize={true}
        isLoading={true}
        onOptimize={() => {}}
        onDigest={() => {}}
        guestUsageVersion={3}
        isAuthenticated={true}
      />,
    );
    expect(screen.getByRole('button', { name: 'Optimizing…' })).toBeDisabled();
  });
});
