#!/usr/bin/env python3
"""Generate the HyperFrames composition (hf/index.html) for the Mono Session reel.

Layouts, as in the references:
  full   face fills the frame, captions at ~69% height
  split  graphic in the top 55%, face in a rounded box below, captions between
  card   full-frame graphic over the voice, captions near the bottom
  kinetic  face full frame with one huge line of text; captions hidden

Times are output seconds, taken from edit.json word timings.
Only GSAP set/to/fromTo on opacity, x, y, scale, rotation, width and height are
used, so every frame is seekable and deterministic.
"""
import bisect
import html
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
EDIT = json.loads((HERE / "edit.json").read_text())
W, H = 1080, 1920
DUR = 93.6
ACCENT = "#74ade8"  # Mono Session One Dark accent
HL = "#ffd23f"  # caption highlight

# Face box geometry per layout: (x, y, width, height). The wrapper has a 44px
# radius; in full layout it overshoots the frame so the corners fall outside.
FACE = {
    "full": (-44, -44, W + 88, H + 88),
    "kinetic": (-44, -44, W + 88, H + 88),
    "split": (70, 1150, 940, 690),
    "card": (190, 1260, 700, 520),  # parked small and faded out
}
CAPTION_Y = {"full": 1290, "kinetic": 1290, "split": 1066, "card": 1360}

# (start, end, layout, scene id, captions on)
SCENES = [
    (0.00, 1.45, "full", None, True),
    (1.45, 3.10, "kinetic", "hook", False),
    (3.10, 6.13, "split", "tabs", True),
    (6.13, 12.55, "split", "search", True),
    (12.55, 16.55, "card", "blog", True),
    (16.55, 21.00, "full", None, True),
    (21.00, 22.42, "kinetic", "dopamine", False),
    (22.42, 27.95, "split", "terminal", True),
    (27.95, 31.25, "full", None, True),
    (31.25, 35.95, "split", "workflows", True),
    (35.95, 41.35, "full", None, True),
    (41.35, 48.70, "card", "focus", True),
    (48.70, 50.95, "full", None, True),
    (50.95, 52.18, "card", "logo", False),
    (52.18, 59.55, "split", "home", True),
    (59.55, 71.05, "card", "workspace", True),
    (71.05, 75.10, "split", "verbs", False),
    (75.10, 80.92, "split", "blocked", True),
    (80.92, 83.70, "kinetic", "shortcut", False),
    (83.70, 88.50, "split", "summary", True),
    (88.50, 90.48, "full", None, True),
    (90.48, DUR, "card", "end", False),
]


# Scene times above were authored against an earlier cut; map them onto the current
# cut through matching word positions (same words, same order), so they stay on
# the words they were written for.
_OLD = [float(x) for x in (HERE / "old_word_starts.txt").read_text().split()]
_NEW = [w["start"] for w in EDIT["words"]]


def remap(t):
    i = bisect.bisect_right(_OLD, t) - 1
    if i < 0:
        return t + (_NEW[0] - _OLD[0])
    if i >= len(_OLD) - 1:
        return t + (_NEW[-1] - _OLD[-1])
    a0, a1, b0, b1 = _OLD[i], _OLD[i + 1], _NEW[i], _NEW[i + 1]
    return b0 + (t - a0) * (b1 - b0) / (a1 - a0) if a1 > a0 else b0


DUR = round(remap(DUR), 3)
SCENES = [(round(remap(a), 3), round(remap(b), 3) if b < 93 else DUR, *rest) for a, b, *rest in SCENES]

tl = []  # GSAP calls, appended in time order where it matters


def T(t):
    return f"{t:.3f}"


def esc(s):
    return html.escape(s, quote=True)


def word_time(text, after=0.0):
    """Output time of the first word starting with `text` at or after `after`."""
    for w in EDIT["words"]:
        if w["start"] >= after - 1e-6 and w["text"].lower().strip(",.?!").startswith(text.lower()):
            return w["start"]
    raise SystemExit(f"word not found: {text!r} after {after}")


# ------------------------------------------------------------------ face

def face_moves():
    prev = None
    tl.append('tl.set("#facevid", {scale:1}, 0);')
    for start, end, layout, _sid, _c in SCENES:
        x, y, w, h = FACE[layout]
        op = 0 if layout == "card" else 1
        if prev is None:
            tl.append(f'tl.set("#face", {{x:{x}, y:{y}, width:{w}, height:{h}, opacity:{op}}}, 0);')
        elif prev != layout:
            tl.append(f'tl.to("#face", {{x:{x}, y:{y}, width:{w}, height:{h}, opacity:{op}, duration:0.42, ease:"power3.inOut"}}, {T(start - 0.06)});')
        # slow push-in on full shots
        if layout in ("full", "kinetic"):
            tl.append(f'tl.fromTo("#facevid", {{scale:1}}, {{scale:1.06, duration:{T(end - start)}, ease:"none", immediateRender:false}}, {T(start)});')
        else:
            tl.append(f'tl.set("#facevid", {{scale:1}}, {T(start)});')
        prev = layout


# ------------------------------------------------------------------ captions

def caption_groups():
    groups, cur = [], []
    words = EDIT["words"]
    for i, w in enumerate(words):
        cur.append(w)
        text = " ".join(x["text"] for x in cur)
        nxt = words[i + 1] if i + 1 < len(words) else None
        brk = (
            nxt is None
            or len(cur) >= 3
            or len(text) >= 13
            or w["text"][-1:] in ",.?!"
            or (nxt["start"] - w["end"]) > 0.35
        )
        if brk:
            groups.append(cur)
            cur = []
    return groups


def layout_at(t):
    for start, end, layout, _sid, caps in SCENES:
        if start <= t < end:
            return layout, caps
    return "full", True


def captions():
    out = []
    groups = caption_groups()
    for gi, g in enumerate(groups):
        start = g[0]["start"]
        layout, caps = layout_at(start + 0.01)
        if not caps:
            continue
        nxt = groups[gi + 1][0]["start"] if gi + 1 < len(groups) else g[-1]["end"] + 0.4
        end = min(nxt, g[-1]["end"] + 0.6)
        cid = f"cap{gi}"
        spans = []
        for wi, w in enumerate(g):
            wid = f"{cid}w{wi}"
            spans.append(f'<span class="w">{esc(w["text"])}<i id="{wid}" class="hl">{esc(w["text"])}</i></span>')
            tl.append(f'tl.set("#{wid}", {{opacity:1}}, {T(w["start"])});')
            if wi + 1 < len(g):
                tl.append(f'tl.set("#{wid}", {{opacity:0}}, {T(g[wi + 1]["start"])});')
        y = CAPTION_Y[layout]
        out.append(
            f'<div id="{cid}" class="clip cap" style="top:{y}px" data-start="{T(start)}" '
            f'data-duration="{T(end - start)}" data-track-index="20">{" ".join(spans)}</div>'
        )
        tl.append(f'tl.fromTo("#{cid}", {{scale:0.86, y:14, opacity:0}}, {{scale:1, y:0, opacity:1, duration:0.14, ease:"back.out(2.2)"}}, {T(start)});')
    return out


# ------------------------------------------------------------------ helpers for graphics

def shot(img, region, width, extra_style=""):
    """Crop a region (x0, y0, x1, y1 as fractions) of a 3200x2000 screenshot into a box `width` wide."""
    x0, y0, x1, y1 = region
    iw = width / (x1 - x0)
    ih = iw * 2000 / 3200
    bh = round(ih * (y1 - y0))
    return (
        f'<div class="shot" style="width:{width}px;height:{bh}px;{extra_style}">'
        f'<img src="assets/shots/{img}" style="width:{iw:.1f}px;left:{-x0 * iw:.1f}px;top:{-y0 * ih:.1f}px"></div>'
    ), bh


def enter(sel, t, dy=60, dur=0.45):
    tl.append(f'tl.fromTo("{sel}", {{y:{dy}, opacity:0}}, {{y:0, opacity:1, duration:{dur}, ease:"power3.out"}}, {T(t)});')


def pop(sel, t, s0=0.6):
    tl.append(f'tl.fromTo("{sel}", {{scale:{s0}, opacity:0}}, {{scale:1, opacity:1, duration:0.28, ease:"back.out(2)"}}, {T(t)});')


def fade_out(sel, t, dur=0.2):
    tl.append(f'tl.to("{sel}", {{opacity:0, duration:{dur}}}, {T(t)});')


# ------------------------------------------------------------------ scenes

def scene_html(sid, start, end, layout):
    s = []
    root = f"sc-{sid}"
    if sid == "hook":
        t1, t2 = word_time("developers"), word_time("pre-AI")
        s.append('<div class="kin" style="top:250px"><div id="h1" class="kin-l accent">PRE-AI</div><div id="h2" class="kin-l">DEVELOPERS</div></div>')
        pop("#h1", t2 - 0.25)
        pop("#h2", t1, 0.8)
    elif sid == "dopamine":
        t = word_time("dopamine", start)
        s.append('<div class="kin" style="top:1150px"><div id="dp1" class="kin-l small">that</div><div id="dp2" class="kin-l accent huge">DOPAMINE</div><div id="dp3" class="kin-l huge">HIT.</div></div>')
        pop("#dp1", start + 0.05, 0.8)
        pop("#dp2", t - 0.05)
        pop("#dp3", word_time("hit", start) - 0.05)
        tl.append(f'tl.fromTo("#dp2", {{rotation:-3}}, {{rotation:0, duration:0.3, ease:"elastic.out(1,0.4)"}}, {T(t)});')
    elif sid == "shortcut":
        t1, t2 = word_time("shortcut", start), word_time("instant", start)
        s.append('<div class="kin" style="top:1180px"><div id="ns1" class="kin-l">NO SHORTCUT.</div><div id="ns2" class="kin-l accent">NO INSTANT</div><div id="ns3" class="kin-l accent">ANSWER.</div></div>')
        pop("#ns1", t1 - 0.2)
        pop("#ns2", t2 - 0.15)
        pop("#ns3", word_time("answer", start) - 0.1)
    elif sid == "tabs":
        tabs = ["Stack Overflow", "E0502 borrow", "docs.rs", "GitHub issue", "Reddit", "MDN", "Rust forum", "blog", "cppreference",
                "Stack Overflow", "RefCell?", "lifetimes", "GitHub", "Google", "docs.rs", "Stack Overflow", "Rc vs Arc", "YouTube",
                "Rust book", "HN thread", "issue #4821", "Stack Overflow", "blog.cn", "wiki", "docs.rs", "Rust forum", "GitHub",
                "Stack Overflow", "linked list?", "Reddit", "MDN", "issue #22", "Stack Overflow", "docs", "archive.org", "Google"]
        cells = "".join(f'<div id="tab{i}" class="tab" data-layout-ignore><b>{esc(t[0])}</b>{esc(t)}</div>' for i, t in enumerate(tabs))
        s.append(f'<div class="panel"><div class="browser-win"><div class="dots"><i></i><i></i><i></i></div><div class="tabs">{cells}</div>'
                 f'<div id="tabcount" class="tabcount"><span>{len(tabs)}</span> tabs open</div></div></div>')
        t0, t1 = start + 0.2, word_time("tabs", start)
        for i in range(len(tabs)):
            pop(f"#tab{i}", t0 + (t1 - t0) * i / len(tabs), 0.4)
        pop("#tabcount", t1 - 0.1)
        enter(f"#{root} .browser-win", start - 0.05, 80)
    elif sid == "search":
        results = [
            ("searching", "stackoverflow.com", "cannot borrow as mutable (also borrowed)", "closed as duplicate"),
            ("same", "github.com › rust-lang/rust/issues", "E0502 when mutating a HashMap", "no answer since 2019"),
            ("websites", "reddit.com › r/rust", "has anyone figured this out??", "47 comments, 0 solutions"),
            ("eventually", "doc.rust-lang.org › std::cell", "Struct RefCell", "the docs, finally"),
        ]
        cards = []
        for i, (_, dom, title, note) in enumerate(results):
            cards.append(f'<div id="res{i}" class="result"><div class="dom">{esc(dom)}</div><div class="rt">{esc(title)}</div><div class="rn">{esc(note)}</div></div>')
        s.append(f'<div class="panel"><div class="searchbar"><span class="mag">⌕</span> rust borrow checker error E0502 hashmap</div><div class="results">{"".join(cards)}</div></div>')
        enter(f"#{root} .searchbar", start - 0.05, 40)
        for i, (word, *_r) in enumerate(results):
            enter(f"#res{i}", word_time(word, start) - 0.05, 50, 0.35)
    elif sid == "blog":
        tg = word_time("genius", start)
        s.append(
            '<div class="cardbg"><div class="label">a random genius&apos;s blog, 2014</div>'
            '<div class="blog"><div class="blog-h">张伟的技术博客 <span>zhang wei · tech notes</span></div>'
            '<div class="blog-t">Fixing E0502 in a hand-rolled LRU cache</div>'
            '<div class="blog-m">posted 2014-03-07 · 3 comments</div>'
            '<pre class="code">let idx = *self.map.get(k)?;\n'
            '<span id="blogmark" class="mark">self.touch(idx); // store indices, not refs</span>\n'
            'Some(&amp;self.nodes[idx].val)</pre>'
            '<div class="comment">“this saved my life” · 2021</div><div class="comment">“still works in 2024 lol” · 2024</div></div></div>'
        )
        enter(f"#{root} .blog", start + 0.05, 90, 0.5)
        enter(f"#{root} .label", start + 0.1, 30)
        tl.append(f'tl.fromTo("#blogmark", {{opacity:0.0}}, {{opacity:1, duration:0.3}}, {T(tg)});')
    elif sid == "terminal":
        te, ts = word_time("get", start), word_time("solving", start)
        s.append(
            '<div class="panel"><div class="term"><div class="term-bar"><div class="dots"><i></i><i></i><i></i></div>zsh · lru-cache</div><pre class="term-body">'
            '<span id="tc1"><span class="ok">❯</span> cargo run</span>\n'
            '<span id="te1" class="bad">error[E0502]: cannot borrow `self.nodes`\n'
            '  as mutable: already borrowed</span>\n'
            '<span id="te2" class="dim">  --&gt; src/lib.rs:31:9\n   |\n31 |     self.touch(idx);\n   |     ^^^^ mutable borrow occurs here</span>\n\n'
            '<span id="tc2"><span class="ok">❯</span> cargo run</span>\n'
            '<span id="tok" class="good">   Finished dev [unoptimized] in 0.42s\n   ✓ it works. you did that.</span>'
            '</pre></div></div>'
        )
        enter(f"#{root} .term", start - 0.05, 80)
        tl.append(f'tl.set("#tc1", {{opacity:0}}, 0); tl.set("#tc1", {{opacity:1}}, {T(start + 0.25)});')
        for sel, t in (("#te1", te), ("#te2", te + 0.25), ("#tc2", ts), ("#tok", ts + 0.7)):
            tl.append(f'tl.set("{sel}", {{opacity:0}}, 0); tl.set("{sel}", {{opacity:1}}, {T(t)});')
        tl.append(f'tl.to("#te1, #te2", {{opacity:0.45, duration:0.3}}, {T(ts)});')
    elif sid == "workflows":
        items = [("workflows", "daily workflows"), ("development", "development"), ("security", "security")]
        rows = "".join(f'<div id="wf{i}" class="wf"><span class="spark">✦</span>{esc(lbl)}<span class="tick">AI ✓</span></div>' for i, (_, lbl) in enumerate(items))
        s.append(f'<div class="panel"><div class="wf-title">where I use AI</div>{rows}</div>')
        enter(f"#{root} .wf-title", start, 30)
        after = start
        for i, (word, _) in enumerate(items):
            t = word_time(word, after)
            after = t + 0.05
            enter(f"#wf{i}", t - 0.1, 40, 0.3)
    elif sid == "focus":
        img, bh = shot("app-workspace.png", (0.157, 0.045, 0.505, 0.44), 940)
        s.append(f'<div class="cardbg"><div class="label">headphones on. in the zone.</div><div id="focwin" class="win" style="left:70px;top:400px">{img}</div></div>')
        enter("#focwin", start, 90, 0.5)
        enter(f"#{root} .label", start + 0.1, 30)
        tl.append(f'tl.fromTo("#focwin", {{scale:1}}, {{scale:1.04, duration:{T(end - start)}, ease:"none", immediateRender:false}}, {T(start)});')
    elif sid == "logo":
        s.append('<div class="cardbg center"><div id="logo-mark" class="logo-mark"></div><div id="logo-name" class="logo-name">Mono Session</div></div>')
        pop("#logo-mark", start, 0.3)
        tl.append(f'tl.fromTo("#logo-mark", {{rotation:-180}}, {{rotation:0, duration:0.6, ease:"power3.out"}}, {T(start)});')
        enter("#logo-name", start + 0.18, 30)
    elif sid == "home":
        img, bh = shot("app-home.png", (0.18, 0.28, 0.58, 0.66), 920)
        td = word_time("duration", start)
        s.append(f'<div class="panel"><div class="label">pick how long you&apos;ll focus</div><div id="homewin" class="win" style="left:80px;top:330px">{img}'
                 f'<div id="durring" class="ring" style="left:16px;top:{bh * 0.45:.0f}px;width:888px;height:{bh * 0.33:.0f}px"></div></div></div>')
        enter("#homewin", start - 0.05, 80)
        enter(f"#{root} .label", start, 30)
        pop("#durring", td - 0.1, 0.9)
    elif sid == "workspace":
        vw, vh = 960, 700
        iw = vw / 0.45  # zoomed in: the editor first, then pan across to the browser
        ih = iw * 2000 / 3200
        pan = -(iw - vw)
        tlock, tide, tbr, tno = word_time("lock", start), word_time("IDE", start), word_time("browser", start), word_time("no", start + 9)
        s.append(
            '<div class="cardbg"><div class="label" style="text-align:left;left:70px;top:390px">a sandbox for one problem</div>'
            f'<div id="wsview" class="shot" style="position:absolute;left:60px;top:470px;width:{vw}px;height:{vh}px">'
            f'<img id="wsimg" src="assets/shots/app-workspace.png" style="width:{iw:.0f}px;left:0;top:0"></div>'
            '<div id="lockchip" class="chip" style="top:376px;left:auto;right:60px;margin-left:0">🔒 locked in</div>'
            '<div id="c-ide" class="pill" style="left:70px;top:1200px">your IDE</div>'
            '<div id="c-br" class="pill" style="left:380px;top:1200px">your browser</div>'
            '<div id="c-ai" class="pill bad" style="left:760px;top:1200px">no AI</div>'
            '<div id="noai" class="stamp">NO AI</div></div>'
        )
        enter("#wsview", start, 90, 0.5)
        enter(f"#{root} .label", start + 0.1, 30)
        pop("#lockchip", tlock - 0.05)
        pop("#c-ide", tide - 0.1, 0.8)
        pop("#c-br", tbr - 0.1, 0.8)
        pop("#c-ai", tno - 0.1, 0.8)
        tl.append(f'tl.fromTo("#wsimg", {{x:0}}, {{x:{pan:.0f}, duration:0.7, ease:"power2.inOut", immediateRender:false}}, {T(tbr - 0.2)});')
        tl.append(f'tl.fromTo("#noai", {{scale:2.2, opacity:0, rotation:-14}}, {{scale:1, opacity:1, rotation:-8, duration:0.3, ease:"back.out(1.6)"}}, {T(tno)});')
    elif sid == "verbs":
        vs = [("research", "research."), ("code", "code."), ("explore", "explore.")]
        rows = "".join(f'<div id="vb{i}" class="verb">{esc(v)}</div>' for i, (_, v) in enumerate(vs))
        s.append(f'<div class="panel"><div class="label">you can</div><div class="verbs">{rows}</div></div>')
        enter(f"#{root} .label", start, 30)
        for i, (w, _) in enumerate(vs):
            pop(f"#vb{i}", word_time(w, start) - 0.05, 0.7)
    elif sid == "blocked":
        img, bh = shot("app-blocked.png", (0.652, 0.10, 1.0, 0.45), 900)
        strikes = [("agent", "AI agent"), ("tool", "AI tool"), ("chatbot", "AI chatbot")]
        chips = "".join(f'<div id="st{i}" class="strike">✕ {esc(lbl)}</div>' for i, (_, lbl) in enumerate(strikes))
        s.append(f'<div class="panel"><div id="blkwin" class="win" style="top:240px;left:90px">{img}</div><div class="strikes">{chips}</div></div>')
        enter("#blkwin", start - 0.05, 80)
        after = start
        for i, (w, _) in enumerate(strikes):
            t = word_time(w, after)
            after = t + 0.05
            pop(f"#st{i}", t - 0.05, 0.7)
    elif sid == "summary":
        img, bh = shot("app-summary.png", (0.27, 0.05, 0.73, 0.33), 940)
        ts = word_time("satisfaction", start)
        s.append(f'<div class="panel"><div class="label">and the satisfaction</div><div id="sumwin" class="win" style="left:70px;top:360px">{img}</div></div>')
        enter("#sumwin", start - 0.05, 80)
        enter(f"#{root} .label", ts - 0.1, 30)
        tl.append(f'tl.fromTo("#sumwin", {{scale:1}}, {{scale:1.05, duration:{T(end - start)}, ease:"none"}}, {T(start)});')
    elif sid == "end":
        s.append(
            '<div class="cardbg center"><div id="end-mark" class="logo-mark"></div><div id="end-name" class="logo-name">Mono Session</div>'
            '<div id="end-tag" class="end-tag">AI-free coding sessions · free on Linux</div>'
            '<div id="end-line" class="end-line">Close the chat tab.<br><span>Open the docs.</span></div></div>'
        )
        pop("#end-mark", start + 0.05, 0.3)
        tl.append(f'tl.fromTo("#end-mark", {{rotation:-180}}, {{rotation:0, duration:0.6, ease:"power3.out"}}, {T(start + 0.05)});')
        enter("#end-name", start + 0.2, 30)
        enter("#end-tag", start + 0.45, 20)
        enter("#end-line", start + 1.0, 30)
    return "\n".join(s)


def scenes():
    out = []
    for start, end, layout, sid, _c in SCENES:
        if not sid:
            continue
        inner = scene_html(sid, start, end, layout)
        z = 5 if layout == "split" else (35 if layout == "kinetic" else 30)
        out.append(f'<div id="sc-{sid}" class="clip scene {layout}" style="z-index:{z}" data-start="{T(start - 0.05)}" '
                   f'data-duration="{T(end - start + 0.05)}" data-track-index="10">{inner}</div>')
        tl.append(f'tl.fromTo("#sc-{sid}", {{opacity:0}}, {{opacity:1, duration:0.12}}, {T(start - 0.05)});')
        if sid != "end":
            fade_out(f"#sc-{sid}", end - 0.12, 0.12)
    return out


CSS = f"""
@font-face {{ font-family: Geist; src: url(assets/fonts/geist.woff2) format("woff2"); font-weight: 100 900; }}
@font-face {{ font-family: BlogCJK; src: url(assets/fonts/blog-cjk.woff) format("woff"); font-weight: 700; }}
@font-face {{ font-family: GeistMono; src: url(assets/fonts/geist-mono.woff2) format("woff2"); font-weight: 100 900; }}
:root {{ --bg:#1e2127; --panel:#282c33; --card:#2f343e; --border:#464b57; --text:#dce0e5; --muted:#a9afbc; --accent:{ACCENT}; --hl:{HL}; --red:#e06c75; --green:#98c379; }}
* {{ margin:0; padding:0; box-sizing:border-box; }}
html, body {{ width:{W}px; height:{H}px; overflow:hidden; background:var(--bg); }}
#root {{ position:relative; width:100%; height:100%; overflow:hidden; font-family:Geist, sans-serif; color:var(--text);
  background: radial-gradient(#363c46 1.4px, transparent 1.4px) 0 0/28px 28px, var(--bg); }}
#face {{ position:absolute; left:0; top:0; overflow:hidden; border-radius:44px; z-index:10;
  box-shadow: 0 30px 80px -20px rgba(0,0,0,.6); outline: 2px solid rgba(255,255,255,.08); }}
#facevid {{ width:100%; height:100%; object-fit:cover; object-position:50% 43%; display:block; }}
.scene {{ position:absolute; inset:0; }}
.scene.card {{ background: radial-gradient(#363c46 1.4px, transparent 1.4px) 0 0/28px 28px, var(--bg); }}
.panel {{ position:absolute; left:0; top:0; width:{W}px; height:1110px; }}
.cardbg {{ position:absolute; inset:0; }}
.center {{ display:flex; flex-direction:column; align-items:center; justify-content:center; }}
.label {{ position:absolute; left:0; right:0; top:236px; text-align:center; font: 500 40px GeistMono, monospace; color:var(--muted); letter-spacing:-0.5px; }}
.cardbg .label {{ top:300px; }}
.cap {{ position:absolute; left:100px; right:100px; text-align:center; z-index:40;
  font: 800 70px/1.08 Geist, sans-serif; letter-spacing:-2.5px; color:#fff;
  -webkit-text-stroke: 10px rgba(0,0,0,.85); paint-order: stroke fill; text-shadow: 0 6px 18px rgba(0,0,0,.45); }}
.cap .w {{ position:relative; display:inline-block; }}
.cap .hl {{ position:absolute; left:0; top:0; font-style:normal; color:var(--hl); opacity:0; }}
.kin {{ position:absolute; left:80px; right:80px; text-align:center; z-index:35; }}
.kin-l {{ font: 900 112px/0.98 Geist, sans-serif; letter-spacing:-4px; color:#fff; text-transform:uppercase;
  -webkit-text-stroke: 14px rgba(0,0,0,.9); paint-order: stroke fill; text-shadow: 0 10px 30px rgba(0,0,0,.5); }}
.kin-l.accent {{ color:var(--hl); }}
.kin-l.huge {{ font-size:140px; }}
.kin-l.small {{ font-size:70px; letter-spacing:-2px; text-transform:none; }}
.dots {{ display:flex; gap:10px; }}
.dots i {{ width:18px; height:18px; border-radius:50%; background:#5c6370; }}
.dots i:nth-child(1) {{ background:#e06c75; }} .dots i:nth-child(2) {{ background:#e5c07b; }} .dots i:nth-child(3) {{ background:#98c379; }}
.browser-win {{ position:absolute; left:90px; top:250px; width:900px; height:700px; border-radius:28px; background:var(--panel); border:2px solid var(--border); padding:26px; }}
.tabs {{ display:flex; flex-wrap:wrap; gap:10px; margin-top:24px; }}
.tab {{ display:flex; align-items:center; gap:10px; height:52px; padding:0 16px; border-radius:12px; background:var(--card); border:1px solid var(--border);
  font: 500 28px Geist; color:var(--muted); white-space:nowrap; }}
.tab b {{ display:grid; place-items:center; width:28px; height:28px; border-radius:7px; background:#3e4451; color:rgb(129,181,234); font:700 18px GeistMono; }}
.tabcount {{ position:absolute; right:30px; bottom:26px; font:600 34px GeistMono; color:var(--muted); }}
.tabcount span {{ color:var(--hl); font-size:64px; font-weight:800; }}
.searchbar {{ position:absolute; left:90px; top:240px; width:900px; height:96px; border-radius:48px; background:var(--panel); border:2px solid var(--border);
  display:flex; align-items:center; gap:18px; padding:0 36px; font: 500 32px Geist; color:var(--text); white-space:nowrap; overflow:hidden; }}
.mag {{ color:var(--muted); font-size:44px; }}
.results {{ position:absolute; left:90px; top:340px; width:900px; display:flex; flex-direction:column; gap:16px; }}
.result {{ border-radius:22px; background:var(--panel); border:2px solid var(--border); padding:16px 26px; }}
.dom {{ font: 500 24px GeistMono; color:var(--green); }}
.rt {{ margin-top:6px; font: 700 32px/1.2 Geist; color:var(--accent); letter-spacing:-0.5px; }}
.rn {{ margin-top:6px; font: 400 26px Geist; color:var(--muted); }}
.blog {{ position:absolute; left:100px; top:400px; width:880px; border-radius:28px; background:#f4efe3; color:#2b2b2b; padding:40px; box-shadow:0 40px 90px -30px rgba(0,0,0,.7); }}
.blog-h {{ font: 700 40px BlogCJK, Geist, serif; border-bottom:2px solid #d8cfba; padding-bottom:18px; }}
.blog-h span {{ display:block; font:400 24px GeistMono; color:#8a7f6a; margin-top:6px; }}
.blog-t {{ margin-top:24px; font: 800 52px/1.12 Geist; letter-spacing:-1px; color:#1a1a1a; }}
.blog-m {{ margin-top:10px; font:400 24px GeistMono; color:#8a7f6a; }}
.code {{ margin-top:26px; padding:24px; border-radius:16px; background:#282c33; color:#dce0e5; font: 500 30px/1.6 GeistMono; white-space:pre-wrap; }}
.mark {{ background: rgba(255,210,63,.35); box-shadow: 0 0 0 4px rgba(255,210,63,.35); border-radius:4px; }}
.comment {{ margin-top:14px; font: italic 500 32px Geist; color:#5a5246; }}
.term {{ position:absolute; left:90px; top:250px; width:900px; height:660px; border-radius:28px; background:#16181d; border:2px solid var(--border); overflow:hidden; }}
.term-bar {{ display:flex; align-items:center; gap:24px; padding:22px 26px; background:var(--card); font: 500 26px GeistMono; color:var(--muted); }}
.term-body {{ padding:30px 34px; font: 500 31px/1.55 GeistMono; color:var(--text); white-space:pre-wrap; }}
.ok {{ color:var(--green); }} .bad {{ color:var(--red); font-weight:600; }} .dim {{ color:#7f848e; }} .good {{ color:var(--green); font-weight:700; }}
.wf-title {{ position:absolute; left:0; right:0; top:250px; text-align:center; font: 500 40px GeistMono; color:var(--muted); }}
.wf {{ position:absolute; left:100px; width:880px; height:150px; border-radius:30px; background:var(--panel); border:2px solid var(--border);
  display:flex; align-items:center; gap:28px; padding:0 40px; font: 800 58px Geist; letter-spacing:-2px; }}
#wf0 {{ top:380px; }} #wf1 {{ top:580px; }} #wf2 {{ top:780px; }}
.spark {{ color:var(--accent); }}
.tick {{ margin-left:auto; font: 600 32px GeistMono; color:var(--green); }}
.win {{ position:absolute; transform-origin:50% 50%; }}
.shot {{ position:relative; overflow:hidden; border-radius:22px; border:2px solid var(--border); box-shadow:0 40px 90px -30px rgba(0,0,0,.8); background:#282c33; }}
.shot img {{ position:absolute; display:block; }}

.ring {{ position:absolute; border:5px solid var(--hl); border-radius:18px; box-shadow:0 0 0 9999px rgba(0,0,0,0); }}

.chip {{ position:absolute; left:50%; margin-left:-170px; width:340px; text-align:center; padding:16px 0; border-radius:40px; background:rgba(116,173,232,.15);
  border:2px solid var(--accent); color:var(--accent); font: 700 38px Geist; }}
.pill {{ position:absolute; padding:14px 26px; border-radius:40px; background:var(--card); border:2px solid var(--accent); color:#fff; font: 700 38px Geist; white-space:nowrap; }}
.pill.bad {{ border-color:var(--red); color:var(--red); }}
.stamp {{ position:absolute; left:50%; top:900px; margin-left:-230px; width:460px; text-align:center; padding:20px 0; border:10px solid var(--red); border-radius:24px;
  color:var(--red); font: 900 110px Geist; letter-spacing:-4px; background:rgba(30,33,39,.85); }}
.verbs {{ position:absolute; left:0; right:0; top:330px; text-align:center; }}
.verb {{ font: 900 170px/1.05 Geist; letter-spacing:-7px; color:#fff; }}
#vb1 {{ color:var(--accent); }} #vb2 {{ color:var(--hl); }}
.strikes {{ position:absolute; left:90px; top:850px; width:900px; display:flex; justify-content:space-between; }}
.strike {{ padding:20px 18px; border-radius:22px; background:rgba(224,108,117,.14); border:3px solid var(--red); color:var(--red); font: 800 30px Geist; letter-spacing:-1px; white-space:nowrap; }}
.logo-mark {{ width:240px; height:240px; border-radius:50%; border:16px solid var(--accent);
  background: linear-gradient(90deg, var(--accent) 50%, transparent 50%); }}
.logo-name {{ margin-top:30px; font: 800 120px Geist; letter-spacing:-5px; color:#fff; }}
.end-tag {{ margin-top:26px; font: 500 38px GeistMono; color:var(--muted); }}
.end-line {{ margin-top:120px; text-align:center; font: 800 76px/1.1 Geist; letter-spacing:-3px; color:#fff; }}
.end-line span {{ color:var(--accent); }}
"""


def main():
    face_moves()
    scene_divs = scenes()
    caps = captions()
    body = [
        f'<div id="face">'
        f'<video id="facevid" src="assets/aroll.mp4" muted playsinline data-start="0" data-duration="{T(EDIT["duration"] + 0.3)}"></video></div>',
        *scene_divs,
        *caps,
    ]
    doc = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width={W}, height={H}" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>{CSS}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{T(DUR)}" data-width="{W}" data-height="{H}" data-fps="30">
{chr(10).join(body)}
</div>
<script>
window.__timelines = window.__timelines || {{}};
const tl = gsap.timeline({{ paused: true }});
{chr(10).join(tl)}
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
"""
    (HERE / "hf/index.html").write_text(doc)
    print(f"wrote hf/index.html: {len(scene_divs)} scenes, {len(caps)} captions, {len(tl)} timeline calls")


if __name__ == "__main__":
    main()
