import { db } from '../config';
import { child, get, ref, remove, set } from 'firebase/database';
import { useCallback, useState } from 'react';

export interface AdminUserRecord {
  id: string;
  email: string;
  level: number;
}

/**
 * Firebase RTDB keys cannot contain `.`, `#`, `$`, `[`, `]`, or `/`.
 * Replacing `.` with `,` produces a deterministic, reversible key for emails.
 */
export const encodeAdminEmailKey = (email: string): string =>
  email.trim().toLowerCase().replace(/\./g, ',');

export const useAdmins = () => {
  const [admins, setAdmins] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    try {
      const snapshot = await get(ref(db, 'adminEmails'));
      if (!snapshot.exists()) {
        setAdmins([]);
        return;
      }
      const val = snapshot.val() as Record<
        string,
        { email?: string; level?: number }
      >;
      const list: AdminUserRecord[] = Object.entries(val)
        .filter(([, record]) => record?.email)
        .map(([id, record]) => ({
          id,
          email: record.email!.trim().toLowerCase(),
          level: record.level ?? 0,
        }))
        .sort((a, b) => b.level - a.level || a.email.localeCompare(b.email));
      setAdmins(list);
    } finally {
      setLoading(false);
    }
  }, []);

  const addAdmin = useCallback(
    async (email: string, level = 5) => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        throw new Error('Please enter a valid email address.');
      }
      const key = encodeAdminEmailKey(normalizedEmail);
      if (/[#$[\]/]/.test(key)) {
        throw new Error('Email contains characters invalid for database keys.');
      }
      await set(child(ref(db, 'adminEmails'), key), {
        email: normalizedEmail,
        level,
      });
      await loadAdmins();
    },
    [loadAdmins]
  );

  const removeAdmin = useCallback(async (admin: AdminUserRecord) => {
    await remove(child(ref(db, 'adminEmails'), admin.id));
    setAdmins((prev) => prev.filter((a) => a.id !== admin.id));
  }, []);

  return { admins, loading, loadAdmins, addAdmin, removeAdmin };
};
