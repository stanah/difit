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
