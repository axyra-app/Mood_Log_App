// Temporary release gate. Resume self-service only after explicit approval
// and verification of backups, restoration and provider retention.
export const ACCOUNT_DELETION_PAUSED = true;
export const ACCOUNT_DELETION_REQUEST_EMAIL = 'moodloga@gmail.com';

export const canUseAccountDeletion = (enabled: boolean, isolatedLocal: boolean) =>
  enabled && (!ACCOUNT_DELETION_PAUSED || isolatedLocal);
