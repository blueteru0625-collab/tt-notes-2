"""Run after changing the release tags in HTML, JS and manifest."""
from pathlib import Path
import json,re
root=Path(__file__).parent
html=(root/'index.html').read_text()
build=re.search(r'name="suminote-build" content="tt-notes-2-([\w-]+)"',html)[1]
assert "TTBodyRelease='tt-notes-2-"+build+"'" in (root/'body-editor.js').read_text()
assert html==(root/'offline.html').read_text()
for path,version in re.findall(r'(?:src|href)="\./([^"?]+)\?v=([^"]+)"',html):
    assert version==build and (root/path).exists(),path
assert all(i['src'].endswith('?v='+build) for i in json.loads((root/'manifest.webmanifest').read_text())['icons'])
files=['./'+p.relative_to(root).as_posix() for p in sorted(root.rglob('*')) if p.is_file() and p.suffix in {'.js','.mjs','.png','.css','.html','.svg','.webmanifest','.gz','.wasm','.bcmap','.pfb','.ttf','.json'} and p.name not in {'service-worker.js','export-legacy.js','tt-notes-touch-v56.png'} and not ('icons' in p.parts and not p.name.startswith('icon-')) and '.git' not in p.parts and (p.parent==root or p.relative_to(root).parts[0] in ('ocr','icons','lib','vendor','voice'))]
(root/'service-worker.js').write_text("const build='"+build+"',assets="+json.dumps(files)+";\n"+(root/'worker.template').read_text())
