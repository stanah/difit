import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { AnnotationFile } from '../../types/annotations';

import { useAnnotations } from './useAnnotations';

describe('useAnnotations', () => {
  const mockAnnotation: AnnotationFile = {
    version: 1,
    context: { base: 'main', target: 'feat/auth' },
    summary: 'Auth feature',
    files: {
      'src/auth.ts': {
        reason: 'New auth middleware',
        comments: [{ line: 10, side: 'new', body: 'Token check' }],
      },
    },
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns null when base/target are undefined', () => {
    const { result } = renderHook(() => useAnnotations(undefined, undefined));
    expect(result.current.annotation).toBeNull();
    expect(result.current.isVisible).toBe(true);
  });

  it('fetches annotations when base and target are provided', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ annotation: mockAnnotation }),
    });

    const { result } = renderHook(() => useAnnotations('main', 'feat/auth'));

    await waitFor(() => {
      expect(result.current.annotation).toEqual(mockAnnotation);
    });

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/annotations?base=main&target=feat%2Fauth'),
    );
  });

  it('returns null on fetch error', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false });

    const { result } = renderHook(() => useAnnotations('main', 'feat/auth'));

    // Wait for the effect to complete
    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalled();
    });

    expect(result.current.annotation).toBeNull();
  });

  it('toggles visibility', () => {
    const { result } = renderHook(() => useAnnotations(undefined, undefined));

    expect(result.current.isVisible).toBe(true);

    act(() => {
      result.current.toggleVisibility();
    });
    expect(result.current.isVisible).toBe(false);

    act(() => {
      result.current.toggleVisibility();
    });
    expect(result.current.isVisible).toBe(true);
  });
});
