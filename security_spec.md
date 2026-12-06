# CareerPilot AI — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict PII & Private Data Isolation**: Documents in `users`, `studentProfiles`, `assessments`, `roadmaps`, `progressRecords`, `userProjects`, `savedCareers`, `skillGapAnalyses`, `learningRoadmaps`, `aiRecommendations`, `aiConversations`, and `jobApplications` belong exclusively to `userId == request.auth.uid` (or `uid == request.auth.uid`). No authenticated student may read, list, update, or delete another student's records.
2. **Public Knowledge Base Immutability**: Global knowledge base collections (`careerRoles`, `skills`, `careerSkills`, `learningResources`, `projects`, `dataSources`) are readable by all users for career exploration, but strictly write-protected so only verified admins (`isAdmin()`) may seed or refresh them.
3. **No Role Escalation**: Users creating `/users/{uid}` must set `role == 'student'` and cannot mutate `role`, `uid`, or `createdAt` after creation.
4. **Immutable Assessment Records**: Once an assessment is recorded in `/assessments/{assessmentId}`, it cannot be altered to inflate scores (`allow update: if false`).
5. **Path ID & Payload Boundary Hardening**: Every document ID must satisfy `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). Every string and list field has explicit type and `.size()` bounds.
6. **Temporal Integrity**: `createdAt == request.time` on creation and `updatedAt == request.time` on updates.
7. **Secure List Queries**: Every `allow list` on private collections explicitly checks `resource.data.userId == request.auth.uid`.
8. **Job Application Pipeline Integrity**: `jobApplications` strictly validates status enums (`saved`, `applied`, `interviewing`, `offer`, `rejected`), workMode enums (`Remote`, `Hybrid`, `On-site`), immutable `applicationId`/`userId`/`createdAt`, and owner-only CRUD.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **PII Cross-Read**: User B calls `get('/users/userA')` -> DENIED.
2. **Self-Role Escalation**: User A creates `/users/userA` with `role: 'admin'` -> DENIED.
3. **Shadow Field Injection**: User A updates `/studentProfiles/userA` with `{ fullName: 'Alex', isPremium: true }` -> DENIED.
4. **Identity Spoofing on Assessment**: User A creates `/assessments/a1` with `userId: 'userB'` -> DENIED.
5. **Assessment Score Tampering**: User A updates `/assessments/a1` to change `score: 100` -> DENIED.
6. **Unauthorized Knowledge Base Write**: Student User A writes `/careerRoles/fake-career` -> DENIED.
7. **Blanket List Scraping**: User B queries `collection('roadmaps')` or `collection('jobApplications')` without `where('userId', '==', 'userB')` -> DENIED.
8. **ID Poisoning**: User A creates `/savedCareers/<300-char-invalid-id>` -> DENIED.
9. **Resource Exhaustion (Oversized String)**: User A writes `notes` of 10,000 characters in `progressRecords` or `jobApplications` -> DENIED.
10. **Timestamp Forgery**: User A creates `/roadmaps/r1` or `/jobApplications/j1` with a backdated client `createdAt` timestamp instead of `serverTimestamp()` -> DENIED.
11. **Unverified Admin Email Spoof**: Unverified user (`email_verified: false`) matching admin email attempts write to `/careerRoles/frontend-developer` -> DENIED.
12. **Job Application Status/Owner Tampering**: User A updates `/jobApplications/j1` with invalid status `'hired'` or attempts to change `userId` to `'userB'` -> DENIED.
