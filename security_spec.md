# Security Specification — AWE Command

## 1. Data Invariants
1. Every document across all collections (`users`, `agents`, `messages`, `leads`, `campaigns`, `revenue`, `audits`) belongs to exactly one `ownerId` matching `request.auth.uid` with `email_verified == true`.
2. Zero PII (`email`, `phone`, `address`) is persisted in Firestore; authentication identity remains exclusively inside Firebase Auth tokens.
3. All document IDs (`userId`, `agentId`, `messageId`, `leadId`, `campaignId`, `entryId`, `auditId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
4. All string fields enforce explicit `.size()` bounds synchronized verbatim with `firebase-blueprint.json`.
5. `ownerId` and `createdAt` are immutable on updates; `createdAt` must equal `request.time` on creation; `updatedAt` must equal `request.time` on update.
6. Every `allow list` rule enforces `resource.data.ownerId == request.auth.uid` directly inside Firestore rules (zero client delegation).
7. Terminal deal states (`won`, `lost`) and completed campaigns (`completed`) are locked against unauthorized mutation.
8. Revenue entries and supervisor audits are append-only immutable records (delete allowed only by owner for cleanup).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read** on `/agents/agent-1` -> DENIED.
2. **Unverified email write** creating `/leads/lead-1` with `email_verified: false` -> DENIED.
3. **Cross-tenant read** by user B on `/leads/lead-A` owned by user A -> DENIED.
4. **Blanket list query** on `/leads` without `where('ownerId', '==', uid)` -> DENIED.
5. **Identity spoofing** creating `/agents/agent-2` with `ownerId: "victim-uid"` -> DENIED.
6. **Shadow field injection** creating `/users/uid` with extra key `isAdmin: true` -> DENIED.
7. **ID poisoning** creating `/leads/` with a 200-char ID containing invalid characters (`!@#`) -> DENIED.
8. **Type/size poisoning** updating `/leads/lead-1` with `companyName` length 500 or string `dealValue: "9999"` -> DENIED.
9. **Immutable field tampering** updating `/leads/lead-1` to change `ownerId` or `createdAt` -> DENIED.
10. **Forged timestamp** creating `/revenue/rev-1` with backdated `createdAt` != `request.time` -> DENIED.
11. **Terminal state bypass** updating `/leads/lead-won` after `stage == 'won'` -> DENIED.
12. **Revenue ledger tampering** attempting `update` on immutable `/revenue/rev-1` -> DENIED.
