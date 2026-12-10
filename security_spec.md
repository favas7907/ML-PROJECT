# Security Specification — Voice Authenticity Lab (`firestore.rules`)

## 1. Data Invariants
1. **Global Default-Deny**: All paths outside `/users/{userId}` and `/users/{userId}/analyses/{analysisId}` are unconditionally denied (`allow read, write: if false`).
2. **PII & Profile Ownership Isolation (`/users/{userId}`)**:
   - Only a signed-in user whose `request.auth.uid == userId` may read, create, update, or delete `/users/{userId}`.
   - `uid` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
3. **Relational Master Gate & Subcollection Isolation (`/users/{userId}/analyses/{analysisId}`)**:
   - An analysis record can only be created or read when `request.auth.uid == userId`, `ownerUid == request.auth.uid`, and the parent `/users/{userId}` profile document exists and belongs to `request.auth.uid`.
   - Once created with `status in ['completed', 'failed', 'inconclusive']`, analysis records are immutable forensic records (updates are forbidden; only owner deletion is permitted).
   - Raw audio bytes are never stored in Firestore (`retentionStatus == 'raw_audio_deleted_metadata_only'`).

---

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Payload 1 (Unauthenticated Read on `/users/user_a`)**: `auth = null` -> `PERMISSION_DENIED`.
2. **Payload 2 (Cross-User PII Read on `/users/user_a` by `user_b`)**: `auth.uid = "user_b"` -> `PERMISSION_DENIED`.
3. **Payload 3 (Shadow Field Injection on `/users/user_a`)**: Includes `{ isAdmin: true }` not in `hasOnly()` allowlist -> `PERMISSION_DENIED`.
4. **Payload 4 (UID Spoofing on Profile Create `/users/user_a`)**: `data.uid = "user_b"` while `auth.uid = "user_a"` -> `PERMISSION_DENIED`.
5. **Payload 5 (Forged Client Timestamp on Profile Create)**: `createdAt != request.time` -> `PERMISSION_DENIED`.
6. **Payload 6 (Immutable Field Mutation on Profile Update)**: `incoming().createdAt != existing().createdAt` -> `PERMISSION_DENIED`.
7. **Payload 7 (ID Poisoning / Oversized Path ID)**: `analysisId` > 128 chars or invalid regex -> `PERMISSION_DENIED`.
8. **Payload 8 (Orphaned Subcollection Write without Parent `/users/user_a`)**: Creating `/users/user_a/analyses/a1` when `/users/user_a` does not exist -> `PERMISSION_DENIED`.
9. **Payload 9 (Cross-User Analysis Read `/users/user_a/analyses/a1` by `user_b`)**: `auth.uid = "user_b"` -> `PERMISSION_DENIED`.
10. **Payload 10 (Analysis Ownership Hijack)**: `data.ownerUid = "user_b"` under `/users/user_a/analyses/a1` -> `PERMISSION_DENIED`.
11. **Payload 11 (Terminal Forensic Record Mutation)**: Attempting `update` on a completed analysis record `/users/user_a/analyses/a1` -> `PERMISSION_DENIED`.
12. **Payload 12 (Value / Array Poisoning on `warnings`)**: `warnings` array exceeding 20 items or non-string element -> `PERMISSION_DENIED`.
