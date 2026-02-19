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
  requestedBase?: string,
  requestedTarget?: string,
): UseAnnotationsReturn {
  const [annotation, setAnnotation] = useState<AnnotationFile | null>(null);
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    if (!base || !target) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: reset state when props become undefined
      setAnnotation(null);
      return;
    }

    const params = new URLSearchParams({ base, target });
    if (requestedBase) params.set('requestedBase', requestedBase);
    if (requestedTarget) params.set('requestedTarget', requestedTarget);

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
  }, [base, target, requestedBase, requestedTarget]);

  const toggleVisibility = useCallback(() => {
    setIsVisible((prev) => !prev);
  }, []);

  return { annotation, isVisible, toggleVisibility };
}
