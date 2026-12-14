---
name: mailpulse-ops
description: "Project-specific gstack engineering, AI truthfulness, security, and Firebase Spark deployment playbook for MailPulse (mobile-first AI chat email manager for Gmail)."
---

# MailPulse — gstack Engineering, AI & Security Skill

Use this skill whenever planning, modifying, reviewing, testing, or deploying changes in the **MailPulse** repository.

## 1. Product & Architecture Invariants (CEO + Eng Lens)
1. **Chat-First, Zero Dashboard Bloat:** Every core workflow (fresh mail recall, delayed unread triage, cross-checking email facts, autonomous web contact discovery, cold outreach drafting with named resume attachments, storage cleanup, memory capture) must be executable directly from Chat on a mobile screen.
2. **Free Firebase Spark First:** The production web app MUST work 100% serverless on Firebase Hosting + Cloud Firestore + Firebase AI Logic (`src/lib/aiClient.ts`) + direct browser Gmail API (`src/lib/gmailClient.ts`) without requiring Cloud Run/Blaze.
3. **Fresh-Since-Last-Check over Fixed Spam Timers:** Never re-introduce noisy fixed-interval chat spam. Use `settings.lastDigestAt` as the last-check watermark (`after:<unix_sec>`) plus the quiet urgent-mail watcher (`in:inbox is:unread newer_than:1d`) that notifies only on genuinely urgent/priority/recruiter mail.
4. **Named Resumes Stay Private & Local:** Binary PDF/TXT resume files live in IndexedDB (`src/lib/resumeStore.ts`) so they can be attached via RFC 2045 `multipart/mixed` MIME in `src/lib/gmailClient.ts` without bloating Firestore. Extracted text facts + Portfolio/GitHub/LinkedIn links live in `memories`.

## 2. AI Truthfulness, Quota & Responsible Manager Rules
1. **Cross-Check Before Answering:** The AI agent MUST call `read_email_body` before answering specific factual questions (dates, deadlines, links, salaries, recruiter names) and cite exact **From**, **Subject**, and **Date**. Never invent missing facts.
2. **Zero-Hallucination Outreach & Contacts:**
   - Ground cold outreach strictly in saved `memories`, `storedResumes`, and `userBio`.
   - In `find_contacts_web` (Google Search Grounding), NEVER fabricate personal email addresses—only return publicly listed or careers emails and label `emailSource` honestly (`public` | `careers` | `unknown`).
3. **Mandatory Quota Tracking:** Every Gemini `generateContent` call MUST pass `response.usageMetadata` to `recordAiUsage()` (`src/lib/quotaTracker.ts`) so the user's daily request and token quota UI stays accurate.

## 3. Hard Security Guardrails (Non-Negotiable)
1. **Zero Secrets in Git:** `.env` and `firebase-applet-config.json` MUST remain in `.gitignore`. Before any commit, run `git status --short` and `git grep -n "AIzaSy"` to confirm zero keys are tracked.
2. **Prompt Injection Isolation & Zero-Click Exfil Defense:**
   - Every email subject, snippet, body, `messageIdHeader`, and web search result sent to Gemini MUST be wrapped in per-request random nonce tags (`<untrusted_data_${nonce}>`) with embedded tags stripped.
   - `ReactMarkdown` MUST disable `<img>` tags (`disallowedElements={['img']}`) and enforce `https?://` `urlTransform` + `rel="noopener noreferrer"`.
   - External URLs on contact cards MUST pass `sanitizeHttpUrl` (`http:` / `https:` only).
   - LLM-proposed memories (`save_user_memory`) MUST require explicit user confirmation before persisting to Firestore/localStorage.
3. **Strict Human-in-the-Loop Execution:**
   - AI tools may ONLY **propose** (`propose_email_draft`, `propose_trash_cleanup`, `suggest_filter_rule`, `save_user_memory`).
   - Sending (`gmailSendMessage`) and trashing (`gmailTrashMessages`) MUST only execute after explicit user confirmation in `ConfirmActionModal.tsx`.
   - MIME encoding in `gmailClient.ts` MUST use CSPRNG boundaries, strict MIME allowlists, RFC 2047 UTF-8 subjects, and base64 text parts.
   - Never use Gmail permanent `messages.delete`; always use `/trash` (30-day recovery).
4. **CSP, iOS Auth & Multi-Turn Safety:**
   - `firebase.json` MUST preserve `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `HSTS`, and strict `Content-Security-Policy`.
   - `firebase.ts` MUST support `signInWithRedirect` + `getRedirectResult` for iOS Safari Standalone PWA.
   - `aiClient.ts` MUST normalize multi-turn `contents` (starts with `user`, strictly alternating) and catch `RESPONSE_ERROR` safety blocks.
5. **Firestore Rule Parity:** Any new Firestore collection or field MUST be added to both `firestore.rules` and `firebase-blueprint.json` with strict owner isolation (`request.auth.uid == userId`), `email_verified == true`, field whitelisting (`hasOnly`), and size caps. Never break backward compatibility with existing deployed rules without a graceful fallback.

## 4. Verification & Release Checklist (Run Before Deploy/Push)
1. `npm run lint` (`tsc --noEmit`) — zero TypeScript errors.
2. `npm run build` (`vite build`) — verify `dist/index.html`, `dist/manifest.json`, `dist/sw.js`, and `dist/icon.svg` exist.
3. `git grep -n "AIzaSy"` — zero matches in tracked files.
4. `firebase deploy --only hosting,firestore:rules --project gen-lang-client-0416116757` — confirm live HTTPS URL responds cleanly.
5. Verify iOS PWA meta tags (`manifest.json`, `apple-mobile-web-app-capable`, `theme-color`) are intact in `index.html`.
