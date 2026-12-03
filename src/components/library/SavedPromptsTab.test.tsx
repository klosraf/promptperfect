'use client';

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SavedPromptsTab } from './SavedPromptsTab';
import type { SavedPromptRow, SavedPromptVersionRow } from '@/lib/library';

function row(over: Partial<SavedPromptRow> = {}): SavedPromptRow {
  return {
    id: 'r1',
    user_id: 'u1',
    title: 'My prompt',
    original_prompt: 'original text here',
    optimized_prompt: 'optimized text here',
    explanation: '',
    mode: 'better',
    provider: 'gemini',
    created_at: new Date().toISOString(),
    ...over,
  };
}

function version(over: Partial<SavedPromptVersionRow> = {}): SavedPromptVersionRow {
  return {
    id: 'v1',
    saved_prompt_id: 'r1',
    version: 1,
    title: 'My prompt',
    original_prompt: 'original text here',
    optimized_prompt: 'optimized text v1',
    explanation: 'Made the tone formal.',
    mode: 'specific',
    provider: 'openai',
    created_at: '2026-01-01T10:00:00.000Z',
    ...over,
  };
}

const BASE = {
  totalCount: 1,
  searchQuery: '',
  onSearchChange: () => {},
  modeFilter: 'all' as const,
  onModeFilterChange: () => {},
  loading: false,
  error: null,
  visibleRows: [row()],
  filteredCount: 1,
  hasMore: false,
  remainingCount: 0,
  onLoadMore: () => {},
  expandedId: null,
  onToggleExpand: () => {},
  onReoptimize: () => {},
  onRequestDelete: () => {},
  skeleton: <div data-testid="skeleton" />,
  emptyState: <div data-testid="empty" />,
};

describe('SavedPromptsTab', () => {
  it('renders rows with badges and expands details with actions', () => {
    const onToggleExpand = vi.fn();
    const onReoptimize = vi.fn();
    const onRequestDelete = vi.fn();
    render(
      <SavedPromptsTab
        {...BASE}
        onToggleExpand={onToggleExpand}
        onReoptimize={onReoptimize}
        onRequestDelete={onRequestDelete}
      />,
    );
    expect(screen.getByText('My prompt')).toBeInTheDocument();

    fireEvent.click(screen.getByText('My prompt'));
    expect(onToggleExpand).toHaveBeenCalledWith('r1');

    render(
      <SavedPromptsTab
        {...BASE}
        expandedId="r1"
        onToggleExpand={onToggleExpand}
        onReoptimize={onReoptimize}
        onRequestDelete={onRequestDelete}
      />,
    );
    fireEvent.click(screen.getByText('Re-optimize'));
    expect(onReoptimize).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Delete'));
    expect(onRequestDelete).toHaveBeenCalledWith('r1');
  });

  it('forwards search and mode filter changes', () => {
    const onSearchChange = vi.fn();
    const onModeFilterChange = vi.fn();
    render(
      <SavedPromptsTab
        {...BASE}
        onSearchChange={onSearchChange}
        onModeFilterChange={onModeFilterChange}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText('Search prompts…'), {
      target: { value: 'hello' },
    });
    expect(onSearchChange).toHaveBeenCalledWith('hello');
    fireEvent.click(screen.getByRole('button', { name: 'CoT' }));
    expect(onModeFilterChange).toHaveBeenCalledWith('cot');
  });

  it('renders loading, error, empty, no-match, and load-more states', () => {
    const { rerender } = render(<SavedPromptsTab {...BASE} loading={true} />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();

    rerender(<SavedPromptsTab {...BASE} error="boom" />);
    expect(screen.getByText('boom')).toBeInTheDocument();

    rerender(<SavedPromptsTab {...BASE} totalCount={0} visibleRows={[]} filteredCount={0} />);
    expect(screen.getByTestId('empty')).toBeInTheDocument();

    rerender(<SavedPromptsTab {...BASE} visibleRows={[]} filteredCount={0} />);
    expect(screen.getByText('No prompts match your filters')).toBeInTheDocument();
    expect(
      screen.getByText('Try a different search term or reset the mode filter.')
    ).toBeInTheDocument();

    const onLoadMore = vi.fn();
    rerender(
      <SavedPromptsTab
        {...BASE}
        hasMore={true}
        remainingCount={7}
        onLoadMore={onLoadMore}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /load more/i }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('renders the version timeline with a current head, summaries, and restore actions', () => {
    const theRow = row();
    const v1 = version();
    const v2 = version({
      id: 'v2',
      version: 2,
      optimized_prompt: 'optimized text v2',
      explanation: [
        'Optimized prompt v2',
        '---EXPLANATION---',
        'Clearer structure and an explicit deadline.',
        '---CHANGES---',
        '- [ADD] «a deadline» Added a delivery deadline',
      ].join('\n'),
      mode: 'better',
      provider: 'gemini',
      created_at: '2026-01-02T10:00:00.000Z',
    });
    const onRestoreVersion = vi.fn();
    render(
      <SavedPromptsTab
        {...BASE}
        visibleRows={[theRow]}
        expandedId="r1"
        versionsById={{ r1: [v1, v2] }}
        onRestoreVersion={onRestoreVersion}
      />,
    );

    // Timeline head is the live state.
    expect(screen.getByText('Current')).toBeInTheDocument();
    expect(screen.getByText('Versions')).toBeInTheDocument();

    // Entries render newest-first regardless of the order received.
    const v2El = screen.getByText('v2');
    const v1El = screen.getByText('v1');
    expect(v2El.compareDocumentPosition(v1El) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Per-version metadata (mode · provider) and change summaries.
    expect(screen.getByText('specific · openai')).toBeInTheDocument();
    expect(screen.getByText('Made the tone formal.')).toBeInTheDocument();
    expect(
      screen.getByText('Added: «a deadline» Added a delivery deadline'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(new Date(v2.created_at).toLocaleString(), { exact: false }),
    ).toBeInTheDocument();

    // Restore fires with the row and the exact version (v1 is the second button).
    const restoreButtons = screen.getAllByRole('button', { name: 'Restore' });
    expect(restoreButtons).toHaveLength(2);
    fireEvent.click(restoreButtons[1]!);
    expect(onRestoreVersion).toHaveBeenCalledTimes(1);
    expect(onRestoreVersion).toHaveBeenCalledWith(theRow, v1);
  });

  it('keeps the versions block fail-soft: loading state and unavailable hidden', () => {
    const { rerender } = render(
      <SavedPromptsTab {...BASE} expandedId="r1" versionsById={{}} />,
    );
    expect(screen.getByText('Loading…')).toBeInTheDocument();

    rerender(<SavedPromptsTab {...BASE} expandedId="r1" versionsById={{ r1: 'unavailable' }} />);
    expect(screen.queryByText('Versions')).not.toBeInTheDocument();
    expect(screen.queryByText('Current')).not.toBeInTheDocument();
  });
});
