import { db } from '../config';
import { links, TagDefinition, TAGS } from '../data';
import { get, ref, update } from 'firebase/database';
import { useCallback, useEffect, useMemo, useState } from 'react';

export interface AppConfig {
  schoolYear: string;
  programOfStudiesPDF: string;
  tags: TagDefinition[];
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

const DEFAULT_CONFIG: AppConfig = {
  schoolYear: links.schoolYear,
  programOfStudiesPDF: links.programOfStudiesPDF,
  tags: [...TAGS],
};

export const useAppConfig = () => {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);

  useEffect(() => {
    let cancelled = false;
    get(ref(db, 'config'))
      .then((snapshot) => {
        if (cancelled || !snapshot.exists()) return;
        const remote = snapshot.val() as Partial<AppConfig>;
        setConfig({
          schoolYear: remote.schoolYear?.trim() || DEFAULT_CONFIG.schoolYear,
          programOfStudiesPDF:
            remote.programOfStudiesPDF?.trim() ||
            DEFAULT_CONFIG.programOfStudiesPDF,
          tags: normalizeTags(remote.tags),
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
      const payload: AppConfig = {
        schoolYear: next.schoolYear?.trim() || config.schoolYear,
        programOfStudiesPDF:
          next.programOfStudiesPDF?.trim() || config.programOfStudiesPDF,
        tags: next.tags ? normalizeTags(next.tags) : config.tags,
        updatedAt: new Date().toISOString(),
        ...(updatedBy ? { updatedBy } : {}),
      };
      await update(ref(db, 'config'), payload);
      setConfig(payload);
    },
    [config.programOfStudiesPDF, config.schoolYear, config.tags]
  );

  return { config, tagIdToValue, updateAppConfig };
};
