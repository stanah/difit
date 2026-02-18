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
    if (typeof data !== 'object' || data === null) {
      return false;
    }

    const obj = data as Record<string, unknown>;

    // Check version === 1
    if (obj.version !== 1) {
      return false;
    }

    // Check context exists with base and target strings
    if (typeof obj.context !== 'object' || obj.context === null) {
      return false;
    }

    const context = obj.context as Record<string, unknown>;
    if (typeof context.base !== 'string' || typeof context.target !== 'string') {
      return false;
    }

    // Check files exists and is an object
    if (typeof obj.files !== 'object' || obj.files === null || Array.isArray(obj.files)) {
      return false;
    }

    // Check every file annotation has a reason string
    const files = obj.files as Record<string, unknown>;
    for (const fileAnnotation of Object.values(files)) {
      if (typeof fileAnnotation !== 'object' || fileAnnotation === null) {
        return false;
      }
      const fa = fileAnnotation as Record<string, unknown>;
      if (typeof fa.reason !== 'string') {
        return false;
      }
    }

    return true;
  }

  load(base: string, target: string): AnnotationFile | null {
    const annotationsPath = join(this.repoPath, ANNOTATIONS_DIR);

    // 1. Check if .difit/annotations/ exists
    if (!existsSync(annotationsPath)) {
      return null;
    }

    // 2. Read all .json files
    const entries = readdirSync(annotationsPath) as string[];
    const jsonFiles = entries.filter((f) => f.endsWith('.json'));

    if (jsonFiles.length === 0) {
      return null;
    }

    // 3. Parse, validate, and match each
    let bestMatch: AnnotationFile | null = null;
    let bestPriority = 0;

    for (const file of jsonFiles) {
      const filePath = join(annotationsPath, file);

      let data: unknown;
      try {
        const content = readFileSync(filePath, 'utf-8');
        data = JSON.parse(content);
      } catch {
        console.warn(`Skipping ${file}: invalid JSON`);
        continue;
      }

      if (!AnnotationLoader.validate(data)) {
        console.warn(`Skipping ${file}: failed validation`);
        continue;
      }

      // 4. Match against base/target with priority
      const priority = this.matchPriority(data.context, base, target);
      if (priority > bestPriority) {
        bestPriority = priority;
        bestMatch = data;
      }
    }

    // 5. Return best match or null
    return bestMatch;
  }

  private matchPriority(
    context: { base: string; target: string },
    base: string,
    target: string,
  ): number {
    // Exact match: priority 3
    if (context.base === base && context.target === target) {
      return 3;
    }

    // Hash prefix match (both base and target): priority 2
    if (this.isHashPrefix(base, context.base) && this.isHashPrefix(target, context.target)) {
      return 2;
    }

    // Reverse hash prefix match (annotation has short, query has long): priority 1
    if (this.isHashPrefix(context.base, base) && this.isHashPrefix(context.target, target)) {
      return 1;
    }

    return 0;
  }

  private isHashPrefix(short: string, long: string): boolean {
    if (short.length < MIN_HASH_PREFIX) {
      return false;
    }
    if (short.length >= long.length) {
      return false;
    }
    return long.startsWith(short);
  }
}
