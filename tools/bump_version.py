"""Bump the asset version everywhere it appears.

Usage:
    python tools/bump_version.py
    python tools/bump_version.py --version <label>

Rewrites `?v=...` on the stylesheets, entry scripts and every local module
import (static or dynamic) with a fresh timestamp, or with the given label
(the deploy workflow passes the commit SHA). Local CSS/JS references that have
no version yet are stamped too, so a newly added module is covered without
editing the script.

Vendor bundles (`public/vendor/...`) and external URLs are left alone.
"""

import argparse
import re
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / 'index.html'
SRC = ROOT / 'src'

# from './x.js' / import('./x.js') - quoted relative specifiers only
JS_IMPORT = re.compile(
    r"""((?:\bfrom\s+|\bimport\(\s*)['"])(\.{1,2}/[^'"?]+\.(?:js|css))(['"])"""
)
HTML_ASSET = re.compile(
    r"""((?:href|src)=["'])([^"':?]+\.(?:css|js))(["'])"""
)
VERSION = re.compile(r'\?v=[\w.\-]+')


def code_version():
    return datetime.now().strftime('%Y-%m-%d.%H%M%S')


def stamp(text, pattern, version):
    def add(m):
        target = m.group(2)
        if 'vendor/' in target:
            return m.group(0)
        return f'{m.group(1)}{target}?v={version}{m.group(3)}'

    return pattern.sub(add, text)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--version', default=None,
                    help='version label to stamp (default: current timestamp)')
    args = ap.parse_args()
    version = args.version or code_version()
    files = [INDEX] + sorted(SRC.rglob('*.js'))
    changed = []

    for path in files:
        raw = path.read_bytes()
        text = raw.decode('utf-8')
        out = VERSION.sub(f'?v={version}', text)

        if path == INDEX:
            out = stamp(out, HTML_ASSET, version)
        elif path.suffix == '.js':
            out = stamp(out, JS_IMPORT, version)

        if out != text:
            path.write_bytes(out.encode('utf-8'))
            changed.append(path.relative_to(ROOT).as_posix())

    if changed:
        print(f'version {version} on {len(changed)} files:')
        for name in changed:
            print(f'  {name}')
    else:
        print(f'nothing to change (version {version})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
