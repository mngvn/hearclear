# HearClear — build plan

Voice-first French/Spanish tutor. You talk with an AI partner hands-free; it answers
in character and appends 1–2 precise corrections (pronunciation with IPA, grammar,
vocab, formality, fluency). A Duolingo-style path, XP, and streaks sit on top.

## Architecture

```
┌──────────────────────── Expo app (React Native Web today, iOS/Android later) ───────────────────────┐
│                                                                                                     │
│  Mic ─► MicCapture (16 kHz PCM, 30 ms frames) ─► VAD (adaptive noise floor + hangover)               │
│              │ binary frames while speaking                 │ turn_end after N ms silence           │
│              ▼                                              ▼                                       │
│        ConversationClient (WebSocket) ◄──── events: partial/final transcript, reply text deltas,    │
│              │                                      reply audio chunks, feedback, timing, usage    │
│              ▼                                                                                      │
│   AudioQueue (plays MP3 sentence chunks)   PitchContour (YIN) ─► PitchChart (you vs native)         │
│   Screens: Path · Practice · Conversation · History · Settings · Dev latency overlay                │
│   Store (IndexedDB on web; expo-sqlite adapter later): sessions, turns, progress, usage             │
└───────────────────────────────────────────────┬─────────────────────────────────────────────────────┘
                                                │ WS /ws  ·  POST /api/tts  ·  POST /api/score
┌───────────────────────────────────────────────▼─────────────────────────────────────────────────────┐
│ Node server (keys live only here)                                                                   │
│                                                                                                     │
│  TurnPipeline                                                                                       │
│   audio ─► SttProvider (Azure streaming) ─► final transcript ──┬─► LlmProvider.partner (stream)     │
│                                                               │      └─► SentenceChunker ─► TtsProvider (Azure) ─► audio chunks
│   turn WAV ─► PronunciationEngine (Speechace) ──────┐          │                                    │
│                                                     ▼          ▼                                    │
│                                 feedback mapping (shared, deterministic) ─► LlmProvider.tutor (JSON)│
│                                                     └─► corrections + goal updates ─► client        │
│  CostMeter (per-turn $ for LLM/STT/TTS/scoring) · LatencyMarks                                      │
│  prompts/*.md (version-controlled system prompts)                                                   │
└─────────────────────────────────────────────────────────────────────────────────────────────────────┘

shared/  pure TypeScript used by both sides: types, IPA tables, feedback mapping & prioritisation,
         fluency analysis, goal detection, XP/levels/streaks, cost maths, sentence chunking.
```

Key latency idea: the partner reply never waits for scoring. Transcript → partner LLM
stream → first clause to TTS → audio starts. Pronunciation scoring + the tutor call run in
parallel and the "Quick note" appears a beat later under the same message.

## Data model (client store)

| Store | Fields |
|---|---|
| `sessions` | id, startedAt, endedAt, lang, accent, mode (`guided`/`roleplay`/`free`), lessonId?, title, goalsMet[], completed, cost {llm, stt, tts, scoring, total} |
| `turns` | id, sessionId, idx, speaker (`user`/`partner`), text, createdAt, corrections[]?, pronunciation {overall, fluency}?, latency marks? |
| `progress` | singleton: xp, lessons {lessonId → {completions, bestGoals, lastAt}}, days {YYYY-MM-DD → units}, dailyGoal |
| `usage` | id (day), totals per category |
| `settings` | singleton: lang, accent per lang, silenceMs, sensitivity, devOverlay, dailyGoal |

`Correction` = { kind: `pronunciation`/`grammar`/`vocab`/`formality`/`fluency`, said, target,
saidIpa?, targetIpa?, tip, note, impact (0–1) }.

Curriculum (`curriculum/{fr,es}.json`): units → lessons → { scenario {setting, partner
persona, register}, goals [{id, text, hints}], vocab [{term, gloss}], phrases[] }.

## Build order

1. Docs + scaffold (Expo Router app, Node server, shared lib, vitest).
2. Conversation loop end to end with one scenario, mock providers first so it runs
   without keys, then real providers (Anthropic, Azure STT/TTS, Speechace).
3. Corrections UX: try-again re-scoring, native audio 1×/0.75×, pitch overlay,
   latency overlay.
4. Curriculum JSON (8 units × 2 languages), path screen, goal detection.
5. XP/levels/streaks/daily goal, transcripts + search, cost meter.
6. Tests for core logic, headless-browser run with a fake mic, README.
