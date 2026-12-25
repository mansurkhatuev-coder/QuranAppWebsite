# Данные для исламских сайтов и приложений

[Открыть библиотеку «Коран и Азкары»](https://waydean.ru/developers/) · [Скачать архив](https://waydean.ru/developers/files/waydean.zip) · [Каталог JSON](https://waydean.ru/developers/files/catalog.json)

Скачайте архив, распакуйте и откройте «Пример.html». Выберите один или несколько файлов из папки data. Пример работает на вашем устройстве без отправки файлов на сервер. Для создания приложения можно приложить архив к чату с агентом и воспользоваться [промптом](https://waydean.ru/developers/prompt.txt).

## Формат и версии

Используйте UTF-8. В каталоге `urls` содержит абсолютные ссылки на файлы, `sizes` — размеры в байтах, `samples` — неполные примеры записей. Сравнивайте `manifests.tajweed.version` и `manifests.dua.version` при обновлении азкаров. Скачивайте файлы в проект заранее, чтобы чтение работало без сети.

- [quran.json](https://waydean.ru/developers/files/quran.json) — арабский текст Tanzil Uthmani 1.1. Объект `ayahs` содержит 6 236 ключей от `1:1` до `114:6`. Номера суры и аята начинаются с единицы. Не добавляйте автоматически басмалу и не меняйте огласовки. Для поиска сделайте отдельный индекс. Укажите [Tanzil Project](https://tanzil.net/), сохраните текст без изменений и уведомление `copyright`. [Условия использования](https://tanzil.net/docs/Text_License).
- [quran-app.json](https://waydean.ru/developers/files/quran-app.json) — отдельная копия Uthmani 1.0.2 для сверки с приложением. В ZIP используется только 1.1. [Различия редакций](https://tanzil.net/updates/).
- [suras.json](https://waydean.ru/developers/files/suras.json) — массив из 114 сур. Для заголовка используйте `name` и `russianName`, для навигации — `number` и `numberOfAyahs`.
- [pages.json](https://waydean.ru/developers/files/pages.json) — массив из 604 страниц. Каждая запись указывает `page`, `start_sura`, `start_ayah`, `end_sura`, `end_ayah`. Включайте оба граничных аята. Сравнивайте пары чисел, а не строки.
- [azkar.json](https://waydean.ru/developers/files/azkar.json) — коллекции `sections.short_morning`, `short_evening`, `classic_morning`, `classic_evening`, `quran`, `general`, `support`. Читайте `items` в исходном порядке. Поля `text`, `translations`, `transliteration`, `targetCount`, `source` задают текст, переводы, транскрипцию, повторы и источник. Для разметки используйте `tajweed.marks` и `tajweedRules`. Начало интервала включено, конец исключён, индексы заданы в единицах UTF-16. Сохраняйте ссылки на источники и предупреждение `quranWarningText`. [Пример цветной разметки](https://waydean.ru/developers/azkar.html).
- [names.json](https://waydean.ru/developers/files/names.json) — запись 0 «Аллах» и записи 1–99. Поле `meaning` содержит русское значение, `translation` — чеченское. У записи 89 проверьте `review` до использования.
- [fonts.zip](https://waydean.ru/developers/files/fonts.zip) — Amiri, Amiri Quran, Kitab и Scheherazade New. Сохраняйте оригинальные файлы OFL.txt для каждого семейства. [SIL Open Font License](https://openfontlicense.org/open-font-license-official-text/).

Публичный комплект не содержит полного перевода «Калям Шариф». Если у вас есть разрешённый перевод, сопоставьте его с `ayahs` по ключу суры и аята.

## Пример JavaScript

Разместите папку data рядом с HTML и откройте страницу через HTTP.

```html
<p id="verse" lang="ar" dir="rtl"></p>
<a href="https://tanzil.net/">Tanzil Project</a>
<script type="module">
  const response = await fetch("./data/quran.json");
  if (!response.ok) throw new Error(String(response.status));
  const quran = await response.json();
  document.querySelector("#verse").textContent = quran.ayahs["1:1"];
</script>
```

[Сообщить об ошибке](https://waydean.ru/support.html)
