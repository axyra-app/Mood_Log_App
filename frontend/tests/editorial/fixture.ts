import type { BrowserContext } from '@playwright/test';

const fixtures: Record<string, string> = {
  '/src/contexts/AuthContext.tsx': `
    const user = { uid: 'fixture-user', displayName: 'Persona ficticia', username: 'fixture', email: 'fixture@example.test' };
    const state = { user, loading: false, profileLoaded: true, logout: async () => {} };
    export const AuthProvider = ({children}) => children;
    export const useAuth = () => location.pathname === '/login' ? { ...state, user: null } : state;
    export const hasCurrentAdultEligibility = () => true;
  `,
  '/src/services/legalAcceptanceService.ts': `
    export const hasCurrentLegalAcceptance = async () => true;
    export const recordCurrentLegalAcceptance = async () => {};
  `,
  '/src/services/sensitiveDataConsentService.ts': `
    export const hasCurrentSensitiveSelfReportConsent = async () => true;
    export const grantSensitiveSelfReportConsent = async () => {};
    export const revokeSensitiveSelfReportConsent = async () => {};
  `,
  '/src/hooks/useJournal.ts': `
    const entries = JSON.parse(localStorage.getItem('editorial-journal-fixture') || '[]').map(entry =>
      ({...entry, date: new Date(entry.date), createdAt: new Date(entry.date), updatedAt: new Date(entry.date)}));
    const state = {entries, templates: [], loading: false, retryEntries: () => {}};
    export const useJournal = () => state;
  `,
  '/src/hooks/useJournalHistory.ts': `
    export const useJournalHistory = () => ({
      entries: JSON.parse(localStorage.getItem('editorial-journal-fixture') || '[]').map(entry =>
        ({...entry, date: new Date(entry.date), createdAt: new Date(entry.date), updatedAt: new Date(entry.date)})),
      loading: false, error: null, canLoadMore: false, paging: false, stable: true,
      pageError: null, loadMore: async () => {}, forgetArchived: () => {}, retry: () => {},
      refreshArchived: async () => {},
    });
  `,
  '/src/hooks/useMood.ts': `
    const now = new Date();
    const moodLogs = [7, 1, 10, 5, 3, 8, 2, 4, 6, 9].map((mood, index) => ({
      id: String(mood), mood, energy: 6, stress: 4, sleep: 8,
      createdAt: new Date(now.getTime() - (index + 1) * 60000), notes: 'Registro ficticio.'
    }));
    const state = {moodLogs, loading: false, getMoodTrend: () => 0, getMoodStreak: () => 1, getAverageMood: () => 5.5};
    export const useMood = () => state;
  `,
  '/src/components/DailyReminderSettings.tsx': `
    export default () => null;
  `,
};

export async function useEditorialFixture(context: BrowserContext, origin: string, reminder?: object, exportMethod?: 'password' | 'google') {
  await context.addInitScript(() => {
    // Browser-only persistence exercises a saved analysis across navigation
    // and reload without opening Auth, Firestore, subscriptions or Groq.
    if (localStorage.getItem('editorial-journal-fixture')) return;
    localStorage.setItem('editorial-journal-fixture', JSON.stringify([{
      id: 'entry-fixture', title: 'Una entrada ficticia', content: 'Hoy escribí una línea.',
      date: new Date().toISOString(), tags: ['Rutina'], activities: [], emotions: [], mood: 7,
      aiAnalysis: {
        summary: 'La entrada describe una pausa tranquila.',
        sentiment: 'positive', themes: ['Descanso', 'Rutina'],
        insights: ['Pudiste reservar tiempo para ti.'],
        recommendations: ['Puedes anotar qué te ayudó.'],
      },
    }]));
  });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (reminder && url.pathname === '/api/push-reminders' && route.request().method() === 'GET') {
      return route.fulfill({ json: reminder });
    }
    if (url.pathname.startsWith('/api/')) return route.abort();
    if (reminder && url.pathname === '/src/components/DailyReminderSettings.tsx') {
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace(/import\s*\{\s*auth\s*\}\s*from\s*"[^"]*services\/firebase\.ts[^"]*";?/,
        'const auth = { currentUser: { uid: "fixture-user", getIdToken: async () => "fixture-only" } };');
      if (body === source) throw Error('Could not isolate reminder authentication');
      return route.fulfill({ response, body });
    }
    const stub = fixtures[url.pathname];
    if (stub) return route.fulfill({ contentType: 'text/javascript', body: stub });
    if (url.pathname === '/src/pages/Settings.tsx') {
      // Feed the settings screen from a local snapshot. Leave its React UI
      // and style imports unchanged, and never mount reminder controls.
      const response = await route.fetch();
      const source = await response.text();
      let body = source.replace(/import\s*\{([^}]*)\}\s*from\s*("[^"]*firebase_firestore[^"]*")/g,
        (_, names: string, module: string) =>
          'import { ' + names.split(',').map(name => name.trim()).filter(name => name !== 'getDoc').join(', ') + ' } from ' + module);
      if (body === source) throw Error('Could not install the settings data fixture');
      if (exportMethod) {
        const updated = body.replace('const currentUser = auth.currentUser;',
          `const currentUser = { uid: 'fixture-user', providerData: [{ providerId: '${exportMethod === 'google' ? 'google.com' : 'password'}' }] };`);
        if (body === updated) throw Error('Could not install the settings provider fixture');
        body = updated;
      }
      return route.fulfill({ response, body: body + '\nconst getDoc = async () => ({ exists: () => true, data: () => ({ settings: {} }) });' });
    }
    return route.continue();
  });
}
