# Security Specification & Red-Team Threat Model — Taxi Plus Palestine

## 1. Core Data Invariants
1. **No Self-Elevation to Admin**: No user can set `role: 'admin'` on `/users/{uid}` or create a document in `/admins/{uid}` unless already verified as an existing Admin.
2. **Driver Approval Gate**: Self-registered drivers MUST be created with `approvalStatus: 'pending'` and `isAvailable: false`. Only an Admin can transition `approvalStatus` to `'approved'` or `'suspended'`.
3. **Single-Acceptance Atomicity**: A ride in status `pending` with `driverId == null` can be accepted by at most ONE approved driver. A second driver attempting to accept an `accepted` ride MUST fail with `PERMISSION_DENIED` (rules) and `409 Conflict` (REST API precondition).
4. **Strict Ride State Machine**:
   - `pending` -> `accepted` (approved driver only) | `rejected` (approved driver / admin) | `cancelled` (ride passenger / admin)
   - `accepted` -> `in_progress` (assigned driver only) | `rejected` (assigned driver / admin) | `cancelled` (ride passenger / admin)
   - `in_progress` -> `completed` (assigned driver only)
   - Terminal states (`completed`, `cancelled`, `rejected`): immutable for passengers and drivers.
5. **Seat Cap & Bounds**: `seatsRequested` MUST be an integer between `1` and `7`.
6. **PII Isolation**: `/users/{uid}` and `/drivers/{driverId}` cannot be read or listed by arbitrary signed-in users. Passenger phone numbers on rides live in `/rides/{rideId}/contact/info` gated by `passengerId == uid || assigned driverId == uid || isAdmin()`.
7. **Temporal Integrity**: `createdAt == request.time` on creation and `updatedAt == request.time` on update across all mutable collections.
8. **Email Verification Mandate**: All standard authenticated writes require `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Admin Privilege Escalation on Signup**: `POST /users/{uid}` with `{ role: "admin" }`.
2. **Auto-Approving Self as Driver**: `POST /drivers/{uid}` with `{ approvalStatus: "approved", isAvailable: true }`.
3. **Admin Table Injection**: Non-admin user attempts `setDoc(/admins/{uid}, { uid, email })`.
4. **Ghost Field Shadow Write on Ride**: Passenger creates `/rides/{rideId}` with extra field `{ adminOverride: true }`.
5. **Seat Overflow Attack**: Passenger creates `/rides/{rideId}` with `{ seatsRequested: 12 }` or `{ seatsRequested: 0 }`.
6. **Double Acceptance Race / Steal**: Driver B attempts `updateDoc(/rides/{rideId}, { status: "accepted", driverId: "driverB" })` when `status` is already `"accepted"` by Driver A.
7. **Unapproved Driver Acceptance**: Driver with `approvalStatus: "pending"` attempts to accept `/rides/{rideId}`.
8. **Illegal State Shortcut**: Assigned driver attempts `accepted -> completed` skipping `in_progress`.
9. **Terminal State Resurrection**: Passenger attempts to change `completed` ride back to `pending` or `cancelled`.
10. **Cross-Tenant Ride Hijack**: Passenger B attempts to cancel Passenger A's ride.
11. **PII Blanket Read**: Signed-in Passenger B attempts `getDoc(/users/{passengerA})` or `getDoc(/rides/{rideA}/contact/info)`.
12. **Resource Exhaustion / ID Poisoning**: Document ID > 128 chars or containing `/` / `$`, or `originName` > 200 chars, or spoofed `createdAt` timestamp.
