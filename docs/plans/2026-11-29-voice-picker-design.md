# Voice Picker + Novelty FX — Design

**Status:** shipped (master) · **Date:** 2026-11-29  
**Depends on:** existing Web Speech guidance in `WorkoutTimer.speak()` (`script.js`)  
**Follow-ups shipped separately:** TTS cancel→speak defer (~50ms); exercise announce = name + subtitle + description with countdown gated on announce end.

## Summary

Let users pick which browser-installed voice guides the workout, and optionally apply a novelty pitch/rate preset. Microsoft and Google neural voices appear in the list when the OS/browser exposes them via `speechSynthesis.getVoices()`. Choice persists in `localStorage`. Keep the existing `VOX:ON` / `VOX:OFF` toggle.

## Non-goals

- Cloud TTS APIs (Azure, Google Cloud, ElevenLabs, etc.) — no API keys, no backend, no shipped npm.
- Real celebrity or copyrighted-character likenesses (e.g. Homer Simpson, Stephen Hawking). Presets are FX labels only, not impersonations.
- Per-utterance custom SSML, voice cloning, or offline model download.
- Changing cue copy or when announcements fire — only *how* they sound. (Later PRs did expand exercise announce copy; that is outside this design's original scope.)

## Pre-ship baseline (historical)

Before this feature, `WorkoutTimer` hardcoded a preferred female English voice and a fixed rate:

- On `speechSynthesis.onvoiceschanged`, picks the first of Samantha / Zira / Karen / Google US English (English `lang`).
- `speak(text)` builds a `SpeechSynthesisUtterance` with `lang = 'en-US'`, `rate = 0.95`, assigns `this.femaleVoice` if found, cancels prior speech, then speaks.
- UI: `#voiceToggle` only enables/disables guidance.

## Voice catalog

1. Call `speechSynthesis.getVoices()` at construct time and on `voiceschanged` (browsers often populate the list asynchronously).
2. Prefer listing **English** voices (`lang` starts with `en`); optionally keep a collapsed “Other languages” group if useful later — v1 can be English-only to keep the selector short.
3. **Highlight / sort** voices whose `name` or `voiceURI` suggests Microsoft or Google (e.g. name contains `Microsoft`, `Google`) so neural Edge/Chrome voices surface first when present.
4. **Default when nothing saved:** keep today’s preference order (Samantha → Zira → Karen → Google US English → first English voice → browser default).
5. Store selection by stable `voice.voiceURI` (not display name).

## Persistence

`localStorage` key: `devstretch.voice`

```json
{
  "v": 1,
  "voiceURI": "…",
  "presetId": "default"
}
```

| Case | Behavior |
|------|----------|
| Missing / corrupt JSON | Ignore; use catalog default + `default` preset |
| Saved `voiceURI` not in current `getVoices()` | Fall back to catalog default; rewrite storage on next explicit pick |
| Quota / private mode failure | Keep in-memory selection for the session; status line optional |

## Novelty FX presets

Presets map to `SpeechSynthesisUtterance` `rate` / `pitch` (and optionally a slight `volume` tweak). Exact numbers are implementation knobs; start in the safe Web Speech ranges (`rate` ~0.1–10, `pitch` ~0–2).

| `presetId` | Intent | Suggested starting values |
|------------|--------|---------------------------|
| `default` | Current app feel | `rate: 0.95`, `pitch: 1` |
| `robotic` | Slow, low, monotone | lower pitch, slower rate |
| `cartoon` | Higher / snappier | higher pitch, slightly faster rate |
| `deep` | Lower register | lower pitch, rate near default |
| `bright` | Higher / clearer | higher pitch, rate near default |

**Labeling rule:** UI shows FX names only (Default, Robotic, Cartoon, Deep, Bright). Do not use trademarked character or real-person names in copy, README, or commit messages.

Browsers clamp or ignore extreme values; preview is the validation path.

## UI

Preserve the terminal aesthetic; no card grid.

- Keep `#voiceToggle` as the master mute for guidance.
- Add a compact **voice row** near `.top-controls` (or immediately under it):
  - Voice control: `<select>` of installed English voices (preferred) **or** `◀` / label / `▶` cycle if a select feels too tall on mobile — pick `<select class="notif-select">`-style to match the reminder interval control.
  - Preset control: second `<select>` (or segmented cycle) bound to `presetId`.
  - **Preview** button: calls `speak('Voice preview.')` (or similar short line) even when idle, so users can sample without starting a set. If `VOX:OFF`, either temporarily speak for preview or flash status `// enable VOX to preview` — **recommendation:** preview speaks once regardless of toggle, then leaves toggle state unchanged.
- Disable voice/preset changes only if needed mid-utterance (optional); no need to lock during a running set.

## `speak()` wiring

Replace `this.femaleVoice` with resolved selection state:

1. If `!voiceEnabled` or `_suppressCues`, return (unchanged), except Preview may bypass `voiceEnabled` as above.
2. `speechSynthesis.cancel()` then new `SpeechSynthesisUtterance(text)`.
3. Set `lang` from the selected voice’s `lang` when available, else `en-US`.
4. Apply `voice`, `rate`, and `pitch` from saved voice + preset.
5. `speechSynthesis.speak(u)` — **shipped with a ~50ms defer after `cancel()`** to avoid Chrome/Edge start-of-utterance clipping; rapid cues coalesce on one timer.

Reminder / nag / set-complete paths already go through `speak()` — no separate audio path.

## Files likely touched (implementation PR)

| File | Change |
|------|--------|
| `script.js` | Catalog load, persist/sanitize, presets, `speak()` apply, UI handlers |
| `index.html` | Voice row markup (selects + preview) |
| `style.css` | Align with `.notif-row` / `.notif-select` spacing |
| `CLAUDE.md` / `README.md` | Document picker + FX (docs-refresh task) |

No `sw.js` / asset-list change unless new static files are added (none required for v1).

## Sequencing (done)

1. Load voices + persist + apply in `speak()` (console-settable before UI).
2. Picker UI + Preview.
3. Preset select wired to rate/pitch.
4. README / CLAUDE mention on ship.

## Closed questions (v1)

- English-only list.
- Preview bypasses `VOX:OFF` (`speak(..., { force: true })`).
- No list-length cap.
