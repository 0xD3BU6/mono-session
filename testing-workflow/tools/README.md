# Video tools

| Tool | Where | Run |
|---|---|---|
| FFmpeg 7.1 | system (`/usr/bin/ffmpeg`) | `ffmpeg …` |
| yt-dlp (latest) | `~/.local/bin/yt-dlp` | `yt-dlp URL` |
| Deno (yt-dlp's JS runtime for YouTube) | `~/.deno`, linked in `~/.local/bin` | used by yt-dlp automatically |
| Whisper (openai-whisper) | anaconda Python | `whisper file.wav --model small --word_timestamps True` |
| Remotion 4 | `tools/remotion` | `npm run dev`, `npx remotion render <Comp> out.mp4` |
| HyperFrames 0.9 | `tools/hyperframes` | `npm run dev`, `npm run check`, `npm run render` |
| Openverse + Wikimedia Commons | `tools/media/sfx.py` | see below |

## yt-dlp

`~/.config/yt-dlp/config` adds `--extractor-args youtube:player_client=default,tv_simply`.
On this machine YouTube's default clients return HTTP 403 without a PO token; the
`tv_simply` client works. Update with `yt-dlp -U`.

## HyperFrames

`~/.cache` is group-writable, which HyperFrames refuses for security, so its browser
cache lives in `~/.local/share/hyperframes` (`HYPERFRAMES_CACHE_DIR`). Telemetry is
off (`HYPERFRAMES_NO_TELEMETRY=1`). Both are set in `tools/hyperframes/package.json`
scripts. If you run `npx hyperframes …` directly, export them first:

```bash
export HYPERFRAMES_CACHE_DIR=$HOME/.local/share/hyperframes HYPERFRAMES_NO_TELEMETRY=1
```

## Music and sound effects

```bash
tools/media/sfx.py search "whoosh" --kind sfx            # Freesound, via Openverse
tools/media/sfx.py search "lofi" --kind music            # Jamendo + ccMixter, via Openverse
tools/media/sfx.py search "camera shutter" --source commons
tools/media/sfx.py fetch "pop" --kind sfx -o assets/sfx --name pop
tools/media/sfx.py get <id> -o assets/sfx                # a specific search result
```

No API keys. Only licences that allow commercial use and editing are returned
(CC0, PDM, CC BY, CC BY-SA). Each download writes a `.json` with its licence and
appends to `CREDITS.md`; **CC BY / BY-SA files need that credit in the video
description.** Pass `--any-license` to see NC/ND results.
