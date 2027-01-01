<div align="center">

![Portkiro Animated Hero Banner](.github/assets/hero-banner.svg)

<br/>

[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=20&pause=1200&color=38BDF8&center=true&vCenter=true&width=760&lines=3D+Interactive+Portfolio+%2B+2FA+Admin+CMS;Cloudinary+Media+Pipeline+(Images%2C+Videos+%26+PDFs);Private+Telegram+AI+Assistant+(Schedule%2C+Tasks+%26+Reminders);Free+English%2C+Amharic+%26+Bilingual+Edge+TTS+Voice)](https://github.com/Degky827/Portfolio)

<p>
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 18" />
  <img src="https://img.shields.io/badge/Three.js-3D_WebGL-000000?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js" />
  <img src="https://img.shields.io/badge/Express-v5-0F172A?style=for-the-badge&logo=express&logoColor=white" alt="Express v5" />
  <img src="https://img.shields.io/badge/MongoDB-Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Cloudinary-CDN_Media-3448C5?style=for-the-badge&logo=cloudinary&logoColor=white" alt="Cloudinary" />
  <img src="https://img.shields.io/badge/Telegram-Personal_AI_Bot-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram Bot" />
  <img src="https://img.shields.io/badge/Voice-Edge_TTS_(EN%2FAM)-8B5CF6?style=for-the-badge&logo=waveform&logoColor=white" alt="Edge TTS" />
  <img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
</p>

</div>

---

## Overview

**Portkiro** is a production full-stack **3D Developer Portfolio CMS** paired with a **2FA-secured Admin Dashboard**, **Cloudinary CDN media pipeline**, **Gemini AI Copilot**, and a private **Telegram Personal AI Assistant** with free **English, Amharic, and bilingual voice synthesis**.

- **3D Scrollable Public Portfolio:** Interactive Three.js experience, multilingual (`en` / `am`), project & certificate galleries, CV preview/export, and AI Copilot widget.
- **26-Module Admin CMS:** Project, skill, experience, testimonial, media, backup, import/export, visitor analytics, and security audit management.
- **Cloudinary-First Media Storage:** Images, HD videos (chunked `upload_large`), and raw PDFs/documents upload directly to Cloudinary via `os.tmpdir()` staging (zero local disk pollution when `STORAGE_PROVIDER=cloudinary`).
- **Private Telegram Personal AI Assistant:** Dedicated owner-only schedule, task, persistent reminder, quiet hours, daily briefing, and free Edge TTS voice workflows.

---

## System Architecture

<div align="center">

![Portkiro Animated Architecture Flow](.github/assets/architecture-flow.svg)

</div>

```mermaid
flowchart LR
    V[Visitor / Admin Browser<br/>Vercel React + Three.js] -->|HTTPS + JWT / CSRF| API[Render Express v5 Server<br/>124 REST Endpoints + Socket.IO]
    API -->|Mongoose| DB[(MongoDB Atlas<br/>Portfolio + Assistant + Job Queue)]
    API -->|Signed / Direct CDN| CLD[(Cloudinary<br/>Images · Videos · Raw PDFs)]
    TG[Telegram Mobile / Desktop] <-->|Webhook + Secret Token| API
    API -->|Interactive Voice Tests| NTTS[Pure-Node msedge-tts<br/>EN · AM · Bilingual MP3]
    WIN[Windows 11 Voice Worker<br/>Python edge-tts + Task Scheduler] <-->|Atomic Leases| DB
    WIN -->|sendVoice / Text Fallback| TG
```

---

## Core Feature Modules

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🌐 Portfolio &amp; Admin CMS</h3>
      <ul>
        <li><b>3D WebGL Portfolio:</b> React 18, Vite, Tailwind CSS v4, Three.js, Framer Motion, Recharts, i18next (<code>en</code> &amp; <code>am</code>).</li>
        <li><b>Auth &amp; Security:</b> Email/password + Google OAuth + Telegram OIDC (PKCE + <code>state</code> + <code>nonce</code>), TOTP 2FA (<code>ENABLE_2FA=true</code>), bcryptjs (12 rounds), CSRF protection, and session management.</li>
        <li><b>Media Storage:</b> <code>STORAGE_PROVIDER=cloudinary</code> routes images, videos, and PDFs straight to Cloudinary with signed PDF proxy streaming &amp; automatic cleanup.</li>
        <li><b>AI &amp; Analytics:</b> Gemini AI Copilot, real-time Socket.IO visitor tracking, and Telegram login/contact/error notifications.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🤖 Telegram Personal AI Assistant</h3>
      <ul>
        <li><b>Private Owner Security:</b> Strict numeric <code>TELEGRAM_ASSISTANT_ALLOWED_USER_ID</code> verification isolated from <code>ADMIN_TELEGRAM_ID</code>, private-chat enforcement, and deduplicated updates/callbacks.</li>
        <li><b>Schedules &amp; Tasks (<code>Africa/Addis_Ababa</code>):</b> Interactive CRUD wizards, conflict warnings, daily/weekly/monthly recurrences, task priorities, overdue detection, and search.</li>
        <li><b>Persistent Reminders:</b> MongoDB <code>ReminderJob</code> queue with atomic leases, crash recovery, snooze (5m/15m/30m/1h), 7 AM morning briefings, 8 PM reports, and midnight-crossing quiet hours.</li>
        <li><b>Free Edge TTS Voice:</b> English (<code>Aria</code>/<code>Guy</code>), Amharic (<code>Mekdes</code>/<code>Ameha</code>), and bilingual voice notes via pure-Node <code>msedge-tts</code> on Render or the Windows 11 worker.</li>
      </ul>
    </td>
  </tr>
</table>

<details>
<summary><b>📱 Telegram Bot &amp; Assistant Command Reference</b></summary>

| Category | Command | Description |
|---|---|---|
| **Portfolio Admin** | `/start`, `/help`, `/status`, `/health`, `/visitors`, `/admin` | Portfolio health, live visitor analytics, admin login guide, and full authorized command list |
| **Assistant Core** | `/assistant`, `/assistant_help`, `/assistant_status`, `/assistant_back` | Assistant home dashboard, diagnostics, help, and Portfolio Desk return |
| **Schedules** | `/today`, `/week` | Ethiopian local time (`Africa/Addis_Ababa`) daily &amp; weekly schedules with recurring events |
| **Tasks** | `/tasks`, `/pending`, `/completed` | Paginated tasks, status/priority/overdue filters, and search |
| **Reminders** | `/reminders`, `/upcoming`, `/remind`, `/reminder_settings` | Custom, schedule, and task reminders, snooze, quiet hours, and daily briefings |
| **Voice TTS** | `/voice` | Toggle voice delivery, choose EN/AM/Bilingual voices, speed (`0.85x`–`1.25x`), and send voice tests |

</details>

---

## Project Structure

```text
Portfolio/
├── .github/assets/         Animated SVG banners & architecture visuals
├── backend/
│   └── src/
│       ├── admin/          Auth, analytics, backups, maintenance, media, security
│       ├── public/         Projects, skills, about, certificates, CV, contact, settings
│       ├── ai/             Gemini AI Copilot & RAG services
│       ├── modules/
│       │   ├── assistant/  Personal assistant, schedules & tasks (Phases 1–2)
│       │   ├── reminders/  Persistent worker, briefings & quiet hours (Phase 3)
│       │   └── voice/      Free Edge TTS (Python & pure-Node msedge-tts) (Phase 4)
│       ├── jobs/           Standalone reminder & Windows 11 voice workers
│       ├── infrastructure/ Config, MongoDB, Socket.IO, Telegram bot, Cloudinary/MinIO
│       └── shared/         Middleware, 23+ Mongoose models, audit logging
├── frontend/
│   └── src/
│       ├── admin-manager/  26 admin dashboard modules
│       ├── public-portfolio/ Portfolio pages & Three.js 3D engine
│       ├── ai/             Chat assistant widget
│       └── locales/        English & Amharic i18n
└── windows-worker/         Windows 11 Edge TTS lifecycle & Task Scheduler scripts
```

---

## Quick Start

### 1. Docker (Recommended for Local Full Stack)

```bash
git clone https://github.com/Degky827/Portfolio.git
cd Portfolio
cp .env.example .env   # Fill in MongoDB, JWT_SECRET, Cloudinary, and Telegram keys
docker compose up -d
```

- **App:** `http://localhost:5001`
- **API Docs (Swagger — 124 endpoints / 26 tag groups):** `http://localhost:5001/api/docs`
- **MongoDB Express (dev):** `http://localhost:8081`

### 2. Local Development

```bash
# Backend
cd backend && npm install && npm run dev

# Frontend (separate terminal)
cd frontend && npm install && npm run dev
```

- **Frontend:** `http://localhost:5173`
- **Backend:** `http://localhost:5000`

### 3. Windows 11 Voice Worker (Optional Always-On Scheduled Voice Delivery)

```powershell
# 1. Setup Python venv + edge-tts and verify EN/AM voices
.\windows-worker\setup.ps1

# 2. Check MongoDB, queue, and voice health
.\windows-worker\health-check.ps1

# 3. Start hidden background worker + auto-start on Windows logon
.\windows-worker\register-task.ps1
.\windows-worker\start-worker.ps1
```

---

## Environment Variables & Deployment

| Service | Platform | Configuration |
|---|---|---|
| **Backend + Bot Webhook** | Render | Start: `node src/server.js` (Node or `Dockerfile`) |
| **Frontend UI** | Vercel | Root: `frontend`, Framework: Vite |
| **Database & Media** | MongoDB Atlas + Cloudinary | `MONGO_URI`, `STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_*` |

<details>
<summary><b>⚙️ Required &amp; Key Environment Variables (<code>.env.example</code>)</b></summary>

| Variable | Purpose |
|---|---|
| `MONGO_URI` | MongoDB Atlas or local connection string |
| `JWT_SECRET` | Random hex secret (`openssl rand -hex 32`) |
| `ENABLE_2FA` | Set `true` to enable TOTP authenticator setup in Admin Security |
| `STORAGE_PROVIDER` | `cloudinary` (production CDN), `minio`, or `local` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloud storage for images, videos, and raw PDFs |
| `TELEGRAM_BOT_TOKEN`, `ADMIN_TELEGRAM_ID` | Telegram portfolio alerts &amp; admin login notifications |
| `TELEGRAM_ASSISTANT_ALLOWED_USER_ID` | Numeric Telegram user ID permitted to use private Personal Assistant |
| `TELEGRAM_CLIENT_ID`, `TELEGRAM_CLIENT_SECRET`, `TELEGRAM_REDIRECT_URI` | Telegram OIDC login configuration |
| `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_WEBHOOK_URL` / `RENDER_EXTERNAL_URL` | Secured production Telegram webhook |
| `TZ` | Set `Africa/Addis_Ababa` for schedules, briefings &amp; quiet hours |
| `REMINDER_WORKER_MODE` | Set `text` on cloud text workers so voice jobs stay reserved |
| `GOOGLE_CLIENT_ID`, `GEMINI_API_KEY`, `SMTP_*` | Google Sign-In, AI Copilot, and SendGrid contact email |

</details>

```bash
# Register / inspect production Telegram webhook without printing secrets
npm --prefix backend run telegram:webhook
npm --prefix backend run telegram:webhook:info
```

---

## Testing & Quality Assurance

```bash
# Backend full suite
npm --prefix backend test

# Personal Assistant Phases 1–4 + Telegram + Auth regression suite
npm --prefix backend run test:phase4

# Frontend build & tests
npm --prefix frontend run build
npm --prefix frontend test
```

---

## Security & License

- **Security:** `bcryptjs` (12 rounds), TOTP 2FA (`speakeasy`), HTTP-only cookies, CSRF tokens, Helmet CSP, `express-rate-limit`, `mongo-sanitize`, constant-time Telegram ID verification, and SSRF-guarded media proxy.
- **License:** ISC

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:38BDF8,50:818CF8,100:2DD4BF&height=95&section=footer" width="100%" alt="Animated Wave Footer" />

</div>
