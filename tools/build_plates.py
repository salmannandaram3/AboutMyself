"""Build the post-hero plate media from the real photography and footage.

Run:  python tools/build_plates.py            (all)
      python tools/build_plates.py --stills   (still images only)
      python tools/build_plates.py --clips    (video only)

Out:  public/img/<name>-<width>.{avif,webp,jpg}
      public/media/plates/<clip>.{mp4,webm}  + <clip>-poster.{jpg,webp,avif}
      public/media/plates/manifest.json

This is deliberately separate from build_media.py: that pipeline produces the
hero's packed-alpha clips and its manifest, and this one must never overwrite
them. Everything here is full-frame (no matte) and graded in the browser, not
baked, so one encode serves every section.

Only real photography/video goes in. Nothing in this tool draws or invents
pixels - crops, resizes and re-encodes only.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, "public", "img")
OUT = os.path.join(ROOT, "public", "media", "plates")

WIDTHS = (1920, 960)

# name, source, crop as fractions of the source (l, t, r, b), or None for all.
# The crops are compositions of the supplied photographs - the subject is kept
# clear of the edges so a 16:9 or a 4:5 presentation both survive the crop.
# NOTE: cinematic.png is NOT used here. It is the SALMAN poster, not a clean
# portrait - the giant wordmark is baked into the pixels, and a name is never a
# background. The only typography-free pictures of the subject are frames of
# the studio footage, so those are pulled below instead.
STILLS = [
    ("ferrari", "ferrari.png", None),
    ("ferrari-detail", "ferrari.png", (0.455, 0.205, 0.995, 0.955)),
    # ~21:9 framing: a different composition from the same photograph
    ("ferrari-wide", "ferrari.png", (0.02, 0.18, 0.98, 0.95)),
    # About: the red-lit desk frame. Full frame, cover-fitted by the plate;
    # the shader's focus offset keeps the subject clear of the copy column.
    ("intro", "intro-src.jpg", None),
    # The studio portrait, full frame: the Skills scene's background (the same
    # pixels also become the reflection map for the 3D lettering).
    ("skills-bg", "ferrari-308.png", None),
    # 3:4 card crop around the subject leaning on the car, left offset ~34%.
    ("about-card", "ferrari-308.png", (0.34, 0.0, 0.762, 1.0)),
]

# Stills lifted from the CLEANED plate encodes (so the generator watermark is
# already gone). Taken from the end of each clip, where the figure has stopped
# walking and is standing - the hero keeps all of the motion.
# v1 never stops walking, so it has no still worth using. v2 ends standing
# full-body, v3 ends standing in a half-body portrait.
FRAMES = []

# clip id, source file, poster time as a fraction of the clip, watermark box
# Two of the three sources came back from the generator with a "DomoAI" bug in
# the top-left corner. ffmpeg's delogo samples the box BORDER, and here the mark
# is dark on a light gradient, so it leaves a smudge - the region is inpainted
# per frame instead (see clean_source). Box is in SOURCE pixels.
CLIPS = [
    ("v1", "v1 1.mp4", 0.34, (42, 36, 240, 100)),
    ("v2", "v2 1.mp4", 0.42, (42, 36, 240, 100)),
    ("v3", "v3 1.mp4", 0.28, None),
]

# 9:16 portrait at 720 wide: the sources are 768x1376/704x1280, so this is a
# downscale of the real footage rather than an upscale, and it is still sharp
# when presented in a tall panel on a 1.75 dpr phone.
CLIP_W, CLIP_H = 720, 1280


def ffmpeg():
    try:
        import imageio_ffmpeg
        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.exists(exe):
            return exe
    except Exception:
        pass
    exe = shutil.which("ffmpeg")
    if not exe:
        sys.exit("ffmpeg not found: pip install imageio-ffmpeg (or put ffmpeg on PATH)")
    return exe


def run(args):
    p = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if p.returncode != 0:
        sys.stdout.write(p.stdout.decode("utf-8", "replace")[-1800:] + "\n")
        raise SystemExit("ffmpeg failed: %s" % " ".join(os.path.basename(a) for a in args[:3]))


def save_variants(im, name, widths=WIDTHS):
    """One source image -> {width}.{avif,webp,jpg}; returns the size table."""
    table = {}
    for w in widths:
        h = round(im.height * (w / im.width))
        # a downscale only - never blow a source up just to satisfy a bucket
        f = min(1.0, w / im.width)
        ww, hh = max(1, round(im.width * f)), max(1, round(im.height * f))
        r = im.convert("RGB").resize((ww, hh), Image.LANCZOS)
        r.save(os.path.join(IMG, f"{name}-{w}.avif"), "AVIF", quality=52, speed=4)
        r.save(os.path.join(IMG, f"{name}-{w}.webp"), "WEBP", quality=80, method=6)
        r.save(os.path.join(IMG, f"{name}-{w}.jpg"), "JPEG", quality=84,
               progressive=True, optimize=True)
        table[w] = {"w": ww, "h": hh}
    return table


def build_stills():
    manifest = {}
    for name, src, crop in STILLS:
        im = Image.open(os.path.join(IMG, src))
        if crop:
            l, t, r, b = crop
            box = (round(l * im.width), round(t * im.height),
                   round(r * im.width), round(b * im.height))
            im = im.crop(box)
        manifest[name] = save_variants(im, name)
        print(f"  still {name:16s} {im.width}x{im.height}")
    for name, clip, at in FRAMES:
        path = os.path.join(OUT, clip)
        cap = cv2.VideoCapture(path)
        n = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(n * at))
        ok, fr = cap.read()
        cap.release()
        if not ok:
            print(f"  frame {name:16s} SKIPPED (no {clip}; run --clips first)")
            continue
        im = Image.fromarray(cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))
        manifest[name] = save_variants(im, name)
        print(f"  frame {name:16s} {im.width}x{im.height}  ({clip} @ {at:.2f})")
    return manifest


def clean_frame(fr, box):
    """Remove the generator bug by rebuilding the backdrop it sits on.

    The backdrop there is a smooth, almost horizontal studio gradient, so each
    row is rebuilt from the untouched pixels immediately left and right of the
    box and blended across it. Inpainting was tried first: over a box this wide
    Telea pulls the mark's own dark edge back into the middle and leaves a
    smudge. A per-row reconstruction has nothing to smear.
    """
    x, y, bw, bh = box
    h, w = fr.shape[:2]
    x0, x1 = max(0, x), min(w, x + bw)
    y0, y1 = max(0, y), min(h, y + bh)
    pad = 14
    ls = max(0, x0 - pad)
    rs = min(w, x1 + pad)
    for yy in range(y0, y1):
        left = np.median(fr[yy, ls:x0], axis=0) if x0 > ls else np.median(fr[yy, rs - 1])
        right = np.median(fr[yy, x1:rs], axis=0) if rs > x1 else left
        t = np.linspace(0.0, 1.0, max(1, x1 - x0), dtype=np.float32)[:, None]
        fr[yy, x0:x1] = (left[None, :] * (1 - t) + right[None, :] * t).astype(np.uint8)
    return fr


def clean_frames(path, box):
    """Yield frames with the watermark rebuilt away."""
    cap = cv2.VideoCapture(path)
    try:
        while True:
            ok, fr = cap.read()
            if not ok:
                break
            if box:
                fr = clean_frame(fr, box)
            yield fr
    finally:
        cap.release()


def encode(exe, path, box, vf, args):
    """Encode either straight from the file, or from cleaned raw frames."""
    if not box:
        run([exe, "-y", "-i", path, "-an", "-vf", vf, *args])
        return
    cap = cv2.VideoCapture(path)
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 24
    cap.release()
    src = clean_frames(path, box)
    p = subprocess.Popen(
        [exe, "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
         "-s", f"{w}x{h}", "-r", f"{fps}", "-i", "-",
         "-an", "-vf", vf, *args],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    try:
        for fr in src:
            p.stdin.write(fr.tobytes())
    finally:
        p.stdin.close()
        if p.wait() != 0:
            raise SystemExit("ffmpeg encode failed")


def build_clips():
    exe = ffmpeg()
    os.makedirs(OUT, exist_ok=True)
    manifest = {}
    for cid, src, poster_at, wm in CLIPS:
        path = os.path.join(ROOT, "assets_src", src)
        cap = cv2.VideoCapture(path)
        dur = cap.get(cv2.CAP_PROP_FRAME_COUNT) / max(cap.get(cv2.CAP_PROP_FPS), 1)
        cap.release()

        vf = ",".join([
            f"scale={CLIP_W}:{CLIP_H}:force_original_aspect_ratio=increase",
            f"crop={CLIP_W}:{CLIP_H}",
        ])

        mp4 = os.path.join(OUT, f"{cid}.mp4")
        webm = os.path.join(OUT, f"{cid}.webm")
        encode(exe, path, wm, vf,
               ["-c:v", "libx264", "-profile:v", "high", "-preset", "slow",
                "-crf", "30", "-pix_fmt", "yuv420p", "-g", "48",
                "-movflags", "+faststart", mp4])
        encode(exe, path, wm, vf,
               ["-c:v", "libvpx-vp9", "-crf", "36", "-b:v", "0", "-row-mt", "1",
                "-pix_fmt", "yuv420p", "-g", "48", webm])

        # poster: a real frame, taken where the figure is mid-stride rather
        # than on the first frame (which is often the darkest)
        cap = cv2.VideoCapture(mp4)
        cap.set(cv2.CAP_PROP_POS_MSEC, dur * poster_at * 1000)
        ok, fr = cap.read()
        cap.release()
        if not ok:
            raise SystemExit(f"could not read a poster frame from {mp4}")
        poster = Image.fromarray(cv2.cvtColor(fr, cv2.COLOR_BGR2RGB))
        poster.save(os.path.join(OUT, f"{cid}-poster.jpg"), "JPEG", quality=82,
                    progressive=True, optimize=True)
        poster.save(os.path.join(OUT, f"{cid}-poster.webp"), "WEBP", quality=78)
        poster.save(os.path.join(OUT, f"{cid}-poster.avif"), "AVIF", quality=50, speed=4)

        manifest[cid] = {
            "mp4": f"{cid}.mp4", "webm": f"{cid}.webm",
            "poster": f"{cid}-poster.jpg",
            "w": CLIP_W, "h": CLIP_H, "duration": round(dur, 2),
        }
        kb = lambda p: round(os.path.getsize(p) / 1024)
        print(f"  clip  {cid:4s} {dur:5.2f}s  mp4 {kb(mp4):4d}kB  webm {kb(webm):4d}kB")
    return manifest


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stills", action="store_true")
    ap.add_argument("--clips", action="store_true")
    a = ap.parse_args()
    both = not (a.stills or a.clips)

    mpath = os.path.join(OUT, "manifest.json")
    manifest = {"video": {}, "stills": {}, "widths": list(WIDTHS)}
    if os.path.exists(mpath):
        with open(mpath) as f:
            manifest.update(json.load(f))

    print("plates:")
    if both or a.stills:
        manifest["stills"] = build_stills()
    if both or a.clips:
        manifest["video"] = build_clips()

    os.makedirs(OUT, exist_ok=True)
    with open(mpath, "w") as f:
        json.dump(manifest, f, indent=1)
    print("wrote", os.path.relpath(mpath, ROOT))


if __name__ == "__main__":
    main()
