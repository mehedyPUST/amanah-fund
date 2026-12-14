# Security Summary

**Reviewed Files**: 46 (server routes, auth/crypto/storage/realtime services, Express/Vercel entrypoints, URL/template/community utilities, and React dashboard/signup/member components)
**Issues Resolved**: 18

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Session & Encryption Key Fallbacks | `src/server/auth.ts`, `src/server/crypto.ts` | `src/server/auth.ts:27`, `src/server/crypto.ts:11` | When `JWT_SECRET` or `ENCRYPTION_KEY` was omitted from the environment, predictable static fallback strings were used for signing tokens and encrypting vault data. | High | Fixed | Replaced static strings with per-process cryptographically random runtime secrets (`crypto.randomBytes(32)`) and added strict 12-byte IV and 16-byte authentication tag length checks during AES-256-GCM decryption. |
| Stale Token Validity After Account Changes | `src/server/db.ts`, `src/server/auth.ts`, `src/server/routes.ts`, `src/utils/api.ts` | `src/server/auth.ts:108`, `src/server/routes.ts:2208`, `src/server/routes.ts:8316` | Previously issued JWT cookies/headers stayed valid for up to 7 days even after password changes, admin password resets, account suspensions, or role removals. | High | Fixed | Added per-user `tokenVersion` (`tv`) verification in session resolution, incremented `tokenVersion` on password changes, admin resets, status suspensions, and role removals, and rotated client session tokens after self-service password updates. |
| Cross-Site Request Protection | `src/server/auth.ts`, `src/server/routes.ts` | `src/server/auth.ts:522`, `src/server/routes.ts:411` | Cookie-authenticated state-changing endpoints lacked origin validation beyond CORS policy, exposing mutating routes to cross-site form/fetch requests. | High | Fixed | Added `enforceCsrfProtection` middleware rejecting `Origin: null` and mismatched `Origin`/`Referer` hosts on mutating API calls while preserving explicit `X-Amanah-Session` preview requests. |
| Upload Authorization & Signature Verification | `src/server/routes.ts`, `src/server/imagekitStorage.ts` | `src/server/routes.ts:848`, `src/server/imagekitStorage.ts:291` | Unauthenticated callers could upload under general categories, raster magic bytes were only checked on KYC ID photos, and PDF uploads skipped the identity-doc image allowlist check. | High | Fixed | Restricted unauthenticated uploads strictly to signup KYC categories, enforced `image/png`/`jpeg`/`webp` before branching on identity documents, added GIF magic-byte checks, and required genuine raster magic bytes for all non-PDF uploads. |
| Local File Serving Allowlist | `src/server/routes.ts` | `src/server/routes.ts:755` | `GET /api/uploads/:filename` relied on a permissive path extension lookup without restricting allowed upload types or enforcing directory prefix confinement. | Medium | Fixed | Added strict extension allowlist (`ALLOWED_LOCAL_UPLOAD_TYPES`), verified `path.resolve(uploadsRoot, safeName)` prefix confinement, and set `X-Content-Type-Options: nosniff`. |
| Unsafe External & Receipt URLs | `src/utils/safeUrl.ts`, `src/server/routes.ts`, client components | `src/utils/safeUrl.ts:28`, `src/server/routes.ts:3432`, `src/components/MemberProfile.tsx` | Receipt URLs, social profile links, meeting locations, and uploaded document anchors could accept `javascript:`, `data:`, or `vbscript:` links and lacked `rel="noopener noreferrer"` on several `target="_blank"` anchors. | Medium | Fixed | Created shared `normalizeSafeHttpUrl` and `toSafeHref` sanitizers, validated `receiptPhotoUrl` on contribution and loan repayment submissions, guarded social/link inputs on signup/profile updates, and applied `toSafeHref` + `rel="noopener noreferrer"` across UI document/link components. |
| Registration Bootstrap Race | `src/server/routes.ts` | `src/server/routes.ts:1381` | Checking whether a reference member was required happened outside the serialized vault lock, allowing concurrent signup requests to bypass the reference-member check. | Medium | Fixed | Moved the `draft.users.length > 0` reference-member enforcement directly inside `updateVaultState` so only the very first account can register without a sponsor. |
| Account Enumeration on Password Reset | `src/server/routes.ts` | `src/server/routes.ts:690` | `POST /api/auth/forgot-password` returned a `queued` boolean indicating whether the submitted email existed in the member directory, and did not validate email format first. | Low | Fixed | Added `isValidEmailSyntax` validation (`400` on invalid format) and removed the `queued` flag so responses stay uniform regardless of whether the email exists. |
| Receipt Scanner Payload Validation | `src/server/geminiService.ts`, `src/server/routes.ts` | `src/server/geminiService.ts:35`, `src/server/routes.ts:3208` | `verifyPaymentReceiptImage` accepted arbitrary `data:` MIME types and unvalidated payload sizes before sending data upstream. | Medium | Fixed | Restricted receipt scanning strictly to PNG, JPG, WEBP, GIF, and PDF payloads under 8 MB (`INVALID_RECEIPT_PAYLOAD` mapped to HTTP `400`). |
| Email Header CR/LF Sanitization | `src/server/emailService.ts`, `src/utils/emailTemplates.ts`, `src/server/routes.ts` | `src/server/emailService.ts:262`, `src/utils/emailTemplates.ts:321`, `src/server/routes.ts:10456` | Email recipients, subjects, and attachment headers did not consistently strip carriage return, line feed, or angle-bracket characters across SMTP and Gmail send paths. | Medium | Fixed | Applied `stripCrlf` across SMTP dispatch, template customization, and Gmail RFC-2822 headers, and used `Object.prototype.hasOwnProperty.call` when merging template collections. |
| CSV Formula Neutralization | `src/server/coopService.ts` | `src/server/coopService.ts:1417` | Exported CSV cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` could be interpreted as formulas when opened in spreadsheet applications. | Medium | Fixed | Updated `escapeCsvCell` to prefix leading formula characters with a single quote (`'`) on string values while preserving numeric cell formatting. |
| Report Export Type Allowlist | `src/server/routes.ts` | `src/server/routes.ts:10633` | Unrecognized `type` query parameters on `GET /reports/export` fell back silently rather than failing explicitly. | Low | Fixed | Enforced an explicit allowlist (`contributions`, `loans`, `members`, `audit`) returning HTTP `400` for invalid values. |
| Malformed JSON & Unhandled Body Size Errors | `server.ts`, `src/server/vercelHandler.ts` | `server.ts:81`, `src/server/vercelHandler.ts:30` | Invalid JSON syntax or oversized bodies propagated into generic server error middleware and could surface as HTTP `500`. | Low | Fixed | Added Express JSON `SyntaxError` (`400`) and `entity.too.large` (`413`) error handlers before the fallback handler in both Express entrypoints. |
| Missing Security Headers on Vercel Handler | `src/server/vercelHandler.ts` | `src/server/vercelHandler.ts:17` | The serverless Express handler lacked explicit browser MIME-sniffing, referrer, and permissions headers while `server.ts` already set them. | Low | Fixed | Added `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and restrictive `Permissions-Policy` headers without `X-Frame-Options` so preview embedding continues working. |
| 2FA Secret Overwrite Without Code Verification | `src/server/routes.ts` | `src/server/routes.ts:1716` | `POST /api/auth/2fa/setup` could overwrite an active user's encrypted TOTP secret and reset `totpEnabled` to `false` without verifying the existing 6-digit authenticator code, and lacked `no-store` cache headers. | High | Fixed | Blocked re-initializing 2FA with HTTP `409` whenever TOTP is already active (requiring current code verification via `/auth/2fa/disable` first) and set `Cache-Control: no-store, no-cache, must-revalidate, private`. |
| Draft Community Post Interaction & SSE Event Hygiene | `src/server/routes.ts`, `src/server/realtime.ts` | `src/server/routes.ts:11235`, `src/server/realtime.ts:61` | Reactions, comments, and poll votes on community posts only filtered `hidden` status and not `draft` posts, and `broadcastRealtimeEvent` interpolated event names without stripping CR/LF characters. | Medium | Fixed | Blocked reactions, comments, and poll votes on `draft` posts (returning `404`), and stripped newline characters from SSE event names. |
| Email/Month Validation & Workspace Spreadsheet URL Checks | `src/server/routes.ts` | `src/server/routes.ts:9096`, `src/server/routes.ts:9630` | Admin test emails and Gmail notification sends checked only for `@`, reminder generation accepted arbitrary `billingMonth` strings, and Google Sheet URL metadata was persisted without scheme validation. | Medium | Fixed | Enforced `isValidEmailSyntax` and `stripCrlf`, required `YYYY-MM` format on reminder `billingMonth`, and normalized spreadsheet URLs via `normalizeSafeHttpUrl`. |
| UI Link, Contact URI & Push Navigation Hardening | `src/utils/communityLinks.ts`, `src/components/AppProviders.tsx`, member/sheet views | `src/utils/communityLinks.ts:99`, `src/components/AppProviders.tsx:984` | Community URL parser permitted `user:pass@` embedded credentials, several member directory/registry `href` and `mailto:`/`tel:` anchors lacked `toSafeHref` or `noopener`, and push notification navigation accepted arbitrary strings. | Medium | Fixed | Blocked embedded credentials in `normalizeCommunityLinkUrl`, enforced `toSafeHref` and `rel="noopener noreferrer"` across member/community/sheet components, and restricted push navigation targets to same-origin relative URLs. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Password Hashing & Device PINs | `src/server/routes.ts`, `src/server/deviceAuthService.ts` | Uses `bcryptjs` (cost factor 10) for account passwords and device PINs with lockout after 5 failed PIN attempts. |
| Two-Factor Admin Step-Up (TOTP) | `src/server/totp.ts`, `src/server/routes.ts` | Sensitive treasury, loan disbursement, and admin user actions verify encrypted TOTP secrets and replay windows before committing state changes. |
| Role-Based Access Control | `src/server/auth.ts`, `src/server/routes.ts` | Every protected endpoint authenticates active user records from storage and enforces active role privileges (`admin`, `manager`, `member`). |
| Sensitive Field Encryption & Audit Integrity | `src/server/crypto.ts`, `src/server/coopService.ts` | Activation OTP secrets and TOTP secrets are encrypted with AES-256-GCM; audit log entries are chained with SHA-256 hashes. |
| Abuse Throttling | `src/server/routes.ts` | Dedicated rate limiters protect auth endpoints, public agreement verification lookups, and file uploads. |
| Third-Party Dependencies | `package.json` | Dependency manifest reviewed; no extra unvetted dependencies introduced (`package-lock.json` is absent in this environment, so `npm audit` could not run without generating a lockfile). |

## PoC Verification

### 1. Stale Session Rejection After Password or Role Change
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Session Version Invalidation |
| Impact | High |
| Affected File | `src/server/auth.ts:108`, `src/server/routes.ts:2208` |
| Test Scenario | Member signs in (receiving JWT with `tv: 0`), updates password via `POST /api/profile/password`, then replays the previous JWT against `GET /api/auth/me`. |

#### How It Was Fixed
Each JWT now includes the user's current `tokenVersion` (`tv`), and password changes, admin resets, suspensions, and role removals increment `user.tokenVersion` in atomic storage writes while rotating the active client session token.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/profile/password` verifies current password and increments `target.tokenVersion` (`src/server/routes.ts:2208`) | Prior version (`0`) is superseded (`1`) |
| 2 | Client sends replayed `tv: 0` token to `GET /api/auth/me` | Token enters `verifySessionTokensToUser` |
| 3 | `findMatchingSessionForUser` compares `decoded.tv` vs `user.tokenVersion` (`src/server/auth.ts:397`) | Mismatch rejects token (`null` / HTTP `401`) |

#### Conclusion
**Fix Verified** - Replaying an old JWT after a password change, admin password reset, or role downgrade is immediately rejected with HTTP `401`.

---

### 2. Cross-Site Request Forgery (CSRF) Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Mutating Origin Validation |
| Impact | High |
| Affected File | `src/server/auth.ts:522`, `src/server/routes.ts:411` |
| Test Scenario | Cross-site attacker page issues `POST /api/auth/logout` with `Origin: https://evil.example` (or sandboxed `Origin: null`) against `Host: localhost:3000`. |

#### How It Was Fixed
Mounted `enforceCsrfProtection` on `apiRouter`, checking `Origin` and `Referer` against allowed server hosts (`Host`, `X-Forwarded-Host`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, `VERCEL_URL`) for mutating HTTP methods while permitting explicit non-simple `X-Amanah-Session` requests.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/logout` reaches `apiRouter.use(enforceCsrfProtection)` (`src/server/routes.ts:411`) | Enters `validateSameOriginRequest` |
| 2 | `Origin: https://evil.example` (or `null`) fails host match (`src/server/auth.ts:588`) | Validation returns `false` |
| 3 | Middleware responds with HTTP `403` JSON error | **Cross-Site Request Blocked** |

#### Conclusion
**Fix Verified** - Forged cross-origin mutating requests without an explicit session header are blocked with HTTP `403`.

---

### 3. Spoofed Image Upload & Non-Image Identity Document Upload Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unrestricted File Upload & Magic-Byte Bypass |
| Impact | High |
| Affected File | `src/server/imagekitStorage.ts:291`, `src/server/routes.ts:773`, `src/server/routes.ts:848` |
| Test Scenario | (a) Unauthenticated `POST /api/upload` with `category: 'document'`; (b) uploading an HTML payload disguised as `image/png`; (c) uploading a PDF to `member-nid-back`; (d) requesting `GET /api/uploads/evil.html`. |

#### How It Was Fixed
Restricted unauthenticated uploads to signup KYC categories only, moved the identity-document raster MIME check ahead of PDF branching, required PNG/JPEG/WEBP/GIF magic bytes on all raster uploads, and locked local file downloads to `ALLOWED_LOCAL_UPLOAD_TYPES`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `category: 'document'` hits `PUBLIC_SIGNUP_UPLOAD_CATEGORIES` check (`src/server/routes.ts:848`) | Rejected with HTTP `401` |
| 2 | Spoofed `image/png` fails `hasValidRasterSignature` magic-byte check (`src/server/imagekitStorage.ts:300`) | Throws validation error (HTTP `400`) |
| 3 | PDF sent as `member-nid-back` fails `isIdentityDoc` allowlist (`src/server/imagekitStorage.ts:291`) | Throws validation error (HTTP `400`) |
| 4 | Request to `/api/uploads/evil.html` fails `ALLOWED_LOCAL_UPLOAD_TYPES` (`src/server/routes.ts:773`) | Rejected with HTTP `400` |

#### Conclusion
**Fix Verified** - Spoofed MIME headers, non-raster KYC documents, unauthenticated general uploads, and non-allowlisted download extensions are all rejected cleanly.

---

### 4. Unsafe URL Schemes, CSV Formula Payloads, and Email Header Newlines
#### Summary
| Field | Value |
|---|---|
| Issue Type | Scriptable URL Schemes, CSV Formula Injection & Email Header Injection |
| Impact | Medium |
| Affected File | `src/utils/safeUrl.ts:28`, `src/server/coopService.ts:1417`, `src/server/emailService.ts:262`, `src/server/routes.ts:3432` |
| Test Scenario | (a) Submitting `receiptPhotoUrl: "javascript:alert(1)"` to `POST /api/contributions`; (b) exporting a CSV cell containing `=CMD|"/C calc"!A0`; (c) passing `"Welcome\r\nBcc: evil@example.com"` into email subject/headers. |

#### How It Was Fixed
Enforced `isSafeUploadedUrl` / `normalizeSafeHttpUrl` / `toSafeHref` across backend mutations and UI links, neutralized leading `=`, `+`, `-`, `@`, `\t`, `\r` characters in `escapeCsvCell`, and stripped CR/LF control characters via `stripCrlf`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/contributions` checks `receiptPhotoUrl` with `isSafeUploadedUrl` (`src/server/routes.ts:3432`) | Returns HTTP `400` |
| 2 | `escapeCsvCell('=CMD|"/C calc"!A0')` prepends `'` (`src/server/coopService.ts:1417`) | Emits `"'=CMD|\"\"/C calc\"\"!A0"` |
| 3 | `stripCrlf` strips `\r\n` before SMTP/Gmail header emission (`src/server/emailService.ts:283`) | Emits single-line safe header value |

#### Conclusion
**Fix Verified** - Scriptable link schemes, spreadsheet formula triggers, and multi-line header injection payloads are neutralized across inputs, exports, and rendered links.

---

### 5. Active 2FA Overwrite Protection & Draft Post Isolation
#### Summary
| Field | Value |
|---|---|
| Issue Type | 2FA Disable Bypass & Unpublished Draft Interaction |
| Impact | High |
| Affected File | `src/server/routes.ts:1716`, `src/server/routes.ts:11235` |
| Test Scenario | (a) Active 2FA user calls `POST /api/auth/2fa/setup` attempting to reset `totpEnabled` without supplying a TOTP code; (b) another member reacts or votes on a `status: 'draft'` community post. |

#### How It Was Fixed
`POST /api/auth/2fa/setup` now refuses to overwrite an enabled TOTP configuration (`409 Conflict`) until disabled via code verification, sets `no-store` cache headers, and community engagement endpoints reject `draft` posts.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/2fa/setup` checks `user.totpEnabled && user.encryptedTotpSecret` inside `updateVaultState` (`src/server/routes.ts:1732`) | Throws `TWO_FACTOR_ALREADY_ENABLED` -> HTTP `409` |
| 2 | Member sends reaction or poll vote to `post-draft-1` (`src/server/routes.ts:11238`, `11528`) | `post.status === 'draft'` check returns `404` |

#### Conclusion
**Fix Verified** - Active two-factor protection cannot be cleared via `/auth/2fa/setup`, and unpublished draft community posts remain isolated from member interaction.
