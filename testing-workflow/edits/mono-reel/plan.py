#!/usr/bin/env python3
"""Build the cut list for the Mono Session reel from Whisper word timings.

Keeps speech, removes pauses longer than GAP and the excluded flubs, and writes
edit.json: segments in source time plus every word remapped to output time.
"""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REFS = ROOT / "references"
CLIPS = [
    ("c1", ROOT / "our_vid/1.mp4", REFS / "2026-11-21_ours_1/watch/transcript.json"),
    ("c2", ROOT / "our_vid/2.mp4", REFS / "2026-11-21_ours_2/watch/transcript.json"),
]
# Source-time ranges to drop entirely.
EXCLUDE = {
    "c1": [(51.0, 54.56), (64.4, 70.0)],  # "You know, sitting for" (flub) · trailing "So."
    "c2": [],
}
GAP = 0.28  # pauses longer than this are cut
PAD_IN, PAD_OUT = 0.06, 0.13  # keep a little air around words so cuts don't clip consonants
SENTENCE_GAP = 0.6
FPS = 30  # cuts land on frame boundaries so audio and video segments are the same length  # a pause this long starts a new "beat" (camera zoom may change)

# Caption fixes: whisper heard these slightly wrong; keys are (clip, start time).
FIX = {
    ("c1", 2.68): "pre-AI",
    ("c1", 3.02): "era,",
    ("c1", 44.76): "sometimes",
    ("c2", 2.28): "Mono",
    ("c2", 2.56): "Session.",
    ("c2", 20.70): "IDE,",
    ("c2", 38.68): "is",
    ("c2", 38.86): "",  # "There is a no shortcut" -> "There is no shortcut"
    ("c2", 50.36): "Mono",
    ("c2", 50.54): "Session.",
}


def load_words(clip, path):
    data = json.loads(path.read_text())
    words = []
    for seg in data["segments"]:
        for w in seg["words"]:
            s, e = round(w["start"], 2), round(w["end"], 2)
            if any(a <= s < b for a, b in EXCLUDE[clip]):
                continue
            text = FIX.get((clip, s), w["word"].strip())
            words.append({"clip": clip, "text": text, "start": s, "end": e})
    return words


def main():
    segments, out_words = [], []
    t_out = 0.0
    for clip, src, tr in CLIPS:
        words = load_words(clip, tr)
        # group words into keep-ranges separated by pauses > GAP
        groups, cur = [], [words[0]]
        for prev, w in zip(words, words[1:]):
            if w["start"] - prev["end"] > GAP:
                groups.append(cur)
                cur = [w]
            else:
                cur.append(w)
        groups.append(cur)
        prev_end = None
        for g in groups:
            s = math.floor(max(0.0, g[0]["start"] - PAD_IN) * FPS) / FPS
            e = math.ceil((g[-1]["end"] + PAD_OUT) * FPS) / FPS
            if prev_end is not None and s < prev_end:
                s = prev_end
            gap_before = None if prev_end is None else g[0]["start"] - prev_end
            beat = prev_end is None or gap_before > SENTENCE_GAP
            seg = {"clip": clip, "src": str(src), "start": round(s, 6), "end": round(e, 6),
                   "out": round(t_out, 3), "beat": beat}
            segments.append(seg)
            for w in g:
                if not w["text"]:
                    continue
                out_words.append({
                    "text": w["text"],
                    "start": round(t_out + (w["start"] - s), 3),
                    "end": round(t_out + (w["end"] - s), 3),
                    "clip": clip,
                    "src_start": w["start"],
                })
            t_out += e - s
            prev_end = e
    total = round(t_out, 3)
    Path(__file__).with_name("edit.json").write_text(
        json.dumps({"duration": total, "segments": segments, "words": out_words}, indent=1))
    raw = 66.48 + 52.01
    print(f"{len(segments)} segments, {sum(s['beat'] for s in segments)} beats, "
          f"{total:.1f}s (from {raw:.1f}s raw, -{raw - total:.1f}s)")


if __name__ == "__main__":
    main()
