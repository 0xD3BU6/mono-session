#!/usr/bin/env python3
"""Mix the reel's sound and mux it onto the rendered picture.

  voice  cut A-roll audio (already cleaned and at -14 LUFS)
  music  "Lofy" by macouno (CC BY), ducked under the voice with a sidechain
  sfx    whooshes on layout changes, pops on slogans, clicks on UI beats,
         buzzer on blocked AI, ding on "it works" / satisfaction

SFX times come from the same word timings and scene list as build.py, so sound
and picture stay locked together.
"""
import subprocess
from pathlib import Path

from build import DUR, SCENES, remap, word_time

HERE = Path(__file__).resolve().parent
SFX = HERE / "assets/sfx"
MUSIC = HERE / "assets/music/lofy.mp3"
MUSIC_FROM = 16.0  # skip the sparse intro

GAIN_DB = {"pop": -11, "click": -12, "whoosh": -12, "whoosh-deep": -9, "buzzer": -17, "ding": -12, "typing": -20}


def cues():
    c = []
    add = lambda name, t: c.append((name, max(0.0, t)))  # noqa: E731
    # whoosh on every change of layout (deep whoosh into the logo and end cards)
    prev = None
    for start, _end, layout, sid, _caps in SCENES:
        if prev is not None and layout != prev:
            add("whoosh-deep" if sid in ("logo", "end") else "whoosh", start - 0.12)
        prev = layout
    # hook
    add("pop", word_time("developers"))
    add("pop", word_time("pre-AI") - 0.25)
    # tabs piling up, then the count
    for t in map(remap, (3.45, 4.0, 4.55, 5.1)):
        add("click", t)
    add("pop", word_time("tabs") - 0.1)
    # search results
    for w in ("searching", "same", "websites", "eventually"):
        add("click", word_time(w, 6.0) - 0.05)
    add("pop", word_time("genius"))
    # dopamine hit
    add("pop", word_time("dopamine", remap(21)) - 0.05)
    add("pop", word_time("hit", remap(21)) - 0.05)
    # terminal: type, fail, type, pass
    add("typing", remap(22.67))
    add("buzzer", word_time("get", remap(22.4)))
    add("typing", word_time("solving", remap(22.4)))
    add("ding", word_time("solving", remap(22.4)) + 0.7)
    # where I use AI
    after = remap(31.25)
    for w in ("workflows", "development", "security"):
        t = word_time(w, after)
        add("click", t - 0.1)
        after = t + 0.05
    # product
    add("click", word_time("duration", remap(52)) - 0.1)
    add("click", word_time("lock", remap(59.5)) - 0.05)
    add("pop", word_time("IDE", remap(59.5)) - 0.1)
    add("whoosh", word_time("browser", remap(59.5)) - 0.2)
    add("pop", word_time("browser", remap(59.5)) - 0.1)
    add("buzzer", word_time("no", remap(68.5)))
    for w in ("research", "code", "explore"):
        add("pop", word_time(w, 71) - 0.05)
    add("buzzer", word_time("agent", remap(75)) - 0.05)
    add("pop", word_time("tool", remap(77.6)) - 0.05)
    add("pop", word_time("chatbot", remap(78)) - 0.05)
    add("pop", word_time("shortcut", remap(80.9)) - 0.2)
    add("pop", word_time("instant", remap(80.9)) - 0.15)
    add("ding", word_time("satisfaction", remap(83.7)))
    return sorted(c, key=lambda x: x[1])


def main():
    cs = cues()
    names = sorted({n for n, _ in cs})
    args = ["ffmpeg", "-v", "error", "-y", "-i", str(HERE / "build/visual.mp4"), "-i", str(HERE / "build/aroll.mp4"),
            "-ss", str(MUSIC_FROM), "-i", str(MUSIC)]
    idx = {}
    for n in names:
        idx[n] = len(args) // 2 - 1  # input index (each input adds 2 args except -ss pair handled below)
    # rebuild input indices properly
    inputs = [str(HERE / "build/visual.mp4"), str(HERE / "build/aroll.mp4"), str(MUSIC)]
    args = ["ffmpeg", "-v", "error", "-y", "-i", inputs[0], "-i", inputs[1], "-ss", str(MUSIC_FROM), "-i", inputs[2]]
    for n in names:
        idx[n] = len(inputs)
        inputs.append(str(SFX / f"{n}.mp3"))
        args += ["-i", inputs[-1]]

    f = []
    f.append("[1:a]aresample=48000,asplit=2[voice][vkey]")
    f.append(f"[2:a]aresample=48000,volume=-17dB,afade=t=in:d=1.5,afade=t=out:st={DUR - 2.2:.2f}:d=2.2,"
             f"atrim=0:{DUR:.2f}[mus]")
    f.append("[mus][vkey]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=400:makeup=1[musd]")
    labels = []
    counts = {n: sum(1 for x, _ in cs if x == n) for n in names}
    for n in names:
        f.append(f"[{idx[n]}:a]aresample=48000,loudnorm=I=-16:TP=-2,volume={GAIN_DB[n]}dB,asplit={counts[n]}" +
                 "".join(f"[{n}{k}]" for k in range(counts[n])))
    used = {n: 0 for n in names}
    for n, t in cs:
        k = used[n]
        used[n] += 1
        lab = f"s_{n}{k}"
        f.append(f"[{n}{k}]adelay={int(t * 1000)}:all=1,apad=whole_dur={DUR:.2f}[{lab}]")
        labels.append(f"[{lab}]")
    f.append(f"[voice][musd]{''.join(labels)}amix=inputs={2 + len(labels)}:duration=first:normalize=0,"
             f"apad=whole_dur={DUR:.2f},atrim=0:{DUR:.2f},alimiter=limit=0.89,loudnorm=I=-14:TP=-1:LRA=9[mix]")
    out = HERE / "build/mono-session-reel.mp4"
    args += ["-filter_complex", ";".join(f), "-map", "0:v", "-map", "[mix]", "-c:v", "copy",
             "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", str(out)]
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr[-3000:])
    print(f"wrote {out} with {len(cs)} sfx cues")


if __name__ == "__main__":
    main()
