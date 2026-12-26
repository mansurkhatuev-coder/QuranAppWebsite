"""Build the developer downloads from app assets and an already resolved app export.
Run with Python 3 and fonttools. No mobile build or network access required.
"""
import argparse
import base64
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from fontTools.ttLib import TTFont

site = Path(__file__).resolve().parents[1]
out = site / 'developers'
files = out / 'files'
files.mkdir(parents=True, exist_ok=True)
parser = argparse.ArgumentParser()
parser.add_argument('app', type=Path)
parser.add_argument('snapshot', type=Path, help='Resolved azkar.json matching both website manifests')
parser.add_argument('tanzil', type=Path, help='Official Uthmani 1.1 numbered TXT, optional marks off')
args = parser.parse_args()
assets = args.app / 'assets'
data = assets / 'data'


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def save(name, value):
    (files / (name + '.json')).write_text(dump(value) + '\n', encoding='utf8', newline='\n')


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


az = read(args.snapshot)
for key, feed in [('tajweed', 'azkar-tajweed'), ('dua', 'dua')]:
    check(az['manifests'][key] == read(site / f'data/remote-{feed}.manifest.json'),
          'Refresh the mobile export and the website feeds before packaging')
docs = read(site / 'data/azkar-tajweed-translit.json')['docs']
linked = {i: doc for doc in docs for i in doc['azkarIds']}
check(len(docs) == az['manifests']['tajweed']['docCount'], 'Document count mismatch')
for section in az['sections'].values():
    for item in section['items']:
        doc = linked.get(item['sourceId'])
        if doc and doc['transliteration'].strip():
            check(doc['transliteration'] == item['transliteration'] and
                  doc['marks'] == item['tajweed']['marks'], 'Outdated transcription ' + item['id'])
        if doc and item['sourceId'] in doc.get('arabicOverrides', {}):
            check(item['text'] == doc['arabicOverrides'][item['sourceId']].strip(), 'Arabic override mismatch')
        item.pop('audio', None)
save('azkar', az)

suras = read(data / 'suras.json')
check([s['number'] for s in suras] == list(range(1, 115)), 'Invalid sura order')
keys = [f"{s['number']}:{i}" for s in suras for i in range(1, s['numberOfAyahs'] + 1)]
raw = (assets / 'quran/tanzil_fresh.txt').read_text(encoding='utf-8-sig')
notice = raw[raw.index('# PLEASE DO NOT REMOVE'):]
text = read(assets / 'quran/tanzil_fresh_ayahs.json')
lines = [line.split('|', 2) for line in raw.splitlines() if '|' in line]
check(len(lines) == len(keys) == len(text) == 6236 and set(keys) == set(text), 'Incomplete text')
check(all(text[k] == ar and k == s + ':' + a for k, (s, a, ar) in zip(keys, lines)), 'Text mismatch')
save('quran-app', dict(source='Tanzil Project', url='https://tanzil.net/', edition='Uthmani 1.0.2',
                   copyright=notice, ayahs=text))
# Preserve the two editions separately. Never patch words or generate diacritics.
raw = args.tanzil.read_text(encoding='utf-8-sig')
notice = raw[raw.index('# PLEASE DO NOT REMOVE'):]
check('Tanzil Quran Text (Uthmani, Version 1.1)' in notice, 'Unexpected reference edition')
lines = [line.split('|', 2) for line in raw.splitlines() if '|' in line]
check([s + ':' + a for s, a, ar in lines] == keys and all(ar.strip() for s,a,ar in lines),
      'Invalid reference keys, order, or empty ayah')
text = {s + ':' + a: ar for s,a,ar in lines}
# https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2&agree=true
# Pin just the verified, ordered verse map. The date in Tanzil's footer can change.
reference_digest = '37ced86bba3d2a74898f2588c7bb9ef6178a576e814aee20a13f1d35122a9fa8'
check(hashlib.sha256(dump(text).encode('utf8')).hexdigest() == reference_digest,
      'Unexpected Uthmani 1.1 text. Verify the source, options and change log before release.')
save('quran', dict(source='Tanzil Project', url='https://tanzil.net/', edition='Uthmani 1.1',
                   copyright=notice, ayahs=text))
save('suras', suras)

pages = read(data / 'mushaf_pages.json')
check(len(pages) == 604, 'Invalid page count')
offset = 0
for n, row in enumerate(pages, 1):
    if row['end_ayah'] == 0:
        row['end_sura'] -= 1
        row['end_ayah'] = suras[row['end_sura'] - 1]['numberOfAyahs']
    start = keys.index(f"{row['start_sura']}:{row['start_ayah']}")
    end = keys.index(f"{row['end_sura']}:{row['end_ayah']}")
    check(n == row['page'] and offset == start <= end, 'Page gap or overlap')
    offset = end + 1
check(offset == len(keys), 'Incomplete page coverage')
save('pages', pages)

names = read(data / 'names.json')
check([r['number'] for r in names] == list(range(100)), 'Invalid name order')
for r in names:
    r.pop('audio', None)  # legacy Flask templates are not media URLs
    if r['number'] == 89 and not r['meaning'] and r['translation'] == 'Обогощающий':
        r['review'] = 'Проверьте язык и написание перевода. Поля сохранены как в приложении.'
save('names', names)

fonts = assets / 'fonts'
ofl = (fonts / 'Kitab-OFL.txt').read_text(encoding='utf8')
body = ofl[ofl.index('This Font Software'):]
families = {'Amiri': ['Regular', 'Bold', 'Italic', 'BoldItalic'], 'AmiriQuran': ['Regular'],
            'Kitab': ['Regular'], 'ScheherazadeNew': ['Regular', 'Medium', 'SemiBold', 'Bold']}
with ZipFile(files / 'fonts.zip', 'w') as archive:
    def add(name, value):
        archive.writestr(ZipInfo(name), value, compress_type=ZIP_DEFLATED)
    for family, styles in families.items():
        copyrights = []
        for style in styles:
            font = fonts / f'{family}-{style}.ttf'
            with TTFont(font) as ft:
                meta = ft['name']
                check('SIL Open Font License' in meta.getDebugName(13), 'Check font license')
                statement = meta.getDebugName(0).strip()
                if statement not in copyrights:
                    copyrights.append(statement)
            add(family + '/' + font.name, font.read_bytes())
        license_text = ofl if family == 'Kitab' else body
        add(family + '/OFL.txt', '\n'.join(copyrights) + '\n\n' + license_text)

examples = {'quran': {k: text[k] for k in keys[:3]}, 'names': names[1], 'suras': suras[0], 'pages': pages[0]}
example = az['sections']['short_morning']['items'][0]
examples['azkar'] = {k: example[k] for k in ('id', 'title', 'targetCount', 'category', 'sourceId')}

paths = dict(quran='quran.json', azkar='azkar.json',
             names='names.json', fonts='fonts.zip', suras='suras.json', pages='pages.json')
reader = args.snapshot.with_name('azkar.html').read_text(encoding='utf8')
check(not (files / 'kalam_sharif.json').exists(), 'Private translation in public output directory')
check(f"Транскрипция v{az['manifests']['tajweed']['version']}" in reader and
      reader.count('<article ') == sum(len(v['items']) for v in az['sections'].values()),
      'Reader and JSON versions or counts differ')
# Keep build metadata in the catalog instead of the reading interface.
reader = re.sub(r'(<h1>Азкары и дуа</h1>)<div>Android [^<]+</div>', r'\1', reader, count=1)
reader_head = """<title>Утренние и вечерние азкары с цветной разметкой таджвида · Коран и Азкары</title>
<link rel="canonical" href="https://waydean.ru/developers/azkar.html">
<meta name="description" content="Читайте утренние и вечерние азкары и дуа с арабским текстом, цветной транскрипцией, русским и чеченским переводами. Краткий и полный наборы, поиск и число повторений.">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:title" content="Азкары и дуа с цветной разметкой таджвида">
<meta property="og:description" content="Утро и вечер, полный и краткий наборы, поиск и переводы.">
<meta property="og:image" content="https://waydean.ru/developers/preview.jpg">
<meta property="og:url" content="https://waydean.ru/developers/azkar.html">"""
web_reader = reader[:reader.index('<title>')] + reader_head + reader[reader.index('<style>'):]
web_reader = web_reader.replace('<header>', '<header><p><a href="/developers/#azkar" style="color:#165142">Скачать азкары в JSON</a></p>', 1)
web_reader = web_reader.replace('</style>', """select {
  -webkit-appearance: none;
  appearance: none;
  padding-right: 36px;
  text-overflow: ellipsis;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M3 6l5 5 5-5' stroke='white' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 13px center;
  background-size: 16px;
}
summary { display: flex; align-items: center; gap: 10px; list-style: none }
summary::-webkit-details-marker { display: none }
summary::after {
  content: "";
  width: 12px;
  height: 12px;
  flex: none;
  background: linear-gradient(currentColor 0 0) center / 100% 1.5px no-repeat,
              linear-gradient(currentColor 0 0) center / 1.5px 100% no-repeat;
}
details[open] summary::after { background-size: 100% 1.5px, 0 0 }
@media (forced-colors: active) {
  select { appearance: auto; background-image: none; padding-right: 14px }
  summary { display: list-item; list-style: revert }
  summary::after { display: none }
}
</style>""", 1)
(out / 'azkar.html').write_text(web_reader, encoding='utf8', newline='\n')
prompt = (out / 'prompt.txt').read_text(encoding='utf8').strip()
with ZipFile(files / 'waydean.zip', 'w') as bundle:
    def include(name, content):
        bundle.writestr(ZipInfo(name), content, compress_type=ZIP_DEFLATED)
    for name in paths.values():
        if name.endswith('.json'):
            include('data/' + name, (files / name).read_bytes())
    with ZipFile(files / paths['fonts']) as font_zip:
        for name in font_zip.namelist():
            include('fonts/' + name, font_zip.read(name))
    include('Пример.html', (out / 'example.html').read_bytes())
    include('Азкары.html', reader.encode('utf8'))
    include('Промпт.txt', prompt.encode('utf8'))

paths['appEdition'] = 'quran-app.json'
paths['all'] = 'waydean.zip'
catalog = dict(samples=examples, manifests=az['manifests'], files=paths,
               sizes={k: (files / name).stat().st_size for k, name in paths.items()},
               counts={k: len(v['items']) for k,v in az['sections'].items()})
catalog['editions'] = dict(quran='Tanzil Uthmani 1.1', appEdition='Tanzil Uthmani 1.0.2')
catalog['baseUrl'] = 'https://waydean.ru/developers/files/'
catalog['documentation'] = 'https://waydean.ru/developers/README.md'
catalog['urls'] = {key: catalog['baseUrl'] + name for key, name in paths.items()}
save('catalog', catalog)
catalog['prompt'] = prompt
(out / 'catalog.js').write_text('window.libraryCatalog = ' + dump(catalog) + ';\n', encoding='utf8', newline='\n')
# Chrome opens file:// JSON as a document. Only the local preview needs blob downloads.
offline = {name: base64.b64encode((files / name).read_bytes()).decode('ascii')
           for name in [*paths.values(), 'catalog.json']}
(out / 'offline.local.js').write_text('window.localDownloads = ' + dump(offline) + ';\n', encoding='utf8')
print(catalog['sizes'])
