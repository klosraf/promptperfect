'use client';

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ExplanationPanel } from './ExplanationPanel';

describe('ExplanationPanel post-run cost estimate (F6)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows the estimated cost next to the token delta when the provider is priced', () => {
    // original 400 chars → ~100 tokens; optimized 200 chars → ~50 tokens.
    // (100 × $10 + 50 × $50) / 1M = $0.0035 at the gpt-6-astra table rate.
    render(
      <ExplanationPanel
        explanation="Improved clarity and structure."
        original={'x'.repeat(400)}
        optimized={'y'.repeat(200)}
        provider="openai"
      />,
    );
    expect(screen.getByText(/Length: ≈100 → ≈50 tokens/)).toBeInTheDocument();
    expect(screen.getByText(/Cost ≈ \$0\.0035 \(est\.\)/)).toBeInTheDocument();
  });

  it('omits the cost when no provider is given', () => {
    render(
      <ExplanationPanel
        explanation="Improved clarity and structure."
        original={'x'.repeat(400)}
        optimized={'y'.repeat(200)}
      />,
    );
    expect(screen.getByText(/Length: ≈100 → ≈50 tokens/)).toBeInTheDocument();
    expect(screen.queryByText(/Cost ≈/)).not.toBeInTheDocument();
  });
});
