"""
build_static.py — Vercel build step
Copies static/ → public/static/ so Vercel's CDN serves CSS and JS
at the same paths Flask's url_for() generates (/static/css/... etc.).

Run automatically by Vercel via vercel.json "buildCommand".
Safe to run locally too: python build_static.py
"""
import shutil
from pathlib import Path

ROOT   = Path(__file__).parent
SRC    = ROOT / "static"
DEST   = ROOT / "public" / "static"

def main():
    if DEST.exists():
        shutil.rmtree(DEST)
    shutil.copytree(SRC, DEST)
    files = list(DEST.rglob("*"))
    for f in files:
        if f.is_file():
            print(f"  copied: public/static/{f.relative_to(DEST)}")
    print(f"build_static: {len([f for f in files if f.is_file()])} file(s) copied to public/static/")

if __name__ == "__main__":
    main()
