"""Rebuilds docs/models.bin from the Blender scripts.   python build.py [names ...]   (default: everything)"""
import glob, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
ALL = ['boss1', 'boss2', 'boss3', 'props', 'boss0', 'hero_blade', 'hero_bow', 'hero_staff', 'hero_hammer', 'summoner', 'knight', 'archer', 'mage', 'charger', 'grunt', 'turret', 'bomber', 'wisp']


def blender():
    p = os.environ.get('BLENDER') or next(iter(sorted(glob.glob(os.path.join(HERE, '..', '..', 'tools', 'blender-download', '*', 'blender.exe')), reverse=True)), 'blender')
    return os.path.abspath(p) if os.path.exists(p) else p


def one(n):
    r = subprocess.run([blender(), '-b', '--python-exit-code', '3', '-P', os.path.join(HERE, 'export.py'), '--', n], capture_output=True, text=True, encoding='utf-8', errors='replace')
    print('\n'.join(l for l in r.stdout.splitlines() if l.startswith('BUILT')) or n + ' FAILED\n' + (r.stdout + r.stderr)[-1500:], flush=True)
    return r.returncode


if __name__ == '__main__':
    t = time.time()
    with ThreadPoolExecutor(5) as ex:
        bad = [c for c in ex.map(one, sys.argv[1:] or ALL) if c]
    if bad:
        sys.exit(1)
    subprocess.run([blender(), '-b', '--python-exit-code', '3', '-P', os.path.join(HERE, 'pack.py'), '--', *ALL], check=True, stdout=subprocess.DEVNULL)
    print('models.bin %.2f MB, %.0f s' % (os.path.getsize(os.path.join(HERE, '..', 'docs', 'models.bin')) / 1e6, time.time() - t))
