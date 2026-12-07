# RAZENT.ID Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unspecified path in Firestore is denied (`match /{document=**} { allow read, write: if false; }`).
2. **PII Isolation**: Buyer PII (`buyerName`, `buyerPhone`, `accountDetails`) resides strictly in `/orders/{orderId}` which is readable/listable ONLY by verified admins (`isAdmin()`). Public order tracking uses `/order_tracking/{orderId}` containing zero PII and disallowing `list`.
3. **Immutable Server-Validated Pricing & Initial State**: New orders must enter at `status == 'WAITING_PAYMENT'` and `paymentStatus == 'UNPAID'`, accompanied by a server-signed `serverSignature`. Buyers cannot mutate `totalAmount`, `items`, or advance status to `PAID`, `PROCESSING`, or `COMPLETED`.
4. **Proof Submission Guard**: Buyers may only update an order from `WAITING_PAYMENT` to `WAITING_VERIFICATION` by supplying the exact matching `trackingToken`, setting `proofUrl` (non-empty JPG/PNG URL), and touching only allowlisted proof fields.
5. **Relational Integrity**: Every `payment_proofs` and `notifications` document created must reference an existing `orderId` in `/orders/{orderId}`.
6. **Verified Admin Gate**: Admin privileges require `request.auth != null && request.auth.token.email_verified == true` matching the bootstrapped owner email or `/admins/{uid}`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection on Order Create**: Payload adds `isVerified: true` or `discountApplied: 999999` -> Rejected by `keys().hasOnly(...)`.
2. **Status Shortcutting on Order Create**: Buyer creates order with `status: "PAID"` or `paymentStatus: "VERIFIED"` -> Rejected by `isValidNewOrder`.
3. **Buyer Self-Approval on Order Update**: Buyer sends `{ status: "PAID", paymentStatus: "VERIFIED" }` -> Rejected by `isBuyerProofSubmission` check.
4. **Price Tampering on Order Update**: Buyer alters `totalAmount: 1` during proof upload -> Rejected by `affectedKeys().hasOnly(...)`.
5. **Cross-Order Proof Hijacking**: Attacker updates another user's order without matching `trackingToken` -> Rejected by `incoming().trackingToken == existing().trackingToken`.
6. **PII Scraping via Order List**: Unauthenticated or non-admin user runs `list` on `/orders` or `/order_tracking` -> Rejected by `allow list: if isAdmin()`.
7. **Unverified Admin Email Spoof**: User with `email_verified: false` attempts admin read/write -> Rejected by `request.auth.token.email_verified == true`.
8. **Self-Assigned Admin Privilege Escalation**: Non-admin attempts `setDoc` on `/admins/{uid}` -> Rejected by `allow create, update, delete: if isAdmin()`.
9. **Resource Poisoning via Oversized ID**: Caller attempts `setDoc` on `/orders/AAAA... (1500 chars)` -> Rejected by `isValidId()` (`size() <= 128 && matches('^[a-zA-Z0-9_-]+$')`).
10. **Client Timestamp Forgery**: Caller passes backdated `createdAt` or `updatedAt` instead of `serverTimestamp()` -> Rejected by `== request.time`.
11. **Orphaned Payment Proof**: Attacker writes `/payment_proofs/{id}` referencing nonexistent `orderId: "FAKE-999"` -> Rejected by `exists(/databases/$(database)/documents/orders/$(incoming().orderId))`.
12. **Terminal State Overwrite**: Non-admin tries updating an order after `WAITING_PAYMENT` (e.g. `COMPLETED` or `REJECTED`) -> Rejected because non-admin updates require `existing().status == 'WAITING_PAYMENT'`.
