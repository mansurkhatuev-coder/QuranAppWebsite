(() => {
  'use strict';

  const button = document.getElementById('ring-catalog-toggle');
  const status = document.getElementById('ring-catalog-status');
  if (!button || !status) return;

  let saved = null;
  let busy = false;

  async function update(change = false) {
    if (busy) return;
    if (location.origin !== 'https://waydean.ru' ||
        (location.pathname.startsWith('/admin-v2/') && !window.AdminV2Runtime?.isProduction)) {
      status.textContent = 'Только просмотр';
      button.disabled = true;
      return;
    }
    const write = change && saved !== null;
    const command = write
      ? { action: 'set', enabled: !saved.enabled, expectedSha: saved.sha }
      : { action: 'read' };
    busy = true;
    button.disabled = true;
    status.textContent = write ? 'Публикация…' : 'Проверка…';
    try {
      const result = await window.AdminSupabase.publishContent({ ringCatalog: command });
      if (typeof result?.enabled !== 'boolean' || !result.sha ||
          (write && result.enabled !== command.enabled)) {
        throw new Error('Сервер не подтвердил настройку каталога.');
      }
      saved = result;
      status.textContent = saved.enabled ? 'Включён' : 'Выключен';
      if (write) status.textContent += ' · сайт обновляется';
      button.textContent = saved.enabled ? 'Выключить каталог' : 'Включить каталог';
    } catch (error) {
      saved = null;
      status.textContent = error.message || 'Не удалось проверить настройку.';
      button.textContent = 'Проверить ещё раз';
    } finally {
      busy = false;
      button.disabled = false;
    }
  }

  button.addEventListener('click', () => void update(true));
  window.RingCatalogControl = { load: () => update() };
})();
