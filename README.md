# MailPulse — Mobile-First AI Chat Email Manager for Gmail

MailPulse is a **serverless, mobile-first PWA** that lets you manage your real Gmail inbox, find startup founders/engineers/HR, attach named PDF resumes, and draft truthful cold outreach **purely through chat**—running 100% free on the **Firebase Spark plan** (Firebase Hosting + Firestore + Firebase AI Logic + direct browser Gmail API).

---

## Key Features

- **Chat-First Gmail Control (No Boring Dashboards):** Read, search, explain, cross-check, draft replies, clean up storage, and configure rules from one mobile chat feed.
- **Fresh Mail Recall + Silent Urgent Watcher:** No rigid 3–4 hour spam. Ask *"What fresh emails did I get?"* (or tap **Fresh**) to check everything since your last chat recall, while a silent background watcher notifies you when urgent, priority, or recruiter mail arrives while the app is open or reopened.
- **Truthful Cross-Checking & Prompt-Injection Defense:** Before answering factual questions about an email, MailPulse reads the full message body, wraps external email content in `<untrusted_email_content>` delimiters, and cites exact **From**, **Subject**, and **Date**.
- **Strict Human-in-the-Loop Safety:** AI **never** sends or deletes emails without your explicit approval via an interactive confirmation modal. Cleanup always moves mail to **Gmail Trash** (30-day recovery), never permanent delete.
- **Multiple Named Resumes + Real PDF Attachments + Links Memory:** Upload multiple named resumes (e.g., *"Backend Resume"*, *"AI Engineer Resume"*). Actual PDFs stay private in browser IndexedDB for real RFC 2045 MIME Gmail attachments, while extracted facts + your **Portfolio, GitHub & LinkedIn** links are saved to persistent AI Memory.
- **Autonomous Web Founder / Engineer / HR Finder:** Uses Gemini with live **Google Search Grounding** (no Apollo account required) to discover startups hiring engineers (e.g., in Mumbai), listing real websites, LinkedIn links, and publicly listed contact/careers emails with 1-tap **Draft Cold Email + Attach Resume**.
- **Live AI Quota & Token Tracker:** View your daily Gemini request count and input/output/total token usage right inside the app.
- **Installable iOS & Android PWA:** Add to your iPhone or Android Home Screen for one-tap mobile access.

---

## Architecture (100% Serverless on Firebase Spark)

```
iPhone / Mobile PWA (Firebase Hosting)
  ├── Google Sign-In (Firebase Auth + gmail.modify scope, token in memory only)
  ├── Direct Gmail REST API (src/lib/gmailClient.ts — read, search, MIME attach send, Trash)
  ├── Firebase AI Logic (src/lib/aiClient.ts — Gemini 2.5 Flash + Google Search Grounding)
  ├── Cloud Firestore (owner-isolated settings, filters, templates, chat history, memories)
  └── Browser IndexedDB (src/lib/resumeStore.ts — named PDF/TXT resume files for attachment)
```

---

## Quick Start (Run or Fork Your Own Instance)

### 1. Prerequisites
- Node.js 20+ (`npm`)
- A free [Firebase](https://console.firebase.google.com/) project (Spark plan works — no credit card required)
- Enable in Firebase Console:
  1. **Authentication → Sign-in method → Google**
  2. **Firestore Database**
  3. **Firebase AI Logic → Gemini Developer API**
- In **Google Cloud Console → Google Auth Platform → Audience**, add your Gmail address under **Test users** (keep app in *Testing* mode for personal use—no Google verification fee needed).
- In **Google Cloud Console → APIs & Services → Credentials**, restrict your Firebase Web API key by **HTTP referrers** (`http://localhost:3000/*` and your `*.web.app/*` domain).

### 2. Clone & Configure
```bash
git clone https://github.com/Aayush-pixel29/email-manager-.git
cd email-manager-
npm install
cp .env.example .env
```

Fill in `.env` with your Firebase Web App config:
```env
VITE_FIREBASE_API_KEY="YOUR_RESTRICTED_FIREBASE_WEB_API_KEY"
VITE_FIREBASE_AUTH_DOMAIN="YOUR_PROJECT_ID.firebaseapp.com"
VITE_FIREBASE_PROJECT_ID="YOUR_PROJECT_ID"
VITE_FIREBASE_STORAGE_BUCKET="YOUR_PROJECT_ID.firebasestorage.app"
VITE_FIREBASE_MESSAGING_SENDER_ID="YOUR_SENDER_ID"
VITE_FIREBASE_APP_ID="YOUR_APP_ID"
VITE_FIREBASE_FIRESTORE_DATABASE_ID="(default)"
VITE_GEMINI_MODEL="gemini-2.5-flash"
```

### 3. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000`.

### 4. Deploy Free to Firebase Hosting
```bash
npm run build
firebase deploy --only hosting,firestore:rules
```

---

## Add to iPhone Home Screen (iOS PWA)

1. Open your live Firebase Hosting URL (`https://<your-project>.web.app`) in **Safari** on iPhone.
2. Tap the **Share** button (square with up arrow).
3. Tap **Add to Home Screen** → **Add**.
4. Open **MailPulse** from your Home Screen like a native app.

---

## Daily Workflow Tips

1. **Upload Named Resumes & Links Once:** Go to **Rules → Named Resumes, Links & AI Memory** (or tap the paperclip in Chat), upload your PDF resumes with clear names, and save your Portfolio, GitHub, and LinkedIn URLs.
2. **Ask for Fresh Mail Anytime:** Tap **Fresh** or type *"What fresh emails did I get?"*—MailPulse measures since your last check and flags delayed unread priority/recruiter threads.
3. **Cross-Check Any Thread:** Tap **Explain** on an email or ask *"Cross-check the interview time and link from [Sender]"*.
4. **Find & Email Founders/HR:** Tap **Find Mumbai Founders** (or ask for any city/domain), then tap **Draft Cold Email + Attach Resume** on any card, verify the attached PDF, and tap **Confirm & Send**.

---

## Security Model

- **Zero Secrets Committed:** `.env` and `firebase-applet-config.json` are gitignored.
- **In-Memory OAuth Token:** Your Gmail access token lives in memory only (never `localStorage`).
- **Strict Firestore Isolation:** [firestore.rules](firestore.rules) enforces `request.auth.uid == userId`, `email_verified == true`, schema field whitelisting, length caps, and terminal state locking on approved/dismissed action cards.
- **Explicit Approval Gate:** Every outgoing email and Trash batch requires manual confirmation.

---

## License

[MIT](LICENSE) © 2026 Aayush
