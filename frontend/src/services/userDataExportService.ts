import {
  browserPopupRedirectResolver,
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
} from 'firebase/auth';
import { auth } from './firebase';
import { apiUrl } from './apiUrl';
import {
  USER_DATA_COLLECTIONS,
  type DataExportCoverage,
  type ExportJsonValue,
} from '../utils/dataExport';

export interface UserDataExport {
  format: 'mood-log-user-data';
  formatVersion: 8;
  exportedAt: string;
  account: {
    uid: string;
    email: string | null;
    displayName: string | null;
  };
  coverage: DataExportCoverage;
  data: {
    profile: ExportJsonValue | null;
    userSettings: ExportJsonValue | null;
    aiUsage: ExportJsonValue | null;
    collections: Record<string, ExportJsonValue[]>;
    nestedDocuments: Array<{ path: string; data: ExportJsonValue }>;
    additionalRootDocuments: Array<{ path: string; data: ExportJsonValue }>;
  };
}

type ExportStreamRecord =
  | {
      type: 'metadata';
      format: 'mood-log-user-data';
      formatVersion: 8;
      exportedAt: string;
      account: UserDataExport['account'];
      coverage: DataExportCoverage;
    }
  | { type: 'document'; path: string; data: ExportJsonValue }
  | { type: 'end'; documentCount: number }
  | { type: 'error'; code: 'EXPORT_FAILED' };

const createEmptyCollections = (): Record<string, ExportJsonValue[]> =>
  Object.fromEntries(USER_DATA_COLLECTIONS.map((name) => [name, []]));

const parseExportStreamRecord = (line: string): ExportStreamRecord => {
  const record: unknown = JSON.parse(line);
  if (!record || typeof record !== 'object' || !('type' in record)) {
    throw new Error('El archivo de exportación está incompleto. Inténtalo de nuevo.');
  }
  return record as ExportStreamRecord;
};

export type ExportVerification = { method: 'password'; password: string } | { method: 'google' };

function getVerificationMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  switch (code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'No pudimos verificar la contraseña. Revísala e inténtalo de nuevo.';
    case 'auth/user-mismatch':
      return 'Selecciona la misma cuenta de Google con la que entraste a Mood Log.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Se canceló la verificación de Google. No se descargó nada.';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes e inténtalo de nuevo.';
    case 'auth/network-request-failed':
      return 'No pudimos conectar para verificar tu identidad. Revisa tu conexión.';
    case 'auth/too-many-requests':
      return 'Hubo muchos intentos. Espera un momento antes de volver a intentarlo.';
    default:
      return 'No pudimos verificar tu identidad. Vuelve a intentarlo.';
  }
}

export const exportUserData = async (
  userId: string,
  verification: ExportVerification,
  signal: AbortSignal,
  onVerified?: () => void,
): Promise<UserDataExport> => {
  const currentUser = auth.currentUser;
  const assertSameSession = () => {
    signal.throwIfAborted();
    if (!currentUser || currentUser.uid !== userId || auth.currentUser !== currentUser) {
      throw new Error('La sesión cambió. Inicia sesión nuevamente antes de exportar.');
    }
  };
  assertSameSession();
  if (!currentUser) throw new Error('Tu sesión terminó.');
  const providers = currentUser.providerData.map(({ providerId }) => providerId);

  try {
    if (verification.method === 'password' && currentUser.email && verification.password && providers.includes('password')) {
      await reauthenticateWithCredential(currentUser,
        EmailAuthProvider.credential(currentUser.email, verification.password));
    } else if (verification.method === 'google' && providers.includes('google.com')) {
      await reauthenticateWithPopup(currentUser, new GoogleAuthProvider(), browserPopupRedirectResolver);
    } else {
      throw new Error('No compatible');
    }
  } catch (error) {
    throw new Error(getVerificationMessage(error));
  }

  assertSameSession();
  const token = await currentUser.getIdToken(true);
  assertSameSession();
  onVerified?.();
  const response = await fetch(apiUrl('/api/user-data-export'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal,
  });
  if (!response.ok) {
    const errorBody: unknown = await response.json().catch(() => null);
    const errorMessage = errorBody && typeof errorBody === 'object' && 'error' in errorBody
      && typeof errorBody.error === 'string'
      ? errorBody.error
      : 'No se pudo preparar la exportación. Inténtalo de nuevo.';
    throw new Error(errorMessage);
  }
  if (!response.body) throw new Error('El navegador no pudo abrir la exportación. Inténtalo de nuevo.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const result: UserDataExport = {
    format: 'mood-log-user-data',
    formatVersion: 8,
    exportedAt: '',
    account: { uid: userId, email: null, displayName: null },
    coverage: {
      status: 'partial',
      includedFirestorePaths: [],
      notes: [],
      excluded: [],
    },
    data: {
      profile: null,
      userSettings: null,
      aiUsage: null,
      collections: createEmptyCollections(),
      nestedDocuments: [],
      additionalRootDocuments: [],
    },
  };
  let bufferedText = '';
  let documentCount = 0;
  let receivedMetadata = false;
  let receivedEnd = false;

  const processLine = (line: string) => {
    if (!line.trim()) return;
    const record = parseExportStreamRecord(line);
    if (record.type === 'error') {
      throw new Error('La exportación se interrumpió. Vuelve a intentarlo.');
    }
    if (record.type === 'metadata') {
      if (receivedMetadata || record.account.uid !== userId) {
        throw new Error('La exportación no coincide con la cuenta activa. Inicia sesión nuevamente.');
      }
      receivedMetadata = true;
      result.exportedAt = record.exportedAt;
      result.account = record.account;
      result.coverage = record.coverage;
      return;
    }
    if (record.type === 'document') {
      if (!receivedMetadata || receivedEnd) {
        throw new Error('El archivo de exportación está incompleto. Inténtalo de nuevo.');
      }
      documentCount += 1;
      const [collectionName, documentId, ...nestedPath] = record.path.split('/');
      if (!documentId || !collectionName) {
        throw new Error('El archivo contiene una ruta de documento no válida.');
      }
      if (collectionName === 'users' && documentId === userId && nestedPath.length === 0) {
        result.data.profile = record.data;
      } else if (collectionName === 'userSettings' && documentId === userId && nestedPath.length === 0) {
        result.data.userSettings = record.data;
      } else if (collectionName === 'aiUsage' && documentId === userId && nestedPath.length === 0) {
        result.data.aiUsage = record.data;
      } else if (nestedPath.length > 0) {
        result.data.nestedDocuments.push({ path: record.path, data: record.data });
      } else if (USER_DATA_COLLECTIONS.includes(collectionName as (typeof USER_DATA_COLLECTIONS)[number])) {
        result.data.collections[collectionName].push(record.data);
      } else {
        result.data.additionalRootDocuments.push({ path: record.path, data: record.data });
      }
      return;
    }
    if (record.type === 'end') {
      if (!receivedMetadata || receivedEnd || record.documentCount !== documentCount) {
        throw new Error('La exportación no terminó correctamente. Descarga una nueva copia.');
      }
      receivedEnd = true;
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bufferedText += decoder.decode(value, { stream: true });
      let newlineIndex = bufferedText.indexOf('\n');
      while (newlineIndex >= 0) {
        processLine(bufferedText.slice(0, newlineIndex));
        bufferedText = bufferedText.slice(newlineIndex + 1);
        newlineIndex = bufferedText.indexOf('\n');
      }
    }
    bufferedText += decoder.decode();
    if (bufferedText.trim()) processLine(bufferedText);
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }

  if (!receivedMetadata || !receivedEnd) {
    throw new Error('La exportación se interrumpió antes de completarse. Vuelve a intentarlo.');
  }
  assertSameSession();
  return result;
};
