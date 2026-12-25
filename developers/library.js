'use strict';

const { files, sizes, samples, manifests, counts } = window.libraryCatalog;
const sizesRu = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const fileMode = location.protocol === 'file:';
let timer;

function notify(message) {
  const toast = document.querySelector('#toast');
  clearTimeout(timer);
  toast.textContent = message;
  toast.hidden = false;
  timer = setTimeout(() => { toast.hidden = true; }, 4800);
}

// A normal web page uses plain download links. For a local file Chrome would
// navigate to raw JSON, so use the generated offline bytes in that case only.
const localFiles = fileMode ? new Promise(resolve => {
  const source = document.createElement('script');
  source.src = 'offline.local.js';
  source.onload = () => resolve(window.localDownloads);
  source.onerror = () => resolve(null);
  document.head.append(source);
}) : null;

function downloadLocal(name, encoded) {
  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
  const blob = new Blob([bytes], { type: 'application/octet-stream' });
  const a = document.createElement('a');
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

for (const link of document.querySelectorAll('[data-file]')) {
  const key = link.dataset.file;
  const name = key === 'catalog' ? 'catalog.json' : files[key];
  const size = sizes[key] || 0;
  const units = size >= 1000000 ? sizesRu.format(size / 1000000) + ' МБ' : sizesRu.format(size / 1000) + ' КБ';
  const label = link.closest('.row')?.querySelector('.size') || link.querySelector('span');
  if (label) label.textContent = name.split('.').pop().toUpperCase() + ' · ' + units;
  const title = link.closest('article')?.querySelector('h3').textContent;
  if (title && link.classList.contains('download')) link.setAttribute('aria-label', 'Скачать «' + title + '»');
  link.download = name;
  link.addEventListener('click', async event => {
    if (fileMode) {
      event.preventDefault();
      const embedded = await localFiles;
      if (!embedded?.[name]) {
        notify('Файл откроется в браузере. Для сохранения нажмите Ctrl+S.');
        window.open(link.href, '_blank', 'noopener');
        return;
      }
      downloadLocal(name, embedded[name]);
    }
    const next = {
      all: 'Распакуйте waydean.zip и откройте «Пример.html».',
      fonts: 'Распакуйте fonts.zip в папку fonts. Код CSS находится под кнопкой скачивания.',
      appEdition: 'Файл quran-app.json содержит издание 1.0.2 для сверки с приложением.',
      catalog: 'В catalog.json собраны имена файлов, размеры и версии.'
    };
    notify(next[key] || 'Перенесите ' + name + ' в папку data. Нажмите «Пример и подключение», чтобы увидеть код.');
  });
}

const promptText = document.getElementById('promptText');
promptText.textContent = window.libraryCatalog.prompt;
document.getElementById('copyPrompt').onclick = async () => {
  try {
    await navigator.clipboard.writeText(promptText.textContent);
    notify('Промпт скопирован. Прикрепите waydean.zip и вставьте текст в чат с агентом.');
    window.trackLibrary?.('copy_prompt', 'prompt', 'prompt');
  } catch {
    const details = promptText.closest('details');
    details.open = true;
    promptText.focus();
    getSelection().selectAllChildren(promptText);
    notify('Промпт выделен. Выберите «Копировать».');
    window.trackLibrary?.('copy_manual', 'prompt', 'prompt');
  }
};

const expressions = {
  quran: 'data.ayahs["1:1"]',
  azkar: 'data.sections.short_morning.items[0].text',
  names: 'data.find(item => item.number === 1).arabic',
  suras: 'data[0].russianName',
  pages: 'data[0].page'
};
const fontCSS = '@font-face {\n  font-family: Kitab;\n  src: url("./fonts/Kitab/Kitab-Regular.ttf");\n  font-display: swap;\n}\n[lang="ar"] {\n  font-family: Kitab, serif;\n  line-height: 1.9;\n}';

function codeExample(key) {
  if (key === 'fonts') return fontCSS;
  const attrs = ['quran', 'azkar', 'names'].includes(key) ? ' lang="ar" dir="rtl"' : '';
  return [
    '<div id="output"' + attrs + '></div>',
    ...(key === 'quran' ? ['<a href="https://tanzil.net/">Tanzil Project</a>'] : []),
    '<script type="module">',
    '  const response = await fetch("./data/' + files[key] + '");',
    '  if (!response.ok) throw new Error(String(response.status));',
    '  const data = await response.json();',
    '  document.getElementById("output").textContent = ' + expressions[key] + ';',
    '</script>'
  ].join('\n');
}
function addExample(article) {
  const key = article.id;
  const details = article.querySelector('details');
  const box = document.createElement('div');
  box.className = 'demo';
  box.innerHTML = '<div class="bar"><button type="button" aria-pressed="true">Пример</button>' +
    '<button type="button" aria-pressed="false"></button>' +
    '<button type="button" aria-label="Скопировать пример"><svg aria-hidden="true"><use href="#copy"/></svg><span>Скопировать</span></button></div>' +
    '<pre tabindex="0"></pre>';
  const [sample, code, copy] = box.querySelectorAll('button');
  const pre = box.querySelector('pre');
  const instructions = document.createElement('p');
  const font = key === 'fonts';
  code.textContent = font ? 'Код CSS' : 'Код для сайта';
  const example = font ? samples.quran['1:1'] :
    JSON.stringify(key === 'quran' ? { ayahs: samples.quran } : samples[key], null, 2);
  function showCode(show) {
    sample.setAttribute('aria-pressed', String(!show));
    code.setAttribute('aria-pressed', String(show));
    pre.lang = font && !show ? 'ar' : 'en';
    pre.dir = font && !show ? 'rtl' : 'ltr';
    pre.textContent = show ? codeExample(key) : example;
    pre.scrollLeft = 0;
    instructions.textContent = show && !font ?
      'Положите ' + files[key] + ' в папку data рядом с HTML. Вставьте этот код в страницу и откройте сайт через HTTP.' :
      font ? 'Скопируйте стили на вкладке «Код CSS».' : 'Фрагмент файла ' + files[key];
  }
  sample.onclick = () => showCode(false);
  code.onclick = () => {
    if (code.getAttribute('aria-pressed') !== 'true') window.trackLibrary?.('code', key, 'detail');
    showCode(true);
  };
  copy.onclick = async () => {
    try {
      const action = code.getAttribute('aria-pressed') === 'true' ? 'copy_code' : 'copy_example';
      await navigator.clipboard.writeText(pre.textContent);
      window.trackLibrary?.(action, key, 'detail');
      notify('Скопировано');
    } catch {
      window.trackLibrary?.('copy_manual', key, 'detail');
      const selection = getSelection();
      selection.selectAllChildren(pre);
      notify('Текст выделен. Выберите «Копировать».');
    }
  };
  details.append(instructions, box);
  showCode(false);
}
document.querySelectorAll('#files article').forEach(article => { if (article.querySelector('.download')) addExample(article); });
const version = manifests.tajweed.version;
document.querySelector('#versions').textContent = 'Транскрипция v' + version + ', дуа v' + manifests.dua.version +
  '. Краткий набор содержит ' + counts.short_morning + ' утренних и ' + counts.short_evening +
  ' вечерних азкара, полный — ' + counts.classic_morning + ' утренних и ' + counts.classic_evening + ' вечерний.';
async function checkFeeds() {
  const sync = document.querySelector('#sync');
  try {
    const versions = await Promise.all(['azkar-tajweed', 'dua'].map(async name => {
      const response = await fetch('../data/remote-' + name + '.manifest.json', { cache: 'no-store' });
      if (!response.ok) throw Error();
      const manifest = await response.json();
      if (!Number.isInteger(manifest.version)) throw Error();
      return manifest.version;
    }));
    if (versions[0] === version && versions[1] === manifests.dua.version) return;
    window.trackLibrary?.('version_mismatch', 'azkar');
    sync.textContent = 'В файле транскрипция v' + version + ' и дуа v' + manifests.dua.version +
      '. Сейчас в приложении транскрипция v' + versions[0] + ' и дуа v' + versions[1] + '.';
  } catch {
    window.trackLibrary?.('version_unavailable', 'azkar');
    sync.textContent = 'Не удалось сверить версии с сервером. В файле транскрипция v' + version + ' и дуа v' + manifests.dua.version + '.';
  }
  sync.hidden = false;
  document.querySelector('.hint').textContent = sync.textContent;
}
if (!fileMode) checkFeeds();
