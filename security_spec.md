# EKASA Global (Arch Point Wellness Pvt. Ltd.) — Phase 0 Security Specification

## Core Security Invariants
1. **Strict Client Zero-Read Boundary**: Verified Google users registering as a `client` may create ONE self-intake `/assessments/{id}` (`stage == 'client_submitted'`, `paymentStatus == 'pending'`, `onboardingVerified == false`, `clientCode == 'PENDING'`) and atomic initial draft `/skills/{skillId}` + `/auditLogs/{logId}` in a single `writeBatch`. Immediately and permanently, `client` accounts have ZERO `get`, `list`, `update`, or `delete` access to assessments, skills, reports, audit logs, staff directory, or skill definitions.
2. **Tiered Role-Based Access Control (Server-Enforced in Firestore Rules)**:
   - `super_admin` (bootstrapped for `archpointmultimedia@gmail.com`): Full governance; only role permitted to grant/revoke `admin` and `super_admin` privileges in `/admins/{uid}` and `/teamMembers/{uid}`.
   - `admin`: Manages employees, IT processors, and counsellors; approves pending seats; updates staff directory; oversees all dossiers. Cannot promote someone to `super_admin` or delete the bootstrap admin.
   - `employee`: Onboards clients, assigns official Client ID (`clientCode`), verifies payment status (`pending` -> `paid` -> `verified`), assigns counsellors, advances stage to `onboarding_verified`. Cannot edit IT skill verifications, lock core reports, or promote roles.
   - `it_processor`: Processes Face, Palm, Handwriting, Astrology, Voice, and Genius Insights Chakra data; confirms 5/5 skills; compiles deterministic SHA-256 core and finalizes the EKASA Global Report; uploads ZIP skill updates to `/skillDefinitions/{skillId}`. Cannot alter payment status or assign admins.
   - `counsellor`: Views finalized client reports and client info; schedules Google Meet counselling sessions, records `reportNotes` & `counsellingNotes`, marks counselling done, and updates `deliveryStatus` (`emailed`, `counselled`). Cannot alter locked core data, payment status, or skills after core lock.
3. **PII Isolation**: `/teamMembers/{uid}` (email, phone, qualifications, bio) and `/teamMembers/{uid}/cv/current` are strictly restricted to owner or `isAdmin()`. Staff assignment dropdowns query PII-free `/staffDirectory/{uid}`.
4. **Master Gate & Atomicity**: Subcollections (`/skills`, `/reports`, `/auditLogs`) verify parent existence (`exists()`) or atomic batch creation (`getAfter()`) and inherit staff authorization.
5. **Terminal Report Lock**: Once `/reports/current` reaches `status == 'finalized'`, non-admin staff cannot alter locked core facts or phrasing.

## "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read/list on `/assessments` or `/staffDirectory`.
2. Client (`role: 'client'`) reading `/assessments/{theirOwnSubmittedId}` after submission (`get` / `list` denied).
3. Client creating `/assessments/{id}` with `paymentStatus: 'verified'` or `onboardingVerified: true` or `stage: 'finalized'`.
4. Self-registration creating `/teamMembers/{uid}` with `role: 'admin'` or `role: 'super_admin'` or `status: 'active'` (non-bootstrap email).
5. Employee updating `/teamMembers/{uid}` to set `role: 'admin'`.
6. Admin attempting to grant `level: 'super_admin'` in `/admins/{uid}` or delete `archpointmultimedia@gmail.com`.
7. Counsellor updating `skillsConfirmedCount` or `paymentStatus` or `coreHash` on `/assessments/{id}`.
8. Employee writing directly to `/assessments/{id}/reports/current` or confirming `/skills/{skillId}`.
9. Active staff reading another colleague's `/teamMembers/{otherUid}` or `/teamMembers/{otherUid}/cv/current`.
10. Unverified email (`email_verified: false`) attempting any write even if `email` matches admin.
11. Injecting shadow/ghost fields (`{ extraAdminFlag: true }`) into any collection write (`hasOnly()` blocks it).
12. Deleting or modifying an immutable `/assessments/{id}/auditLogs/{logId}` entry.
