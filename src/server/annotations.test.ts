import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { AnnotationLoader } from './annotations';

// Use vi.hoisted so mock fns are available in the hoisted vi.mock factory
const { mockExistsSync, mockReaddirSync, mockReadFileSync } = vi.hoisted(() => ({
  mockExistsSync: vi.fn(),
  mockReaddirSync: vi.fn(),
  mockReadFileSync: vi.fn(),
}));

vi.mock('fs', async (importOriginal) => {
  const actual = (await importOriginal()) as any;
  return {
    ...actual,
    default: {
      ...actual,
      existsSync: mockExistsSync,
      readdirSync: mockReaddirSync,
      readFileSync: mockReadFileSync,
    },
    existsSync: mockExistsSync,
    readdirSync: mockReaddirSync,
    readFileSync: mockReadFileSync,
  };
});

describe('AnnotationLoader', () => {
  let loader: AnnotationLoader;

  beforeEach(() => {
    loader = new AnnotationLoader('/test/repo');
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('validate()', () => {
    it('accepts valid annotation', () => {
      const data = {
        version: 1,
        context: { base: 'main', target: 'feat/branch' },
        files: {
          'src/index.ts': { reason: 'Added new entry point' },
        },
      };

      expect(AnnotationLoader.validate(data)).toBe(true);
    });

    it('rejects missing version', () => {
      const data = {
        context: { base: 'main', target: 'feat/branch' },
        files: {
          'src/index.ts': { reason: 'Added new entry point' },
        },
      };

      expect(AnnotationLoader.validate(data)).toBe(false);
    });

    it('rejects wrong version (e.g., 2)', () => {
      const data = {
        version: 2,
        context: { base: 'main', target: 'feat/branch' },
        files: {
          'src/index.ts': { reason: 'Added new entry point' },
        },
      };

      expect(AnnotationLoader.validate(data)).toBe(false);
    });

    it('rejects missing context', () => {
      const data = {
        version: 1,
        files: {
          'src/index.ts': { reason: 'Added new entry point' },
        },
      };

      expect(AnnotationLoader.validate(data)).toBe(false);
    });

    it('rejects missing files', () => {
      const data = {
        version: 1,
        context: { base: 'main', target: 'feat/branch' },
      };

      expect(AnnotationLoader.validate(data)).toBe(false);
    });

    it('rejects file annotation without reason', () => {
      const data = {
        version: 1,
        context: { base: 'main', target: 'feat/branch' },
        files: {
          'src/index.ts': { comments: [] },
        },
      };

      expect(AnnotationLoader.validate(data)).toBe(false);
    });
  });

  describe('load()', () => {
    it('returns null when .difit/annotations/ does not exist', () => {
      mockExistsSync.mockReturnValue(false);

      const result = loader.load('main', 'feat/branch');

      expect(result).toBeNull();
      expect(mockExistsSync).toHaveBeenCalledWith('/test/repo/.difit/annotations');
    });

    it('returns null when directory is empty', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue([]);

      const result = loader.load('main', 'feat/branch');

      expect(result).toBeNull();
    });

    it('loads and matches annotation by exact context', () => {
      const annotation = {
        version: 1,
        context: { base: 'main', target: 'feat/branch' },
        files: {
          'src/index.ts': { reason: 'New entry point' },
        },
      };

      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['review.json']);
      mockReadFileSync.mockReturnValue(JSON.stringify(annotation));

      const result = loader.load('main', 'feat/branch');

      expect(result).toEqual(annotation);
    });

    it('skips non-json files', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['readme.md', 'notes.txt']);

      const result = loader.load('main', 'feat/branch');

      expect(result).toBeNull();
      expect(mockReadFileSync).not.toHaveBeenCalled();
    });

    it('skips invalid json files with console warning', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['broken.json']);
      mockReadFileSync.mockReturnValue('{ not valid json');

      const result = loader.load('main', 'feat/branch');

      expect(result).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('broken.json'));
    });

    it('skips files that fail validation with console warning', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const invalidAnnotation = {
        version: 2,
        context: { base: 'main', target: 'feat/branch' },
        files: {},
      };

      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['invalid.json']);
      mockReadFileSync.mockReturnValue(JSON.stringify(invalidAnnotation));

      const result = loader.load('main', 'feat/branch');

      expect(result).toBeNull();
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('invalid.json'));
    });

    it('does not match when context differs', () => {
      const annotation = {
        version: 1,
        context: { base: 'develop', target: 'feat/other' },
        files: {
          'src/index.ts': { reason: 'New entry point' },
        },
      };

      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['review.json']);
      mockReadFileSync.mockReturnValue(JSON.stringify(annotation));

      const result = loader.load('main', 'feat/branch');

      expect(result).toBeNull();
    });

    it('matches by commit hash prefix (7+ chars)', () => {
      const annotation = {
        version: 1,
        context: {
          base: 'abc1234567890abcdef1234567890abcdef123456',
          target: 'def4567890abcdef1234567890abcdef12345678',
        },
        files: {
          'src/index.ts': { reason: 'New entry point' },
        },
      };

      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['review.json']);
      mockReadFileSync.mockReturnValue(JSON.stringify(annotation));

      const result = loader.load('abc1234', 'def4567');

      expect(result).toEqual(annotation);
    });

    it('prefers exact match over prefix match', () => {
      const prefixAnnotation = {
        version: 1,
        context: {
          base: 'abc1234567890abcdef1234567890abcdef123456',
          target: 'def4567890abcdef1234567890abcdef12345678',
        },
        files: {
          'src/index.ts': { reason: 'Prefix match' },
        },
      };

      const exactAnnotation = {
        version: 1,
        context: { base: 'abc1234', target: 'def4567' },
        files: {
          'src/index.ts': { reason: 'Exact match' },
        },
      };

      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['prefix.json', 'exact.json']);
      mockReadFileSync
        .mockReturnValueOnce(JSON.stringify(prefixAnnotation))
        .mockReturnValueOnce(JSON.stringify(exactAnnotation));

      const result = loader.load('abc1234', 'def4567');

      expect(result).toEqual(exactAnnotation);
      expect(result?.files['src/index.ts'].reason).toBe('Exact match');
    });
  });
});
