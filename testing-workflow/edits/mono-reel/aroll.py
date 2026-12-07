#!/usr/bin/env python3
"""Render the cut A-roll from edit.json with FFmpeg.

Picture: 1080x1920, punch-in zoom alternating per beat (jump-cut feel, as in the
references), light contrast lift.
Sound: high-pass, gentle FFT denoise, compression, 8 ms fades at every cut so
joins don't click, then loudness to -14 LUFS / -1 dBTP (what the references hit).
"""
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
W, H, FPS = 1080, 1920, 30
# Zoom per beat, cycling (jump-cut feel). The source has lots of headroom: eyes sit
# at ~57% of height, so zooming in also lets us lift them toward ~42%.
ZOOMS = [1.18, 1.30, 1.22, 1.34]
EYE_Y = 0.57      # eye line in the source, as a fraction of height
EYE_TARGET = 0.42 # where we want it in the output
FADE = 0.008


def main():
    edit = json.loads((HERE / "edit.json").read_text())
    srcs = sorted({s["src"] for s in edit["segments"]})
    inputs = sum((["-i", s] for s in srcs), [])
    idx = {s: i for i, s in enumerate(srcs)}

    parts, labels = [], []
    beat = -1
    for n, seg in enumerate(edit["segments"]):
        if seg["beat"]:
            beat += 1
        z = ZOOMS[beat % len(ZOOMS)]
        i = idx[seg["src"]]
        s, e = seg["start"], seg["end"]
        d = e - s
        n_frames = round(d * FPS)
        n_samples = n_frames * 48000 // FPS
        # scale up, then crop a W x H window around the face
        sw, sh = round(W * z / 2) * 2, round(H * z / 2) * 2
        cy = int(min(max(sh * EYE_Y - H * EYE_TARGET, 0), sh - H))
        cx = (sw - W) // 2
        parts.append(
            f"[{i}:v]trim={s}:{e + 0.1},setpts=PTS-STARTPTS,fps={FPS},trim=end_frame={n_frames},setpts=PTS-STARTPTS,"
            f"scale={sw}:{sh}:flags=lanczos,crop={W}:{H}:{cx}:{cy},setsar=1[v{n}]"
        )
        parts.append(
            f"[{i}:a]aresample=48000,atrim={s}:{e + 0.1},asetpts=PTS-STARTPTS,atrim=end_sample={n_samples},asetpts=PTS-STARTPTS,"
            f"afade=t=in:d={FADE},afade=t=out:st={max(0, d - FADE):.3f}:d={FADE}[a{n}]"
        )
        labels.append(f"[v{n}][a{n}]")

    parts.append(f"{''.join(labels)}concat=n={len(labels)}:v=1:a=1[vc][ac]")
    parts.append("[vc]eq=contrast=1.06:saturation=1.04:gamma=0.98,unsharp=5:5:0.6[vout]")
    parts.append(
        "[ac]highpass=f=80,afftdn=nr=10:nf=-55:tn=1,"
        "acompressor=threshold=-20dB:ratio=3:attack=8:release=120:makeup=2,"
        "loudnorm=I=-14:TP=-1.5:LRA=7,aresample=48000[aout]"
    )
    out = HERE / "build/aroll.mp4"
    out.parent.mkdir(exist_ok=True)
    cmd = ["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(parts),
           "-map", "[vout]", "-map", "[aout]", "-c:v", "libx264", "-preset", "medium", "-crf", "17",
           "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr[-2000:])
    print("wrote", out)


if __name__ == "__main__":
    main()
