# Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity Integrity**: Every `exam_sessions` document must have `studentUid == request.auth.uid`, and `studentUid` is immutable after creation.
2. **Exam Integrity (Answer Key Isolation)**: `exam_answer_keys/{grade}` is strictly unreadable while a student is `in_progress`. A student can `get` `exam_answer_keys/{grade}` ONLY if `exists(/databases/$(database)/documents/exam_completions/{uid}_{grade})` is true (written atomically via `existsAfter` when locking the exam session).
3. **Terminal State Locking**: Once an `exam_sessions` document transitions to `submitted` or `terminated_violation`, non-admin updates and deletes are permanently blocked.
4. **No Score Forgery During Active Exam**: During `in_progress`, `score` must remain `0` and `passed` must remain `false`. Final score and `passed` may only be set once during the `finalizing`/`terminated_finalizing` -> `submitted`/`terminated_violation` transition, while `answers` are frozen (`affectedKeys().hasOnly(['score', 'passed', 'answeredCount', 'status', 'updatedAt'])`).
5. **PII Isolation**: Student PII (`studentEmail`, `studentName`, `nis`) in `exam_sessions` is readable ONLY by the owning student (`resource.data.studentUid == request.auth.uid`) or verified admin (`isAdmin()`).
6. **Temporal Integrity**: `createdAt`, `updatedAt`, and `completedAt` must equal `request.time`.

## 2. "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/exam_configs/VII` without `request.auth` -> DENIED.
2. **Unverified Email Write**: Create `/exam_sessions/{id}` with `email_verified: false` -> DENIED.
3. **Identity Spoofing**: Create `/exam_sessions/{id}` with `studentUid: "other-uid"` -> DENIED.
4. **Shadow/Ghost Field Injection**: Create `/exam_sessions/{id}` with extra field `isAdmin: true` -> DENIED (`hasOnly` check).
5. **Answer Key Peek During Exam**: Read `/exam_answer_keys/VII` before `exam_completions/{uid}_VII` exists -> DENIED.
6. **Direct Score Forgery**: Update `/exam_sessions/{id}` while `in_progress` changing `score` to `100` -> DENIED (`affectedKeys` check).
7. **Post-Submit Tampering**: Update `answers` on `/exam_sessions/{id}` after `status == 'submitted'` -> DENIED (Terminal State Lock).
8. **Orphan Completion Bypass**: Create `/exam_completions/{uid}_VII` alone without updating `/exam_sessions/{sessionId}` -> DENIED (`getAfter` check).
9. **Path ID Poisoning**: Create `/exam_sessions/bad$id..with..chars` -> DENIED (`isValidId` regex check).
10. **String Overflow (Denial of Wallet)**: Update `studentName` with a 5,000-char string -> DENIED (`size()` check).
11. **Self-Assigned Admin Role**: Write `/admins/{myUid}` as a non-admin student -> DENIED.
12. **Blanket Session Scrape**: List `/exam_sessions` as a student without `where('studentUid', '==', uid)` -> DENIED (`allow list` enforces `resource.data.studentUid == request.auth.uid`).
