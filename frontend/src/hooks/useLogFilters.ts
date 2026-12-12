import { useMemo, useState, useCallback } from 'react';
import type { FilterState, UnifiedEvent } from '../types/pulsetrace';

const INITIAL_FILTERS: FilterState = {
  search: '',
  severity: 'ALL',
  sourceIp: null,
  endpoint: null,
  statusOrProtocol: null,
  timeWindow: null,
};

export function useLogFilters(events: UnifiedEvent[], isPcap: boolean) {
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);

  const resetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
  }, []);

  const hasActiveFilters = useMemo(() => {
    return (
      filters.search.trim() !== '' ||
      filters.severity !== 'ALL' ||
      filters.sourceIp !== null ||
      filters.endpoint !== null ||
      filters.statusOrProtocol !== null ||
      filters.timeWindow !== null
    );
  }, [filters]);

  const { filteredEvents, filterDurationMs, regexError } = useMemo(() => {
    const start = performance.now();
    let regex: RegExp | null = null;
    let regexErr: string | null = null;
    const rawSearch = filters.search.trim();

    if (rawSearch.startsWith('/') && rawSearch.length > 2 && rawSearch.lastIndexOf('/') > 0) {
      const lastSlash = rawSearch.lastIndexOf('/');
      const pattern = rawSearch.slice(1, lastSlash);
      const flags = rawSearch.slice(lastSlash + 1) || 'i';
      try {
        regex = new RegExp(pattern, flags);
      } catch (e) {
        regexErr = e instanceof Error ? e.message : 'Invalid regex';
      }
    }

    const searchLower = !regex ? rawSearch.toLowerCase() : '';
    const hasSearch = rawSearch.length > 0 && !regexErr;
    const { severity, sourceIp, endpoint, statusOrProtocol, timeWindow } = filters;

    if (!hasActiveFilters) {
      return {
        filteredEvents: events,
        filterDurationMs: Math.round((performance.now() - start) * 10) / 10,
        regexError: regexErr,
      };
    }

    const out: UnifiedEvent[] = [];
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (severity !== 'ALL' && ev.severity !== severity) continue;
      if (sourceIp && ev.source !== sourceIp) continue;
      if (endpoint && ev.destination !== endpoint) continue;
      if (statusOrProtocol) {
        const val = isPcap ? ev.protocolOrMethod : ev.statusOrFlag;
        if (val !== statusOrProtocol) continue;
      }
      if (timeWindow && (ev.timestampMs < timeWindow.startMs || ev.timestampMs > timeWindow.endMs)) {
        continue;
      }
      if (hasSearch) {
        if (regex) {
          if (
            !regex.test(ev.raw) &&
            !regex.test(ev.source) &&
            !regex.test(ev.destination) &&
            !regex.test(ev.statusOrFlag)
          ) {
            continue;
          }
        } else {
          if (
            !ev.raw.toLowerCase().includes(searchLower) &&
            !ev.source.toLowerCase().includes(searchLower) &&
            !ev.destination.toLowerCase().includes(searchLower) &&
            !ev.statusOrFlag.toLowerCase().includes(searchLower)
          ) {
            continue;
          }
        }
      }
      out.push(ev);
    }

    return {
      filteredEvents: out,
      filterDurationMs: Math.round((performance.now() - start) * 10) / 10,
      regexError: regexErr,
    };
  }, [events, filters, hasActiveFilters, isPcap]);

  return {
    filters,
    setFilters,
    resetFilters,
    hasActiveFilters,
    filteredEvents,
    filterDurationMs,
    regexError,
  };
}
