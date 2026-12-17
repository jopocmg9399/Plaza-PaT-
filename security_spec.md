# Security Specification — PaTí Plaza Digital Firestore Rules

## 1. Data Invariants
1. **Default Deny Catch-All:** Every unmapped path under `/databases/{database}/documents` MUST be denied for both read and write.
2. **Store Ownership Integrity:** Only a verified Google user (`email_verified == true`) matching `store.ownerId` or the Platform Admin (`jopocmg9399@gmail.com` with `email_verified == true`) can create, modify, or delete a store, its products, categories, promotions, coupons, suppliers, lots, daily closes, or affiliates.
3. **Immutable Ownership & Timestamps:** `ownerId` on stores and `storeId` on child collections cannot be reassigned on `update`.
4. **PII Isolation:** `orders`, `clients`, `daily_closes`, `suppliers`, `supplier_payables`, `inventory_lots`, `audit_logs`, and `commission_payments` cannot be listed or read by unauthenticated guests or competing stores. Guest order tracking uses the non-PII `order_tracking/{orderNumber}` single-document projection (`allow list: if false`).
5. **Immutable Audit Trail:** `audit_logs` cannot be updated or deleted from client SDKs.
6. **Platform Configuration Protection:** Only the verified Platform Admin can modify `platform_settings` or `master_categories`, or alter store `commissionRate`, `featured`, or `isVerified`.

## 2. "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Store Creation:** Anonymous POST to `/stores/fake_store` -> DENIED (`email_verified` required).
2. **Owner Spoofing on Store Create:** Verified User A tries creating `/stores/store_x` with `ownerId: "user_B"` -> DENIED (`ownerId == request.auth.uid`).
3. **Cross-Tenant Store Update:** Verified User A tries updating User B's `/stores/store_b` -> DENIED.
4. **Ghost Field / Privilege Escalation:** Merchant tries setting `commissionRate: 0` or `isVerified: true` on their own store -> DENIED (`commissionRate`/`isVerified` restricted to `isAdmin()`).
5. **Email Spoofing Admin Bypass:** Unverified token claiming admin email (`email_verified: false`) tries updating `/platform_settings/global` -> DENIED.
6. **Cross-Tenant Product Tampering:** Verified User A creates or updates product with `storeId: "store_b"` -> DENIED (`isStoreOwner(storeId)` fails).
7. **PII Order List Scraping:** Unauthenticated guest or competing User B executes `getDocs(collection(db, 'orders'))` -> DENIED (`allow list` requires `isAdmin()` or `resource.data.storeOwnerId == request.auth.uid`).
8. **Client Directory PII Scraping:** Unauthenticated guest executes `getDocs(collection(db, 'clients'))` -> DENIED.
9. **Oversized Payload / Denial-of-Wallet:** Guest submits `/orders/ord_1` with 2MB `customerName` or 500 items -> DENIED (`size()` bounds).
10. **ID Poisoning:** Write to `/products/<1500-char-invalid-id>` -> DENIED (`isValidId` rejects >128 chars or invalid characters).
11. **Terminal Order State Modification:** Merchant tries reopening an already `'entregado'` / `'delivered'` order without admin override -> DENIED.
12. **Audit Log Tampering:** Any user attempts `update` or `delete` on `/audit_logs/{logId}` -> DENIED.
