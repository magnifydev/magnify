import { db } from '../config';
import { links, TagDefinition, TAGS } from '../data';
import { SchoolCalendar } from '../types';
import {
  findCalendarProblems,
  normalizeSchoolCalendar,
} from '../utils/schoolSchedule';
import { get, ref, update } from 'firebase/database';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface AppConfig {
  schoolYear: string;
  programOfStudiesPDF: string;
  tags: TagDefinition[];
  schoolCalendars: SchoolCalendar[];
  updatedAt?: string;
  updatedBy?: string;
}

const normalizeTags = (raw: unknown): TagDefinition[] => {
  if (!raw) return [...TAGS];
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'object'
    ? Object.values(raw as Record<string, unknown>)
    : [];
  const cleaned = list
    .filter((entry): entry is Partial<TagDefinition> =>
      Boolean(entry && typeof entry === 'object')
    )
    .map((entry) => {
      const id = String(entry.id ?? '')
        .trim()
        .toUpperCase();
      const label = String(entry.label ?? entry.value ?? '').trim();
      const value = String(entry.value ?? label).trim();
      return { id, label, value };
    })
    .filter((t) => t.id && t.label && t.value);
  return cleaned.length > 0 ? cleaned : [...TAGS];
};

const bySchoolYear = (a: SchoolCalendar, b: SchoolCalendar) =>
  a.schoolYear.localeCompare(b.schoolYear);

const readCalendars = (raw: unknown): SchoolCalendar[] =>
  Object.values(raw && typeof raw === 'object' ? raw : {})
    .map(normalizeSchoolCalendar)
    .filter((calendar) => findCalendarProblems(calendar).length === 0)
    .sort(bySchoolYear);

const DEFAULT_CONFIG: AppConfig = {
  schoolYear: links.schoolYear,
  programOfStudiesPDF: links.programOfStudiesPDF,
  tags: [...TAGS],
  schoolCalendars: [],
};

export const useAppConfig = () => {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const hasLocalWriteRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    get(ref(db, 'config'))
      .then((snapshot) => {
        if (cancelled || hasLocalWriteRef.current || !snapshot.exists()) return;
        const remote = snapshot.val() as Partial<AppConfig>;
        setConfig({
          schoolYear: remote.schoolYear?.trim() || DEFAULT_CONFIG.schoolYear,
          programOfStudiesPDF:
            remote.programOfStudiesPDF?.trim() ||
            DEFAULT_CONFIG.programOfStudiesPDF,
          tags: normalizeTags(remote.tags),
          schoolCalendars: readCalendars(remote.schoolCalendars),
          updatedAt: remote.updatedAt,
          updatedBy: remote.updatedBy,
        });
      })
      .catch(() => {
        // Fallback silently to bundled defaults
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const fullTitle = `Linn-Mar Magnify ${config.schoolYear} Program of Studies`;
    document.title = fullTitle;
    const metaTitle = document.querySelector('meta[name="title"]');
    if (metaTitle) metaTitle.setAttribute('content', fullTitle);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', fullTitle);
  }, [config.schoolYear]);

  const tagIdToValue = useMemo<Record<string, string>>(
    () => Object.fromEntries(config.tags.map((tag) => [tag.id, tag.value])),
    [config.tags]
  );

  const updateAppConfig = useCallback(
    async (
      next: Partial<
        Pick<AppConfig, 'schoolYear' | 'programOfStudiesPDF' | 'tags'>
      >,
      updatedBy?: string
    ) => {
      const payload: Partial<AppConfig> = {
        updatedAt: new Date().toISOString(),
        ...(updatedBy ? { updatedBy } : {}),
      };
      if (next.schoolYear !== undefined && next.schoolYear.trim()) {
        payload.schoolYear = next.schoolYear.trim();
      }
      if (
        next.programOfStudiesPDF !== undefined &&
        next.programOfStudiesPDF.trim()
      ) {
        payload.programOfStudiesPDF = next.programOfStudiesPDF.trim();
      }
      if (next.tags !== undefined) {
        payload.tags = normalizeTags(next.tags);
      }
      await update(ref(db, 'config'), payload);
      hasLocalWriteRef.current = true;
      setConfig((prev) => ({ ...prev, ...payload }));
    },
    []
  );

  const saveSchoolCalendar = useCallback(async (calendar: SchoolCalendar) => {
    await update(ref(db, 'config/schoolCalendars'), {
      [calendar.schoolYear]: calendar,
    });
    hasLocalWriteRef.current = true;
    setConfig((prev) => ({
      ...prev,
      schoolCalendars: [
        ...prev.schoolCalendars.filter(
          (c) => c.schoolYear !== calendar.schoolYear
        ),
        calendar,
      ].sort(bySchoolYear),
    }));
  }, []);

  const deleteSchoolCalendar = useCallback(async (schoolYear: string) => {
    await update(ref(db, 'config/schoolCalendars'), {
      [schoolYear]: null,
    });
    hasLocalWriteRef.current = true;
    setConfig((prev) => ({
      ...prev,
      schoolCalendars: prev.schoolCalendars.filter(
        (c) => c.schoolYear !== schoolYear
      ),
    }));
  }, []);

  return {
    config,
    tagIdToValue,
    updateAppConfig,
    saveSchoolCalendar,
    deleteSchoolCalendar,
  };
};
