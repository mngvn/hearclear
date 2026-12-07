# Making the partner better over time — for (almost) free

The question: should HearClear train its own language model so the conversation partner gets
better over time? Short answer: **not yet, and never from scratch.** Here is what actually
moves the needle, in order of value for the effort, and when fine-tuning starts to make sense.

## Why not train a model

- **French isn't the missing piece.** Every model the setup wizard offers (Llama 3.3 70B on
  Groq, Gemini Flash, Mistral Small, Gemma 3 12B on this PC) already writes fluent French and
  Spanish. Feeding it more French text makes it *more French*, not a better A1 partner.
- **What's missing is behaviour**: very short turns, A1 vocabulary, staying in the scene,
  leaving room for you to talk, and — the part that makes it "get better" — adapting to
  *you*. Behaviour comes from the prompt, from memory about you, and only last from training.
- **Training from scratch** costs millions of dollars of compute. Fine-tuning an existing open
  model is cheap (below), but it only pays off once you have good examples of what "better"
  means, which steps 1–3 produce.

## 1. Memory: a learner profile (free, no training — build this next)

This is what makes the partner feel like it gets better: it gets better *at you*.

After each session, one cheap LLM call (a free tier is plenty) turns the transcript and the
corrections — already stored in IndexedDB as `TurnRecord.corrections` — into a small profile:

```json
{
  "level": "A1+",
  "knownWords": ["je voudrais", "l'addition", "enchanté"],
  "shakyWords": ["boulangerie", "addition vs. note"],
  "recurringErrors": [
    { "kind": "formality", "pattern": "uses vous at informal parties", "seen": 5 },
    { "kind": "grammar", "pattern": "'je suis 25 ans' instead of 'j'ai 25 ans'", "seen": 3 }
  ],
  "interests": ["cycling", "cooking", "Minneapolis"]
}
```

The next session's prompts then get two short lines:

- **Partner**: "Recycle 3–5 of these shaky words naturally. Create one natural opening where the
  learner would say their age. Talk about cycling if the scene allows."
- **Tutor**: "This learner often says 'je suis 25 ans'. Always flag it."

That's spaced repetition through conversation. Nothing is trained, and it works the same on
Groq, Gemini, Claude or a local model. Store the profile in the app's `Store` (one more key),
send it in `SessionSpec`, and add a `{{learner_block}}` to `server/prompts/*.md`.

## 2. Evals: measure before changing anything (free)

Write ~50 learner turns, each with a known problem (a tu/vous slip, a wrong auxiliary, an English
word, or a perfect turn that must get **no** correction), plus the scene. A small script runs
each through every candidate model's tutor and partner and scores:

- Did the tutor catch the planted error, and stay quiet on the clean turns?
- Is the partner's reply ≤ 2 sentences, in A1 words, in character, ending with a question?
- How long until the first word?

Free tiers cover this easily. It turns "which model is best?" into a table instead of a guess,
and it is the test set any later fine-tune must beat.

## 3. Prompt tuning (free)

The prompts are plain Markdown in `server/prompts/`. Change one thing at a time and rerun the
evals. Small open models benefit most from 2–3 worked examples in the tutor prompt (a turn, and
the JSON you want back).

## 4. Fine-tuning — when 1–3 are done and a gap remains

When the evals show a specific, stubborn gap (say, the free model misses gender agreement), a
LoRA fine-tune of a small open model can close it, on this PC, for free:

- **Model**: Gemma 3 12B, Mistral Nemo 12B or Qwen3 8B. On the RTX 3060 (12 GB), QLoRA with
  [Unsloth](https://github.com/unslothai/unsloth) fits up to ~12B parameters in 4-bit; a few
  thousand examples train in an hour or two.
- **Data, best first**:
  1. Your own sessions: turns where a correction was right (you fixed it with *Try again*, or
     marked it helpful; a thumbs-up button is a small addition) and partner replies you kept
     going with. A few hundred real ones are worth more than any public corpus.
  2. Synthetic dialogues from a strong open-weight model (e.g. Llama 3.3 70B on Groq's free
     tier): "write an A1 learner turn with error X, and the ideal tutor JSON". **Check the
     terms**: some providers (Google's and Anthropic's among them) forbid using their outputs to
     train competing models; open-weight models' licences generally allow it.
  3. Public CEFR-graded French/Spanish text (search Hugging Face for "CEFR French") to keep the
     partner's vocabulary at level.
- **Running it**: export to GGUF, `ollama create hearclear-tutor -f Modelfile`, and pick it in
  the setup wizard under *Ollama on this PC*. A good split is the fine-tuned small model as the
  **tutor** (structured JSON, a narrow job, which is where fine-tuning shines) and a big free
  cloud model as the **partner** (open conversation, which is where size shines). Today one
  provider serves both roles; splitting them across providers is a small change in
  `server/src/llm/index.ts`.

## 5. The one paid part, made free later

Sound-by-sound pronunciation scoring is the only part with no free hosted option (it's off in
the free setup). The free route is a self-hosted phoneme recogniser (wav2vec2 trained on IPA,
see `docs/DECISIONS.md` D1) on the same graphics card. It's a real project (a Python service,
calibration on learner speech), so do it after the profile and the evals.

## What "almost free" looks like today

| Part | Free choice | Limits (Dec 2026, check the provider's page) |
|---|---|---|
| Brain | Groq (Llama 3.3 70B), or the Gemini / Mistral free tiers, or Ollama locally | Groq: rate-limited per minute and per day, fine for one learner |
| Ears | Groq Whisper large-v3-turbo | About 2 h of speech a day |
| Voice | Edge Read Aloud voices | No key; unofficial, could break |
| Pronunciation | Off | — |

**This PC's graphics card is shared** with Blender renders and Music-gen. A local 12B model
takes ~8 GB of its 12 GB, so while a render runs, use the cloud brain (Groq). That's why the
wizard recommends Groq first and offers Ollama as the private, offline option.
