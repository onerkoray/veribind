"""Scan a local inbox for complete releases. One writer per state file."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

CLI = Path(__file__).resolve().parents[1] / 'dist' / 'veribind-files.cjs'
SUFFIXES = {'.csv', '.tsv', '.xlsx', '.parquet', '.sqlite', '.sqlite3', '.db'}


def fingerprint(folder):
    files = {}
    total = 0
    for path in sorted(folder.iterdir()):
        if path.suffix.lower() not in SUFFIXES or path.name.startswith(('~$', '.')):
            continue
        if path.is_symlink() or not path.is_file():
            raise ValueError(f'Expected regular file {path}')
        size = path.stat().st_size
        total += size
        if size > 16 << 20 or total > 32 << 20 or len(files) >= 32:
            raise ValueError('Inbox exceeds file bounds')
        files[path] = hashlib.sha256(path.read_bytes()).hexdigest()
    return files


def scan(folder, base, state, files, seed):
    if not files:
        return
    if hashlib.sha256(base.read_bytes()).hexdigest() != seed:
        raise ValueError('Base changed. Start a separate state for a new base.')
    current = None
    if state.is_symlink():
        raise ValueError('Choose a regular state file')
    if state.exists():
        current = json.loads(state.read_bytes())
        if current.get('watch_base') != seed or current.get('veribind_import') != 1:
            raise ValueError('State belongs to another base or is not a watch output')
    cmd = ['node', CLI, '--base', state if current else base, *files]
    result = subprocess.run(cmd, capture_output=True, timeout=90)
    if result.returncode:
        raise ValueError(result.stderr.decode(errors='replace').strip())
    bundle = json.loads(result.stdout)
    if files != fingerprint(folder):
        raise ValueError('Inbox changed during scan')
    if current and not bundle['imported'] and current['cells'] == bundle['cells']:
        print(json.dumps(dict(status='unchanged', digest=bundle['digest'])), flush=True)
        return
    bundle['watch_base'] = seed
    data = json.dumps(bundle, ensure_ascii=False, separators=(',', ':')).encode()
    if len(data) > 16 << 20:
        raise ValueError('State exceeds 16 MiB')
    with tempfile.TemporaryDirectory(dir=state.parent) as temp:
        path = Path(temp) / 'state.json'
        path.write_bytes(data)
        os.replace(path, state)
    print(json.dumps(dict(status='updated', digest=bundle['digest'], releases=bundle['imported'],
                          affected=bundle['affected'])), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inbox', type=Path)
    parser.add_argument('--base', required=True, type=Path)
    parser.add_argument('--state', required=True, type=Path)
    parser.add_argument('--seconds', type=int, default=5)
    parser.add_argument('--once', action='store_true', help='scan immediately, e.g. from cron')
    args = parser.parse_args()
    if (not args.inbox.is_dir() or not args.base.is_file() or args.seconds < 1
            or args.base.stat().st_size > 16 << 20 or args.state.suffix != '.json'
            or args.state.resolve() == args.base.resolve() or not args.state.parent.is_dir()):
        parser.error('Use a folder, a fixed base, a separate state.json and a positive interval')
    seed = hashlib.sha256(args.base.read_bytes()).hexdigest()
    prior = processed = last_error = None
    while True:
        try:
            files = fingerprint(args.inbox.resolve())
            if args.once or (prior == files and processed != files):
                scan(args.inbox.resolve(), args.base, args.state, files, seed)
                processed = files
                last_error = None
            prior = files
        except (ValueError, OSError, subprocess.TimeoutExpired) as e:
            if str(e) != last_error:
                print('Scan failed, retained prior state.', e, file=sys.stderr, flush=True)
            if args.once:
                return 2
            last_error = str(e)
            prior = None
        if args.once:
            return 0
        time.sleep(args.seconds)


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
