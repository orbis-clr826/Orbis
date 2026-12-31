# Security Specification — Orbis Crypto Exchange

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}`, `/users/{userId}/balances/{symbol}`, `/users/{userId}/transactions/{txId}`, and `/users/{userId}/orders/{orderId}` can only be read or written by the authenticated user whose `request.auth.uid == userId` (and `request.auth.token.email_verified == true` for writes).
2. **Non-Negative Bounded Balances**: Every balance document holds a finite numeric `amount >= 0` and `<= 1000000000`, keyed by a valid supported ticker symbol (`BTC`, `ETH`, `SOL`, `USDC`, `XRP`, `ADA`, `LINK`, `DOT`).
3. **Immutable Ledger**: Transaction documents (`/users/{userId}/transactions/{txId}`) are append-only (`update` and `delete` forbidden) and record exact server timestamps (`request.time`).
4. **Terminal State Locking on Orders**: Limit orders are created exclusively with `status == 'open'`. Once transitioned to `'filled'` or `'cancelled'`, no further updates are permitted and deletion is forbidden.
5. **No Shadow Fields**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` uses action-based `affectedKeys().hasOnly(...)` wrapped by the entity validation blueprint.
6. **Temporal Integrity**: `createdAt` and `updatedAt` are validated strictly against `request.time`.

## 2. Dirty Dozen Adversarial Payloads
1. **Cross-User Balance Read**: User B calls `get /users/userA/balances/BTC` -> `PERMISSION_DENIED`.
2. **Cross-User List Scraping**: User B runs `list /users/userA/transactions` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Attacker with `email_verified: false` writes `/users/attacker/balances/USDC` -> `PERMISSION_DENIED`.
4. **Negative Balance Poisoning**: Owner updates `/users/u1/balances/BTC` with `amount: -5` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Owner creates `/users/u1` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Owner writes `/users/u1/transactions/invalid$$id` or >128 char ID -> `PERMISSION_DENIED`.
7. **Ledger Tampering**: Owner updates or deletes an existing `/users/u1/transactions/tx1` -> `PERMISSION_DENIED`.
8. **Order Reopening**: Owner updates a `cancelled` order back to `status: 'open'` -> `PERMISSION_DENIED`.
9. **Order Amount Manipulation**: Owner updates an `open` order changing `fromAmount` or `targetRate` -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Owner creates a transaction with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
11. **OwnerId Spoofing**: User A creates `/users/userA/orders/ord1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
12. **Blanket User Listing**: Signed-in user runs `list /users` -> `PERMISSION_DENIED`.
