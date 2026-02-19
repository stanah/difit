# AI Annotations Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Display AI-generated annotations (file-level reasons + inline comments) in difit's diff UI, loaded from `.difit/annotations/` JSON files.

**Architecture:** Server scans `.difit/annotations/` for JSON files, matches them to the current diff context using metadata inside each file, and exposes them via a new API endpoint. The React client fetches annotations when the diff context changes and renders them as file header banners and inline comments.

**Tech Stack:** TypeScript, Express, React 19, Vitest, Tailwind CSS, Lucide icons

**Design doc:** `docs/plans/2026-02-18-ai-annotations-design.md`

---

### Task 1: Annotation TypeScript Types

**Files:**

- Create: `src/types/annotations.ts`

**Step 1: Create the type definitions**

```typescript
import type { DiffSide } from './diff';

export interface AnnotationComment {
  line: number | [number, number];
  side: DiffSide; // 'new' | 'old'
  body: string;
}

export interface FileAnnotation {
  reason: string;
  comments?: AnnotationComment[];
}

export interface AnnotationContext {
  base: string;
  target: string;
  repository?: string;
}

export interface AnnotationFile {
  version: 1;
  context: AnnotationContext;
  summary?: string;
  files: Record<string, FileAnnotation>;
}

// API response shape
export interface AnnotationsResponse {
  annotation: AnnotationFile | null;
}
```

**Step 2: Verify types compile**

Run: `pnpm typecheck`
Expected: PASS (no new errors)

**Step 3: Commit**

```bash
git add src/types/annotations.ts
git commit -m "feat(types): add annotation type definitions"
```

---

### Task 2: JSON Schema File

**Files:**

- Create: `schemas/annotations-v1.json`

**Step 1: Create the JSON Schema**

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "$id": "https://difit.dev/schemas/annotations-v1.json",
  "title": "difit AI Annotation",
  "description": "AI-generated annotations for code diffs displayed in difit",
  "type": "object",
  "required": ["version", "context", "files"],
  "properties": {
    "version": {
      "const": 1,
      "description": "Schema version"
    },
    "context": {
      "type": "object",
      "required": ["base", "target"],
      "properties": {
        "base": {
          "type": "string",
          "description": "Base ref (branch name, commit hash, STAGED, WORKING)"
        },
        "target": {
          "type": "string",
          "description": "Target ref"
        },
        "repository": {
          "type": "string",
          "description": "Repository identifier (optional)"
        }
      },
      "additionalProperties": false
    },
    "summary": {
      "type": "string",
      "description": "Overall diff summary"
    },
    "files": {
      "type": "object",
      "additionalProperties": {
        "type": "object",
        "required": ["reason"],
        "properties": {
          "reason": {
            "type": "string",
            "description": "Why this file was changed/added"
          },
          "comments": {
            "type": "array",
            "items": {
              "type": "object",
              "required": ["line", "side", "body"],
              "properties": {
                "line": {
                  "oneOf": [
                    { "type": "number" },
                    {
                      "type": "array",
                      "items": { "type": "number" },
                      "minItems": 2,
                      "maxItems": 2
                    }
                  ],
                  "description": "Line number or [start, end] range"
                },
                "side": {
                  "enum": ["new", "old"],
                  "description": "Which diff side"
                },
                "body": {
                  "type": "string",
                  "description": "Comment text"
                }
              },
              "additionalProperties": false
            }
          }
        },
        "additionalProperties": false
      }
    }
  },
  "additionalProperties": false
}
```

**Step 2: Commit**

```bash
git add schemas/annotations-v1.json
git commit -m "feat(schema): add annotations-v1 JSON schema"
```

---

### Task 3: Server — Annotation Loader (Tests First)

**Files:**

- Create: `src/server/annotations.test.ts`
- Create: `src/server/annotations.ts`

**Step 1: Write the failing tests**

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { AnnotationFile } from '../types/annotations';

import { AnnotationLoader } from './annotations';

// Mock fs
vi.mock('fs', async (importOriginal) => {
  const actual = (await importOriginal()) as any;
  return {
    ...actual,
    existsSync: vi.fn(),
    readdirSync: vi.fn(),
    readFileSync: vi.fn(),
  };
});

describe('AnnotationLoader', () => {
  let loader: AnnotationLoader;
  let mockExistsSync: any;
  let mockReaddirSync: any;
  let mockReadFileSync: any;

  const validAnnotation: AnnotationFile = {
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

  beforeEach(async () => {
    loader = new AnnotationLoader('/test/repo');
    vi.clearAllMocks();

    const fs = await import('fs');
    mockExistsSync = fs.existsSync;
    mockReaddirSync = fs.readdirSync;
    mockReadFileSync = fs.readFileSync;
  });

  describe('validateAnnotation', () => {
    it('accepts valid annotation', () => {
      expect(AnnotationLoader.validate(validAnnotation)).toBe(true);
    });

    it('rejects missing version', () => {
      const invalid = { ...validAnnotation, version: undefined };
      expect(AnnotationLoader.validate(invalid)).toBe(false);
    });

    it('rejects wrong version', () => {
      const invalid = { ...validAnnotation, version: 2 };
      expect(AnnotationLoader.validate(invalid)).toBe(false);
    });

    it('rejects missing context', () => {
      const invalid = { ...validAnnotation, context: undefined };
      expect(AnnotationLoader.validate(invalid)).toBe(false);
    });

    it('rejects missing files', () => {
      const invalid = { ...validAnnotation, files: undefined };
      expect(AnnotationLoader.validate(invalid)).toBe(false);
    });

    it('rejects file annotation without reason', () => {
      const invalid = {
        ...validAnnotation,
        files: { 'a.ts': { comments: [] } },
      };
      expect(AnnotationLoader.validate(invalid)).toBe(false);
    });
  });

  describe('loadAnnotations', () => {
    it('returns null when .difit/annotations/ does not exist', () => {
      mockExistsSync.mockReturnValue(false);
      expect(loader.load('main', 'feat/auth')).toBeNull();
    });

    it('returns null when directory is empty', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue([]);
      expect(loader.load('main', 'feat/auth')).toBeNull();
    });

    it('loads and matches annotation by exact context', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['review.json']);
      mockReadFileSync.mockReturnValue(JSON.stringify(validAnnotation));

      const result = loader.load('main', 'feat/auth');
      expect(result).toEqual(validAnnotation);
    });

    it('skips non-json files', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['readme.md', 'review.json']);
      mockReadFileSync.mockReturnValue(JSON.stringify(validAnnotation));

      const result = loader.load('main', 'feat/auth');
      expect(result).toEqual(validAnnotation);
    });

    it('skips invalid json files with console warning', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['bad.json']);
      mockReadFileSync.mockReturnValue('not json');

      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const result = loader.load('main', 'feat/auth');
      expect(result).toBeNull();
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('skips files that fail validation with console warning', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['bad.json']);
      mockReadFileSync.mockReturnValue(JSON.stringify({ version: 99 }));

      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const result = loader.load('main', 'feat/auth');
      expect(result).toBeNull();
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('does not match when context differs', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['review.json']);
      mockReadFileSync.mockReturnValue(JSON.stringify(validAnnotation));

      const result = loader.load('develop', 'feat/other');
      expect(result).toBeNull();
    });

    it('matches by commit hash prefix (7+ chars)', () => {
      const annotation: AnnotationFile = {
        ...validAnnotation,
        context: { base: 'abc1234', target: 'def5678' },
      };
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['review.json']);
      mockReadFileSync.mockReturnValue(JSON.stringify(annotation));

      const result = loader.load('abc1234567890', 'def5678901234');
      expect(result).toEqual(annotation);
    });

    it('prefers exact match over prefix match', () => {
      const exact: AnnotationFile = {
        ...validAnnotation,
        context: { base: 'abc1234567890', target: 'def5678901234' },
        summary: 'exact',
      };
      const prefix: AnnotationFile = {
        ...validAnnotation,
        context: { base: 'abc1234', target: 'def5678' },
        summary: 'prefix',
      };
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['prefix.json', 'exact.json']);
      mockReadFileSync
        .mockReturnValueOnce(JSON.stringify(prefix))
        .mockReturnValueOnce(JSON.stringify(exact));

      const result = loader.load('abc1234567890', 'def5678901234');
      expect(result?.summary).toBe('exact');
    });
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/server/annotations.test.ts`
Expected: FAIL (module not found)

**Step 3: Write the implementation**

```typescript
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import type { AnnotationFile } from '../types/annotations.js';

const ANNOTATIONS_DIR = '.difit/annotations';
const MIN_HASH_PREFIX = 7;

export class AnnotationLoader {
  private repoPath: string;

  constructor(repoPath?: string) {
    this.repoPath = repoPath || process.cwd();
  }

  static validate(data: unknown): data is AnnotationFile {
    if (typeof data !== 'object' || data === null) return false;

    const obj = data as Record<string, unknown>;

    if (obj.version !== 1) return false;

    if (typeof obj.context !== 'object' || obj.context === null) return false;
    const ctx = obj.context as Record<string, unknown>;
    if (typeof ctx.base !== 'string' || typeof ctx.target !== 'string') return false;

    if (typeof obj.files !== 'object' || obj.files === null) return false;
    const files = obj.files as Record<string, unknown>;
    for (const fileAnnotation of Object.values(files)) {
      if (typeof fileAnnotation !== 'object' || fileAnnotation === null) return false;
      const fa = fileAnnotation as Record<string, unknown>;
      if (typeof fa.reason !== 'string') return false;
    }

    return true;
  }

  load(base: string, target: string): AnnotationFile | null {
    const dir = join(this.repoPath, ANNOTATIONS_DIR);
    if (!existsSync(dir)) return null;

    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    if (files.length === 0) return null;

    type Match = { annotation: AnnotationFile; priority: number };
    const matches: Match[] = [];

    for (const file of files) {
      try {
        const content = readFileSync(join(dir, file), 'utf-8');
        const parsed: unknown = JSON.parse(content);

        if (!AnnotationLoader.validate(parsed)) {
          console.warn(`[difit] Skipping invalid annotation file: ${file}`);
          continue;
        }

        const priority = this.matchPriority(parsed.context, base, target);
        if (priority > 0) {
          matches.push({ annotation: parsed, priority });
        }
      } catch (err) {
        console.warn(`[difit] Failed to read annotation file: ${file}`, err);
      }
    }

    if (matches.length === 0) return null;

    matches.sort((a, b) => b.priority - a.priority);
    return matches[0].annotation;
  }

  private matchPriority(
    context: { base: string; target: string },
    base: string,
    target: string,
  ): number {
    // Exact match: highest priority
    if (context.base === base && context.target === target) return 3;

    // Hash prefix match
    if (this.isHashPrefix(context.base, base) && this.isHashPrefix(context.target, target))
      return 2;

    // Reverse prefix match (annotation has full hash, query has prefix)
    if (this.isHashPrefix(base, context.base) && this.isHashPrefix(target, context.target))
      return 1;

    return 0;
  }

  private isHashPrefix(short: string, long: string): boolean {
    if (short.length < MIN_HASH_PREFIX) return false;
    return long.startsWith(short) || short.startsWith(long);
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/server/annotations.test.ts`
Expected: PASS

**Step 5: Run full test suite**

Run: `pnpm test`
Expected: PASS

**Step 6: Commit**

```bash
git add src/server/annotations.ts src/server/annotations.test.ts
git commit -m "feat(server): add annotation loader with validation and context matching"
```

---

### Task 4: Server — API Endpoint

**Files:**

- Modify: `src/server/server.ts`

**Step 1: Import AnnotationLoader and add endpoint**

Add import at the top of `server.ts` (after line 18):

```typescript
import { AnnotationLoader } from './annotations.js';
```

Initialize loader after `const parser` (after line 40):

```typescript
const annotationLoader = new AnnotationLoader(options.repoPath);
```

Add API endpoint before the `/api/comments` route (before line 284):

```typescript
app.get('/api/annotations', (req, res) => {
  const base = req.query.base as string | undefined;
  const target = req.query.target as string | undefined;

  if (!base || !target) {
    res.json({ annotation: null });
    return;
  }

  const annotation = annotationLoader.load(base, target);
  res.json({ annotation });
});
```

**Step 2: Verify types compile**

Run: `pnpm typecheck`
Expected: PASS

**Step 3: Verify build works**

Run: `pnpm build`
Expected: PASS

**Step 4: Commit**

```bash
git add src/server/server.ts
git commit -m "feat(server): add GET /api/annotations endpoint"
```

---

### Task 5: File Watcher — Watch `.difit/annotations/`

**Files:**

- Modify: `src/server/file-watcher.ts`

**Step 1: Add `.difit/annotations` to watch paths**

In `MODE_WATCH_CONFIGS` (lines 21-48), add `.difit/annotations` to `watchPaths` for modes that do file watching. Add it to `WORKING` and `DOT` modes since they already watch `.`:

For `DEFAULT` and `STAGED` modes that only watch `.git`, add `.difit/annotations` as an additional watch path:

```typescript
const MODE_WATCH_CONFIGS: Record<DiffMode, ModeWatchConfig> = {
  [DiffMode.DEFAULT]: {
    watchPaths: ['.git', '.difit/annotations'],
    ignore: ['.git/objects/**', '.git/refs/**', 'node_modules/**'],
  },
  [DiffMode.WORKING]: {
    watchPaths: ['.', '.git'],
    ignore: ['.git/objects/**', '.git/refs/**', 'node_modules/**'],
  },
  [DiffMode.STAGED]: {
    watchPaths: ['.git', '.difit/annotations'],
    ignore: ['.git/objects/**', '.git/refs/**'],
  },
  [DiffMode.DOT]: {
    watchPaths: ['.', '.git'],
    ignore: [
      '.git/objects/**',
      '.git/refs/**',
      '.git/FETCH_HEAD',
      '.git/ORIG_HEAD',
      '.git/logs/**',
      'node_modules/**',
    ],
  },
  [DiffMode.SPECIFIC]: {
    watchPaths: [], // No watching for specific commits
    ignore: [],
  },
};
```

Note: `WORKING` and `DOT` already watch `.` which includes `.difit/annotations/`. Only `DEFAULT` and `STAGED` need the explicit addition.

**Step 2: Run existing file watcher tests**

Run: `pnpm vitest run src/server/file-watcher.test.ts`
Expected: PASS (or adjust mocks if needed)

**Step 3: Commit**

```bash
git add src/server/file-watcher.ts
git commit -m "feat(watcher): watch .difit/annotations/ for live reload"
```

---

### Task 6: Client — useAnnotations Hook (Tests First)

**Files:**

- Create: `src/client/hooks/useAnnotations.test.ts`
- Create: `src/client/hooks/useAnnotations.ts`

**Step 1: Write the failing test**

```typescript
import { renderHook, waitFor } from '@testing-library/react';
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
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
    });

    const { result } = renderHook(() => useAnnotations('main', 'feat/auth'));

    await waitFor(() => {
      expect(result.current.annotation).toBeNull();
    });
  });

  it('toggles visibility', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ annotation: mockAnnotation }),
    });

    const { result } = renderHook(() => useAnnotations('main', 'feat/auth'));

    expect(result.current.isVisible).toBe(true);

    result.current.toggleVisibility();
    expect(result.current.isVisible).toBe(false);

    result.current.toggleVisibility();
    expect(result.current.isVisible).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/client/hooks/useAnnotations.test.ts`
Expected: FAIL (module not found)

**Step 3: Write the implementation**

```typescript
import { useState, useEffect, useCallback } from 'react';

import type { AnnotationFile, AnnotationsResponse } from '../../types/annotations';

export interface UseAnnotationsReturn {
  annotation: AnnotationFile | null;
  isVisible: boolean;
  toggleVisibility: () => void;
}

export function useAnnotations(
  base: string | undefined,
  target: string | undefined,
): UseAnnotationsReturn {
  const [annotation, setAnnotation] = useState<AnnotationFile | null>(null);
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    if (!base || !target) {
      setAnnotation(null);
      return;
    }

    const params = new URLSearchParams({ base, target });

    fetch(`/api/annotations?${params}`)
      .then((res) => {
        if (!res.ok) throw new Error('Failed to fetch annotations');
        return res.json() as Promise<AnnotationsResponse>;
      })
      .then((data) => {
        setAnnotation(data.annotation);
      })
      .catch((err) => {
        console.warn('[difit] Failed to load annotations:', err);
        setAnnotation(null);
      });
  }, [base, target]);

  const toggleVisibility = useCallback(() => {
    setIsVisible((prev) => !prev);
  }, []);

  return { annotation, isVisible, toggleVisibility };
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/client/hooks/useAnnotations.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/client/hooks/useAnnotations.ts src/client/hooks/useAnnotations.test.ts
git commit -m "feat(client): add useAnnotations hook"
```

---

### Task 7: Client — Wire Up Annotations in App.tsx

**Files:**

- Modify: `src/client/App.tsx`

**Step 1: Import hook and add state**

Add import (near other hook imports):

```typescript
import { useAnnotations } from './hooks/useAnnotations';
```

After the `useDiffComments` call (~line 100), add:

```typescript
const {
  annotation,
  isVisible: annotationsVisible,
  toggleVisibility: toggleAnnotations,
} = useAnnotations(diffData?.baseCommitish, diffData?.targetCommitish);
```

**Step 2: Pass annotations down to DiffViewer**

Find where `<DiffViewer>` is rendered and add props for annotation data and visibility. The exact location depends on the render section — add these new props:

```typescript
annotation={annotationsVisible ? annotation : null}
```

This will be used after the DiffViewer component is updated in Task 8.

**Step 3: Verify types compile**

Run: `pnpm typecheck`
Expected: May show warnings about unknown props (expected before Task 8)

**Step 4: Commit**

```bash
git add src/client/App.tsx
git commit -m "feat(client): wire useAnnotations hook into App"
```

---

### Task 8: Client — File Header Annotation Banner

**Files:**

- Create: `src/client/components/AnnotationBanner.tsx`
- Modify: `src/client/components/DiffViewerHeader.tsx`

**Step 1: Create AnnotationBanner component**

```tsx
import { Bot, ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';

interface AnnotationBannerProps {
  reason: string;
}

export const AnnotationBanner = ({ reason }: AnnotationBannerProps) => {
  const [isExpanded, setIsExpanded] = useState(true);

  return (
    <div className="border-b border-github-border bg-blue-950/30">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-2 px-5 py-2 text-left cursor-pointer bg-transparent border-none text-sm text-blue-300 hover:bg-blue-950/50 transition-colors"
      >
        {isExpanded ?
          <ChevronDown size={14} />
        : <ChevronRight size={14} />}
        <Bot size={14} className="text-blue-400" />
        <span className="text-xs font-medium text-blue-400 uppercase tracking-wide">
          AI annotation
        </span>
      </button>
      {isExpanded && (
        <div className="px-5 pb-3 pl-12 text-sm text-blue-200/80 leading-relaxed">{reason}</div>
      )}
    </div>
  );
};
```

**Step 2: Integrate into DiffViewer**

Modify `src/client/components/DiffViewer.tsx` to accept annotation data and render the banner.

Add to DiffViewerProps interface:

```typescript
fileAnnotation?: { reason: string; comments?: AnnotationComment[] } | null;
```

Add import:

```typescript
import type { AnnotationComment } from '../../types/annotations';
import { AnnotationBanner } from './AnnotationBanner';
```

In the render, after `<DiffViewerHeader ... />` (around line 335-342) and before the `{!isCollapsed && (` block, add:

```tsx
{
  !isCollapsed && fileAnnotation?.reason && <AnnotationBanner reason={fileAnnotation.reason} />;
}
```

**Step 3: Update App.tsx to pass fileAnnotation**

Where DiffViewer is rendered, compute the file annotation from the annotation data:

```typescript
fileAnnotation={annotation?.files[file.path] ?? null}
```

**Step 4: Verify types compile and build**

Run: `pnpm typecheck && pnpm build`
Expected: PASS

**Step 5: Commit**

```bash
git add src/client/components/AnnotationBanner.tsx src/client/components/DiffViewer.tsx src/client/App.tsx
git commit -m "feat(ui): add file header annotation banner"
```

---

### Task 9: Client — Inline AI Comments

**Files:**

- Create: `src/client/components/AnnotationInlineComment.tsx`
- Modify: `src/client/components/DiffChunk.tsx` (or `SideBySideDiffChunk.tsx`)

**Step 1: Create AnnotationInlineComment component**

```tsx
import { Bot } from 'lucide-react';

interface AnnotationInlineCommentProps {
  body: string;
}

export const AnnotationInlineComment = ({ body }: AnnotationInlineCommentProps) => {
  return (
    <div className="flex items-start gap-2 px-5 py-2 bg-blue-950/20 border-b border-blue-900/30 text-sm">
      <Bot size={14} className="text-blue-400 mt-0.5 shrink-0" />
      <span className="text-blue-200/80 leading-relaxed">{body}</span>
    </div>
  );
};
```

**Step 2: Integrate into diff chunk rendering**

This task requires careful integration with the existing DiffChunk and SideBySideDiffChunk components. The inline comments should appear below the matching line number.

Add `annotationComments` prop to the chunk components:

```typescript
annotationComments?: AnnotationComment[];
```

After rendering each line, check if there's a matching annotation comment for that line number and render `AnnotationInlineComment` below it.

The matching logic:

```typescript
const matchingAnnotation = annotationComments?.find((c) => {
  const lineNum = Array.isArray(c.line) ? c.line[0] : c.line;
  return lineNum === currentLineNumber && c.side === currentSide;
});
```

**Step 3: Thread annotation comments through DiffViewer → Chunk components**

Pass `fileAnnotation?.comments` from DiffViewer down to each chunk component, filtering by the line ranges that appear in each chunk.

**Step 4: Verify build**

Run: `pnpm typecheck && pnpm build`
Expected: PASS

**Step 5: Commit**

```bash
git add src/client/components/AnnotationInlineComment.tsx src/client/components/DiffChunk.tsx src/client/components/SideBySideDiffChunk.tsx src/client/components/DiffViewer.tsx
git commit -m "feat(ui): display inline AI annotation comments in diff chunks"
```

---

### Task 10: Client — Annotations Visibility Toggle

**Files:**

- Modify: `src/client/App.tsx` (header area)

**Step 1: Add toggle button in the header**

Find the header/toolbar area in App.tsx and add a toggle button for annotations visibility. Use the `Bot` icon from lucide-react:

```tsx
{
  annotation && (
    <button
      onClick={toggleAnnotations}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-all ${
        annotationsVisible ?
          'bg-blue-600/20 text-blue-300 border border-blue-500/30'
        : 'bg-github-bg-secondary text-github-text-muted border border-github-border'
      }`}
      title={annotationsVisible ? 'Hide AI annotations' : 'Show AI annotations'}
    >
      <Bot size={14} />
      AI
    </button>
  );
}
```

**Step 2: Verify build**

Run: `pnpm typecheck && pnpm build`
Expected: PASS

**Step 3: Commit**

```bash
git add src/client/App.tsx
git commit -m "feat(ui): add toggle button for AI annotations visibility"
```

---

### Task 11: Summary Panel

**Files:**

- Create: `src/client/components/AnnotationSummary.tsx`
- Modify: `src/client/App.tsx`

**Step 1: Create summary component**

```tsx
import { Bot, ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';

interface AnnotationSummaryProps {
  summary: string;
}

export const AnnotationSummary = ({ summary }: AnnotationSummaryProps) => {
  const [isExpanded, setIsExpanded] = useState(true);

  return (
    <div className="border-b border-blue-900/30 bg-blue-950/20">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-2 px-5 py-3 text-left cursor-pointer bg-transparent border-none text-sm text-blue-300 hover:bg-blue-950/40 transition-colors"
      >
        {isExpanded ?
          <ChevronDown size={14} />
        : <ChevronRight size={14} />}
        <Bot size={16} className="text-blue-400" />
        <span className="font-medium">AI Summary</span>
      </button>
      {isExpanded && (
        <div className="px-5 pb-4 pl-12 text-sm text-blue-200/80 leading-relaxed">{summary}</div>
      )}
    </div>
  );
};
```

**Step 2: Render in App.tsx**

Add the summary panel above the file list/diff area, only when annotation has a summary and annotations are visible:

```tsx
{
  annotationsVisible && annotation?.summary && <AnnotationSummary summary={annotation.summary} />;
}
```

**Step 3: Verify build**

Run: `pnpm typecheck && pnpm build`
Expected: PASS

**Step 4: Commit**

```bash
git add src/client/components/AnnotationSummary.tsx src/client/App.tsx
git commit -m "feat(ui): add AI annotation summary panel"
```

---

### Task 12: Integration Test — End to End

**Files:**

- Create: `src/server/annotations.integration.test.ts`

**Step 1: Write integration test**

```typescript
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';

import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import type { AnnotationFile } from '../types/annotations';

import { AnnotationLoader } from './annotations';

describe('AnnotationLoader integration', () => {
  const testDir = join(process.cwd(), '.test-annotations-tmp');
  const annotationsDir = join(testDir, '.difit', 'annotations');

  beforeEach(() => {
    mkdirSync(annotationsDir, { recursive: true });
  });

  afterEach(() => {
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true });
    }
  });

  it('loads annotation from real filesystem', () => {
    const annotation: AnnotationFile = {
      version: 1,
      context: { base: 'main', target: 'feat/test' },
      files: {
        'src/test.ts': { reason: 'test file' },
      },
    };

    writeFileSync(join(annotationsDir, 'test.json'), JSON.stringify(annotation));

    const loader = new AnnotationLoader(testDir);
    const result = loader.load('main', 'feat/test');

    expect(result).toEqual(annotation);
  });

  it('ignores invalid files and loads valid ones', () => {
    writeFileSync(join(annotationsDir, 'invalid.json'), '{ broken }');

    const valid: AnnotationFile = {
      version: 1,
      context: { base: 'main', target: 'feat/test' },
      files: { 'a.ts': { reason: 'works' } },
    };
    writeFileSync(join(annotationsDir, 'valid.json'), JSON.stringify(valid));

    const loader = new AnnotationLoader(testDir);
    const result = loader.load('main', 'feat/test');

    expect(result).toEqual(valid);
  });
});
```

**Step 2: Run integration test**

Run: `pnpm vitest run src/server/annotations.integration.test.ts`
Expected: PASS

**Step 3: Run full test suite**

Run: `pnpm test`
Expected: PASS

**Step 4: Run lint and typecheck**

Run: `pnpm lint && pnpm typecheck && pnpm knip`
Expected: PASS (fix any lint/knip issues)

**Step 5: Commit**

```bash
git add src/server/annotations.integration.test.ts
git commit -m "test: add annotation loader integration tests"
```

---

### Task 13: Final Verification

**Step 1: Full build check**

Run: `pnpm build`
Expected: PASS

**Step 2: Full test suite**

Run: `pnpm test`
Expected: PASS

**Step 3: Lint and quality checks**

Run: `pnpm lint && pnpm typecheck && pnpm knip`
Expected: PASS

**Step 4: Manual test**

Create a test annotation file:

```bash
mkdir -p .difit/annotations
```

Write a test annotation JSON file to `.difit/annotations/test.json` matching the current diff context, then start difit in dev mode:

```bash
pnpm dev
```

Verify:

- Annotation banner appears above the file diff
- Inline comments appear at the correct lines
- Toggle button shows/hides annotations
- Summary panel appears at the top
- Changing revision causes annotations to update
