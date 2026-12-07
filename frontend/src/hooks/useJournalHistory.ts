import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection, getDocFromServer, getDocsFromServer, doc, limit, onSnapshot, orderBy,
  query, startAfter, where, type DocumentData, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../services/firebase';
import type { JournalEntry } from '../types';
import { journalDayBounds, JOURNAL_PAGE_SIZE } from '../utils/journalHistoryDays';
import { toDate } from '../utils/moodMetrics';
import { logSanitizedClientError } from '../utils/safeClientLog';

type Cursor = QueryDocumentSnapshot<DocumentData>;
type History = {
  view: string;
  head: JournalEntry[];
  archive: JournalEntry[];
  cursor: Cursor | null;
  boundary: string | null;
  loading: boolean;
  error: string | null;
  paging: boolean;
  pageError: string | null;
  canLoadMore: boolean;
  stable: boolean;
  archiveLoaded: boolean;
};

const empty = (view: string, loading: boolean): History => ({
  view, loading, head: [], archive: [], cursor: null, boundary: null,
  error: null, paging: false, pageError: null, canLoadMore: false, stable: false, archiveLoaded: false,
});

const decode = (row: Cursor): JournalEntry => {
  const entry = row.data();
  return {
    id: row.id, userId: entry.userId, title: entry.title, content: entry.content,
    tags: entry.tags || [], activities: entry.activities || [], emotions: entry.emotions || [],
    date: toDate(entry.date) || new Date(), createdAt: toDate(entry.createdAt) || new Date(),
    updatedAt: toDate(entry.updatedAt) || new Date(), isPrivate: entry.isPrivate || false,
    mood: entry.mood, energy: entry.energy, stress: entry.stress, sleep: entry.sleep,
    aiSuggestions: entry.aiSuggestions || [], aiAnalysis: entry.aiAnalysis,
  };
};

export const useJournalHistory = (userId: string, day: string) => {
  const [attempt, setAttempt] = useState(0);
  const view = JSON.stringify([userId, day, attempt]);
  const [current, setCurrent] = useState<History>(() => empty(view, Boolean(userId)));
  // Never render a previous date or account while React restarts the listener.
  const active = useMemo(() => current.view === view ? current : empty(view, Boolean(userId)), [current, view, userId]);
  const generation = useRef<{ boundary: string | null; epoch: number; busy: boolean } | null>(null);
  const base = useMemo(() => {
    if (!userId) return null;
    const journal = collection(db, 'journalEntries');
    const owner = where('userId', '==', userId);
    if (!day) return query(journal, owner, orderBy('createdAt', 'desc'));
    const bounds = journalDayBounds(day);
    return bounds ? query(journal, owner, where('date', '>=', bounds.start),
      where('date', '<', bounds.end), orderBy('date', 'desc')) : null;
  }, [userId, day]);

  useEffect(() => {
    if (!base) {
      setCurrent({ ...empty(view, false), error: userId ? 'Elige una fecha válida.' : null });
      return;
    }
    const scope = { boundary: null as string | null, epoch: 0, busy: false };
    generation.current = scope;
    const unsubscribe = onSnapshot(query(base, limit(JOURNAL_PAGE_SIZE)), { includeMetadataChanges: true }, snapshot => {
      if (generation.current !== scope) return;

      // A local serverTimestamp write has no usable stable cursor until confirmed.
      const stable = !snapshot.metadata.hasPendingWrites && !snapshot.metadata.fromCache;
      const tail = stable ? snapshot.docs[snapshot.docs.length - 1] ?? null : null;
      const boundary = stable ? JSON.stringify(snapshot.docs.map(row => row.id)) : scope.boundary;
      if (scope.boundary !== boundary) {
        scope.boundary = boundary;
        scope.epoch++;
        scope.busy = false;
      }
      setCurrent(previous => {
        const keepArchive = previous.view === view && previous.boundary === boundary;
        const hasArchive = keepArchive && previous.archiveLoaded;
        return {
          ...empty(view, false), head: snapshot.docs.map(decode), boundary, stable, archiveLoaded: hasArchive,
          archive: keepArchive ? previous.archive : [],
          cursor: hasArchive ? previous.cursor : tail,
          canLoadMore: hasArchive ? previous.canLoadMore : snapshot.size === JOURNAL_PAGE_SIZE,
          paging: keepArchive && previous.paging,
          pageError: keepArchive ? previous.pageError : null,
        };
      });
    }, error => {
      if (generation.current !== scope) return;
      scope.epoch++;
      scope.busy = false;
      logSanitizedClientError('Journal history listener failed', error);
      setCurrent({ ...empty(view, false), error: day ? 'No pudimos consultar esta fecha.' : 'No pudimos cargar el diario.' });
    });
    return () => {
      if (generation.current === scope) generation.current = null;
      unsubscribe();
    };
  }, [base, day, userId, view]);

  const loadMore = useCallback(async () => {
    const scope = generation.current;
    if (!scope || scope.busy || !base || !active.stable || !active.cursor || !active.canLoadMore || active.boundary !== scope.boundary) return;
    const epoch = scope.epoch;
    const isCurrent = () => generation.current === scope && scope.epoch === epoch;
    scope.busy = true;
    setCurrent(old => old.view === view ? { ...old, paging: true, pageError: null } : old);
    try {
      const page = await getDocsFromServer(query(base, startAfter(active.cursor), limit(JOURNAL_PAGE_SIZE)));
      if (!isCurrent()) return;
      setCurrent(old => old.view === view ? {
        ...old, archiveLoaded: true, archive: [...new Map([...old.archive, ...page.docs.map(decode)].map(entry => [entry.id, entry])).values()],
        cursor: page.docs[page.docs.length - 1] ?? null, canLoadMore: page.size === JOURNAL_PAGE_SIZE, paging: false,
      } : old);
    } catch (error) {
      if (!isCurrent()) return;
      logSanitizedClientError('Journal history pagination failed', error);
      setCurrent(old => old.view === view ? { ...old, paging: false, pageError: 'No se pudieron cargar más entradas. Inténtalo de nuevo.' } : old);
    } finally {
      if (isCurrent()) scope.busy = false;
    }
  }, [active, base, view]);

  const forgetArchived = useCallback((entryId: string) => {
    setCurrent(old => old.view === view ? { ...old, archive: old.archive.filter(entry => entry.id !== entryId) } : old);
  }, [view]);

  const refreshArchived = useCallback(async (entryId: string) => {
    if (!active.archive.some(entry => entry.id === entryId)) return;
    try {
      const snapshot = await getDocFromServer(doc(db, 'journalEntries', entryId));
      if (!snapshot.exists() || snapshot.data().userId !== userId) {
        forgetArchived(entryId);
        return;
      }
      const renewed = decode(snapshot);
      setCurrent(old => old.view === view ? {
        ...old, archive: old.archive.map(entry => entry.id === entryId ? renewed : entry),
      } : old);
    } catch (error) {
      logSanitizedClientError('Archived journal refresh failed', error);
      setCurrent(old => old.view === view ? {
        ...old, pageError: 'No se pudo refrescar la entrada. Puedes recargar el historial.',
      } : old);
    }
  }, [active.archive, forgetArchived, userId, view]);

  const entries = useMemo(() => {
    const recentIds = new Set(active.head.map(entry => entry.id));
    return [...active.head, ...active.archive.filter(entry => !recentIds.has(entry.id))];
  }, [active.head, active.archive]);
  return {
    ...active, entries, loadMore, forgetArchived, refreshArchived,
    retry: () => setAttempt(value => value + 1),
  };
};
