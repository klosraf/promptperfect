'use client';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AppSettingsPanel } from './AppSettingsPanel';
import type { Provider } from '@/lib/types';

function panelProps(overrides: Partial<React.ComponentProps<typeof AppSettingsPanel>> = {}) {
  return {
    open: true,
    onClose: vi.fn(),
    provider: 'gemini' as Provider,
    onProviderChange: vi.fn(),
    apiKey: '',
    onApiKeyChange: vi.fn(),
    onSaveSuccess: vi.fn(),
    ...overrides,
  };
}

describe('AppSettingsPanel prop synchronization (EGM E4)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('keeps typed key text across re-renders with unchanged props', () => {
    const props = panelProps();
    const { rerender } = render(<AppSettingsPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /OpenAI/ }));
    const input = screen.getByPlaceholderText('Paste your API key');
    fireEvent.change(input, { target: { value: 'sk-typed-123' } });
    expect(input).toHaveValue('sk-typed-123');
    rerender(<AppSettingsPanel {...props} />);
    expect(screen.getByPlaceholderText('Paste your API key')).toHaveValue(
      'sk-typed-123',
    );
  });

  it('resets local provider and key when the parent provider changes', () => {
    const props = panelProps();
    const { rerender } = render(<AppSettingsPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /OpenAI/ }));
    const input = screen.getByPlaceholderText('Paste your API key');
    fireEvent.change(input, { target: { value: 'sk-typed-123' } });

    rerender(<AppSettingsPanel {...props} provider="anthropic" />);
    // Local provider follows the parent: Anthropic button is active
    // (accent styling) and the key field resets to the stored value
    // for anthropic (empty storage -> empty).
    expect(screen.getByPlaceholderText('Paste your API key')).toHaveValue('');
    expect(
      screen.getByRole('button', { name: /Anthropic/ }).className,
    ).toContain('border-accent');
  });
});

describe('AppSettingsPanel model rates (F6)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows table rates, saves an override, and resets to defaults', () => {
    render(<AppSettingsPanel {...panelProps()} />);
    const geminiInput = screen.getByLabelText('Gemini 3.5 Flash input rate');
    expect(geminiInput).toHaveValue(1.5);
    expect(screen.getByLabelText('OpenAI GPT-6 Astra output rate')).toHaveValue(50);

    fireEvent.change(geminiInput, { target: { value: '2.25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save rates' }));
    expect(JSON.parse(localStorage.getItem('pp-model-rates') ?? '{}')).toEqual({
      'gemini-3.5-flash': { inputPerM: 2.25, outputPerM: 9 },
    });
    expect(screen.getByText('Rates saved.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    expect(localStorage.getItem('pp-model-rates')).toBeNull();
    expect(screen.getByLabelText('Gemini 3.5 Flash input rate')).toHaveValue(1.5);
  });

  it('rejects a negative rate without writing overrides', () => {
    render(<AppSettingsPanel {...panelProps()} />);
    fireEvent.change(screen.getByLabelText('Gemini 3.5 Flash input rate'), {
      target: { value: '-1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save rates' }));
    expect(screen.getByText('Rates must be numbers of 0 or more.')).toBeInTheDocument();
    expect(localStorage.getItem('pp-model-rates')).toBeNull();
  });
});

describe('AppSettingsPanel focus management (F11 / WCAG 2.4.11)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function sheetElement(): HTMLElement {
    const heading = screen.getByRole('heading', {
      name: 'AI Engine Settings',
    });
    return heading.parentElement?.parentElement as HTMLElement;
  }

  it('moves focus into the sheet when it opens', () => {
    const closed = panelProps({ open: false });
    const { rerender } = render(
      <>
        <button type="button">Open settings</button>
        <AppSettingsPanel {...closed} />
      </>,
    );
    const opener = screen.getByRole('button', { name: 'Open settings' });
    opener.focus();
    expect(document.activeElement).toBe(opener);

    rerender(
      <>
        <button type="button">Open settings</button>
        <AppSettingsPanel {...panelProps({ open: true })} />
      </>,
    );
    const sheet = sheetElement();
    expect(sheet.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(opener);
  });

  it('wraps Tab from the last focusable to the first', () => {
    render(<AppSettingsPanel {...panelProps()} />);
    const first = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByRole('button', { name: 'Save' });
    last.focus();
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
  });

  it('wraps Shift+Tab from the first focusable to the last', () => {
    render(<AppSettingsPanel {...panelProps()} />);
    const first = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByRole('button', { name: 'Save' });
    first.focus();
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('closes on Escape', () => {
    const props = panelProps();
    render(<AppSettingsPanel {...props} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('restores focus to the opener when it closes', () => {
    const { rerender } = render(
      <>
        <button type="button">Open settings</button>
        <AppSettingsPanel {...panelProps({ open: false })} />
      </>,
    );
    const opener = screen.getByRole('button', { name: 'Open settings' });
    opener.focus();
    rerender(
      <>
        <button type="button">Open settings</button>
        <AppSettingsPanel {...panelProps({ open: true })} />
      </>,
    );
    expect(document.activeElement).not.toBe(opener);
    rerender(
      <>
        <button type="button">Open settings</button>
        <AppSettingsPanel {...panelProps({ open: false })} />
      </>,
    );
    expect(document.activeElement).toBe(opener);
  });
});

describe('AppSettingsPanel BYOK boundary (ADR-0010)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('saves provider/model without sending api_key, and keeps the key local', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const props = panelProps();
    render(<AppSettingsPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /OpenAI/ }));
    fireEvent.change(screen.getByPlaceholderText('Paste your API key'), {
      target: { value: 'sk-local-only' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).not.toHaveProperty('api_key');
    expect(JSON.stringify(body)).not.toContain('sk-local-only');
    await waitFor(() =>
      expect(localStorage.getItem('promptperfect:apikey')).toContain('sk-local-only'),
    );
    expect(props.onApiKeyChange).toHaveBeenCalledWith('sk-local-only');
  });
});
