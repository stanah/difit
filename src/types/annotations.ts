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
