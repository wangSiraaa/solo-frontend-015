#!/usr/bin/env python3
"""验证用 zip 工具：list <zip> 输出 JSON 条目；extract <zip> <dest> 解包。"""
import sys, os, json, zipfile, hashlib

cmd = sys.argv[1]
if cmd == 'list':
    zpath = sys.argv[2]
    with zipfile.ZipFile(zpath) as z:
        entries = []
        for zi in z.infolist():
            if zi.is_dir():
                continue
            data = z.read(zi.filename)
            entries.append({
                'name': zi.filename,
                'size': zi.file_size,
                'compressed': zi.compress_size,
                'sha256': hashlib.sha256(data).hexdigest(),
            })
    print(json.dumps(entries, ensure_ascii=False, indent=2))
elif cmd == 'extract':
    zpath, dest = sys.argv[2], sys.argv[3]
    os.makedirs(dest, exist_ok=True)
    with zipfile.ZipFile(zpath) as z:
        z.extractall(dest)
    print(json.dumps({'extracted': dest, 'files': len(zipfile.ZipFile(zpath).namelist())}))
else:
    sys.exit('unknown cmd')
