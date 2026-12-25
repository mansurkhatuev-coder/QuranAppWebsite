'use strict';

// The website counter is independent of the mobile installation statistics.
// Never send user-entered text, religious content, clipboard values or file contents.
(() => {
  if (typeof LINKS === 'undefined' || location.origin !== LINKS.siteUrl ||
      typeof window.ym !== 'function' || navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === '1') return;
  const counter = Number(LINKS.yandexMetrikaId);
  if (!counter) return;
  const catalog = window.libraryCatalog;
  const allowed = new Set([...Object.keys(catalog.files), 'catalog', 'prompt', 'guide', 'library']);
  const actions = new Set(['open', 'download', 'reader', 'explain', 'code', 'copy_code',
    'copy_example', 'copy_prompt', 'copy_manual', 'guide', 'version_mismatch', 'version_unavailable']);
  const send = (...args) => {
    try { window.ym(counter, ...args); } catch { /* Content works without analytics. */ }
  };
  // ZIP is already recognized by the standard file report. Do not send a second file hit.
  send('addFileExtension', 'json');
  const track = (action, material, place = 'list') => {
    if (!allowed.has(material) || !actions.has(action)) return;
    if (!['list', 'header', 'guide', 'footer', 'prompt', 'detail', 'page'].includes(place)) return;
    const params = { library: { [action]: { [material]: place } } };
    if (action === 'download') {
      params.library_format = material === 'all' || material === 'fonts' ? 'zip' : 'json';
      if (['all','azkar'].includes(material)) {
        params.library_azkar = 'v' + catalog.manifests.tajweed.version;
        params.library_dua = 'v' + catalog.manifests.dua.version;
      }
      if (['all','quran','appEdition'].includes(material)) {
        params.library_quran = material === 'appEdition' ? catalog.editions.appEdition : catalog.editions.quran;
      }
    }
    send('params', params);
    if (['download', 'reader', 'copy_prompt', 'copy_code'].includes(action)) {
      send('reachGoal', 'library_' + action, { material, place });
    }
  };
  window.trackLibrary = track;
  track('open', 'library', 'page');
  document.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.defaultPrevented) return;
    const file = link.dataset.file;
    if (file) {
      const area = link.closest('header') ? 'header' : link.closest('#guide') ? 'guide' :
        link.closest('footer') ? 'footer' : link.closest('details') ? 'detail' : 'list';
      track('download', file, area);
    } else if (link.matches('.reader')) track('reader', 'azkar');
    else if (link.hash === '#guide') track('guide', 'guide', 'header');
  });
  document.querySelectorAll('details').forEach(element => {
    element.addEventListener('toggle', () => {
      if (element.open) track('explain', element.closest('article')?.id || 'prompt', 'detail');
    });
  });
})();
