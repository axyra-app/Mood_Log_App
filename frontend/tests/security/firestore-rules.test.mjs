import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, beforeEach, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  deleteDoc,
  doc,
  getDocs,
  collection,
  getDoc,
  setLogLevel,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  query,
} from "firebase/firestore";
import { deleteObject, getBytes, ref, uploadBytes } from "firebase/storage";

const projectId = "demo-mood-log-rules";
const ownerId = "owner-a";
const otherUserId = "owner-b";
const validMoodLog = (userId, overrides = {}) => ({
  userId,
  mood: 4,
  energy: 5,
  stress: 3,
  sleep: 7,
  notes: "Test note",
  activities: ["reading"],
  emotions: ["calm"],
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});
const validJournalEntry = (userId, overrides = {}) => ({
  userId,
  title: "Test journal",
  content: "Private test entry",
  date: new Date(),
  tags: ["test"],
  activities: [],
  emotions: [],
  isPrivate: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});
const currentAdultEligibility = () => ({
  isAdult: true,
  version: "co-18plus-v1",
  attestedAt: new Date(),
});
const currentLegalAcceptance = () => ({
  termsVersion: "co-terms-draft-v2-sensitive-data",
  privacyNoticeVersion: "co-privacy-draft-v4-groq-retention",
  acceptedAt: new Date(),
});
const currentSensitiveConsent = (eventId) => ({
  version: "co-sensitive-selfreport-draft-v1",
  decision: "accepted",
  eventId,
  changedAt: new Date(),
});
setLogLevel("silent");

const environment = await initializeTestEnvironment({
  projectId,
  firestore: {
    rules: await readFile(new URL("../../../firebase/firestore.rules", import.meta.url), "utf8"),
  },
  storage: {
    host: "127.0.0.1",
    port: 9199,
    rules: await readFile(new URL("../../../firebase/storage.rules", import.meta.url), "utf8"),
  },
});

const authenticatedDb = (uid) => environment.authenticatedContext(uid).firestore();
const anonymousDb = () => environment.unauthenticatedContext().firestore();
const authenticatedStorage = (uid) =>
  environment.authenticatedContext(uid).storage("gs://demo-mood-log-rules.appspot.com");
const anonymousStorage = () =>
  environment.unauthenticatedContext().storage("gs://demo-mood-log-rules.appspot.com");

beforeEach(async () => {
  await environment.clearFirestore();
  await environment.clearStorage();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const uid of [ownerId, otherUserId]) {
      await setDoc(doc(db, `users/${uid}`), {
        role: "user",
        displayName: uid,
        adultEligibility: currentAdultEligibility(),
        legalAcceptance: currentLegalAcceptance(),
        sensitiveSelfReportConsent: currentSensitiveConsent(`sensitive-${uid}`),
      });
      await setDoc(doc(db, `sensitiveDataConsentEvents/sensitive-${uid}`), {
        userId: uid,
        version: "co-sensitive-selfreport-draft-v1",
        decision: "accepted",
        recordedAt: new Date(),
      });
    }
  });
});

after(async () => {
  await environment.cleanup();
});

test("a private profile allows only its owner to read and save a valid display name", async () => {
  const profilePath = `users/${ownerId}`;
  const ownProfile = doc(authenticatedDb(ownerId), profilePath);
  const otherProfile = doc(authenticatedDb(otherUserId), profilePath);
  await assertSucceeds(updateDoc(ownProfile, { displayName: "Mi apodo", updatedAt: serverTimestamp() }));
  const saved = (await assertSucceeds(getDoc(ownProfile))).data();
  assert.equal(saved.displayName, "Mi apodo");
  assert.equal(saved.adultEligibility.isAdult, true);
  assert.equal(saved.legalAcceptance.termsVersion, currentLegalAcceptance().termsVersion);
  await assertFails(updateDoc(ownProfile, { displayName: "x".repeat(121) }));
  await assertFails(updateDoc(ownProfile, { role: "admin" }));
  await assertFails(getDoc(otherProfile));
  await assertFails(updateDoc(otherProfile, { displayName: "Otro nombre" }));
  await assertFails(getDoc(doc(anonymousDb(), profilePath)));
});

test("an existing profile with old fields can change only its nickname without migrating the document", async () => {
  const uid = "legacy-nickname";
  const original = {
    email: "original@example.test",
    role: "user",
    displayName: "Nombre anterior",
    legacyField: { preserved: true },
    legalAcceptance: currentLegalAcceptance(),
    sensitiveSelfReportConsent: { oldFormat: true },
  };
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `users/${uid}`), original);
  });
  const profile = doc(authenticatedDb(uid), `users/${uid}`);
  await assertSucceeds(updateDoc(profile, { displayName: "Apodo nuevo", updatedAt: serverTimestamp() }));
  const saved = (await getDoc(profile)).data();
  const { updatedAt, ...fields } = saved;
  assert.ok(updatedAt);
  assert.deepEqual(fields, {
    ...original,
    displayName: "Apodo nuevo",
    legalAcceptance: { ...original.legalAcceptance, acceptedAt: saved.legalAcceptance.acceptedAt },
  });
  assert.equal(saved.legalAcceptance.acceptedAt.toMillis(), original.legalAcceptance.acceptedAt.getTime());

  for (const update of [
    { displayName: "   ", updatedAt: serverTimestamp() },
    { displayName: "x".repeat(121), updatedAt: serverTimestamp() },
    { displayName: "Otro", updatedAt: new Date(0) },
    { displayName: "Otro", email: "other@example.test", updatedAt: serverTimestamp() },
    { displayName: "Otro", role: "admin", updatedAt: serverTimestamp() },
    { displayName: "Otro", sensitiveSelfReportConsent: {}, updatedAt: serverTimestamp() },
  ]) await assertFails(updateDoc(profile, update));

  await assertFails(updateDoc(doc(authenticatedDb(otherUserId), `users/${uid}`), {
    displayName: "Otra cuenta", updatedAt: serverTimestamp(),
  }));
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `accountDeletionRequests/${uid}`), { requestedAt: new Date() });
  });
  await assertFails(updateDoc(profile, { displayName: "Bloqueado", updatedAt: serverTimestamp() }));
});

test("mood and journal documents are isolated to their owner", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "moodLogs/mood-a"), validMoodLog(ownerId));
    await setDoc(doc(db, "journalEntries/journal-a"), validJournalEntry(ownerId));
  });

  await assertSucceeds(getDoc(doc(authenticatedDb(ownerId), "moodLogs/mood-a")));
  await assertSucceeds(getDoc(doc(authenticatedDb(ownerId), "journalEntries/journal-a")));
  await assertSucceeds(getDocs(query(
    collection(authenticatedDb(ownerId), "moodLogs"),
    where("userId", "==", ownerId),
  )));
  await assertFails(getDoc(doc(authenticatedDb(otherUserId), "moodLogs/mood-a")));
  await assertFails(getDoc(doc(authenticatedDb(otherUserId), "journalEntries/journal-a")));
  await assertFails(getDoc(doc(anonymousDb(), "moodLogs/mood-a")));
  await assertFails(getDoc(doc(anonymousDb(), "journalEntries/journal-a")));
});

test("AI quota export is owner-readable while all client writes and collection listing stay denied", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `aiUsage/${ownerId}`), {
      day: "2026-11-20",
      count: 3,
      minuteBucket: 29_925_000,
      minuteCount: 2,
      updatedAt: new Date(),
    });
  });

  const ownerDb = authenticatedDb(ownerId);
  await assertSucceeds(getDoc(doc(ownerDb, `aiUsage/${ownerId}`)));
  await assertFails(getDoc(doc(authenticatedDb(otherUserId), `aiUsage/${ownerId}`)));
  await assertFails(getDoc(doc(anonymousDb(), `aiUsage/${ownerId}`)));
  await assertFails(getDocs(collection(ownerDb, "aiUsage")));
  await assertFails(setDoc(doc(ownerDb, `aiUsage/${ownerId}`), { count: 999 }));
  await assertFails(updateDoc(doc(ownerDb, `aiUsage/${ownerId}`), { count: 999 }));
  await assertFails(deleteDoc(doc(ownerDb, `aiUsage/${ownerId}`)));
});

test("personal records require both adult eligibility and current legal acceptance", async () => {
  const candidateId = "adult-candidate";
  const candidateDb = authenticatedDb(candidateId);
  const candidateStorage = authenticatedStorage(candidateId);
  const candidateFile = ref(candidateStorage, `users/${candidateId}/attachments/test.png`);

  await assertSucceeds(setDoc(doc(candidateDb, `users/${candidateId}`), {
    role: "user",
    displayName: "Candidate",
  }));
  await assertFails(setDoc(doc(candidateDb, "moodLogs/before-attestation"), validMoodLog(candidateId)));
  await assertFails(setDoc(doc(candidateDb, "journalEntries/before-attestation"), validJournalEntry(candidateId)));
  await assertFails(uploadBytes(candidateFile, new Uint8Array([1, 2, 3]), { contentType: "image/png" }));

  await assertSucceeds(updateDoc(doc(candidateDb, `users/${candidateId}`), {
    adultEligibility: {
      isAdult: true,
      version: "co-18plus-v1",
      attestedAt: serverTimestamp(),
    },
  }));
  await assertFails(setDoc(doc(candidateDb, "moodLogs/before-legal-acceptance"), validMoodLog(candidateId)));
  await assertFails(uploadBytes(candidateFile, new Uint8Array([1, 2, 3]), { contentType: "image/png" }));
  await assertFails(updateDoc(doc(candidateDb, `users/${candidateId}`), {
    legalAcceptance: currentLegalAcceptance(),
  }));

  await environment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), `users/${candidateId}`), {
      legalAcceptance: currentLegalAcceptance(),
    });
    await setDoc(doc(context.firestore(), "legalAcceptanceEvents/legal-event-a"), {
      userId: candidateId,
      termsVersion: "co-terms-draft-v2-sensitive-data",
      privacyNoticeVersion: "co-privacy-draft-v4-groq-retention",
      acceptedAt: new Date(),
    });
  });
  await assertFails(setDoc(doc(candidateDb, "moodLogs/before-sensitive-consent"), validMoodLog(candidateId)));
  await assertFails(updateDoc(doc(candidateDb, `users/${candidateId}`), {
    sensitiveSelfReportConsent: currentSensitiveConsent("forged-marker"),
  }));

  const malformedAttestationId = "adult-malformed-attestation";
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, `users/${malformedAttestationId}`), {
      role: "user",
      adultEligibility: {
        isAdult: true,
        version: "co-18plus-v1",
        attestedAt: "not-a-timestamp",
      },
      legalAcceptance: currentLegalAcceptance(),
      sensitiveSelfReportConsent: currentSensitiveConsent("malformed-attestation-consent"),
    });
    await setDoc(doc(db, "sensitiveDataConsentEvents/malformed-attestation-consent"), {
      userId: malformedAttestationId,
      version: "co-sensitive-selfreport-draft-v1",
      decision: "accepted",
      recordedAt: new Date(),
    });
  });
  const malformedDb = authenticatedDb(malformedAttestationId);
  const malformedStorage = authenticatedStorage(malformedAttestationId);
  await assertFails(setDoc(
    doc(malformedDb, "moodLogs/malformed-attestation"),
    validMoodLog(malformedAttestationId),
  ));
  await assertFails(uploadBytes(
    ref(malformedStorage, `users/${malformedAttestationId}/attachments/malformed.png`),
    new Uint8Array([1, 2, 3]),
    { contentType: "image/png" },
  ));

  await environment.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await updateDoc(doc(adminDb, `users/${candidateId}`), {
      sensitiveSelfReportConsent: currentSensitiveConsent("sensitive-event-a"),
    });
    await setDoc(doc(adminDb, "sensitiveDataConsentEvents/sensitive-event-a"), {
      userId: candidateId,
      version: "co-sensitive-selfreport-draft-v1",
      decision: "accepted",
      recordedAt: new Date(),
    });
  });

  await assertSucceeds(setDoc(doc(candidateDb, "moodLogs/after-attestation"), validMoodLog(candidateId)));
  await assertSucceeds(uploadBytes(candidateFile, new Uint8Array([1, 2, 3]), { contentType: "image/png" }));
  await assertSucceeds(getDoc(doc(candidateDb, "legalAcceptanceEvents/legal-event-a")));
  await assertSucceeds(getDoc(doc(candidateDb, "sensitiveDataConsentEvents/sensitive-event-a")));
  await assertFails(getDoc(doc(authenticatedDb(otherUserId), "legalAcceptanceEvents/legal-event-a")));
  await assertFails(getDoc(doc(authenticatedDb(otherUserId), "sensitiveDataConsentEvents/sensitive-event-a")));
  await assertFails(setDoc(doc(candidateDb, "legalAcceptanceEvents/client-event"), {
    userId: candidateId,
    termsVersion: "co-terms-draft-v2-sensitive-data",
    privacyNoticeVersion: "co-privacy-draft-v4-groq-retention",
    acceptedAt: new Date(),
  }));
  await assertFails(setDoc(doc(candidateDb, "sensitiveDataConsentEvents/client-event"), {
    userId: candidateId,
    version: "co-sensitive-selfreport-draft-v1",
    decision: "accepted",
    recordedAt: new Date(),
  }));
  await assertFails(updateDoc(doc(candidateDb, `users/${candidateId}`), {
    adultEligibility: { isAdult: false, version: "co-18plus-v1", attestedAt: new Date() },
  }));

  const staleAcceptanceId = "stale-acceptance-user";
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `users/${staleAcceptanceId}`), {
      role: "user",
      adultEligibility: currentAdultEligibility(),
      legalAcceptance: {
        ...currentLegalAcceptance(),
        termsVersion: "co-terms-draft-v0",
      },
    });
  });
  await assertFails(setDoc(
    doc(authenticatedDb(staleAcceptanceId), "moodLogs/stale-acceptance"),
    validMoodLog(staleAcceptanceId),
  ));

  const legacyId = "legacy-attestation-user";
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `users/${legacyId}`), {
      role: "user",
      adultEligibility: { isAdult: true, version: "co-17plus-v0", attestedAt: new Date() },
    });
  });
  await assertSucceeds(updateDoc(doc(authenticatedDb(legacyId), `users/${legacyId}`), {
    adultEligibility: {
      isAdult: true,
      version: "co-18plus-v1",
      attestedAt: serverTimestamp(),
    },
  }));
});

test("legacy profiles can save preferences without changing protected profile fields", async () => {
  const uid = 'legacy-settings-user';
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `users/${uid}`), {
      role: 'user', legacyField: 'preserve', settings: {},
    });
  });
  const profile = doc(authenticatedDb(uid), `users/${uid}`);
  await assertSucceeds(updateDoc(profile, { settings: { notifications: false }, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(profile, { settings: {}, role: 'admin', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(authenticatedDb(otherUserId), `users/${uid}`), { settings: {}, updatedAt: serverTimestamp() }));
  assert.equal((await getDoc(profile)).data().legacyField, 'preserve');
});

test("owners can create and update mood and journal documents without changing ownership", async () => {
  const ownerDb = authenticatedDb(ownerId);

  await assertSucceeds(setDoc(doc(ownerDb, "moodLogs/mood-a"), validMoodLog(ownerId)));
  await assertSucceeds(updateDoc(doc(ownerDb, "moodLogs/mood-a"), { mood: 5 }));
  await assertSucceeds(setDoc(doc(ownerDb, "journalEntries/journal-a"), validJournalEntry(ownerId)));
  await assertSucceeds(updateDoc(doc(ownerDb, "journalEntries/journal-a"), {
    content: "Updated private test entry",
  }));
  await assertSucceeds(deleteDoc(doc(ownerDb, "moodLogs/mood-a")));
  await assertSucceeds(deleteDoc(doc(ownerDb, "journalEntries/journal-a")));
});

test("revoking the sensitive-data consent blocks new writes but preserves access to remove saved records", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "moodLogs/revocation-record"), validMoodLog(ownerId));
    await setDoc(doc(db, "journalEntries/revocation-entry"), validJournalEntry(ownerId));
    await updateDoc(doc(db, `users/${ownerId}`), {
      sensitiveSelfReportConsent: {
        version: "co-sensitive-selfreport-draft-v1",
        decision: "revoked",
        eventId: "sensitive-revoked-owner-a",
        changedAt: new Date(),
      },
    });
    await setDoc(doc(db, "sensitiveDataConsentEvents/sensitive-revoked-owner-a"), {
      userId: ownerId,
      version: "co-sensitive-selfreport-draft-v1",
      decision: "revoked",
      recordedAt: new Date(),
    });
  });

  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "moodLogs/after-revocation"), validMoodLog(ownerId)));
  await assertFails(updateDoc(doc(ownerDb, "moodLogs/revocation-record"), { mood: 6 }));
  await assertFails(setDoc(doc(ownerDb, "journalEntries/after-revocation"), validJournalEntry(ownerId)));
  await assertFails(updateDoc(doc(ownerDb, "journalEntries/revocation-entry"), { content: "Changed" }));
  await assertSucceeds(getDoc(doc(ownerDb, "moodLogs/revocation-record")));
  await assertSucceeds(deleteDoc(doc(ownerDb, "moodLogs/revocation-record")));
  await assertSucceeds(deleteDoc(doc(ownerDb, "journalEntries/revocation-entry")));
});

test("a pending account deletion blocks new writes while preserving read access", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, `accountDeletionRequests/${ownerId}`), { requestedAt: new Date() });
    await setDoc(doc(db, `users/${ownerId}`), {
      role: "user",
      displayName: "Owner",
      adultEligibility: currentAdultEligibility(),
    });
    await setDoc(doc(db, `userSettings/${ownerId}`), { userId: ownerId, version: 1 });
    await setDoc(doc(db, "moodLogs/mood-a"), validMoodLog(ownerId));
    await setDoc(doc(db, "journalEntries/journal-a"), validJournalEntry(ownerId));
    await setDoc(doc(db, "notifications/notification-a"), {
      userId: ownerId,
      type: "general",
      title: "Test",
      message: "Test notification",
      isRead: false,
    });
    await setDoc(doc(db, "advancedReports/report-a"), { userId: ownerId, status: "ready" });
    await setDoc(doc(db, "statistics/stat-a"), { userId: ownerId, averageMood: 4 });
    await setDoc(doc(db, "reminders/reminder-a"), { userId: ownerId, title: "Test" });
  });

  const ownerDb = authenticatedDb(ownerId);
  await assertSucceeds(getDoc(doc(ownerDb, "moodLogs/mood-a")));
  await assertFails(updateDoc(doc(ownerDb, `users/${ownerId}`), { displayName: "Changed" }));
  await assertFails(updateDoc(doc(ownerDb, `userSettings/${ownerId}`), { version: 2 }));
  await assertFails(setDoc(doc(ownerDb, "moodLogs/mood-new"), validMoodLog(ownerId)));
  await assertFails(updateDoc(doc(ownerDb, "moodLogs/mood-a"), { mood: 6 }));
  await assertFails(setDoc(doc(ownerDb, "journalEntries/journal-new"), validJournalEntry(ownerId)));
  await assertFails(updateDoc(doc(ownerDb, "journalEntries/journal-a"), { content: "Changed" }));
  await assertFails(updateDoc(doc(ownerDb, "notifications/notification-a"), { isRead: true }));
  await assertFails(updateDoc(doc(ownerDb, "advancedReports/report-a"), { status: "changed" }));
  await assertFails(updateDoc(doc(ownerDb, "statistics/stat-a"), { averageMood: 5 }));
  await assertFails(updateDoc(doc(ownerDb, "reminders/reminder-a"), { title: "Changed" }));
  await assertFails(setDoc(doc(ownerDb, "accountDeletionRequests/another-marker"), { requestedAt: new Date() }));
});

test("mood logs reject scores outside 1 through 10", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "moodLogs/zero"), validMoodLog(ownerId, { mood: 0 })));
  await assertFails(setDoc(doc(ownerDb, "moodLogs/above-range"), validMoodLog(ownerId, { mood: 11 })));
});

test("mood logs reject non-integer and null scores", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "moodLogs/string"), validMoodLog(ownerId, { mood: "5" })));
  await assertFails(setDoc(doc(ownerDb, "moodLogs/null"), validMoodLog(ownerId, { mood: null })));
});

test("mood logs reject unexpected fields", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "moodLogs/unexpected-field"), validMoodLog(ownerId, {
    isAdmin: true,
  })));
});

test("mood logs reject oversized notes", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "moodLogs/oversized-notes"), validMoodLog(ownerId, {
    notes: "x".repeat(5001),
  })));
});

test("journal entries reject content above the configured limit", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "journalEntries/oversized"), validJournalEntry(ownerId, {
    content: "x".repeat(20001),
  })));
});

test("journal entries reject invalid optional scores", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "journalEntries/invalid-score"), validJournalEntry(ownerId, {
    mood: 0,
  })));
});

test("journal entries reject unexpected fields", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "journalEntries/unexpected-field"), validJournalEntry(ownerId, {
    isAdmin: true,
  })));
});

test("journal entries require a non-empty bounded title", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "journalEntries/empty-title"), validJournalEntry(ownerId, {
    title: "",
  })));
  await assertFails(setDoc(doc(ownerDb, "journalEntries/long-title"), validJournalEntry(ownerId, {
    title: "x".repeat(201),
  })));
});

test("journal entries require a Firestore timestamp for their date", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "journalEntries/string-date"), validJournalEntry(ownerId, {
    date: "2026-10-16",
  })));
});

test("journal entries require a boolean privacy flag", async () => {
  const ownerDb = authenticatedDb(ownerId);
  await assertFails(setDoc(doc(ownerDb, "journalEntries/string-privacy"), validJournalEntry(ownerId, {
    isPrivate: "true",
  })));
});

test("another account and anonymous users cannot write mood or journal data", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "moodLogs/mood-a"), validMoodLog(ownerId));
    await setDoc(doc(db, "journalEntries/journal-a"), validJournalEntry(ownerId));
  });

  const otherUserDb = authenticatedDb(otherUserId);
  const anonymous = anonymousDb();

  await assertFails(setDoc(doc(otherUserDb, "moodLogs/foreign-a"), validMoodLog(ownerId)));
  await assertSucceeds(setDoc(doc(otherUserDb, "moodLogs/own-a"), validMoodLog(otherUserId, { mood: 5 })));
  await assertFails(getDocs(query(
    collection(otherUserDb, "moodLogs"),
    where("userId", "==", ownerId),
  )));
  await assertFails(updateDoc(doc(otherUserDb, "moodLogs/mood-a"), { mood: 1 }));
  await assertFails(deleteDoc(doc(otherUserDb, "moodLogs/mood-a")));
  await assertFails(setDoc(doc(otherUserDb, "journalEntries/foreign-a"), validJournalEntry(ownerId)));
  await assertSucceeds(setDoc(doc(otherUserDb, "journalEntries/own-a"), validJournalEntry(otherUserId)));
  await assertFails(updateDoc(doc(otherUserDb, "journalEntries/journal-a"), { content: "Unauthorized" }));
  await assertFails(deleteDoc(doc(otherUserDb, "journalEntries/journal-a")));
  await assertFails(setDoc(doc(anonymous, "moodLogs/anonymous-a"), validMoodLog(ownerId, { mood: 5 })));
  await assertFails(setDoc(doc(anonymous, "journalEntries/anonymous-a"), validJournalEntry(ownerId)));
});

test("owners cannot transfer documents to another account", async () => {
  const ownedCollections = [
    "moodLogs",
    "journalEntries",
    "notifications",
    "advancedReports",
    "statistics",
    "reminders",
  ];

  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all(
      ownedCollections.map((collectionName) =>
        setDoc(doc(db, `${collectionName}/owned-document`), { userId: ownerId }),
      ),
    );
  });

  const ownerDb = authenticatedDb(ownerId);
  for (const collectionName of ownedCollections) {
    await assertFails(
      updateDoc(doc(ownerDb, `${collectionName}/owned-document`), { userId: otherUserId }),
    );
  }
});

test("legacy psychologist and persisted chat collections are denied", async () => {
  const ownerDb = authenticatedDb(ownerId);
  for (const collectionName of [
    "psychologists",
    "psychologistRatings",
    "patients",
    "appointments",
    "chatSessions",
    "chatMessages",
    "chats",
    "messages",
    "crisisAssessments",
    "crisisAlerts",
  ]) {
    await assertFails(setDoc(doc(ownerDb, `${collectionName}/legacy-document`), {
      userId: ownerId,
      role: "user",
    }));
  }
  await assertFails(setDoc(doc(ownerDb, "unknownCollection/document"), { userId: ownerId }));
});

test("users cannot assign or change their own privileged role", async () => {
  const ownerDb = authenticatedDb(ownerId);
  const otherUserDb = authenticatedDb(otherUserId);

  await assertSucceeds(updateDoc(doc(ownerDb, `users/${ownerId}`), {
    displayName: "Owner",
    email: null,
    location: "Bogota",
    bio: "A short profile bio",
  }));
  await assertSucceeds(updateDoc(doc(ownerDb, `users/${ownerId}`), {
    displayName: "Updated owner",
    settings: { theme: "dark" },
  }));
  await assertSucceeds(getDoc(doc(ownerDb, `users/${ownerId}`)));
  await assertFails(updateDoc(doc(ownerDb, `users/${ownerId}`), { role: "psychologist" }));
  await assertFails(updateDoc(doc(ownerDb, `users/${ownerId}`), { role: "admin" }));
  await assertFails(updateDoc(doc(ownerDb, `users/${ownerId}`), { unexpectedAdminFlag: true }));
  await assertFails(getDoc(doc(otherUserDb, `users/${ownerId}`)));
  await assertFails(getDoc(doc(anonymousDb(), `users/${ownerId}`)));
  await assertFails(setDoc(doc(otherUserDb, `users/${otherUserId}`), { role: "psychologist" }));
  await assertFails(setDoc(doc(otherUserDb, `users/${otherUserId}`), { displayName: "No role" }));
  await assertFails(setDoc(doc(anonymousDb(), `users/${ownerId}`), { role: "user" }));
  await assertFails(deleteDoc(doc(otherUserDb, `users/${ownerId}`)));
  await assertFails(deleteDoc(doc(ownerDb, `users/${ownerId}`)));
});

test("notification documents are owner-scoped and only read status can be updated", async () => {
  const ownerDb = authenticatedDb(ownerId);
  const otherUserDb = authenticatedDb(otherUserId);
  const notification = {
    userId: ownerId,
    type: "general",
    title: "Test notification",
    message: "Private notification",
    isRead: false,
    createdAt: new Date(),
  };
  const notificationRef = doc(ownerDb, "notifications/notification-a");

  await assertSucceeds(setDoc(notificationRef, notification));
  await assertSucceeds(getDoc(notificationRef));
  await assertSucceeds(updateDoc(notificationRef, { isRead: true, readAt: new Date() }));
  await assertFails(getDoc(doc(otherUserDb, "notifications/notification-a")));
  await assertFails(getDoc(doc(anonymousDb(), "notifications/notification-a")));
  await assertFails(updateDoc(notificationRef, { userId: otherUserId }));
  await assertFails(updateDoc(notificationRef, { message: "Changed content" }));
  await assertFails(setDoc(doc(otherUserDb, "notifications/foreign"), {
    ...notification,
    userId: ownerId,
  }));
  await assertFails(setDoc(doc(anonymousDb(), "notifications/anonymous"), notification));
  await assertSucceeds(deleteDoc(notificationRef));
});

test("user settings are limited to the signed-in user's document and schema", async () => {
  const ownerDb = authenticatedDb(ownerId);
  const otherUserDb = authenticatedDb(otherUserId);
  const settings = {
    userId: ownerId,
    notifications: { email: true },
    privacy: { profileVisibility: "private" },
    app: { theme: "auto" },
    moodLogging: { defaultMoodScale: 10 },
    version: 1,
  };

  await assertSucceeds(setDoc(doc(ownerDb, `userSettings/${ownerId}`), settings));
  await assertSucceeds(updateDoc(doc(ownerDb, `userSettings/${ownerId}`), {
    notifications: { push: false },
  }));
  await assertSucceeds(setDoc(doc(ownerDb, `userSettings/${ownerId}`), {
    notifications: { email: true },
    privacy: { profileVisibility: "private" },
    app: { theme: "auto" },
    moodLogging: { defaultMoodScale: 10 },
    version: 1,
    updatedAt: new Date(),
  }));
  await assertSucceeds(getDoc(doc(ownerDb, `userSettings/${ownerId}`)));
  await assertFails(getDoc(doc(otherUserDb, `userSettings/${ownerId}`)));
  await assertFails(getDoc(doc(anonymousDb(), `userSettings/${ownerId}`)));
  await assertFails(setDoc(doc(ownerDb, `userSettings/${otherUserId}`), {
    ...settings,
    userId: otherUserId,
  }));
  await assertFails(updateDoc(doc(ownerDb, `userSettings/${ownerId}`), {
    isAdmin: true,
  }));
  await assertFails(setDoc(doc(anonymousDb(), `userSettings/${ownerId}`), settings));
  await assertSucceeds(deleteDoc(doc(ownerDb, `userSettings/${ownerId}`)));
});

test("statistics can be created by their owner and cannot be accessed by another user", async () => {
  const ownerDb = authenticatedDb(ownerId);
  const otherUserDb = authenticatedDb(otherUserId);
  const statisticsRef = doc(ownerDb, "statistics/stat-a");

  await assertSucceeds(setDoc(statisticsRef, { userId: ownerId, averageMood: 4 }));
  await assertSucceeds(getDoc(statisticsRef));
  await assertSucceeds(updateDoc(statisticsRef, { averageMood: 5 }));
  await assertFails(getDoc(doc(otherUserDb, "statistics/stat-a")));
  await assertFails(deleteDoc(doc(otherUserDb, "statistics/stat-a")));
  await assertFails(getDoc(doc(anonymousDb(), "statistics/stat-a")));
  await assertFails(setDoc(doc(anonymousDb(), "statistics/anonymous"), { userId: ownerId }));
  await assertSucceeds(deleteDoc(statisticsRef));
});

test("advanced reports and reminders support owner-only CRUD operations", async () => {
  const ownerDb = authenticatedDb(ownerId);
  const otherUserDb = authenticatedDb(otherUserId);

  for (const collectionName of ["advancedReports", "reminders"]) {
    const ownerRef = doc(ownerDb, `${collectionName}/owner-document`);
    const foreignRef = doc(otherUserDb, `${collectionName}/owner-document`);

    await assertSucceeds(setDoc(ownerRef, { userId: ownerId, title: "Owner data" }));
    await assertSucceeds(getDoc(ownerRef));
    await assertSucceeds(updateDoc(ownerRef, { title: "Updated owner data" }));
    await assertFails(getDoc(foreignRef));
    await assertFails(setDoc(doc(otherUserDb, `${collectionName}/foreign-document`), {
      userId: ownerId,
    }));
    await assertFails(updateDoc(foreignRef, { title: "Unauthorized" }));
    await assertFails(deleteDoc(foreignRef));
    await assertFails(getDoc(doc(anonymousDb(), `${collectionName}/owner-document`)));
    await assertFails(setDoc(doc(anonymousDb(), `${collectionName}/anonymous-document`), {
      userId: ownerId,
    }));
    await assertSucceeds(deleteDoc(ownerRef));
  }
});

test("AI consent audit events are readable by their owner and server-managed", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "aiConsentEvents/consent-a"), {
      userId: ownerId,
      task: "chat",
      consentVersion: "co-ai-groq-v3-retention-and-location",
      agreedAt: new Date(),
    });
  });

  const ownerDb = authenticatedDb(ownerId);
  const eventRef = doc(ownerDb, "aiConsentEvents/consent-a");
  await assertSucceeds(getDoc(eventRef));
  await assertFails(getDoc(doc(authenticatedDb(otherUserId), "aiConsentEvents/consent-a")));
  await assertFails(setDoc(doc(ownerDb, "aiConsentEvents/client-write"), {
    userId: ownerId,
    task: "chat",
    consentVersion: "co-ai-groq-v3-retention-and-location",
  }));
  await assertFails(updateDoc(eventRef, { task: "journal-analysis" }));
  await assertFails(deleteDoc(eventRef));
});

test("journal templates and prompts are readable only by authenticated users", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "journalTemplates/template-a"), { title: "Template" });
    await setDoc(doc(db, "journalPrompts/prompt-a"), { title: "Prompt" });
  });

  for (const documentPath of [
    "journalTemplates/template-a",
    "journalPrompts/prompt-a",
  ]) {
    await assertSucceeds(getDoc(doc(authenticatedDb(ownerId), documentPath)));
    await assertFails(getDoc(doc(anonymousDb(), documentPath)));
    await assertFails(setDoc(doc(authenticatedDb(ownerId), documentPath), { title: "Changed" }));
  }
});

test("Storage access is owner-only and upload size/type are restricted", async () => {
  const ownerStorage = authenticatedStorage(ownerId);
  const otherStorage = authenticatedStorage(otherUserId);
  const anonymous = anonymousStorage();
  const ownerFile = ref(ownerStorage, `users/${ownerId}/attachments/test.png`);
  const foreignFile = ref(otherStorage, `users/${ownerId}/attachments/test.png`);

  await assertSucceeds(uploadBytes(ownerFile, new Uint8Array([1, 2, 3]), {
    contentType: "image/png",
  }));
  await assertSucceeds(uploadBytes(ownerFile, new Uint8Array([4, 5, 6]), {
    contentType: "image/jpeg",
  }));
  await assertSucceeds(getBytes(ownerFile));
  await assertFails(getBytes(foreignFile));
  await assertFails(uploadBytes(ownerFile, new Uint8Array([7, 8, 9]), {
    contentType: "text/plain",
  }));
  await assertFails(deleteObject(foreignFile));
  await assertSucceeds(deleteObject(ownerFile));
  await assertFails(uploadBytes(
    ref(ownerStorage, `users/${ownerId}/attachments/unsupported.txt`),
    new Uint8Array([1, 2, 3]),
    { contentType: "text/plain" },
  ));
  await assertFails(uploadBytes(
    ref(ownerStorage, `users/${ownerId}/attachments/oversized.pdf`),
    new Uint8Array(10 * 1024 * 1024 + 1),
    { contentType: "application/pdf" },
  ));
  await assertFails(getBytes(ref(anonymous, `users/${ownerId}/attachments/test.png`)));
});

test('Storage rejects new uploads while account deletion is pending', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `accountDeletionRequests/${ownerId}`), { requestedAt: new Date() });
  });
  await assertFails(uploadBytes(ref(authenticatedStorage(ownerId), `users/${ownerId}/attachments/late.png`),
    new Uint8Array([1]), { contentType: 'image/png' }));
});
