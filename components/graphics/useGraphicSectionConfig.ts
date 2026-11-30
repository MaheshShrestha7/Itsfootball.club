'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clearSavedSectionConfig,
  defaultGraphicConfig,
  loadSavedSectionConfig,
  saveSectionConfig,
  type DeepPartial,
  type GraphicSectionConfig,
} from '@/lib/graphics';

/**
 * Manages GraphicSectionConfig state with optional localStorage persistence per club + generator.
 */
export function useGraphicSectionConfig(
  storageKey?: string,
  overrides?: DeepPartial<GraphicSectionConfig>,
) {
  // Memoize defaults on initial overrides JSON so re-renders don't reset state
  const overridesJson = JSON.stringify(overrides ?? null);
  const defaults = useMemo(
    () => defaultGraphicConfig(overridesJson !== 'null' ? (JSON.parse(overridesJson) as DeepPartial<GraphicSectionConfig>) : undefined),
    [overridesJson],
  );

  const [config, setConfigState] = useState<GraphicSectionConfig>(() =>
    loadSavedSectionConfig(storageKey, defaults),
  );

  useEffect(() => {
    setConfigState(loadSavedSectionConfig(storageKey, defaults));
  }, [storageKey, defaults]);

  const setConfig = useCallback(
    (next: GraphicSectionConfig | ((prev: GraphicSectionConfig) => GraphicSectionConfig)) => {
      setConfigState(prev => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        saveSectionConfig(storageKey, resolved);
        return resolved;
      });
    },
    [storageKey],
  );

  const resetConfig = useCallback(() => {
    clearSavedSectionConfig(storageKey);
    setConfigState(defaults);
  }, [storageKey, defaults]);

  return { config, setConfig, resetConfig };
}
