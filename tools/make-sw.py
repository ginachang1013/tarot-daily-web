#!/usr/bin/env python3
"""產生 sw.js：列出所有要離線快取的檔案，版本號用檔案內容的雜湊，內容一改就會更新。
用法：python3 tools/make-sw.py（在專案根目錄執行）"""
import hashlib, os, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
files = ['./', 'index.html', 'manifest.webmanifest']
for d in ['css', 'js', 'data', 'vendor', 'fonts', 'icons', 'img']:
    for p in sorted((root / d).rglob('*')):
        if p.is_file() and not p.name.startswith('.') and p.suffix != '.txt':
            files.append(str(p.relative_to(root)))
h = hashlib.sha256()
for f in files[1:]:
    h.update(f.encode()); h.update((root / f).read_bytes())
version = h.hexdigest()[:10]
template = (root / 'tools' / 'sw.template.js').read_text(encoding='utf-8')
out = template.replace('__VERSION__', version).replace('__FILES__', ',\n  '.join(f"'{f}'" for f in files))
(root / 'sw.js').write_text(out, encoding='utf-8')
print(f'sw.js：{len(files)} 個檔案，版本 {version}')
