(() => {
  'use strict';
  const root = document.querySelector('#analytics-library');
  if (!root || !window.WaydeanReports) return;
  const reports = window.WaydeanReports;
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
  let token = '';
  let pending;
  let controller;
  let expiry;

  const el = (tag, text, cls) => {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (cls) item.className = cls;
    return item;
  };
  function reset(message) {
    pending?.();
    controller?.abort();
    clearTimeout(expiry);
    token = '';
    results.replaceChildren();
    connect.hidden = false;
    stop.hidden = true;
    connect.disabled = false;
    status.textContent = message || 'Подключите отчёты счётчика № 110287110. Только чтение.';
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

  async function load() {
    if (!token) return;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const days = Number(document.querySelector('#analytics-range').value);
    const period = reports.dates(days);
    const date = str => str.split('-').reverse().join('.');
    const span = date(period.date1) + (days === 1 ? '' : ' — ' + date(period.date2));
    results.replaceChildren();
    status.textContent = 'Загружаем отчёты за ' + span + '…';
    const data = {};
    let failed = 0;
    let busy = false;
    // Keep requests sequential to respect the API concurrency quota.
    for (const name of reports.names) {
      try {
        data[name] = await reports.report(name, period, token, AbortSignal.any([signal, AbortSignal.timeout(18000)]));
      } catch (error) {
        if (signal.aborted) return;
        if (error.message === '401') return reset('Срок доступа истёк. Войдите через Яндекс ещё раз.');
        if (error.message === '403' && name === 'totals') return reset('Нет доступа к счётчику № 110287110. Выберите другой аккаунт Яндекса.');
        if (error.message === '429') { busy = true; break; }
        failed++;
      }
      if (signal.aborted) return;
    }
    const sampled = Object.values(data).some(x => x.sampled);
    status.textContent = span + ' · запрос в ' + new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }) +
      (sampled ? ' · часть данных рассчитана по выборке' : '') +
      (busy ? ' · лимит запросов Яндекса, повторите позже' :
        failed ? ' · есть ошибки загрузки, попробуйте обновить' : '');
    const metrics = ['Посетители', 'Визиты', 'Просмотры', 'Отказы'];
    results.append(el('h3', 'Посещаемость'));
    if (data.totals) cards(results, metrics, data.totals.totals);
    else results.append(el('p', 'Не удалось получить общие показатели сайта.'));
    results.append(el('h3', 'Обзор по источникам трафика'));
    results.append(el('p', 'Последний значимый переход с учётом разных устройств. Яндекс исключает из этого отчёта визиты без определённого источника.'));
    if (data.sources) cards(results, metrics, data.sources.totals);
    const site = el('div', undefined, 'ym-columns');
    breakdown(site, 'Источники переходов', ['Источник', 'Визиты'], data.sources);
    breakdown(site, 'Все загрузки с сайта', ['Файл', 'Клики', 'Люди'], data.downloads, true);
    results.append(site);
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
        const response = await fetch('https://oauth.yandex.ru/token', {
          method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
          referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000),
          body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId,
            code: data.code, code_verifier: verifier }),
        });
        if (!response.ok) throw Error();
        const auth = await response.json();
        if (pending !== close) return;
        if (!auth.access_token || (auth.scope && auth.scope.trim() !== 'metrika:read')) {
          return reset('Яндекс не подтвердил доступ только на чтение. Отчёты не загружены.');
        }
        close();
        token = auth.access_token;
        expiry = setTimeout(() => reset('Войдите через Яндекс ещё раз.'),
          Math.min(Number(auth.expires_in) || 28800, 28800) * 1000);
        connect.hidden = true;
        stop.textContent = 'Завершить сеанс';
        await load();
      } catch {
        if (pending === close) reset('Не удалось завершить вход через Яндекс. Повторите попытку.');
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
  stop.addEventListener('click', () => reset());
  window.addEventListener('pagehide', () => reset());
  document.querySelector('#logout-button, #logout')?.addEventListener('click', () => reset());
  document.querySelector('#analytics-range').addEventListener('change', load);
  document.querySelector('#analytics-refresh').addEventListener('click', load);
  reset();
})();
