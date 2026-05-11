# Live English ↔ Italian Speech Translator

A minimal mobile-first React + TypeScript app that captures microphone audio, sends it to a Node/Express backend, and streams translation via OpenAI Realtime Translation (`gpt-realtime-translate`).

## Features

- Mobile-first UI
- One main Start/Stop button
- Language modes:
  - English → Italian
  - Italian → English
- Live transcript for original + translated text
- Translated audio playback in browser
- Basic error handling for:
  - mic permissions
  - API failures
  - disconnects
- API key stays on backend only

## Local setup

1. Install dependencies:

```bash
npm install
```

2. Create `.env` from example and set your key:

```bash
cp .env.example .env
```

3. Run frontend + backend together:

```bash
npm run dev
```

- Frontend: http://localhost:5173
- Backend health check: http://localhost:8080/health

## How it works

- Browser uses `MediaRecorder` to capture mic audio chunks.
- Browser sends chunks over WebSocket to backend (`/translate`).
- Backend opens secure WebSocket to OpenAI Realtime API using server-side `OPENAI_API_KEY`.
- Backend forwards transcript/audio events back to browser.
- Browser updates transcript and plays translated audio.

## Notes

- This is intentionally minimal and optimized for readability.
- Audio codec conversions are simplified for demo use.
