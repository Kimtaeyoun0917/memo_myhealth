# Firestore Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/users/{userId}` and `/users/{userId}/records/{recordId}` belongs strictly to `request.auth.uid == userId` and carries `userId == request.auth.uid`.
2. **Master Gate Parent Existence**: A `/users/{userId}/records/{recordId}` record cannot be read, created, updated, or deleted unless the parent `/users/{userId}` document exists.
3. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **No PII Exposure**: No email, phone, or address fields exist in Firestore documents, and no blanket `isSignedIn()` reads exist anywhere.
5. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on create and remain unchanged on update; `updatedAt` must equal `request.time` on both create and update; `userId` and `inputSource` are immutable after create.
6. **Volumetric & Schema Strictness**: Every string field enforces `.size()` bounds, `categories` enforces `.size() >= 1 && .size() <= 8` plus allowlist and element-0 type verification, numeric vitals enforce physiological bounds, and `hasOnly` rejects all unknown/shadow fields.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing (Cross-User Create)**: Authenticated as `alice`, creating `/users/bob/records/rec1` with `userId: "bob"`. -> `PERMISSION_DENIED`
2. **Owner Field Mismatch**: Authenticated as `alice`, creating `/users/alice/records/rec1` with `userId: "bob"`. -> `PERMISSION_DENIED`
3. **Unverified Email Write**: Authenticated with `email_verified: false` attempting to create a health record. -> `PERMISSION_DENIED`
4. **Orphaned Record Without Parent Profile**: Authenticated as `alice` with no `/users/alice` document attempting to create `/users/alice/records/rec1`. -> `PERMISSION_DENIED`
5. **Shadow Field Injection (Ghost Field)**: Creating or updating a record with extra field `isAdmin: true`. -> `PERMISSION_DENIED`
6. **ID Poisoning**: Creating `/users/alice/records/` with a 200-char or invalid-char document ID (`bad$id!`). -> `PERMISSION_DENIED`
7. **Timestamp Forgery (Client Clock Spoofing)**: Creating a record with client-supplied past `createdAt` instead of `request.time`. -> `PERMISSION_DENIED`
8. **Immutable Field Tampering**: Updating an existing record to change `createdAt`, `userId`, or `inputSource`. -> `PERMISSION_DENIED`
9. **Value Poisoning (Out-of-Range / Wrong Type)**: Updating `weightKg` to `"65kg"` (string) or `9999` (exceeds 300). -> `PERMISSION_DENIED`
10. **Array Overflow & Invalid Category**: Creating a record with `categories: ["weight", "hacked_cat"]` or 9 elements. -> `PERMISSION_DENIED`
11. **Oversized String Exhaustion (Denial of Wallet)**: Creating a record with a 2,000-character `transcript` or `conditionNote`. -> `PERMISSION_DENIED`
12. **Unauthorized Cross-User List / Get**: Authenticated as `alice`, attempting `get` or `list` on `/users/bob/records` or `/users/bob`. -> `PERMISSION_DENIED`
