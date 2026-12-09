#!/usr/bin/env python3
"""把目录打包为确定性时间戳的 zip（供教学包发布）。用法: zipdir.py <srcDir> <outZip> [isoDate]"""
import sys
import os
import zipfile
import datetime

src = os.path.abspath(sys.argv[1])
out = os.path.abspath(sys.argv[2])
iso = sys.argv[3] if len(sys.argv) > 3 else '2026-12-09T00:00:00+00:00'
dt = datetime.datetime.fromisoformat(iso.replace('Z', '+00:00')).replace(tzinfo=None)
timetuple = dt.timetuple()[:6]

os.makedirs(os.path.dirname(out), exist_ok=True)
if os.path.exists(out):
    os.remove(out)

count = 0
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for root, dirs, files in os.walk(src):
        dirs.sort()
        for f in sorted(files):
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src).replace(os.sep, '/')
            zi = zipfile.ZipInfo(rel, date_time=timetuple)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = 0o644 << 16
            with open(full, 'rb') as fh:
                z.writestr(zi, fh.read())
            count += 1

print(f'ZIP_OK {out} files={count} bytes={os.path.getsize(out)}')
