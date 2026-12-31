# Free Windows 11 Voice Worker (Telegram Personal AI Assistant)

Runs the persistent reminder and Edge TTS voice delivery worker locally on Windows 11 so Render continues hosting only the free Express API and Telegram webhook.

## Architecture

- **Render Web Service (`backend/src/server.js`)**: Hosts the Express API, portfolio website/admin auth, and Telegram webhook; schedules `AssistantReminder` and `ReminderJob` records into MongoDB Atlas without needing Python or a paid Render background worker.
- **Windows 11 Voice Worker (`backend/src/jobs/windowsVoice.worker.js`)**: Connects directly to the existing MongoDB Atlas database, atomically claims due jobs via `ReminderJob` leases, synthesizes English (`en-US-AriaNeural` / `en-US-GuyNeural`), Amharic (`am-ET-MekdesNeural` / `am-ET-AmehaNeural`), or bilingual MP3 audio via Python `edge-tts`, and delivers voice notes through the existing Telegram Bot API.
- **Voice Disable & Fallback Behavior**:
  - When voice is disabled for a reminder type in `AssistantSettings`, jobs are delivered as normal Telegram HTML text messages.
  - When Edge TTS fails transiently, bounded retries run first; if retries are exhausted or Edge TTS fails permanently (e.g. missing package or Telegram voice restriction), delivery falls back to text while preserving reminder state and tracking `fallbackUsed: true`.
- **No Competing Workers**:
  - `ReminderJob.deliveryChannel` distinguishes `'voice'` and `'text'` jobs.
  - `backend/src/jobs/reminder.worker.js` defaults to `REMINDER_WORKER_MODE=text`, so even if run separately it will never claim `'voice'` jobs.
  - On Windows 11 with no separate Render worker, `WINDOWS_VOICE_WORKER_MODE=all` (default) lets the Windows worker process both voice and text/fallback jobs safely under a single-instance PID lockfile + MongoDB lease.

## Requirements

- Windows 11 computer **must stay powered on, awake (sleep disabled or configured appropriately), and connected to the internet** for automatic voice reminders and daily briefings.
- Node.js 18+
- Python 3.10+ (verified on Python 3.12)
- Credentials configured in `backend/.env` (never committed to Git):
  - `MONGO_URI`
  - `JWT_SECRET`
  - `TELEGRAM_BOT_TOKEN`
  - `TELEGRAM_ASSISTANT_ALLOWED_USER_ID`

## Setup & Usage

Run from the repository root in PowerShell:

```powershell
# 1. Create isolated Python venv, install edge-tts, and verify voices/config
.\windows-worker\setup.ps1

# 2. Run health check
.\windows-worker\health-check.ps1

# 3. Start background worker (or add -Foreground to watch logs live)
.\windows-worker\start-worker.ps1

# 4. Stop worker gracefully
.\windows-worker\stop-worker.ps1

# 5. Optional: Register automatic startup in Windows Task Scheduler
.\windows-worker\register-task.ps1
```

To unregister the Windows Task Scheduler startup job:

```powershell
.\windows-worker\register-task.ps1 -Unregister
```
