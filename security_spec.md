# Security Specification — Meridian SEO

## 1. Data Invariants
1. **Strict Owner Isolation**: Every user profile (`/users/{userId}`), client project (`/projects/{projectId}`), module workspace (`/projects/{projectId}/modules/{moduleId}`), saved snapshot (`/projects/{projectId}/modules/{moduleId}/snapshots/{snapshotId}`), and activity log (`/activities/{activityId}`) belongs strictly to a single authenticated and email-verified user (`request.auth.uid`).
2. **Master Gate Sync**: Subcollection reads (`get`) and writes (`create`, `update`, `delete`) under `/projects/{projectId}` verify the parent project document exists and its `ownerId == request.auth.uid`.
3. **Immutable History & Identity**: `ownerId`, `projectId`, `moduleId`, `userId`, and `createdAt` can never be mutated after creation. Saved history snapshots cannot be edited—only created, viewed, or deleted.
4. **Module Independence**: Module document IDs are strictly constrained to `'01'` through `'12'`, preventing arbitrary subcollection pollution or mixed workspaces.
5. **Bounded Payloads**: All strings and arrays have strict max sizes matching `firebase-blueprint.json`. No shadow/unknown fields are allowed.
6. **Verified Identity**: All writes mandate `request.auth.token.email_verified == true`.
7. **Server Timestamps**: `createdAt` and `updatedAt` are strictly validated against `request.time`.

## 2. The Dirty Dozen Adversarial Payloads
1. **Unauthenticated read of `/projects/proj_1`** -> `PERMISSION_DENIED`
2. **Unverified email write to `/projects/proj_1`** (`email_verified: false`) -> `PERMISSION_DENIED`
3. **Identity spoofing**: Creating `/projects/proj_2` with `ownerId: "victim_uid"` -> `PERMISSION_DENIED`
4. **PII cross-user read**: Reading `/users/other_uid` as `attacker_uid` -> `PERMISSION_DENIED`
5. **Shadow field injection**: Creating `/projects/proj_3` with extra field `isAdmin: true` -> `PERMISSION_DENIED`
6. **Path ID poisoning**: Creating `/projects/${"a".repeat(200)}` -> `PERMISSION_DENIED`
7. **Invalid module ID**: Creating `/projects/proj_1/modules/99` -> `PERMISSION_DENIED`
8. **Cross-tenant module write**: Writing `/projects/victim_proj/modules/04` -> `PERMISSION_DENIED`
9. **Immutable field tampering**: Updating `ownerId` or `createdAt` on `/projects/proj_1` -> `PERMISSION_DENIED`
10. **Client-forged timestamp**: Creating `/activities/act_1` with past `createdAt` -> `PERMISSION_DENIED`
11. **Oversized array DoS**: Writing `entries` with 41 items in `/projects/proj_1/modules/04` -> `PERMISSION_DENIED`
12. **Blanket query scraping**: Listing `/projects` without scoping `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`
