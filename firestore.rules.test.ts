// Verification test specification for the "Dirty Dozen" Firestore Security Rules invariants.
// Run with @firebase/rules-unit-testing against the Firestore Emulator when testing locally.

export const DIRTY_DOZEN_CASES = [
  { name: '01. Unauthenticated read on /exam_configs/VII', expected: 'PERMISSION_DENIED' },
  { name: '02. Unverified email write on /exam_sessions/{id}', expected: 'PERMISSION_DENIED' },
  { name: '03. Identity spoofing (studentUid != auth.uid)', expected: 'PERMISSION_DENIED' },
  { name: '04. Shadow/Ghost field injection (isAdmin: true)', expected: 'PERMISSION_DENIED' },
  { name: '05. Answer key peek before completion marker exists', expected: 'PERMISSION_DENIED' },
  { name: '06. Score forgery during in_progress status', expected: 'PERMISSION_DENIED' },
  { name: '07. Post-submit answers tampering after terminal state', expected: 'PERMISSION_DENIED' },
  { name: '08. Orphan completion write without finalizing session', expected: 'PERMISSION_DENIED' },
  { name: '09. Path ID poisoning with invalid characters', expected: 'PERMISSION_DENIED' },
  { name: '10. String overflow (>120 chars studentName)', expected: 'PERMISSION_DENIED' },
  { name: '11. Self-assigned admin write to /admins/{uid}', expected: 'PERMISSION_DENIED' },
  { name: '12. Unscoped blanket list query on /exam_sessions', expected: 'PERMISSION_DENIED' },
] as const;
