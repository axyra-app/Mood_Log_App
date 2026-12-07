import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { createDeleteAccountHandler } from '../../api/delete-account.ts';
import { deleteUserOwnedData } from '../../api/_lib/accountDataDeletion.ts';
import {
  LEGACY_UID_OWNED_COLLECTIONS,
  USER_DATA_COLLECTIONS,
} from '../../src/utils/userDataCollections.ts';

test('authenticated account deletion removes its Firestore, Storage and Auth data only', { timeout: 60_000 }, async () => {
  const projectId = 'demo-mood-log-rules';
  const hosts = [
    process.env.FIREBASE_AUTH_EMULATOR_HOST,
    process.env.FIRESTORE_EMULATOR_HOST,
    process.env.FIREBASE_STORAGE_EMULATOR_HOST,
  ];
  assert.ok(hosts.every((host) => /^(?:127\.0\.0\.1|localhost):\d+$/.test(host ?? '')),
    'Run only with local Auth, Firestore and Storage emulators (npm run test:account-deletion).');
  assert.equal(process.env.STORAGE_EMULATOR_HOST, `http://${hosts[2]}`);

  const app = initializeApp({ projectId, storageBucket: `${projectId}.appspot.com` }, randomUUID());
  const auth = getAuth(app);
  const firestore = getFirestore(app);
  const bucket = getStorage(app).bucket();
  const identifiers = [];
  const cleanupDocuments = [];
  const cleanupFiles = [];

  const createAccount = async () => {
    const response = await fetch(`http://${hosts[0]}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: `${randomUUID()}@example.test`,
        password: randomUUID(),
        returnSecureToken: true,
      }),
    });
    assert.equal(response.status, 200, response.statusText);
    const { localId: uid, idToken } = await response.json();
    assert.ok(uid && idToken);
    identifiers.push(uid);
    return { uid, idToken };
  };

  const seed = async (uid) => {
    const documents = [
      ...USER_DATA_COLLECTIONS.map((collection) => [
        firestore.collection(collection).doc(randomUUID()),
        { userId: uid },
      ]),
      ...[...LEGACY_UID_OWNED_COLLECTIONS].map((collection) => [
        firestore.collection(collection).doc(randomUUID()),
        { uid },
      ]),
      ...['users', 'userSettings', 'aiUsage', 'dailyPushReminders'].map((collection) => [
        firestore.collection(collection).doc(uid),
        { testData: true },
      ]),
      [firestore.collection('users').doc(uid).collection('regression').doc('nested'), { testData: true }],
    ];
    const file = bucket.file(`users/${uid}/regression/sample.txt`);
    cleanupDocuments.push(...documents.map(([ref]) => ref));
    cleanupFiles.push(file);
    const batch = firestore.batch();
    for (const [ref, data] of documents) batch.set(ref, data);
    await batch.commit();
    await file.save('Synthetic data only', { resumable: false });
    return { refs: documents.map(([ref]) => ref), file };
  };

  try {
    const removed = await createAccount();
    const kept = await createAccount();
    const removedData = await seed(removed.uid);
    const keptData = await seed(kept.uid);
    const handler = createDeleteAccountHandler({
      getServices: async () => ({ auth, firestore, bucket }),
      deleteOwnedData: deleteUserOwnedData,
    });

    const response = await handler(new Request('http://localhost/api/delete-account', {
      method: 'POST',
      headers: { authorization: `Bearer ${removed.idToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ uid: kept.uid }),
    }));
    assert.equal(response.status, 200, response.statusText);
    assert.deepEqual(await response.json(), { success: true });

    for (const doc of await firestore.getAll(...removedData.refs)) {
      assert.equal(doc.exists, false, doc.ref.path);
    }
    for (const doc of await firestore.getAll(...keptData.refs)) {
      assert.equal(doc.exists, true, doc.ref.path);
    }
    assert.equal((await removedData.file.exists())[0], false);
    assert.equal((await keptData.file.exists())[0], true);
    assert.equal((await firestore.collection('accountDeletionRequests').doc(removed.uid).get()).exists, false);
    await assert.rejects(auth.getUser(removed.uid), { code: 'auth/user-not-found' });
    assert.equal((await auth.getUser(kept.uid)).uid, kept.uid);
  } finally {
    try {
      await Promise.all([
        ...cleanupDocuments.map((ref) => ref.delete()),
        ...cleanupFiles.map((file) => file.delete({ ignoreNotFound: true })),
        ...identifiers.map((uid) => firestore.collection('accountDeletionRequests').doc(uid).delete()),
        ...(identifiers.length ? [auth.deleteUsers(identifiers)] : []),
      ]);
    } finally {
      await deleteApp(app);
    }
  }
});
