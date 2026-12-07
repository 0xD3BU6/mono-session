---
name: watch
description: Watch a reference video frame by frame, break down exactly how it was edited (cuts, captions, on-screen text, motion design, sound effects, music, subject cutouts, screen-share treatment, zooms, pacing, screen time), and teach what it learns to the saurabh-edit skill. Use when the user pastes a video link (Instagram reel, YouTube, Shorts, TikTok, X) or points at a video file or folder (e.g. something in references/) and says "watch this", "/watch", "analyze this video", "learn this style", "break down this edit", "how was this edited", or "add this to my style".
---

# Watch

Study a reference video the way an editor would: every moment, two frames at a time, with the sound lined up underneath. Then turn what you saw into rules and recipes in the `saurabh-edit` skill so Saurabh's future edits use them.

Paths below are relative to the studio root (the folder that holds `references/`, `brand-kit/` and `.claude/`).

## 1. Get the video

Make one folder per reference: `references/<slug>/`, where slug is `YYYY-MM-DD_<creator>_<short-id-or-title>` in lowercase with dashes (today's date, the date you watched it).

**From a link:**
```bash
yt-dlp -o "references/<slug>/source.%(ext)s" --write-info-json --merge-output-format mp4 -f "bv*+ba/b" "<URL>"
```
- `source.info.json` has the caption, creator, views and description. Read it; it often explains the format.
- Instagram and some TikToks need a login. If the download fails with a login or rate-limit error, stop and tell the user. Offer two options: they save the video into `references/<slug>/` themselves, or they allow you to retry with `--cookies-from-browser chrome`. That reads their browser's cookies, so only do it after a clear yes in chat.
- If `yt-dlp` or `uv` is not found, they are in `~/.local/bin/`.

**From a file or folder:**
- File already in `references/<slug>/`: use it there.
- File anywhere else: create `references/<slug>/` and copy it in as `source.<ext>` so the reference library stays complete. Never move or delete the user's original.
- Folder with several videos: watch each one in turn, one slug each, then do a single combined learning pass at the end (step 5).

## 2. Measure it

```bash
uv run --python 3.12 --with numpy --with pillow .claude/skills/watch/scripts/analyze.py references/<slug>/source.mp4 references/<slug>/watch
```

This takes about 30 to 90 seconds for a reel (most of it is transcription). It writes to `references/<slug>/watch/`:

| File | What it is |
|---|---|
| `index.md` | Stats and the reading order. Read this first. |
| `shots_NN.jpg` | One thumbnail per shot, with start, end and length. The edit at a glance. |
| `sheets/sheet_NNN.jpg` | Frame pairs. Each pair is frame A and frame B, 0.2s later, labelled with exact times. Pairs every 0.5s for reels (1s up to 10 min, 2s beyond), plus a pair either side of every cut. |
| `audio/audio_*.png` | Time-aligned sound: spectrogram, loudness line (green), cuts (cyan), likely sound effects outside speech (bold red), syllable onsets inside speech (short dim ticks), and the spoken words underneath. |
| `data.json` | Exact numbers: cuts, shots, audio events (with time, strength, brightness), silences, loudness, stats. |
| `transcript.json`, `.srt`, `.txt` | What is said, with word timings. |

Useful options: `--grid 3x3 --width 300` puts 9 pairs on each sheet (use it when watching several videos or anything over a minute, so the whole video still gets read); `--step 0.5` to force half-second pairs on longer videos; `--model medium` for heavy accents or Hindi; `--threshold 0.2` if obvious cuts were missed (0.4 if camera moves were counted as cuts); `--no-transcript` for music-only videos.

**Zoom in on fast moments.** When something happens too fast to read at normal spacing (a transition, a text animation, a zoom, a cutout reveal), make dense pairs of consecutive frames for that stretch and study them:
```bash
uv run --python 3.12 --with numpy --with pillow .claude/skills/watch/scripts/analyze.py references/<slug>/source.mp4 references/<slug>/watch --start 12 --end 14 --step 0.1 --gap 0.033 --frames-only --tag dense_12-14
```
That gives one pair every 0.1s with the frames one frame apart (at 30 fps). Use it as often as needed. Precision about how motion is built is the point of this skill.

## 3. Watch it

Watch in time order and do not skip sheets. Long videos (over 3 minutes) are the exception: watch the first 60 seconds and every cut-adjacent pair fully, and sample the rest.

1. Read `index.md`, then the shot overview sheets, to get the structure.
2. Read every pair sheet in order. For each pair, compare A with B: what moved, appeared, disappeared, scaled, changed colour? Two frames 0.2s apart reveal direction and speed of motion that a single frame hides.
3. Before moving on from each 15 seconds of sheets, read the matching `audio/audio_*.png` strip and tie sounds to what you saw: a bold red line at a cyan cut is a transition SFX; a bright fan of high frequencies rising into a cut is a whoosh or riser; a bold red line when text appears is a pop or click; a low thump under a big title is a hit or boom; a steady wide band under the voice is background music; the music level dipping when speech starts is ducking.
4. Keep a running log in `references/<slug>/watch/log.md` while you go, one line per moment worth noting (time, what, how). Do not try to hold it all in your head. The log is what the breakdown is built from.
5. Zoom in (dense mode) whenever a moment's construction is unclear. Do not guess easing or timing when you can measure it.

### What to look for

Note everything that is a deliberate editing choice. At minimum:

- **Hook (first 1 to 3 seconds):** first frame, first words, first text, first sound. How it earns the next second.
- **Shots and screen time:** classify every shot (face cam, screen share or demo, b-roll, graphic or motion card, split screen, meme or stock clip). Add up seconds per type and the share of the video each takes. Note how long the face stays on screen before something interrupts it.
- **Cutting and pacing:** jump cuts inside sentences, removed breaths and pauses, cuts per minute, shot length range, pattern interrupts (something changes every N seconds), J and L cuts (sound leads or trails the picture).
- **Camera and framing:** punch-in zooms (how much, how fast, on which words), slow push-ins, reframing between cuts, shake, speed ramps, mirror flips, face position in frame.
- **Captions:** font look (weight, case, width), size relative to frame height, position, words per caption, line count, highlight colour and which words get it, emoji, stroke or shadow or background box, how each caption enters and leaves, sync with speech (on the word, early, late).
- **On-screen text and titles:** what is written (key words, numbers, lists, labels), when it appears relative to the spoken word, entrance and exit animations, duration, layout, colour, background shapes, arrows and pointers.
- **Motion design:** every animated element, how it moves (slide, scale, fade, blur, mask reveal, typewriter, spring bounce, wiggle), how long it takes, and the easing (snappy ease-out, overshoot, linear). Use dense mode to measure.
- **Subject separation:** is the person cut out from the background (text or graphics behind the head, background swapped, blurred or recoloured, outline or glow around the subject, subject on a solid colour)? When does it happen and how is the cutout revealed?
- **Screen share and demos:** how the screen is framed (rounded corners, shadow, device frame, tilt or 3D), zooms to the cursor or area, highlights, blurs, callouts, cursor effects, how it enters and leaves, whether the face stays on screen (bubble, split, corner).
- **Transitions:** hard cut, whip, zoom, slide, glitch, flash, match cut, masked wipe. Note the SFX on each.
- **Sound design:** music genre, energy, tempo and whether cuts land on the beat, music changes between sections, ducking under the voice, every SFX with its time and what it accompanies (whoosh, pop, click, swoosh, ding, riser, boom, typing, camera shutter), silence used for effect, overall loudness (from `index.md`).
- **Colour and look:** grade, contrast, saturation, skin tone, vignette, grain, background colours, consistency between shots.
- **Retention devices:** open loops ("wait for the end"), numbered lists, progress bars, questions on screen, re-hooks mid-video, comment or follow prompts and where they land.
- **Ending:** how it ends (loop back to the start, CTA, cliffhanger, hard stop) and how long the last shot holds.
- **Anything else** that makes this video feel the way it does. Use your judgement; this list is a floor, not a ceiling.

## 4. Write the breakdown

Write `references/<slug>/analysis.md` using the template in [analysis-template.md](references/analysis-template.md). Be concrete and measurable: "caption pops in over 3 frames with an overshoot to about 110% then settles" beats "captions are animated". Every claim gets a timestamp. Mark what you measured and what you are inferring.

## 5. Teach saurabh-edit

This is the reason the skill exists. Open `.claude/skills/saurabh-edit/` and update it:

1. **`style/` files, by format:** vertical references teach `style/reels.md`, horizontal ones teach `style/youtube.md`. Never write reference learnings into `style/shared.md`: it holds fixed brand rules and things Saurabh explicitly says apply to both formats, nothing else. Techniques learned from reels are Reels-only; mark new technique files with the format they came from. Never put a reel-derived rule in the YouTube file or the other way round. Inside a format, tag rules that only fit one kind of video with a variant name (e.g. "talking head", "tool tutorial"). Add new rules or strengthen existing ones. Each rule names the reference slugs it came from and a strength count, e.g. `_(seen in: 2026-11-03_creator_abc, 2026-11-05_other_xyz · 2)_`. When a new reference agrees with a rule, add the slug and bump the count. When it contradicts one, keep both as named variants (e.g. "Captions, punchy variant" and "Captions, calm variant") with their evidence; do not overwrite.
2. **`techniques/<technique>.md`:** for anything worth reusing, write or extend a recipe: what it looks like (with timings), when to use it, and exactly how to build it with our tools (FFmpeg, Remotion in `tools/remotion`, HyperFrames in `tools/hyperframes`, Epidemic Sound for SFX and music, ElevenLabs for voice). Update `techniques/README.md` with a one-line entry.
3. **`reference-log.md`:** add an entry with the slug, link, creator, date watched, format and the 3 to 5 most important takeaways.

Rules for learning:
- **Brand rules always win.** Whatever font the reference uses, our version uses Open Sauce One with -2px to -3px letter spacing (`brand-kit/typography.md`). Record the reference's font only as a look to translate (e.g. "heavy condensed caps", which for us means Open Sauce One ExtraBold, uppercase).
- **Saurabh's own feedback and approved videos outrank references.** Never weaken a rule that came from `feedback-log.md` because a reference does it differently; add a note instead.
- **Learn techniques, not content.** Never copy another creator's footage, logos, branding, music files or scripts into the brand kit.

## 6. Report back

Tell the user, briefly:
- what the video does best, in a few lines
- the techniques added or strengthened in `saurabh-edit` (name the files)
- any contradictions with the existing style that they might want to decide on
- anything you could not determine (e.g. an SFX you could not identify)

Offer to find matching sounds on Epidemic Sound for the SFX and music you identified, or to try a technique on one of their raw videos.
