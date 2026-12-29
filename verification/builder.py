"""Build the offline fixture from a clean, patched Web A tree. No API credentials."""
from pathlib import Path
import os
import shutil
import subprocess
import tempfile

BASE = Path(__file__).resolve().parent
ASR = BASE.parent / 'asr'
OUTPUT = BASE / 'www'
NOTES = {9001: 'mia.ogg', 9003: 'nora.ogg'}
RUNTIME = ('tinyasr.wasm', 'silero_vad.onnx.gz', 'en-ru-uk.tzf.gz')


def build():
    if not Path('src/components/middle/MiddleColumn.tsx').is_file():
        raise SystemExit('Run from the root of your patched Web A checkout.')
    if any(p.name != '.env.example' for p in Path.cwd().glob('.env*')):
        raise SystemExit('Use a clean checkout without credentials or .env files.')
    if OUTPUT.exists() and not (OUTPUT / '.voice-search-fixture').is_file():
        raise SystemExit(f'Please move the existing {OUTPUT} before building.')
    for file in RUNTIME:
        if not (ASR / 'runtime' / file).is_file():
            raise SystemExit(f'Missing {file}. Run node {ASR / "setup.mjs"} first.')
    for name in NOTES.values():
        if not (BASE / name).is_file():
            raise SystemExit(f'Missing fixture audio {BASE / name}.')
    with tempfile.TemporaryDirectory(dir=BASE, prefix='.build-') as tmp:
        bundle = Path(tmp) / 'www'
        created = {}
        try:
            for name in ('demo.html', 'demo.tsx', 'fixture.config.ts'):
                path = Path(name)
                content = (BASE / name).read_bytes()
                with path.open('xb') as f:
                    created[path] = content
                    f.write(content)
            env = {k: v for k, v in os.environ.items()
                   if not k.startswith(('VITE_', 'TG_', 'TELEGRAM_')) and k != 'TEST_SESSION'}
            subprocess.run(
                ['node', 'node_modules/vite/bin/vite.js', 'build', '--mode', 'development',
                 '--config', 'fixture.config.ts', '--logLevel', 'warn'],
                env={**env, 'APP_ENV': 'test', 'FIXTURE_OUT': str(bundle)}, check=True,
            )
        finally:
            for path, content in created.items():
                if path.exists() and path.read_bytes() == content:
                    path.unlink()
        (bundle / 'progressive').mkdir()
        for index, name in NOTES.items():
            shutil.copyfile(BASE / name, bundle / 'progressive' / f'document{index}')
        (bundle / 'asr' / 'runtime').mkdir(parents=True)
        for file in ('engine.js', 'core.mjs', 'worker.mjs'):
            shutil.copyfile(ASR / file, bundle / 'asr' / file)
        for file in RUNTIME:
            shutil.copyfile(ASR / 'runtime' / file, bundle / 'asr' / 'runtime' / file)
        for file in ASR.glob('*LICENSE*.txt'):
            shutil.copyfile(file, bundle / 'asr' / file.name)
        (bundle / '.voice-search-fixture').touch()
        if OUTPUT.exists():
            OUTPUT.rename(Path(tmp) / 'old')
        bundle.rename(OUTPUT)
    print(f'Built {OUTPUT / "demo.html"}. Open with python {BASE / "review.py"}.')


if __name__ == '__main__':
    build()
