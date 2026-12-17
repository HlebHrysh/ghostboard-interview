# 👻 Ghostboard — AI Interview Copilot & Teleprompter

Ghostboard is a real-time AI assistant for technical software engineering interviews. It listens to your interview audio, cleans up spoken developer slang, and streams structured, concise answers to your screen in ~1.4 seconds — or mirrors them to a second device over Wi-Fi.

---

## ✨ What It Does

- **Real-Time Speech-to-Answer:** Captures meeting/system audio via **Deepgram Nova-3**, normalizes spoken technical terms (English, Ukrainian, Russian), and generates structured answers with **Google Gemini** (with automatic fallback).
- **Freeze Mode (`Space`):** Lock the current answer on screen while you speak, so new incoming questions queue up in the background without jumping your view.
- **Screen & Code OCR (`F9`):** Capture a coding problem or snippet from your screen and get complexity analysis, edge cases, and step-by-step explanations.
- **Panic Shield (`Esc`):** Instantly disguise the interface as a Linux terminal / IDE workspace.
- **Second-Device Teleprompter (`/companion`):** Mirror live answers and notes to a phone, tablet, or second laptop on your local network via SSE.
- **Mock Interviews & Scorecard:** Practice with AI mock interviews (`/mock-interview`) and review performance breakdowns (`/scorecard`).
- **Personalized Context:** Add your CV, tech stack, pet projects, and target role presets in `/profile` so answers match your actual experience.
- **Desktop App & Chrome Extension:** Includes a native **Tauri** desktop wrapper (`desktop/`) and a **Chrome Extension** (`extension/`).

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action | What it does |
| :--- | :--- | :--- |
| `Space` | **Freeze Mode** | Pin/unpin the current answer while AI keeps listening in the background. |
| `Q` / `Й` | **Concise Mode** | Switch to a 3-bullet blitz summary for fast answers. |
| `←` / `→` | **Navigate Cards** | Move between newer and older question cards without scrolling. |
| `C` / `С` | **Copy Answer** | Copy the active answer to your clipboard. |
| `F9` | **Screen OCR** | Capture and analyze code or problems from your screen. |
| `Esc` | **Panic Shield** | Toggle the emergency terminal/IDE disguise overlay. |

---

## 🏗️ How It Works

```text
Interviewer Audio (Meet / Zoom / System Loopback)
  │
  ▼  16 kHz PCM WebSocket
Deepgram Nova-3 (Live Speech-to-Text)
  │
  ▼  Raw transcript
Tech Speech Normalizer (116+ phonetic rules for dev terms)
  │
  ▼  Normalized question + your CV/role context
Gemini Flash (with automatic model fallback)
  │
  ├──▶ Main Copilot UI (/interview)
  └──▶ Companion Teleprompter (/companion on phone/tablet/2nd laptop)
```

---

## 🚀 Quick Start (Local Development)

### 1. Prerequisites
- **Node.js** 18+ (tested on v20+)
- **API Keys**:
  - [Google AI Studio](https://aistudio.google.com/app/apikey) (`GEMINI_API_KEY`)
  - [Deepgram Console](https://console.deepgram.com/signup) (`DEEPGRAM_API_KEY`)

### 2. Clone & Install
```bash
git clone https://github.com/HlebHrysh/ghostboard-interview.git
cd ghostboard-interview
npm install
```

### 3. Configure Environment
Copy the example environment file or create `.env.local` in the project root:

```bash
cp .env.example .env.local
```

At minimum for local development, set:
```env
GEMINI_API_KEY=your_gemini_api_key
DEEPGRAM_API_KEY=your_deepgram_api_key
```

> **Note:** In local `development` mode, PostgreSQL (`DATABASE_URL`) and Upstash Redis (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) are optional — the app falls back to in-memory storage automatically. For production deployments, see [`.env.example`](.env.example) for required variables (`DATABASE_URL`, `SESSION_SECRET`, Upstash Redis, billing, etc.). You can also configure API keys at runtime in `/settings`.

### 4. Start the App
```bash
npm run dev
```
Open **`http://localhost:3001`** in your browser.

---

## 🎙️ Audio Capture Setup

To let Ghostboard hear the interviewer (system/tab audio) instead of just your microphone:

- **Linux (PipeWire / PulseAudio):** Ghostboard can set up a virtual loopback sink automatically when starting an interview. Make sure `pactl` is installed.
- **Windows:** Install [VB-Audio Virtual Cable](https://vb-audio.com/Cable/), route your call output (Meet/Zoom) to **CABLE Input**, and select **CABLE Output** in Ghostboard.
- **macOS:** Install [BlackHole](https://github.com/ExistentialAudio/BlackHole), create a **Multi-Output Device** (BlackHole + your headphones) in **Audio MIDI Setup**, set it as system output, and select **BlackHole** as Ghostboard's input.

---

## 📱 Second-Device Teleprompter (`/companion`)

To view live answers on another laptop, tablet, or phone without switching tabs:
1. Make sure both devices are on the same Wi-Fi/LAN.
2. Find your PC's local IP (e.g. `192.168.1.50`).
3. Open **`http://<YOUR-PC-IP>:3001/companion`** on the second device (or scan the QR code from the app).

---

## 🧩 Desktop App, Extension & Deployment

- **Desktop App (Tauri):** Run `npm run desktop` for local development or `npm run desktop:build` to bundle for Linux/macOS/Windows (see `desktop/`).
- **Chrome Extension:** Load the unpacked extension from `extension/` in `chrome://extensions` (see `extension/README.md`).
- **Docker:** Run with `docker-compose.yml` / `Dockerfile`.
- **Google Cloud:** See `DEPLOY_GOOGLE_CLOUD.md` for Cloud Run deployment instructions.

---

## 🛠️ Useful Commands

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Next.js dev server on port `3001` |
| `npm run build` | Production build |
| `npm run start` | Start production server on port `3001` |
| `npm run test` | Run Vitest unit/security tests |
| `npm run lint` | Run ESLint |
| `npm run healthcheck` | Run local healthcheck script |
| `npm run desktop` | Launch Tauri desktop app in dev mode |

---

## 🛡️ Privacy & Security

- **No Server Audio Storage:** Audio streams over encrypted WebSockets for live transcription and is not saved as recordings on the server.
- **Local-First Options:** Profile context and session preferences can stay in local browser storage, with PostgreSQL/Redis used when configured for persistent accounts and multi-device sync.
- **Stealth Controls:** Instant Panic Shield (`Esc`) and separate companion view keep your main screen clean during screen sharing.

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.
