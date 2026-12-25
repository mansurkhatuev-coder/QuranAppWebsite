(() => {
  'use strict';
  const root = document.querySelector('#analytics-library');
  if (!root) return;
  const find = id => root.querySelector('#ym-' + id);
  const status = find('status');
  const results = find('results');
  const connect = find('connect');
  const stop = find('stop');
  // Public OAuth client identifier for Waydean. PKCE does not use a client secret.
  const clientId = '5f76d1b8ea8a482c817bec74f88324d5';
  const origin = 'https://waydean.ru';
  const redirect = origin + '/admin/metrika-return.html';
  const fmt = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 });
  const number = value => value == null ? '—' : fmt.format(value);
  const form = find('period');
  const range = document.querySelector('#analytics-range');
  const combined = document.querySelector('#ym-combined');
  const container = root.closest('[data-page="analytics"], [data-panel="analytics"]');
  const from = find('from');
  const to = find('to');
  let selected = null;
  let storeDays, storeCount, siteCount;
  let pending;
  let controller;


  const el = (tag, text, cls) => {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (cls) item.className = cls;
    return item;
  };
  function reset(message) {
    pending?.();
    controller?.abort();
    form.hidden = true;
    siteCount = null;
    combined.hidden = true;
    results.replaceChildren();
    connect.hidden = false;
    stop.hidden = true;
    connect.disabled = false;
    status.textContent = message || 'Подключите счётчик один раз. Отчёты будут загружаться автоматически.';
  }

  function cards(parent, labels, values) {
    const group = el('div', undefined, 'ym-cards');
    labels.forEach((label, index) => {
      const tile = el('div');
      const value = values[index];
      tile.append(el('span', label), el('strong', number(value) +
        (label === 'Отказы' && value != null ? ' %' : '')));
      group.append(tile);
    });
    parent.append(group);
  }

  function breakdown(parent, title, labels, data, showTotals = false) {
    const section = el('div', undefined, 'ym-list');
    section.append(el('h4', title));
    parent.append(section);
    if (!data) return section.append(el('p', 'Отчёт недоступен. Повторите запрос позже.'));
    if (!data.rows.length) return section.append(el('p', 'Нет записей за этот период.'));
    const table = el('table');
    const header = table.createTHead().insertRow();
    labels.forEach(label => header.append(el('th', label)));
    const body = table.createTBody();
    for (const [label, ...values] of data.rows) {
      const row = body.insertRow();
      row.append(el('td', label));
      for (const value of values) row.append(el('td', number(value)));
    }
    if (showTotals) {
      const footer = table.createTFoot().insertRow();
      footer.append(el('th', 'Итого'), ...data.totals.map(value => el('th', number(value))));
    }
    section.append(table);
    if (data.partial) section.append(el('p', 'Показаны первые 100 строк.'));
  }

  function updateSummary() {
    combined.hidden = selected !== null || storeDays !== Number(range.value) || siteCount == null;
    if (combined.hidden) return;
    combined.replaceChildren(el('h3', 'Скачивания приложения'));
    cards(combined, ['Магазины', 'APK с сайта', 'Общий итог'], [storeCount, siteCount,
      storeCount == null ? null : storeCount + siteCount]);
    combined.append(el('p', storeCount == null ? 'Для общего итога нужны данные всех трёх магазинов.' :
      'Сумма отчётов магазинов и кликов по APK. Повторные скачивания учитываются.'));
  }

  async function call(payload, signal) {
    if (location.origin !== origin) throw Error('origin');
    const session = await window.AdminSupabase.getSession();
    if (!session?.access_token) throw Error('signin');
    const res = await fetch('https://rivjkiksknnesahrvamf.supabase.co/functions/v1/waydean-metrika', {
      method:'POST', cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
      headers: { 'Content-Type':'application/json', Authorization:'Bearer ' + session.access_token },
      body: JSON.stringify(payload), signal:signal || AbortSignal.timeout(35000),
    });
    if (res.status === 401) throw Error('signin');
    const result = await res.json();
    if (!res.ok) throw Error(result.error || 'unavailable');
    return result;
  }

  window.WaydeanMetrika = Object.freeze({
    async summary(days) {
      try {
        const response = await call({action:'read', days, summary:true});
        return response.reports?.apk?.totals[0] ?? null;
      } catch { return null; }
    },
    stores(days, count) {
      storeDays = days;
      storeCount = count;
      updateSummary();
    },
  });

  function timeline(data) {
    const section = el('details');
    section.append(el('summary', 'Дата и время скачиваний'));
    if (data?.rows.length && data.rows.length <= 5) section.open = true;
    results.append(section);
    if (!data) return section.append(el('p', 'История временно недоступна.'));
    section.append(el('p', 'Время счётчика. Метрика фиксирует клик по файлу. Сохранение на устройство подтвердить нельзя.'));
    const table = el('table');
    const header = table.createTHead().insertRow();
    for (const title of ['Дата и время', 'Файл', 'Клики']) header.append(el('th',title));
    const body = table.createTBody();
    for (const [timestamp, file, count] of data.rows) {
      const row = body.insertRow();
      row.append(el('td', String(timestamp).replace(/^(\d{4})-(\d\d)-(\d\d)/,'$3.$2.$1')), el('td', file), el('td', number(count)));
    }
    section.append(table);
    if (data.partial) section.append(el('p', 'Последние 100 записей. Сузьте период для просмотра более ранних событий.'));
  }

  async function load() {
    if (pending || location.origin !== origin) return;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const query = selected || {days:Number(range.value)};
    results.replaceChildren();
    combined.hidden = true;
    siteCount = null;
    connect.hidden = true;
    status.textContent = 'Загружаем отчёты Метрики…';
    let answer;
    try {
      answer = await call({action:'read',...query},AbortSignal.any([signal,AbortSignal.timeout(95000)]));
    } catch (error) {
      if (signal.aborted) return;
      status.textContent = error.message === 'signin' ? 'Проверьте вход в админку.' :
        error.message === 'vault' ? 'Не удалось проверить сохранённый доступ. Нажмите «Обновить».' : 'Не удалось получить данные Метрики. Нажмите «Обновить».';
      return;
    }
    if (signal.aborted) return;
    if (answer.error === 'period') {
      status.textContent = 'Проверьте период. Начало истории — ' + answer.first.split('-').reverse().join('.');
      return;
    }
    if (!answer.connected) return reset(answer.error === 'expired' ? 'Срок доступа истёк. Подключите Яндекс повторно.' : '');
    const {reports:data, period, first, failed} = answer;
    const date = str => str.split('-').reverse().join('.');
    const span = date(period.date1) + (period.date1 === period.date2 ? '' : ' — ' + date(period.date2));
    from.min = to.min = first;
    from.max = to.max = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());
    from.value = period.date1;
    to.value = period.date2;
    form.hidden = false;
    stop.textContent = 'Отключить Метрику';
    stop.hidden = false;
    siteCount = data.apk?.totals[0] ?? null;
    updateSummary();
    const sampled = Object.values(data).some(x => x.sampled);
    status.textContent = span + ' · запрос в ' + new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }) +
      (sampled ? ' · часть данных рассчитана по выборке' : '') +
      (failed ? ' · часть отчётов недоступна, попробуйте обновить' : '');
    const metrics = ['Посетители', 'Визиты', 'Просмотры', 'Отказы'];
    results.append(el('h3', 'Посещаемость'));
    if (query.days === 0 && data.totals?.firstVisit) results.append(el('p', 'Первый визит по данным Метрики — ' + date(data.totals.firstVisit)));
    if (data.totals) cards(results, metrics, data.totals.totals);
    else results.append(el('p', 'Не удалось получить общие показатели сайта.'));
    results.append(el('h3', 'Обзор по источникам трафика'));
    results.append(el('p', 'Последний значимый переход с учётом разных устройств. Яндекс исключает из этого отчёта визиты без определённого источника.'));
    if (data.sources) cards(results, metrics, data.sources.totals);
    const site = el('div', undefined, 'ym-columns');
    breakdown(site, 'Источники переходов', ['Источник', 'Визиты'], data.sources);
    breakdown(site, 'Все загрузки с сайта', ['Файл', 'Клики', 'Люди'], data.downloads, true);
    results.append(site);
    if (data.downloads?.totals[0]) timeline(data.timeline);
    results.append(el('h3', 'Библиотека для разработчиков'));
    results.append(el('p', 'Здесь учитываются только файлы из раздела «Разработчикам». Они входят в общее число загрузок с сайта.'));
    if (data.files) cards(results, ['Скачивания в библиотеке', 'Посетители со скачиванием'], data.files.totals);
    const columns = el('div', undefined, 'ym-columns');
    breakdown(columns, 'Загрузки файлов', ['Файл', 'Клики', 'Люди'], data.files);
    breakdown(columns, 'Действия в библиотеке', ['Действие', 'Визиты', 'Люди'], data.actions);
    results.append(columns);
  }

  const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));

  async function authorize() {
    if (location.origin !== origin || !window.BroadcastChannel) {
      status.textContent = 'Для подключения откройте админку на waydean.ru в современном браузере.';
      return;
    }
    const state = random();
    const verifier = random();
    const popup = window.open('about:blank', '_blank');
    if (!popup) {
      status.textContent = 'Разрешите всплывающие окна для waydean.ru и повторите вход.';
      return;
    }
    popup.opener = null;
    const channel = new BroadcastChannel('metrika-' + state);
    const timer = setTimeout(() => reset('Время входа истекло. Попробуйте ещё раз.'), 300000);
    const close = () => {
      channel.close();
      clearTimeout(timer);
      pending = null;
    };
    pending = close;
    connect.disabled = true;
    stop.hidden = false;
    stop.textContent = 'Отменить';
    status.textContent = 'Подтвердите чтение отчётов в окне Яндекса.';
    channel.onmessage = async ({ data }) => {
      if (data?.state !== state || pending !== close) return;
      channel.postMessage('received');
      channel.close();
      if (!data.code) return reset('Вход отменён. Доступ к отчётам не получен.');
      try {
        const answer = await call({action:'connect',code:data.code,verifier});
        if (pending !== close) return;
        if (!answer.connected) return reset('Яндекс не подтвердил доступ к счётчику. Проверьте аккаунт.');
        close();
        connect.disabled = false;
        await load();
      } catch (error) {
        if (pending === close) reset(error.message === 'save' ? 'Не удалось сохранить подключение в хранилище.' : 'Не удалось завершить вход через Яндекс. Повторите попытку.');
      }
    };
    const challenge = encode(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    if (pending !== close) return;
    const url = new URL('https://oauth.yandex.ru/authorize');
    url.search = new URLSearchParams({ response_type: 'code', client_id: clientId,
      redirect_uri: redirect, scope: 'metrika:read', state, code_challenge: challenge,
      code_challenge_method: 'S256', force_confirm: 'yes' });
    popup.location.replace(url.href);
  }

  connect.addEventListener('click', () => authorize().catch(() => reset('Не удалось открыть вход в Яндекс.')));
  stop.addEventListener('click', async () => {
    if (pending) return reset();
    if (!confirm('Удалить сохранённое подключение Метрики для вашего аккаунта? Для повторного подключения понадобится вход через Яндекс.')) return;
    controller?.abort();
    stop.disabled = true;
    try {
      await call({action:'disconnect'});
      reset('Метрика отключена.');
    } catch { status.textContent = 'Не удалось отключить Метрику. Повторите попытку.'; }
    finally { stop.disabled = false; }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (from.value > to.value) {
      status.textContent = 'Дата начала должна быть не позже даты окончания.';
      return;
    }
    selected = {days:'custom',date1:from.value,date2:to.value};
    void load();
  });
  function followRange() { selected = null; void load(); }
  find('all').addEventListener('click', () => { selected = {days:0}; void load(); });
  find('default').addEventListener('click', followRange);
  range.addEventListener('change', followRange);
  document.querySelector('#analytics-refresh').addEventListener('click', load);
  function clear() { selected = null; storeCount = null; reset(); }
  window.addEventListener('pagehide', clear);
  document.querySelector('#logout-button, #logout')?.addEventListener('click', clear);
  const active = () => container?.classList.contains('is-active');
  window.addEventListener('pageshow', event => { if (event.persisted && active()) void load(); });
  reset();
  if (container && location.origin === origin) {
    new MutationObserver(() => { if (active()) void load(); }).observe(container, {attributes:true,attributeFilter:['class']});
    if (active()) void load();
    window.AdminSupabase?.getClient?.()?.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') clear();
    });
  }
})();
