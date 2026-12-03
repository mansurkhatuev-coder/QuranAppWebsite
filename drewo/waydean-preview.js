import { flattenTree, filterPeopleByWomen, womenFilterStorageKey, getCardWidthForName } from './waydean-preview-model.mjs?v=person-card-gender-20261108-1';
import {
  cameraLayout, readableFitZoom, zoomAroundAnchor, createFrameCoalescer,
  createLatestFrameCoalescer, clampZoom, MIN_MOBILE_ZOOM, MIN_DESKTOP_ZOOM,
  miniMapViewport, miniMapScrollTarget, wheelZoomFactor,
  panViewportByPointer, pointerPanThreshold, preventNativeTouchScroll
} from './waydean-preview-camera.mjs?v=camera-pan-20261116-1';
import { requireWaydeanAdminAccess } from './waydean-preview-access.mjs?v=admin-auth-2';
import { callWaydeanAdminAction } from './waydean-preview-admin-api.mjs?v=private-photo-1';
import { accountLockPresentation, validateFamilyPasswordChange } from './waydean-preview-admin-controls.mjs?v=account-admin-controls-2';
import { accountPublishButtonState, buildWaydeanPublishPayload } from './waydean-preview-publish.mjs?v=person-gender-publish-20261108-1';
import { describeWaydeanActivity, parseWaydeanActivity, parseWaydeanBackups } from './waydean-preview-account-history.mjs?v=1';
import { readWaydeanAdminEmail } from './waydean-admin-identity.mjs?v=1';
import { createDrewoManagerAuth } from '../assets/drewo-manager-auth.mjs?v=1';
import { ACCOUNT_EMAIL_KEY, FAMILY_LOGIN_KEY, clearFamilyAccess, rememberIdentifier, restoreRememberedIdentifier } from '../assets/drewo-auth-preferences.mjs';
import {
  clearWhoAmIPerson, readWhoAmIPerson, saveWhoAmIPerson
} from './waydean-preview-whoami.mjs?v=atlas-family-1';
import { connectorPaths } from './waydean-preview-lines.mjs';
import { masterFixtureFocus, masterFixtureVisibleRecords } from './waydean-preview-fixture.mjs';
import { includePersonInFilters, fallbackSelectedPersonId } from './waydean-preview-selection.mjs';
import {
  compactRouteClass, getCameraLodStyleZoom, getConnectorCardHeight, getOverviewCardWorldSize, getOverviewLineWorldWidth, getOverviewMarkerWorldSize, nextLodLevel
} from './waydean-preview-lod.mjs?v=lod-13-camera-style-buckets';
import {
  accountPreviewUrl, buildPreviewReloadUrl, buildTreeSharePayload, canLoadPreviewTree, initialPreviewView,
  isFamilyPreviewRoute, isLoopbackHost, isMasterFixtureQuery, previewUrlForMode, resolveFamilyPreviewRoute, shareTreeLink
} from './waydean-preview-route.mjs?v=shared-family-1';
import { cloneTree, updatePerson, setPersonPhotoKey, addChild, generateUniquePersonId, reparentPerson, deleteLeaf, isDirty, mockSave } from './waydean-preview-edit.mjs?v=person-gender-20261108-1';
import {
  loadLocalTreeDraft, saveLocalTreeDraft, clearLocalTreeDraft, listLocalTreePhotos,
  createLocalTreeBackup, listLocalTreeBackups, setLocalTreeBackupPinned,
  restoreLocalTreeBackup, listLocalTreeHistory
} from './waydean-preview-storage.mjs?v=3';
import { createWaydeanPwaController } from './waydean-preview-pwa.mjs?v=20261201-palette-1';
import { createExportWorkshopHandoff, readExportWorkshopHandoff, writeExportWorkshopHandoff } from '../docs/design/waydean/export/workshop-model.mjs?v=shared-export-3-family-trees';
import {
  createWeatherController, normalizeAppearance, normalizeColorScheme, readAppearance, readColorScheme, resolveColorSchemeSkyPeriod, writeAppearance, writeColorScheme
} from './waydean-preview-appearance.mjs?v=dark-default-20261103-1';
import { FAMILY_LOGOUT_UNCONFIRMED, consumeFamilyTokenFromUrl, loginFamilySession, readFamilySession, resolveFamilyInvite, resolveFamilyPreviewAccess, revokeFamilySession, storeFamilySession } from './waydean-preview-family-auth.mjs?v=family-handoff-1';
import { callFamilyTreeAction, canEditFamilyTreeRole, canPublishFamilyTreeSession } from './waydean-preview-family-api.mjs?v=family-places-1';
import { createPrivatePhotoCache, photoResponseBlob } from './waydean-preview-private-photo.mjs?v=1';
import { formatLifeYears as formatPersonLifeYears } from './waydean-preview-dates.mjs?v=calendar-parity-1';

const USER_ICON = 'M224 256A128 128 0 1 0 224 0a128 128 0 1 0 0 256zm-45.7 48C79.8 304 0 383.8 0 482.3 0 498.7 13.3 512 29.7 512l388.6 0c16.4 0 29.7-13.3 29.7-29.7C448 383.8 368.2 304 269.7 304l-91.4 0z';
const FIXTURE_PHOTOS = new Map([
  ['demo-01', '../docs/design/waydean/assets/demo/waydean-demo-elder-portrait.jpg'],
  ['demo-03', '../docs/design/waydean/assets/demo/waydean-demo-middle-aged-portrait.jpg']
]);
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const editorIcon = name => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('drewo-icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `/assets/drewo-icons.svg?v=20261127-arrows#${name}`);
  svg.append(use);
  return svg;
};
const drewoManagerAuth = createDrewoManagerAuth({ legacyAuth: () => window.AdminSupabase });
const railPreferenceKey = 'waydean-preview:tree-actions:v2';
const ui = {
  app: $('.app-shell'), mobileSelected: $('#mobileSelected'), mobileSearch: $('#mobileSearchTrigger'),
  railToggle: $('#railToggle'), profileReopen: $('#profileReopen'),
  miniMap: $('#miniMap'), miniMapToggle: $('#miniMapToggle'),
  stage: $('#treeStage'), viewport: $('#graphViewport'), extent: $('#graphExtent'), graph: $('#graph'), nodes: $('#treeNodes'), lines: $('#treeLines'), miniSvg: $('#miniMapSvg'),
  profile: $('#profilePanel'), summary: $('#datasetSummary'), railCount: $('#railCount'), mode: $('#modeLabel'),
  empty: $('#emptyState'), search: $('#searchPopover'), filters: $('#filtersPopover'), stats: $('#statsPopover'),
  more: $('#morePopover'), history: $('#historyPopover'), backups: $('#backupsPopover'), pwa: $('#pwaPopover'),
  backdrop: $('#popoverBackdrop'), toast: $('#toast'), error: $('#loadError'),
  personSheet: $('#personSheetDialog'), personSheetTitle: $('#personSheetTitle'), personSheetContent: $('#personSheetContent'),
  personSheetClose: $('#personSheetClose'), photoCrop: $('#photoCropDialog'), photoCropTitle: $('#photoCropTitle'),
  photoCropCanvas: $('#photoCropCanvas'), photoCropZoom: $('#photoCropZoom'), photoCropZoomValue: $('#photoCropZoomValue'),
  photoCropStatus: $('#photoCropStatus'), photoCropApply: $('#photoCropApply'), photoCropCancel: $('#photoCropCancel'), photoCropClose: $('#photoCropClose'),
  photoLightbox: $('#photoLightboxDialog'), photoLightboxTitle: $('#photoLightboxTitle'),
  photoLightboxImage: $('#photoLightboxImage'), photoLightboxStatus: $('#photoLightboxStatus'), photoLightboxClose: $('#photoLightboxClose')
};

let records = [];
let byId = new Map();
let childrenById = new Map();
let selectedId = null;
let contextAnchorId = null;
let myPersonId = null;
let weatherSunTimes = null;
let applyAppearancePreferences = null;
let allowUnsavedExit = false;
let mode = 'all';
let zoom = 1;
let filters = { min: 1, max: Infinity, photosOnly: false };
let showWomen = false;
let lastFocus = null;
let toastTimer = 0;
let fullDataDepth = 1;
let syntheticFixture = false;
let accountPreview = false;
let familyPreview = false;
let activeTreeDir = 'drewo';
let activeTreeId = 'hoti';
let demoMode = false;
let familySessionTokenMemory = '';
let familySessionRole = '';
let familySessionLocked = false;
let familySessionLockReason = '';
let accountAdminAccess = null;
let accountTreeLocked = null;
let accountTreeLockReason = '';
let accountCanToggleLock = false;
let accountAdminLockBusy = false;
let accountAdminPasswordBusy = false;
let accountServerTreeJson = '';
let accountServerActivityJson = '[]';
let accountServerFingerprint = '';
let accountBaseTree = null;
let accountBaseFingerprint = '';
let accountBaseActivityJson = '[]';
let accountPublishConflict = null;
let localTreeDraft = false;
let masterMobileOverview = false;
let currentCameraLayout = null;
let lastNodeMetrics = null;
let currentConnectorLayout = null;
let lodLevel = 'detail';
let fixtureRoot = null;
let originalFixtureRoot = null;
let sourceFixtureRoot = null;
let editStatus = 'clean';
let nextSaveFails = false;
let editDisclosureOpen = false;
let currentProfileTab = 'info';
let personSheetId = null;
let addChildFormOpenForPerson = null;
let personSheetEditOpen = false;
let pendingChildUndo = null;
let relationshipDragEnabled = false;
let rawDraftDirty = false;
let localDraftKey = '';
let localDraftRevision = 0;
let localDraftPersistenceError = '';
let localMediaStatus = '';
let pwaController = null;
let pwaPushAction = 'subscribe';
const localPhotoUrls = new Map();
const localPhotoFullUrls = new Map();
const privatePhotoCache = createPrivatePhotoCache({
  request: async ({ personId, variant, treeDir, token, admin }) => {
    const payload = { personId, variant };
    const result = admin
      ? await callWaydeanAdminAction('waydean-admin-photo-load', payload, admin)
      : await callFamilyTreeAction('photo-load', payload, {
          endpoint: familyEndpoint(), treeDir, sessionToken: token
        });
    return photoResponseBlob(result, payload);
  },
  makeUrl: blob => URL.createObjectURL(blob),
  revokeUrl: url => URL.revokeObjectURL(url)
});
let photoLightboxRequest = 0;
const pendingAvatarPhotos = new WeakMap();
const privatePhotoObserver = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.target.isConnected) {
          privatePhotoObserver.unobserve(entry.target);
          pendingAvatarPhotos.delete(entry.target);
          continue;
        }
        if (!entry.isIntersecting) continue;
        privatePhotoObserver.unobserve(entry.target);
        const load = pendingAvatarPhotos.get(entry.target);
        pendingAvatarPhotos.delete(entry.target);
        load?.();
      }
    }, { rootMargin: '180px' })
  : null;
function privatePhotoContext(person) {
  if (demoMode || syntheticFixture || !person?.hasPhoto ||
      (localTreeDraft && String(person.photoKey ?? '').startsWith('local-'))) return null;
  if (familyPreview && familySessionTokenMemory) return { treeDir: activeTreeDir, token: familySessionTokenMemory };
  if (accountPreview && accountAdminAccess) return { treeDir: 'drewo', admin: accountAdminAccess };
  return null;
}
function privatePhotoKey(person, variant, context) {
  return JSON.stringify([context.treeDir, person.id, person.photoKey || '1', variant]);
}
function getPrivatePhoto(person, variant) {
  const context = privatePhotoContext(person);
  return context ? privatePhotoCache.get(privatePhotoKey(person, variant, context)) : null;
}
function loadPrivatePhoto(person, variant) {
  const context = privatePhotoContext(person);
  if (!context) return Promise.resolve(null);
  return privatePhotoCache.load(privatePhotoKey(person, variant, context),
    { ...context, personId: String(person.id), variant });
}
function clearPrivatePhotos() {
  photoLightboxRequest++;
  privatePhotoObserver?.disconnect();
  privatePhotoCache.clear();
}
const pendingLocalPhotoWrites = new Map();
const pendingLocalPhotoDeletes = new Set();
let suppressPersonClick = null;
let suppressPersonClickTimer = 0;
let resetCameraGestureState = () => {};
let photoCropState = null;
const scheduleMiniViewportUpdate = createFrameCoalescer(requestAnimationFrame, updateMiniViewport);
let cameraMotionTimer = 0;
let publishCueCounter = 0;

function markCameraMoving() {
  ui.graph.classList.add('camera-moving');
  clearTimeout(cameraMotionTimer);
  cameraMotionTimer = window.setTimeout(() => ui.graph.classList.remove('camera-moving'), 150);
}

function suppressNextPersonClick(personId) {
  const targetId = String(personId);
  suppressPersonClick = targetId;
  clearTimeout(suppressPersonClickTimer);
  suppressPersonClickTimer = window.setTimeout(() => {
    if (suppressPersonClick === targetId) suppressPersonClick = null;
  }, 700);
}

function renderTreeConnectors() {
  if (!currentConnectorLayout) return;
  const { positions, visibleChildren, related, selectedRoute, cardHeight, includeSelectedRoute } = currentConnectorLayout;
  const connectorCardHeight = getConnectorCardHeight(lodLevel, cardHeight);
  const treeLines = connectorPaths(positions, visibleChildren, related, connectorCardHeight);
  if (includeSelectedRoute) {
    treeLines.push(...connectorPaths(positions, visibleChildren, selectedRoute, connectorCardHeight)
      .filter(line => line.className.includes('active'))
      .map(line => ({ ...line, className: `${line.className} lod-route` })));
  }
  const lineParts = treeLines.map(line => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', line.d);
    path.setAttribute('class', line.className);
    return path;
  });
  ui.lines.replaceChildren(...lineParts);
}

function nodeMetrics() {
  const style = getComputedStyle(ui.graph);
  return {
    width: parseFloat(style.getPropertyValue('--tree-card-width')) || 132,
    height: parseFloat(style.getPropertyValue('--tree-card-height')) || 140
  };
}

function measurePersonCardWidths(people, metrics) {
  const previousLod = ui.graph.dataset.lod;
  ui.graph.dataset.lod = 'detail';
  const probe = document.createElement('button');
  probe.type = 'button';
  probe.className = 'person-node';
  probe.setAttribute('aria-hidden', 'true');
  probe.tabIndex = -1;
  probe.style.cssText = `position:absolute;left:-10000px;top:-10000px;visibility:hidden;width:${metrics.width}px;height:${metrics.height}px;`;
  const copy = document.createElement('span');
  copy.className = 'node-copy';
  copy.style.width = 'max-content';
  copy.style.minWidth = 'max-content';
  const name = document.createElement('strong');
  name.textContent = 'Имя';
  name.style.width = 'max-content';
  name.style.maxWidth = 'none';
  name.style.overflow = 'visible';
  name.style.textOverflow = 'clip';
  name.style.whiteSpace = 'nowrap';
  copy.append(name);
  probe.append(copy);
  ui.nodes.append(probe);

  const cardStyle = getComputedStyle(probe);
  const nameStyle = getComputedStyle(name);
  const horizontalPadding = (parseFloat(cardStyle.paddingLeft) || 0) + (parseFloat(cardStyle.paddingRight) || 0);
  const gap = parseFloat(cardStyle.columnGap || cardStyle.gap) || 0;
  const gridColumns = cardStyle.display === 'grid'
    ? cardStyle.gridTemplateColumns.split(/\s+/).map(value => parseFloat(value)).filter(Number.isFinite)
    : [];
  const fixedWidth = horizontalPadding + (gridColumns.length > 1
    ? gridColumns.slice(0, -1).reduce((sum, width) => sum + width, 0) + gap
    : 0);
  const letterSpacing = parseFloat(nameStyle.letterSpacing) || 0;
  const measureText = value => {
    name.textContent = value;
    const chars = Array.from(value).length;
    return name.scrollWidth + Math.max(0, chars - 1) * letterSpacing;
  };
  const widths = new Map(people.map(person => [person.id, getCardWidthForName(person.name, {
    baseWidth: metrics.width,
    fixedWidth,
    safety: 12,
    measureText
  })]));

  probe.remove();
  if (previousLod) ui.graph.dataset.lod = previousLod;
  else delete ui.graph.dataset.lod;
  return widths;
}

function syncCameraLayout(dimensions = null) {
  const viewWidth = dimensions?.viewWidth ?? ui.viewport.clientWidth;
  const viewHeight = dimensions?.viewHeight ?? ui.viewport.clientHeight;
  const graphWidth = dimensions?.graphWidth ?? ui.graph.offsetWidth;
  const graphHeight = dimensions?.graphHeight ?? ui.graph.offsetHeight;
  const layout = cameraLayout(
    viewWidth, viewHeight, graphWidth, graphHeight, zoom
  );
  currentCameraLayout = layout;
  const extentWidth = `${layout.extentWidth}px`;
  const extentHeight = `${layout.extentHeight}px`;
  if (ui.extent.style.width !== extentWidth) ui.extent.style.width = extentWidth;
  if (ui.extent.style.height !== extentHeight) ui.extent.style.height = extentHeight;
  const transform = `translate(${layout.offsetX}px, ${layout.offsetY}px) scale(${zoom})`;
  if (ui.graph.style.transform !== transform) ui.graph.style.transform = transform;
  const lodStyleZoom = getCameraLodStyleZoom(zoom);
  const overviewCardSize = getOverviewCardWorldSize(lodStyleZoom);
  const overviewMarkerSize = `${getOverviewMarkerWorldSize(lodStyleZoom)}px`;
  const overviewLineWidth = `${getOverviewLineWorldWidth(lodStyleZoom)}px`;
  const overviewCardBorderWidth = `${getOverviewLineWorldWidth(lodStyleZoom, 1.2)}px`;
  const overviewCardHighlightWidth = `${getOverviewLineWorldWidth(lodStyleZoom, 1.8)}px`;
  const overviewCardWidth = `${overviewCardSize.width}px`;
  const overviewCardHeight = `${overviewCardSize.height}px`;
  if (ui.graph.style.getPropertyValue('--overview-card-width') !== overviewCardWidth) {
    ui.graph.style.setProperty('--overview-card-width', overviewCardWidth);
  }
  if (ui.graph.style.getPropertyValue('--overview-card-height') !== overviewCardHeight) {
    ui.graph.style.setProperty('--overview-card-height', overviewCardHeight);
  }
  if (ui.graph.style.getPropertyValue('--overview-dot-size') !== overviewMarkerSize) {
    ui.graph.style.setProperty('--overview-dot-size', overviewMarkerSize);
  }
  if (ui.graph.style.getPropertyValue('--overview-line-width') !== overviewLineWidth) {
    ui.graph.style.setProperty('--overview-line-width', overviewLineWidth);
  }
  if (ui.graph.style.getPropertyValue('--overview-card-border-width') !== overviewCardBorderWidth) {
    ui.graph.style.setProperty('--overview-card-border-width', overviewCardBorderWidth);
  }
  if (ui.graph.style.getPropertyValue('--overview-card-highlight-width') !== overviewCardHighlightWidth) {
    ui.graph.style.setProperty('--overview-card-highlight-width', overviewCardHighlightWidth);
  }
  const nextLevel = nextLodLevel(lodLevel, (lastNodeMetrics?.width || nodeMetrics().width) * zoom);
  const levelChanged = lodLevel !== nextLevel;
  if (levelChanged) lodLevel = nextLevel;
  if (ui.graph.dataset.lod !== lodLevel) ui.graph.dataset.lod = lodLevel;
  if (levelChanged) renderTreeConnectors();
  updateZoomCaption();
}

function formatYears(person) {
  return formatPersonLifeYears(person, 'g') || 'Даты неизвестны';
}

function formatHijriYears(person) {
  return formatPersonLifeYears(person, 'h');
}

function updateZoomCaption() {
  const modeCaption = mode === 'path' ? 'МОЙ ПУТЬ'
    : mode === 'branch' ? 'МОЯ ВЕТВЬ'
      : mode === 'all-tree' ? 'ВСЕ ПОКОЛЕНИЯ' : '';
  const overviewCaption = lodLevel === 'overview' ? 'ОБЗОР · ПРИБЛИЗЬТЕ ДЛЯ ИМЁН' : '';
  const caption = overviewCaption || modeCaption;
  if (ui.mode.textContent !== caption) ui.mode.textContent = caption;
  const visible = Boolean(caption);
  if (ui.mode.classList.contains('visible') !== visible) ui.mode.classList.toggle('visible', visible);
}

function preparePreviewRecords(root) {
  return flattenTree(root).map(person => ({
    ...person,
    name: String(person.name ?? '').replace(/1/g, 'I')
  }));
}

function photoSource(person) {
  if (demoMode) return null;
  if (syntheticFixture && FIXTURE_PHOTOS.has(person.id)) return FIXTURE_PHOTOS.get(person.id);
  if (localTreeDraft && String(person.photoKey ?? '').startsWith('local-')) return localPhotoUrls.get(person.id) || null;
  if (privatePhotoContext(person)) return getPrivatePhoto(person, 'thumbnail');
  return isLoopbackHost(location.hostname) && person.hasPhoto
    ? `../${activeTreeDir}/photos/${encodeURIComponent(person.id)}-thumb.webp?v=${encodeURIComponent(String(person.photoKey || '1'))}`
    : null;
}
function fullPhotoSource(person) {
  if (demoMode) return null;
  if (syntheticFixture && FIXTURE_PHOTOS.has(person.id)) return FIXTURE_PHOTOS.get(person.id);
  if (localTreeDraft && String(person.photoKey ?? '').startsWith('local-')) return localPhotoFullUrls.get(person.id) || null;
  if (privatePhotoContext(person)) return getPrivatePhoto(person, 'full');
  return isLoopbackHost(location.hostname) && person.hasPhoto
    ? `../${activeTreeDir}/photos/${encodeURIComponent(person.id)}.jpg?v=${encodeURIComponent(String(person.photoKey || '1'))}`
    : null;
}

function jpegFallbackSource(source) {
  if (!source) return null;
  const url = new URL(source, window.location.href);
  if (!url.pathname.endsWith('.webp')) return null;
  url.pathname = `${url.pathname.slice(0, -5)}.jpg`;
  return url.href;
}

async function restoreLocalPhotoUrls() {
  for (const url of localPhotoUrls.values()) URL.revokeObjectURL(url);
  for (const url of localPhotoFullUrls.values()) URL.revokeObjectURL(url);
  localPhotoUrls.clear();
  localPhotoFullUrls.clear();
  const photos = await listLocalTreePhotos(localDraftKey);
  for (const photo of photos) {
    if (photo.thumb instanceof Blob) localPhotoUrls.set(photo.personId, URL.createObjectURL(photo.thumb));
    if (photo.full instanceof Blob) localPhotoFullUrls.set(photo.personId, URL.createObjectURL(photo.full));
  }
}

function hasDisplayPhoto(person) {
  return Boolean(photoSource(person) || privatePhotoContext(person));
}

async function openPhotoLightbox(person) {
  if (!person || !ui.photoLightbox || !ui.photoLightboxImage) return;
  if (!hasDisplayPhoto(person)) return;
  const request = ++photoLightboxRequest;
  const image = ui.photoLightboxImage;
  image.removeAttribute('src');
  ui.photoLightboxTitle.textContent = person.name || 'Фото';
  image.alt = `Полное фото: ${person.name || 'человек'}`;
  ui.photoLightboxStatus.textContent = 'Загружаем фотографию…';
  image.onerror = () => {
    if (request === photoLightboxRequest) ui.photoLightboxStatus.textContent = 'Не удалось загрузить фотографию.';
  };
  image.onload = () => {
    if (request === photoLightboxRequest) ui.photoLightboxStatus.textContent = '';
  };
  if (!ui.photoLightbox.open) ui.photoLightbox.showModal();
  const source = fullPhotoSource(person) || await loadPrivatePhoto(person, 'full');
  if (request !== photoLightboxRequest || !ui.photoLightbox.open) return;
  if (!source) {
    ui.photoLightboxStatus.textContent = 'Не удалось загрузить фотографию.';
    return;
  }
  image.src = source;
}

function closePhotoLightbox() {
  photoLightboxRequest++;
  resetCameraGestureState();
  if (ui.photoLightboxImage) {
    ui.photoLightboxImage.removeAttribute('src');
    ui.photoLightboxImage.alt = '';
    ui.photoLightboxImage.onerror = null;
    ui.photoLightboxImage.onload = null;
  }
  if (ui.photoLightbox?.open) ui.photoLightbox.close();
}

function editableDraftRoot() {
  return syntheticFixture || localTreeDraft ? fixtureRoot : null;
}

function hasRemoteTreeWriteAccess() {
  if (accountPreview) return Boolean(accountAdminAccess);
  return Boolean(familyPreview && canPublishFamilyTreeSession({
    token: familySessionTokenMemory,
    role: familySessionRole,
    locked: familySessionLocked
  }));
}

function familyWriteRestrictionMessage() {
  if (!familyPreview || !familySessionLocked || !canEditFamilyTreeRole(familySessionRole)) return '';
  const reason = String(familySessionLockReason || '').trim();
  return reason
    ? `Правки в семейном древе сейчас закрыты: ${reason}. Изменения сохраняются только в этом браузере.`
    : 'Правки в семейном древе сейчас закрыты. Изменения сохраняются только в этом браузере.';
}

function canEditDraft() {
  return Boolean(editableDraftRoot());
}

function accountDraftMetadata() {
  if (!hasRemoteTreeWriteAccess() || !accountBaseTree || !accountBaseFingerprint) return null;
  return {
    accountBaseTreeJson: JSON.stringify(accountBaseTree),
    accountBaseFingerprint,
    accountActivityJson: accountBaseActivityJson,
  };
}

function sameJsonSnapshot(left, right) {
  const normalize = value => {
    try { return JSON.stringify(JSON.parse(String(value ?? '[]'))); }
    catch { return String(value ?? '').trim(); }
  };
  return normalize(left) === normalize(right);
}

function hasAccountPublishChanges() {
  return Boolean(hasRemoteTreeWriteAccess() && accountBaseTree && editableDraftRoot()
    && isDirty(accountBaseTree, editableDraftRoot()));
}

function hasPendingDraftChanges() {
  return Boolean(editableDraftRoot() && originalFixtureRoot && isDirty(originalFixtureRoot, editableDraftRoot()));
}

function hasSourceDraftChanges() {
  return Boolean(editableDraftRoot() && sourceFixtureRoot && isDirty(sourceFixtureRoot, editableDraftRoot()));
}

function syncDraftRecoveryActions(details) {
  const hasPendingChanges = rawDraftDirty || hasPendingDraftChanges();
  details.hidden = !hasPendingChanges && !hasSourceDraftChanges();
  const cancel = details.querySelector('[data-profile-focus="action:cancel"]');
  const reset = details.querySelector('[data-profile-focus="action:reset"]');
  if (cancel) cancel.hidden = !hasPendingChanges;
  if (reset) reset.hidden = !hasSourceDraftChanges();
}

function buildDraftRecoveryActions({ resetText = null } = {}) {
  const details = document.createElement('details');
  details.className = 'draft-recovery-actions';
  const summary = document.createElement('summary');
  summary.textContent = 'Отмена и сброс';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Отменить несохранённые изменения';
  cancel.dataset.profileFocus = 'action:cancel';
  cancel.addEventListener('click', cancelDraft);
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = resetText || (syntheticFixture ? 'Сбросить демо-дерево' : 'Вернуть исходное древо');
  reset.dataset.profileFocus = 'action:reset';
  reset.addEventListener('click', resetFixture);
  details.append(summary, cancel, reset);
  syncDraftRecoveryActions(details);
  return details;
}

function appendAccountPublishButton(container) {
  if (!hasRemoteTreeWriteAccess()) return null;
  const wrapper = document.createElement('div');
  wrapper.className = 'account-publish-wrap';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'account-publish-button';
  const indicator = document.createElement('span');
  indicator.className = 'account-publish-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  indicator.textContent = '●';
  const label = document.createElement('span');
  label.className = 'account-publish-label';
  button.append(indicator, label);
  button.dataset.profileFocus = 'action:publish';
  const guidance = document.createElement('small');
  guidance.className = 'account-publish-guidance';
  guidance.id = `publish-guidance-${++publishCueCounter}`;
  guidance.textContent = 'Черновик сохранён. Нажмите, чтобы опубликовать изменения на сайте.';
  button.setAttribute('aria-describedby', guidance.id);
  wrapper.append(button, guidance);
  button.addEventListener('click', () => void publishAccountDraft());
  button._publishGuidance = guidance;
  wrapper._publishButton = button;
  container.append(wrapper);
  syncAccountPublishButton(button);
  return button;
}

function syncAccountPublishButton(button) {
  if (!button) return;
  const state = accountPublishButtonState({
    editStatus,
    hasChanges: hasAccountPublishChanges(),
    canPublish: hasRemoteTreeWriteAccess(),
    hasBaseFingerprint: Boolean(accountBaseFingerprint)
  });
  button.hidden = !state.visible;
  button.disabled = state.disabled;
  button.classList.toggle('publish-ready', state.visible);
  const wrapper = button.closest('.account-publish-wrap');
  if (wrapper) wrapper.hidden = !state.visible;
  const label = button.querySelector('.account-publish-label');
  if (label) label.textContent = editStatus === 'saving' ? 'Публикуем…' : 'Опубликовать в древо';
  if (button._publishGuidance) button._publishGuidance.hidden = !state.visible;
}

function buildDraftActionsPanel() {
  const panel = document.createElement('section');
  panel.className = 'mock-editor draft-action-panel';
  const title = document.createElement('strong'); title.textContent = 'Сохранение изменений'; panel.append(title);
  const actions = document.createElement('div'); actions.className = 'mock-edit-actions';
  const save = document.createElement('button'); save.type = 'button';
  save.textContent = editStatus === 'saving' ? 'Сохраняется…'
    : syntheticFixture ? 'Сохранить демо-черновик'
      : hasRemoteTreeWriteAccess() ? 'Сохранить черновик' : 'Сохранить локально';
  save.hidden = !['dirty', 'saving'].includes(editStatus);
  save.disabled = editStatus === 'saving' || editStatus === 'conflict';
  save.dataset.profileFocus = 'action:save'; save.addEventListener('click', submitMockSave);
  const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Повторить сохранение';
  retry.hidden = editStatus !== 'error'; retry.dataset.profileFocus = 'action:retry';
  retry.addEventListener('click', () => { nextSaveFails = false; submitMockSave(); });
  const reload = document.createElement('button'); reload.type = 'button';
  reload.textContent = hasRemoteTreeWriteAccess() && accountPublishConflict ? 'Загрузить текущую версию сайта' : 'Загрузить сохранённую версию';
  reload.hidden = editStatus !== 'conflict'; reload.dataset.profileFocus = 'action:reload-saved';
  reload.addEventListener('click', () => hasRemoteTreeWriteAccess() && accountPublishConflict ? reloadAccountServerVersion() : reloadLocalDraftFromStorage());
  const publish = appendAccountPublishButton(actions);
  const status = document.createElement('p');
  status.className = `mock-edit-status status-${editStatus}`;
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  status.textContent = editStatus === 'conflict'
    ? 'На сайте появилась новая версия. Черновик сохранён отдельно; загрузите текущую версию перед продолжением.'
    : editStatus === 'error' ? localDraftPersistenceError || 'Не удалось сохранить. Можно повторить.'
      : editStatus === 'dirty' ? hasRemoteTreeWriteAccess() ? 'Сначала сохраните черновик на этом устройстве. Публикация появится после сохранения.' : 'Есть несохранённые изменения.'
        : editStatus === 'saving' ? 'Сохраняю изменения…'
          : hasRemoteTreeWriteAccess() && !accountBaseFingerprint ? localDraftPersistenceError || 'Не удалось проверить исходную версию сайта. Перезагрузите древо перед публикацией.'
          : hasAccountPublishChanges() ? 'Черновик сохранён в этом браузере, но ещё не опубликован на сайте.'
            : 'Черновик сохранён.';
  actions.prepend(save, retry, reload);
  panel.append(actions, status);
  syncAccountPublishButton(publish);
  return panel;
}

function draftSubject() {
  return syntheticFixture ? 'синтетическое дерево' : hasRemoteTreeWriteAccess() ? 'семейное древо' : 'локальную копию древа';
}

function russianPlural(value, one, few, many) {
  const mod100 = Math.abs(value) % 100;
  const mod10 = Math.abs(value) % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function russianCount(value, one, few, many) {
  return `${value} ${russianPlural(value, one, few, many)}`;
}

function ancestors(id) {
  const result = [];
  let current = byId.get(id);
  while (current) {
    result.push(current.id);
    current = current.parentId ? byId.get(current.parentId) : null;
  }
  return result;
}

function descendants(id) {
  const result = new Set();
  const queue = [id];
  while (queue.length) {
    const currentId = queue.pop();
    if (result.has(currentId)) continue;
    result.add(currentId);
    for (const child of childrenById.get(currentId) || []) queue.push(child.id);
  }
  return result;
}

function ancestorContextRoot(id) {
  const path = ancestors(id);
  const contextId = path[Math.min(2, path.length - 1)];
  return byId.get(contextId) || byId.get(id);
}

function collectContext(root, maxRelativeDepth = 2) {
  const result = [];
  function visit(person, depth) {
    result.push(person);
    if (depth >= maxRelativeDepth) return;
    for (const child of childrenById.get(person.id) || []) visit(child, depth + 1);
  }
  visit(root, 0);
  return result;
}

function currentRecords() {
  let candidates;
  if (mode === 'all-tree') {
    candidates = records;
  } else if (mode === 'all') {
    candidates = collectContext(ancestorContextRoot(contextAnchorId || selectedId), 2);
  } else if (mode === 'path') {
    candidates = ancestors(contextAnchorId || selectedId).reverse().map(id => byId.get(id));
  } else {
    const branchRootId = contextAnchorId || selectedId;
    const branchIds = new Set([...ancestors(branchRootId), ...descendants(branchRootId)]);
    candidates = records.filter(person => branchIds.has(person.id));
  }
  if (mode === 'all' && masterMobileOverview) {
    candidates = masterFixtureVisibleRecords(candidates, { viewportWidth: window.innerWidth });
  }
  return filterPeopleByWomen(candidates, showWomen)
    .filter(person => person.generation >= filters.min && person.generation <= filters.max && (!filters.photosOnly || hasDisplayPhoto(person)));
}

function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}

function womenPreferenceKey() {
  const rootId = records.find(person => person.parentId == null)?.id || fixtureRoot?.id || 'tree';
  return womenFilterStorageKey(rootId);
}

function loadWomenPreference() {
  try { showWomen = browserStorage()?.getItem(womenPreferenceKey()) === '1'; }
  catch { showWomen = false; }
  const toggle = $('#showWomen');
  if (toggle) toggle.checked = showWomen;
}

function setWomenVisibility(visible) {
  showWomen = Boolean(visible);
  const toggle = $('#showWomen');
  if (toggle) toggle.checked = showWomen;
  try { browserStorage()?.setItem(womenPreferenceKey(), showWomen ? '1' : '0'); } catch {}
}

function loadMyPersonPreference() {
  myPersonId = readWhoAmIPerson(browserStorage(), activeTreeId, new Set(byId.keys()));
}

function syncWhoAmIButton() {
  const button = $('#whoAmI');
  const hasSelf = Boolean(myPersonId && byId.has(myPersonId));
  const showingPath = mode === 'path' && hasSelf;
  if (button) {
    const label = button.querySelector('.who-label') || button;
    label.textContent = showingPath ? 'Всё древо' : hasSelf ? 'Мой путь' : 'Кто я?';
    button.setAttribute('aria-label', showingPath ? 'Вернуться ко всему древу' : hasSelf ? 'Показать мой путь к предкам' : 'Отметить себя и показать мой путь');
    button.title = showingPath ? 'Вернуться ко всему древу' : hasSelf ? 'Показать мой путь к предкам' : 'Отметить себя и показать мой путь';
  }
  const mobileButton = $('#mobileWhoAmI');
  if (mobileButton) {
    const label = $('#mobileWhoAmILabel');
    if (label) label.textContent = showingPath ? 'Всё древо' : hasSelf ? 'Мой путь' : 'Кто я?';
    mobileButton.setAttribute('aria-label', showingPath ? 'Вернуться ко всему древу' : hasSelf ? 'Показать мой путь к предкам' : 'Отметить себя в древе');
    mobileButton.title = showingPath ? 'Вернуться ко всему древу' : hasSelf ? 'Показать мой путь к предкам' : 'Отметить себя в древе';
    mobileButton.setAttribute('aria-pressed', String(showingPath));
    mobileButton.classList.toggle('active', showingPath);
  }
}

function setSelfPerson(id) {
  if (!byId.has(id)) return;
  myPersonId = String(id);
  const persisted = saveWhoAmIPerson(browserStorage(), activeTreeId, myPersonId);
  selectPerson(myPersonId);
  syncWhoAmIButton();
  announce(persisted ? 'Отметка «Это я» сохранена в этом браузере.' : 'Отметка действует до закрытия этой страницы: браузер не разрешил сохранение.');
}

function clearSelfPerson() {
  const previous = myPersonId;
  myPersonId = null;
  clearWhoAmIPerson(browserStorage(), activeTreeId);
  if (mode === 'path') {
    mode = 'all-tree';
    resetGenerationFilters();
    syncModeButtons(mode);
    contextAnchorId = selectedId;
    renderProfile();
    drawTree();
    fitTree();
  } else {
    renderProfile();
    drawTree();
  }
  syncWhoAmIButton();
  announce(previous ? 'Отметка «Это я» сброшена.' : 'Отметка уже была сброшена.');
}

function createAvatar(person, className = 'avatar') {
  const wrapper = document.createElement('span');
  wrapper.className = `${className} is-empty`;
  wrapper.setAttribute('aria-hidden', 'true');
  const showPlaceholder = () => {
    wrapper.classList.remove('has-photo');
    wrapper.classList.add('is-empty');
    wrapper.innerHTML = `<svg viewBox="0 0 448 512" focusable="false"><path d="${USER_ICON}"/></svg>`;
  };
  const showPhoto = src => {
    if (!src) return;
    const fallbackSrc = jpegFallbackSource(src);
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => {
      if (fallbackSrc && image.dataset.photoFallback !== 'jpeg') {
        image.dataset.photoFallback = 'jpeg';
        image.src = fallbackSrc;
        return;
      }
      showPlaceholder();
    });
    wrapper.replaceChildren(image);
    wrapper.classList.remove('is-empty');
    wrapper.classList.add('has-photo');
    image.src = src;
  };
  const src = photoSource(person);
  if (src) showPhoto(src);
  else {
    showPlaceholder();
    if (privatePhotoContext(person)) {
      const load = async () => {
        const photo = await loadPrivatePhoto(person, 'thumbnail');
        if (wrapper.isConnected && photo) showPhoto(photo);
      };
      if (privatePhotoObserver) {
        pendingAvatarPhotos.set(wrapper, load);
        privatePhotoObserver.observe(wrapper);
      } else queueMicrotask(load);
    }
  }
  return wrapper;
}

function filteredRootNodes(visible) {
  const visibleIds = new Set(visible.map(person => person.id));
  return visible.filter(person => !person.parentId || !visibleIds.has(person.parentId));
}

function drawTree() {
  const visible = currentRecords();
  const hasActiveFilters = filters.min > 1 || filters.max < fullDataDepth || filters.photosOnly;
  const treeBack = $('#showFullTree');
  treeBack.hidden = mode === 'all-tree' && !hasActiveFilters;
  const treeBackLabel = document.createElement('span');
  treeBackLabel.textContent = mode === 'all-tree' ? 'Сбросить фильтры' : 'Назад к полному древу';
  treeBack.replaceChildren(...(mode === 'all-tree' ? [] : [editorIcon('arrow-left')]), treeBackLabel);
  treeBack.title = mode === 'all-tree' ? 'Показать всех людей без фильтров' : 'Вернуться к полному древу';
  treeBack.setAttribute('aria-label', treeBack.title);
  const metrics = nodeMetrics();
  const mobileViewport = window.matchMedia('(max-width: 700px)').matches;
  const compactMobileMaster = syntheticFixture && mobileViewport;
  const compactMobileShort = compactMobileMaster && window.innerHeight <= 760;
  lastNodeMetrics = metrics;
  ui.nodes.replaceChildren();
  ui.lines.replaceChildren();
  currentConnectorLayout = null;
  const matches = new Set(visible.map(person => person.id));
  const selected = byId.get(selectedId);
  ui.empty.hidden = visible.length > 0;
  ui.lines.hidden = visible.length === 0;
  if (ui.summary) ui.summary.textContent = `${russianCount(records.length, 'человек', 'человека', 'человек')} · ${russianCount(fullDataDepth, 'поколение', 'поколения', 'поколений')}`;
  ui.railCount.textContent = String(records.length);
  $('#emptyReset').textContent = filters.photosOnly ? 'Сбросить фильтры' : 'Показать все поколения';

  if (!visible.length || !selected) {
    ui.graph.style.width = '1000px';
    ui.graph.style.height = '760px';
    syncCameraLayout();
    ui.miniSvg.replaceChildren();
    ui.mode.textContent = '';
    ui.mode.classList.remove('visible');
    $('#miniMapSummary').textContent = `${russianCount(records.length, 'человек', 'человека', 'человек')} · фильтр: 0`;
    updateStats();
    return;
  }

  const widthById = new Map();
  const visibleChildren = new Map();
  for (const person of visible) visibleChildren.set(person.id, (childrenById.get(person.id) || []).filter(child => matches.has(child.id)));
  const cardWidthById = syntheticFixture
    ? new Map(visible.map(person => [person.id, metrics.width]))
    : measurePersonCardWidths(visible, metrics);
  const siblingGap = compactMobileMaster ? 16 : 24;
  function measure(person) {
    const kids = visibleChildren.get(person.id) || [];
    const childWidth = kids.reduce((sum, child, index) => sum + measure(child) + (index ? siblingGap : 0), 0);
    const width = cardWidthById.get(person.id) || metrics.width;
    const demoBranchWidth = syntheticFixture && !compactMobileMaster ? width * 2 + siblingGap : width;
    const total = kids.length ? Math.max(width, childWidth, demoBranchWidth) : width;
    widthById.set(person.id, total);
    return total;
  }
  const roots = filteredRootNodes(visible);
  const gap = mobileViewport ? 20 : 36;
  const rootWidth = roots.reduce((sum, root, index) => sum + measure(root) + (index ? gap : 0), 0);
  const maxGeneration = Math.max(...visible.map(person => person.generation));
  const generationDepth = maxGeneration - Math.min(...visible.map(person => person.generation));
  const desktopGutter = !mobileViewport && !syntheticFixture ? 88 : 50;
  const graphWidth = compactMobileMaster ? rootWidth + 32 : mobileViewport ? rootWidth + 32 : Math.max(1000, rootWidth + desktopGutter * 2);
  const generationStep = compactMobileShort ? 100 : compactMobileMaster ? 128 : mobileViewport ? 146 : syntheticFixture ? 176 : 190;
  const graphHeight = compactMobileMaster
    ? Math.max(compactMobileShort ? 326 : 400, generationDepth * generationStep + metrics.height + 40)
    : mobileViewport
      ? Math.max(420, generationDepth * generationStep + metrics.height + 40)
      : Math.max(700, (generationDepth + 1) * generationStep + (!mobileViewport && !syntheticFixture ? 182 : 140));
  ui.graph.style.width = `${graphWidth}px`;
  ui.graph.style.height = `${graphHeight}px`;
  ui.lines.setAttribute('viewBox', `0 0 ${graphWidth} ${graphHeight}`);
  ui.lines.setAttribute('width', String(graphWidth));
  ui.lines.setAttribute('height', String(graphHeight));

  const minGeneration = Math.min(...visible.map(person => person.generation));
  const positions = new Map();
  function place(person, left, generation) {
    const subtreeWidth = widthById.get(person.id);
    const cardWidth = cardWidthById.get(person.id) || metrics.width;
    const centerX = left + subtreeWidth / 2;
    const depth = generation - minGeneration;
    const centerY = (compactMobileShort ? 46 : compactMobileMaster ? 60 : mobileViewport ? 80 : syntheticFixture ? 75 : 132) + depth * generationStep;
    positions.set(person.id, { centerX, centerY, cardWidth });
    const kids = visibleChildren.get(person.id) || [];
    const childrenTotal = kids.reduce((sum, child, index) => sum + widthById.get(child.id) + (index ? siblingGap : 0), 0);
    let childLeft = left + (subtreeWidth - childrenTotal) / 2;
    for (const child of kids) {
      place(child, childLeft, child.generation);
      childLeft += widthById.get(child.id) + siblingGap;
    }
  }
  let rootLeft = Math.max(mobileViewport ? 16 : desktopGutter, (graphWidth - rootWidth) / 2);
  for (const root of roots) {
    place(root, rootLeft, root.generation);
    rootLeft += widthById.get(root.id) + gap;
  }

  const treeAnchorId = contextAnchorId || selectedId;
  const related = mode === 'path'
    ? new Set(ancestors(treeAnchorId))
    : mode === 'branch'
      ? new Set([...ancestors(treeAnchorId), ...descendants(treeAnchorId)])
      : null;
  const selectedRoute = new Set(ancestors(selectedId));
  const labelRoute = related || selectedRoute;
  currentConnectorLayout = {
    positions,
    visibleChildren,
    related,
    selectedRoute,
    cardHeight: metrics.height,
    includeSelectedRoute: mode !== 'path' && mode !== 'branch'
  };
  renderTreeConnectors();

  for (const person of visible) {
    const point = positions.get(person.id);
    if (!point) continue;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `person-node${person.id === selectedId ? ' selected' : ''}${person.id === myPersonId ? ' my-self' : ''}${compactRouteClass(person.id, labelRoute)}${related && !related.has(person.id) ? ' dimmed' : ''}`;
    if (relationshipDragEnabled && canEditDraft() && person.id !== fixtureRoot?.id) card.classList.add('reparent-draggable');
    card.dataset.personId = person.id;
    card.setAttribute('aria-label', `${person.name}, ${formatYears(person)}, поколение ${person.generation}${person.id === myPersonId ? ', это вы' : ''}`);
    card.title = `${person.name} · ${formatYears(person)}`;
    card.style.left = `${point.centerX}px`;
    card.style.top = `${point.centerY}px`;
    card.style.setProperty('--person-card-width', `${point.cardWidth}px`);
    card.append(createAvatar(person, 'node-avatar'));
    const copy = document.createElement('span');
    copy.className = 'node-copy';
    const name = document.createElement('strong');
    name.textContent = person.name;
    copy.append(name);
    if (person.born == null && person.died == null) {
      const generation = document.createElement('small');
      generation.textContent = `Поколение ${person.generation}`;
      copy.append(generation);
    } else {
      const years = document.createElement('span');
      years.className = 'node-years';
      const gregorian = document.createElement('small');
      gregorian.className = 'node-years-layer is-gregorian';
      gregorian.textContent = formatYears(person);
      const hijri = document.createElement('small');
      hijri.className = 'node-years-layer is-hijri';
      hijri.textContent = formatHijriYears(person);
      years.append(gregorian, hijri);
      copy.append(years);
    }
    card.append(copy);
    if (person.id === myPersonId) {
      const selfMark = document.createElement('span');
      selfMark.className = 'self-indicator';
      selfMark.textContent = 'Я';
      selfMark.setAttribute('aria-hidden', 'true');
      card.append(selfMark);
    }
    card.addEventListener('click', () => {
      if (suppressPersonClick === person.id) {
        suppressPersonClick = null;
        clearTimeout(suppressPersonClickTimer);
        return;
      }
      selectPerson(person.id, { preserveContext: true });
    });
    ui.nodes.append(card);
    if (canEditDraft()) {
      const addChild = document.createElement('button');
      addChild.type = 'button';
      addChild.className = 'person-add-child';
      addChild.textContent = '+ Ребёнок';
      addChild.setAttribute('aria-label', `Добавить ребёнка к ${person.name}`);
      addChild.title = `Добавить ребёнка к ${person.name}`;
      addChild.style.left = `${point.centerX}px`;
      addChild.style.top = `${point.centerY + metrics.height / 2 - 4}px`;
      addChild.addEventListener('pointerdown', event => event.stopPropagation());
      addChild.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        openAddChildEditor(person.id);
      });
      ui.nodes.append(addChild);
    }
  }

  updateZoomCaption();
  const sourceRoot = ancestorContextRoot(treeAnchorId);
  $('#miniMapSummary').textContent = `${russianCount(records.length, 'человек', 'человека', 'человек')} · показано ${visible.length}`;
  syncCameraLayout();
  drawMiniMap(positions, sourceRoot, graphWidth, graphHeight);
  updateMiniViewport();
  updateStats();
}

function drawMiniMap(positions, root, graphWidth, graphHeight) {
  const svg = ui.miniSvg;
  svg.replaceChildren();
  const { scale, originX, originY } = miniMapViewport({
    graphWidth, graphHeight, zoom,
    scrollLeft: ui.viewport.scrollLeft, scrollTop: ui.viewport.scrollTop,
    viewWidth: ui.viewport.clientWidth, viewHeight: ui.viewport.clientHeight,
    offsetX: currentCameraLayout.offsetX, offsetY: currentCameraLayout.offsetY
  });
  for (const person of currentRecords()) {
    const point = positions.get(person.id);
    if (!point) continue;
    if (person.parentId && positions.has(person.parentId)) {
      const parent = positions.get(person.parentId);
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M${originX + parent.centerX * scale} ${originY + parent.centerY * scale} L${originX + point.centerX * scale} ${originY + point.centerY * scale}`);
      path.setAttribute('class', 'mini-line');
      svg.append(path);
    }
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', String(originX + point.centerX * scale));
    dot.setAttribute('cy', String(originY + point.centerY * scale));
    dot.setAttribute('r', person.id === selectedId ? '2.5' : '1.6');
    dot.setAttribute('class', person.id === selectedId ? 'mini-dot selected' : 'mini-dot');
    svg.append(dot);
  }
}

function renderProfile(tab = 'info') {
  const profileFocusKey = ui.profile.contains(document.activeElement)
    ? document.activeElement.dataset.profileFocus || null
    : null;
  if (demoMode && tab === 'media') tab = 'info';
  currentProfileTab = tab;
  const person = byId.get(selectedId);
  if (!person) return;
  ui.mobileSelected.replaceChildren();
  ui.mobileSelected.dataset.personId = person.id;
  ui.mobileSelected.append(createAvatar(person, 'mobile-selected-avatar'));
  const selectedCopy = document.createElement('span');
  selectedCopy.className = 'mobile-selected-copy';
  const selectedName = document.createElement('strong');
  selectedName.textContent = person.name;
  const selectedYears = document.createElement('small');
  selectedYears.textContent = formatYears(person);
  const selectedGeneration = document.createElement('small');
  selectedGeneration.textContent = `Поколение ${person.generation}`;
  selectedCopy.append(selectedName, selectedYears, selectedGeneration);
  const selectedArrow = document.createElement('span');
  selectedArrow.className = 'mobile-selected-arrow';
  selectedArrow.setAttribute('aria-hidden', 'true');
  selectedArrow.append(editorIcon('chevron-right'));
  ui.mobileSelected.append(selectedCopy, selectedArrow);
  ui.mobileSelected.setAttribute('aria-label', `Открыть профиль: ${person.name}`);
  const parent = person.parentId ? byId.get(person.parentId) : null;
  const children = childrenById.get(person.id) || [];
  const lineage = ancestors(person.id).map(id => byId.get(id)).filter(Boolean).reverse();
  const branchAnchor = lineage.find(item => item.generation === Math.min(2, fullDataDepth));
  const summary = document.createElement('div');
  summary.className = 'profile-person';
  summary.dataset.personId = person.id;
  summary.append(createAvatar(person, 'profile-avatar'));
  const heading = document.createElement('div');
  const title = document.createElement('h1');
  title.textContent = person.name;
  const years = document.createElement('p');
  years.textContent = formatYears(person);
  const generation = document.createElement('small');
  generation.textContent = `Поколение ${person.generation}`;
  heading.append(title, years, generation);
  summary.append(heading);

  const tabs = document.createElement('div');
  tabs.className = 'profile-tabs';
  const profileTabs = [['info','Информация'], ['relatives',`Родственники ${children.length + Number(Boolean(parent))}`]];
  if (!demoMode) profileTabs.push(['media', `Медиа ${hasDisplayPhoto(person) ? 1 : 0}`]);
  for (const [id, label] of profileTabs) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.profileTab = id;
    button.dataset.profileFocus = `tab:${id}`;
    button.classList.toggle('active', tab === id);
    button.textContent = label;
    button.addEventListener('click', () => renderProfile(id));
    tabs.append(button);
  }
  const body = document.createElement('div');
  body.className = 'profile-body';
  if (tab === 'info') {
    const facts = document.createElement('dl');
    facts.className = 'facts';
    const values = [
      ['Поколение', String(person.generation)],
      [parent?.gender === 'female' ? 'Мать' : 'Отец', parent?.name || 'Не указан'],
      ['Дети', `${children.length} человек`],
      ['Ветвь', branchAnchor ? `Линия ${branchAnchor.name}` : 'Основная линия'],
      ['Тейп', String(person.teip ?? '').trim() || 'Не указан']
    ];
    for (const [label, value] of values) {
      const row = document.createElement('div');
      const dt = document.createElement('dt'); dt.textContent = label;
      const dd = document.createElement('dd'); dd.textContent = value;
      row.append(dt, dd); facts.append(row);
    }
    const bio = document.createElement('p');
    bio.className = `person-sheet-bio${String(person.bio || '').trim() ? '' : ' is-empty'}`;
    bio.textContent = String(person.bio || '').trim() || 'Краткой биографии пока нет.';
    const branch = document.createElement('button');
    branch.type = 'button'; branch.className = 'branch-button';
    const branchLabel = document.createElement('span'); branchLabel.textContent = 'Показать ветвь';
    branch.append(branchLabel, editorIcon('chevron-right'));
    branch.addEventListener('click', () => setMode('branch'));
    const selfAction = document.createElement('button');
    selfAction.type = 'button';
    selfAction.className = 'self-person-button';
    const isSelf = person.id === myPersonId;
    selfAction.setAttribute('aria-pressed', String(isSelf));
    selfAction.textContent = isSelf ? '✓ Это вы · сбросить отметку' : 'Отметить как меня';
    selfAction.title = isSelf ? 'Убрать сохранённую отметку «Это я»' : 'Запомнить этого человека как вас в этом браузере';
    selfAction.addEventListener('click', () => isSelf ? clearSelfPerson() : setSelfPerson(person.id));
    const selfNote = document.createElement('small');
    selfNote.className = 'self-person-note';
    selfNote.textContent = isSelf ? 'Теперь «Мой путь» ведёт от предков к этой карточке.' : 'Отметка хранится в этом браузере отдельно для каждого древа.';
    body.append(facts, bio, branch);
    if (person.teip) {
      const button = document.createElement('button');
      button.className = 'branch-button';
      button.textContent = 'Найти тейп в атласе';
      button.addEventListener('click', async () => {
        try {
          const {groups} = await import('../atlas/catalog.mjs');
          const matches = groups.flatMap(group => group.teips
            .filter(teip => teip.name.localeCompare(person.teip, 'ru', {sensitivity:'base'}) === 0)
            .map(teip => ({group, teip})));
          if (!matches.length) { announce('Этого тейпа пока нет в каталоге'); return; }
          const links = matches.map(({group,teip}) => {
            const link = document.createElement('a');
            link.className = 'branch-button';
            link.href = '/atlas/#/teip/' + group.id + '/' + teip.id;
            link.textContent = teip.name + ' · ' + group.name;
            return link;
          });
          button.replaceWith(...links);
          links[0].focus();
        } catch { announce('Не удалось загрузить каталог тейпов'); }
      });
      body.append(button);
    }
    body.append(selfAction, selfNote);
    if (canEditDraft()) body.append(buildEditControls(person));
  } else if (tab === 'relatives') {
    const relatives = [...(parent ? [parent] : []), ...children];
    if (!relatives.length) {
      const empty = document.createElement('p'); empty.className = 'panel-empty'; empty.textContent = 'Для этого человека связанные записи не указаны.'; body.append(empty);
    } else {
      const list = document.createElement('div'); list.className = 'relative-list';
      for (const relative of relatives) {
        const button = document.createElement('button'); button.type = 'button';
        button.append(createAvatar(relative, 'relative-avatar'));
        const text = document.createElement('span');
        const name = document.createElement('strong'); name.textContent = relative.name;
        const meta = document.createElement('small'); meta.textContent = `${formatYears(relative)} · поколение ${relative.generation}`;
        text.append(name, meta); button.append(text); button.addEventListener('click', () => selectPerson(relative.id)); list.append(button);
      }
      body.append(list);
    }
    if (canEditDraft()) {
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'person-sheet-link add-child-entry';
      add.textContent = '+ Добавить ребёнка';
      add.addEventListener('click', () => openAddChildEditor(person.id));
      body.append(add);
    }
    if (canEditDraft()) {
      body.append(buildRelationshipControls(person));
      if (['dirty', 'saving', 'error', 'conflict'].includes(editStatus) || hasAccountPublishChanges()) {
        body.append(buildDraftActionsPanel());
      }
    }
  } else {
    const media = document.createElement('div'); media.className = 'media-state';
    if (hasDisplayPhoto(person)) {
      const photo = document.createElement('button'); photo.type = 'button'; photo.className = 'media-photo-open';
      photo.setAttribute('aria-label', `Открыть фото: ${person.name}`);
      photo.append(createAvatar(person, 'media-avatar'));
      photo.addEventListener('click', () => openPhotoLightbox(person));
      media.append(photo);
    } else {
      media.append(createAvatar(person, 'media-avatar'));
      const title = document.createElement('strong'); title.textContent = 'Нет фотографий';
      media.append(title);
    }
    body.append(media);
    if (localTreeDraft && !demoMode) body.append(buildLocalPhotoControls(person, { showAvatarHint: true }));
  }
  const close = document.createElement('button');
  close.type = 'button'; close.className = 'profile-close'; close.setAttribute('aria-label','Свернуть профиль'); close.title = 'Свернуть профиль';
  close.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4 6 6-6 6"/></svg>';
  close.addEventListener('click', () => {
    if (window.matchMedia('(max-width: 700px)').matches) {
      ui.app.classList.remove('profile-open');
      ui.mobileSelected.focus();
    } else {
      setProfileCollapsed(true);
    }
  });
  ui.profile.replaceChildren(close, summary, tabs, body);
  if (profileFocusKey) {
    const candidates = [...ui.profile.querySelectorAll('[data-profile-focus]')];
    let focusTarget = candidates.find(candidate => candidate.dataset.profileFocus === profileFocusKey);
    if (!focusTarget || focusTarget.disabled || focusTarget.hidden) {
      focusTarget = ui.profile.querySelector('[data-profile-focus="action-status"]');
    }
    focusTarget?.focus({ preventScroll: true });
  }
  if (ui.personSheet?.open && personSheetId) renderPersonSheet(personSheetId);
}

function openAddChildEditor(personId) {
  if (!canEditDraft() || !byId.has(personId)) return;
  personSheetEditOpen = false;
  openPersonSheet(personId);
  addChildFormOpenForPerson = String(personId);
  renderPersonSheet(personId);
  requestAnimationFrame(() => {
    const form = ui.personSheetContent.querySelector('[data-add-child-form]');
    const nameInput = form?.querySelector('input[name="name"]');
    form?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    nameInput?.focus({ preventScroll: true });
  });
}

function buildAddChildForm(person) {
  const form = document.createElement('form');
  form.className = 'mock-edit-form add-child-form';
  form.dataset.addChildForm = 'true';
  const parentNote = document.createElement('p');
  parentNote.className = 'mock-edit-status';
  parentNote.textContent = `Новая запись будет добавлена к «${person.name}».`;
  form.append(parentNote);
  const name = addField(form, 'Имя', 'name');
  name.required = true;
  addGenderField(form, 'male', 'Пол ребёнка');
  addField(form, 'Год рождения', 'born', '', 'text');
  const extra = document.createElement('details');
  extra.className = 'add-child-extra';
  const summary = document.createElement('summary'); summary.textContent = 'Дополнительные данные';
  const extraFields = document.createElement('div'); extraFields.className = 'add-child-extra-fields';
  addField(extraFields, 'Тейп', 'teip');
  addField(extraFields, 'Краткая биография', 'bio');
  extra.append(summary, extraFields);
  form.append(extra);
  const submit = document.createElement('button');
  submit.type = 'submit'; submit.className = 'add-child-submit';
  submit.textContent = 'Добавить в черновик';
  submit.dataset.profileFocus = 'action:submit-child';
  const status = document.createElement('p');
  status.className = 'mock-edit-status'; status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  form.append(submit, status);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const before = cloneTree(editableDraftRoot());
    const values = Object.fromEntries(new FormData(form).entries());
    values.id = generateUniquePersonId(editableDraftRoot());
    try {
      const womenVisibleBefore = showWomen;
      const child = addChild(editableDraftRoot(), person.id, values);
      pendingChildUndo = { tree: before, parentId: person.id, childId: child.id, name: child.name, womenVisibleBefore };
      addChildFormOpenForPerson = null;
      if (child.gender === 'female') setWomenVisibility(true);
      markRelationshipDirty({ preserveChildUndo: true, focusId: child.id });
      announce(`«${child.name}» добавлен(а) в черновик. Публикация остаётся отдельным шагом.`);
    } catch (error) {
      status.textContent = error?.message || 'Не удалось добавить запись.';
      status.classList.add('status-error');
    }
  });
  return form;
}

function undoLastChildAddition() {
  if (!pendingChildUndo || !canEditDraft()) return;
  const { tree, parentId, name, womenVisibleBefore } = pendingChildUndo;
  fixtureRoot = cloneTree(tree);
  pendingChildUndo = null;
  setWomenVisibility(womenVisibleBefore);
  addChildFormOpenForPerson = null;
  personSheetEditOpen = false;
  rawDraftDirty = false;
  editStatus = isDirty(originalFixtureRoot, fixtureRoot) ? 'dirty' : 'clean';
  refreshEditableModel();
  renderProfile(currentProfileTab);
  if (ui.personSheet?.open) renderPersonSheet(parentId);
  announce(`Добавление «${name}» отменено.`);
}

function renderPersonSheet(personId) {
  const person = byId.get(personId);
  if (!person || !ui.personSheetContent) return;
  const focusKey = ui.personSheetContent.contains(document.activeElement)
    ? document.activeElement.dataset.profileFocus || null
    : null;
  const parent = person.parentId ? byId.get(person.parentId) : null;
  const children = childrenById.get(person.id) || [];
  const lineage = ancestors(person.id).map(id => byId.get(id)).filter(Boolean).reverse();
  const branchAnchor = lineage.find(item => item.generation === Math.min(2, fullDataDepth));

  const summary = document.createElement('section');
  summary.className = 'person-sheet-summary';
  const photoButton = document.createElement('button');
  photoButton.type = 'button';
  photoButton.className = 'person-sheet-photo-button';
  photoButton.setAttribute('aria-label', hasDisplayPhoto(person) ? `Открыть фото: ${person.name}` : `Фото не добавлено: ${person.name}`);
  const photo = createAvatar(person, 'person-sheet-photo');
  photoButton.append(photo);
  photoButton.disabled = !hasDisplayPhoto(person);
  photoButton.addEventListener('click', () => openPhotoLightbox(person));
  let avatar = photoButton;
  if (localTreeDraft && !demoMode) {
    const avatarWrap = document.createElement('div');
    avatarWrap.className = 'person-sheet-avatar-wrap';
    const photoInput = createLocalPhotoPicker(person);
    const photoAction = document.createElement('button');
    photoAction.type = 'button';
    photoAction.className = 'person-sheet-photo-action';
    photoAction.dataset.profileFocus = 'action:photo';
    photoAction.setAttribute('aria-label', hasDisplayPhoto(person) ? `Заменить фото ${person.name}` : `Добавить фото ${person.name}`);
    photoAction.title = hasDisplayPhoto(person) ? 'Заменить фотографию' : 'Добавить фотографию';
    photoAction.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5h3l1.4-2h7.2l1.4 2h3A1.5 1.5 0 0 1 21.5 9v9a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z"/><circle cx="12" cy="13" r="3.4"/><path d="M18.5 4v4m-2-2h4"/></svg>';
    photoAction.addEventListener('click', () => photoInput.click());
    avatarWrap.append(photoButton, photoInput, photoAction);
    avatar = avatarWrap;
  }
  const copy = document.createElement('div');
  copy.className = 'person-sheet-summary-copy';
  const name = document.createElement('strong'); name.textContent = person.name;
  const dates = document.createElement('span'); dates.textContent = `${formatYears(person)} · поколение ${person.generation}`;
  const branch = document.createElement('span'); branch.textContent = branchAnchor ? `Линия ${branchAnchor.name}` : 'Основная линия';
  copy.append(name, dates, branch);
  summary.append(avatar, copy);

  const facts = document.createElement('dl'); facts.className = 'person-sheet-facts';
  const values = [
    [parent?.gender === 'female' ? 'Мать' : 'Отец', parent?.name || 'Не указан'],
    ['Дети', children.length ? children.map(child => child.name).join(', ') : 'Нет'],
    ['Тейп', String(person.teip ?? '').trim() || 'Не указан']
  ];
  for (const [label, value] of values) {
    const row = document.createElement('div');
    const term = document.createElement('dt'); term.textContent = label;
    const detail = document.createElement('dd'); detail.textContent = value;
    row.append(term, detail); facts.append(row);
  }

  const bio = document.createElement('p');
  bio.className = `person-sheet-bio${String(person.bio || '').trim() ? '' : ' is-empty'}`;
  bio.textContent = String(person.bio || '').trim() || 'Краткой биографии пока нет.';

  const selfButton = document.createElement('button');
  selfButton.type = 'button'; selfButton.className = 'person-sheet-self';
  const isSelf = person.id === myPersonId;
  selfButton.setAttribute('aria-pressed', String(isSelf));
  selfButton.textContent = isSelf ? '✓ Это вы · сбросить отметку' : 'Отметить как меня';
  selfButton.addEventListener('click', () => isSelf ? clearSelfPerson() : setSelfPerson(person.id));

  const sections = [summary, facts, bio];
  const actions = document.createElement('div');
  actions.className = 'person-sheet-actions person-sheet-primary-actions';
  if (canEditDraft()) {
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'person-sheet-link person-sheet-primary-action';
    add.textContent = '+ Добавить ребёнка';
    add.dataset.profileFocus = 'action:add-child';
    add.addEventListener('click', () => {
      addChildFormOpenForPerson = person.id;
      personSheetEditOpen = false;
      renderPersonSheet(person.id);
      requestAnimationFrame(() => ui.personSheetContent.querySelector('[data-add-child-form] input[name="name"]')?.focus({ preventScroll: true }));
    });
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'person-sheet-link';
    edit.textContent = 'Редактировать данные';
    edit.dataset.profileFocus = 'action:edit-person';
    edit.addEventListener('click', () => {
      personSheetEditOpen = true;
      renderPersonSheet(person.id);
      requestAnimationFrame(() => ui.personSheetContent.querySelector('.person-sheet-section input[name="name"]')?.focus({ preventScroll: true }));
    });
    actions.append(add, edit);
  }
  actions.append(selfButton);
  sections.push(actions);
  if (addChildFormOpenForPerson === person.id && canEditDraft()) {
    sections.push(buildAddChildForm(person));
  }
  if (pendingChildUndo?.parentId === person.id) {
    const undo = document.createElement('section'); undo.className = 'person-sheet-undo';
    const note = document.createElement('p'); note.textContent = `Добавлен ребёнок «${pendingChildUndo.name}» в черновик.`;
    const undoButton = document.createElement('button'); undoButton.type = 'button'; undoButton.textContent = 'Отменить добавление';
    undoButton.dataset.profileFocus = 'action:undo-child';
    undoButton.addEventListener('click', undoLastChildAddition);
    undo.append(note, undoButton); sections.push(undo);
  }
  if (canEditDraft() && !personSheetEditOpen
    && (['dirty', 'saving', 'error', 'conflict'].includes(editStatus) || hasAccountPublishChanges())) {
    sections.push(buildDraftActionsPanel());
  }
  if (canEditDraft() && personSheetEditOpen) {
    const editorSection = document.createElement('section'); editorSection.className = 'person-sheet-section';
    const editorTitle = document.createElement('h3'); editorTitle.textContent = 'Изменить данные';
    const editor = buildEditControls(person, { open: true });
    editorSection.append(editorTitle, editor);
    sections.push(editorSection);
  }
  if (localTreeDraft && !demoMode && (hasDisplayPhoto(person) || localMediaStatus)) {
    const mediaSection = document.createElement('section'); mediaSection.className = 'person-sheet-section';
    mediaSection.append(buildLocalPhotoControls(person, { showDraftActions: false }));
    sections.push(mediaSection);
  }
  const secondaryActions = document.createElement('details'); secondaryActions.className = 'person-sheet-secondary-actions';
  const secondarySummary = document.createElement('summary'); secondarySummary.textContent = 'Родственники и связи';
  const relatives = document.createElement('button'); relatives.type = 'button'; relatives.className = 'person-sheet-link';
  relatives.textContent = 'Открыть родственников и связи';
  relatives.addEventListener('click', () => {
    closePersonSheet();
    selectedId = person.id;
    renderProfile('relatives');
    if (window.matchMedia('(max-width: 700px)').matches) ui.app.classList.add('profile-open');
  });
  secondaryActions.append(secondarySummary, relatives);
  sections.push(secondaryActions);

  ui.personSheetTitle.textContent = person.name || 'Человек';
  ui.personSheetContent.replaceChildren(...sections);
  if (focusKey) {
    const focusTarget = [...ui.personSheetContent.querySelectorAll('[data-profile-focus]')]
      .find(candidate => candidate.dataset.profileFocus === focusKey && !candidate.disabled && !candidate.hidden);
    focusTarget?.focus({ preventScroll: true });
  }
}

function openPersonSheet(personId) {
  if (!byId.has(personId) || !ui.personSheet) return;
  resetCameraGestureState();
  if (personSheetId !== personId) {
    addChildFormOpenForPerson = null;
    personSheetEditOpen = false;
  }
  personSheetId = personId;
  if (selectedId !== personId) {
    selectedId = personId;
    ui.nodes.querySelectorAll('.person-node.selected').forEach(node => node.classList.remove('selected'));
    ui.nodes.querySelector(`[data-person-id="${CSS.escape(personId)}"]`)?.classList.add('selected');
    if (currentConnectorLayout) currentConnectorLayout.selectedRoute = new Set(ancestors(personId));
    renderTreeConnectors();
    renderProfile(currentProfileTab);
  }
  renderPersonSheet(personId);
  if (!ui.personSheet.open) ui.personSheet.showModal();
}

function closePersonSheet() {
  if (ui.personSheet?.open) { ui.personSheet.close(); return; }
  personSheetId = null;
  renderProfile(currentProfileTab);
}

function addField(form, labelText, name, value = '', type = 'text') {
  const label = document.createElement('label'); label.className = 'mock-edit-field'; label.append(document.createTextNode(labelText));
  const input = name === 'bio' ? document.createElement('textarea') : document.createElement('input');
  if (input instanceof HTMLInputElement) input.type = type;
  input.name = name; input.value = value == null ? '' : String(value);
  input.dataset.profileFocus = `field:${name}`;
  if (name === 'bio') { input.maxLength = 800; input.rows = 4; }
  if (name === 'born' || name === 'died') {
    input.inputMode = 'numeric'; input.maxLength = 4; input.pattern = '[0-9]{3,4}';
  }
  label.append(input); form.append(label); return input;
}

function addGenderField(form, value = 'male', labelText = 'Пол') {
  const label = document.createElement('label');
  label.className = 'mock-edit-field';
  label.append(document.createTextNode(labelText));
  const select = document.createElement('select');
  select.name = 'gender';
  select.required = true;
  select.dataset.profileFocus = 'field:gender';
  for (const [gender, text] of [['male', 'Сын'], ['female', 'Дочь']]) {
    const option = document.createElement('option');
    option.value = gender; option.textContent = text; select.append(option);
  }
  select.value = value === 'female' ? 'female' : 'male';
  label.append(select); form.append(label); return select;
}

function addYearClearButton(form, fieldName, input) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'field-clear'; button.textContent = 'Очистить год';
  button.setAttribute('aria-label', `Очистить поле: ${fieldName === 'born' ? 'год рождения' : 'год смерти'}`);
  button.addEventListener('click', () => {
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  input.parentElement.append(button);
  return button;
}

function squarePhotoBlob(source, size, quality, mimeType, crop = {}) {
  const cropSize = crop.cropSize || 640;
  const baseScale = Math.max(cropSize / source.width, cropSize / source.height);
  const zoom = Math.max(1, Math.min(3, Number(crop.zoom) || 1));
  const imageWidth = source.width * baseScale * zoom;
  const imageHeight = source.height * baseScale * zoom;
  const maxOx = Math.max(0, (imageWidth - cropSize) / 2);
  const maxOy = Math.max(0, (imageHeight - cropSize) / 2);
  const ox = Math.max(-maxOx, Math.min(maxOx, Number(crop.ox) || 0));
  const oy = Math.max(-maxOy, Math.min(maxOy, Number(crop.oy) || 0));
  const outputScale = size / cropSize;
  const drawnWidth = imageWidth * outputScale;
  const drawnHeight = imageHeight * outputScale;
  const dx = ((cropSize - imageWidth) / 2 + ox) * outputScale;
  const dy = ((cropSize - imageHeight) / 2 + oy) * outputScale;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return Promise.reject(new Error('Не удалось подготовить изображение.'));
  context.drawImage(source, dx, dy, drawnWidth, drawnHeight);
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('Не удалось сжать фотографию.'));
  }, mimeType, quality));
}

function squareJpegBlob(source, size, quality, crop) {
  return squarePhotoBlob(source, size, quality, 'image/jpeg', crop);
}

function squareWebpBlob(source, size, quality, crop) {
  return squarePhotoBlob(source, size, quality, 'image/webp', crop);
}

function clampPhotoCrop(state) {
  if (!state?.bitmap) return;
  const cropSize = ui.photoCropCanvas.width;
  const scale = Math.max(cropSize / state.bitmap.width, cropSize / state.bitmap.height) * state.zoom;
  const maxOx = Math.max(0, (state.bitmap.width * scale - cropSize) / 2);
  const maxOy = Math.max(0, (state.bitmap.height * scale - cropSize) / 2);
  state.ox = Math.max(-maxOx, Math.min(maxOx, state.ox));
  state.oy = Math.max(-maxOy, Math.min(maxOy, state.oy));
}

function renderPhotoCrop() {
  const state = photoCropState;
  const canvas = ui.photoCropCanvas;
  const context = canvas?.getContext('2d');
  if (!state?.bitmap || !context) return;
  clampPhotoCrop(state);
  const size = canvas.width;
  const scale = Math.max(size / state.bitmap.width, size / state.bitmap.height) * state.zoom;
  const width = state.bitmap.width * scale;
  const height = state.bitmap.height * scale;
  context.clearRect(0, 0, size, size);
  context.fillStyle = '#050b0e';
  context.fillRect(0, 0, size, size);
  context.drawImage(state.bitmap, (size - width) / 2 + state.ox, (size - height) / 2 + state.oy, width, height);
  context.save();
  context.beginPath();
  context.rect(0, 0, size, size);
  context.arc(size / 2, size / 2, size * 0.46, 0, Math.PI * 2, true);
  context.fillStyle = 'rgba(3, 9, 16, 0.58)';
  context.fill('evenodd');
  context.restore();
  context.beginPath();
  context.arc(size / 2, size / 2, size * 0.46, 0, Math.PI * 2);
  context.strokeStyle = '#e8d0a0';
  context.lineWidth = Math.max(2, size * 0.004);
  context.stroke();
  ui.photoCropZoom.value = String(state.zoom);
  ui.photoCropZoomValue.textContent = `${state.zoom.toFixed(1)}×`;
}

async function localPhotoVariants(bitmap, crop) {
  const [fullWebp, thumbWebp] = await Promise.all([
    squareWebpBlob(bitmap, 800, 0.82, crop),
    squareWebpBlob(bitmap, 320, 0.8, crop)
  ]);
  if (fullWebp.type === 'image/webp' && thumbWebp.type === 'image/webp') return { full: fullWebp, thumb: thumbWebp };

  // Unsupported WebP encoders return another format; keep the preview usable with JPEG.
  const [full, thumb] = await Promise.all([
    squareJpegBlob(bitmap, 800, 0.84, crop),
    squareJpegBlob(bitmap, 320, 0.82, crop)
  ]);
  return { full, thumb };
}

async function openPhotoCrop(personId, file) {
  if (!localTreeDraft || !file) return;
  if (!file.type?.startsWith('image/')) { announce('Выберите файл изображения.'); return; }
  if (file.size > 20 * 1024 * 1024) { announce('Размер фотографии должен быть меньше 20 МБ.'); return; }
  if (!globalThis.createImageBitmap) { announce('Этот браузер не поддерживает обработку фотографий.'); return; }
  try {
    photoCropState?.bitmap?.close?.();
    const bitmap = await createImageBitmap(file);
    const person = byId.get(personId);
    if (!person) { bitmap.close?.(); return; }
    photoCropState = { personId, bitmap, zoom: 1, ox: 0, oy: 0, pointers: new Map(), pinchStart: null };
    ui.photoCropTitle.textContent = `Кадрирование · ${person.name}`;
    ui.photoCropStatus.textContent = '';
    ui.photoCropClose.disabled = false;
    ui.photoCropCancel.disabled = false;
    ui.photoCropApply.disabled = false;
    renderPhotoCrop();
    if (!ui.photoCrop.open) ui.photoCrop.showModal();
  } catch (error) {
    announce(error?.message || 'Не удалось открыть фотографию.');
  }
}

function closePhotoCrop() {
  resetCameraGestureState();
  const state = photoCropState;
  if (state?.processing) return;
  photoCropState = null;
  state?.bitmap?.close?.();
  if (ui.photoCrop?.open) ui.photoCrop.close();
}

async function applyPhotoCrop() {
  const state = photoCropState;
  if (!state?.bitmap || !localTreeDraft) return;
  state.processing = true;
  ui.photoCropClose.disabled = true;
  ui.photoCropCancel.disabled = true;
  ui.photoCropApply.disabled = true;
  ui.photoCropStatus.textContent = 'Подготавливаем фото…';
  try {
    const photo = await localPhotoVariants(state.bitmap, { zoom: state.zoom, ox: state.ox, oy: state.oy, cropSize: ui.photoCropCanvas.width });
    const personId = state.personId;
    state.processing = false;
    closePhotoCrop();
    await stageLocalPersonPhoto(personId, photo);
  } catch (error) {
    state.processing = false;
    ui.photoCropClose.disabled = false;
    ui.photoCropCancel.disabled = false;
    ui.photoCropApply.disabled = false;
    ui.photoCropStatus.textContent = error?.message || 'Не удалось подготовить фотографию.';
  }
}

function bindPhotoCropControls() {
  ui.photoCropZoom.addEventListener('input', () => {
    if (!photoCropState) return;
    photoCropState.zoom = Math.max(1, Math.min(3, Number(ui.photoCropZoom.value) || 1));
    renderPhotoCrop();
  });
  ui.photoCropCanvas.addEventListener('pointerdown', event => {
    if (!photoCropState?.bitmap) return;
    ui.photoCropCanvas.setPointerCapture(event.pointerId);
    photoCropState.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (photoCropState.pointers.size === 1) {
      photoCropState.lastPointer = { x: event.clientX, y: event.clientY };
      ui.photoCropCanvas.classList.add('is-dragging');
    } else if (photoCropState.pointers.size === 2) {
      const [a, b] = [...photoCropState.pointers.values()];
      photoCropState.pinchStart = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: photoCropState.zoom };
      photoCropState.lastPointer = null;
      ui.photoCropCanvas.classList.remove('is-dragging');
    }
    event.preventDefault();
  });
  ui.photoCropCanvas.addEventListener('pointermove', event => {
    const state = photoCropState;
    if (!state?.pointers.has(event.pointerId)) return;
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (state.pointers.size >= 2 && state.pinchStart) {
      const [a, b] = [...state.pointers.values()];
      state.zoom = Math.max(1, Math.min(3, state.pinchStart.zoom * Math.hypot(a.x - b.x, a.y - b.y) / state.pinchStart.distance));
    } else if (state.pointers.size === 1 && state.lastPointer) {
      const ratio = ui.photoCropCanvas.width / Math.max(1, ui.photoCropCanvas.getBoundingClientRect().width);
      state.ox += (event.clientX - state.lastPointer.x) * ratio;
      state.oy += (event.clientY - state.lastPointer.y) * ratio;
      state.lastPointer = { x: event.clientX, y: event.clientY };
    }
    renderPhotoCrop();
    event.preventDefault();
  });
  const endCropPointer = event => {
    if (!photoCropState) return;
    photoCropState.pointers.delete(event.pointerId);
    if (photoCropState.pointers.size === 1) {
      const remaining = [...photoCropState.pointers.values()][0];
      photoCropState.lastPointer = { ...remaining };
      photoCropState.pinchStart = null;
      ui.photoCropCanvas.classList.add('is-dragging');
    } else {
      photoCropState.lastPointer = null;
      photoCropState.pinchStart = null;
      ui.photoCropCanvas.classList.remove('is-dragging');
    }
  };
  ui.photoCropCanvas.addEventListener('pointerup', endCropPointer);
  ui.photoCropCanvas.addEventListener('pointercancel', endCropPointer);
  ui.photoCropCanvas.addEventListener('wheel', event => {
    if (!photoCropState) return;
    event.preventDefault();
    photoCropState.zoom = Math.max(1, Math.min(3, photoCropState.zoom + (event.deltaY < 0 ? 0.08 : -0.08)));
    renderPhotoCrop();
  }, { passive: false });
  ui.photoCropApply.addEventListener('click', () => void applyPhotoCrop());
  ui.photoCropCancel.addEventListener('click', closePhotoCrop);
  ui.photoCropClose.addEventListener('click', closePhotoCrop);
  ui.photoCrop.addEventListener('cancel', event => { event.preventDefault(); closePhotoCrop(); });
  ui.photoCrop.addEventListener('click', event => { if (event.target === ui.photoCrop) closePhotoCrop(); });
}

async function stageLocalPersonPhoto(personId, photo) {
  if (!localTreeDraft || !photo) return;
  try {
    pendingChildUndo = null;
    const oldUrl = localPhotoUrls.get(personId);
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    const oldFullUrl = localPhotoFullUrls.get(personId);
    if (oldFullUrl) URL.revokeObjectURL(oldFullUrl);
    localPhotoUrls.set(personId, URL.createObjectURL(photo.thumb));
    localPhotoFullUrls.set(personId, URL.createObjectURL(photo.full));
    pendingLocalPhotoWrites.set(personId, { personId, ...photo });
    pendingLocalPhotoDeletes.delete(personId);
    setPersonPhotoKey(editableDraftRoot(), personId, `local-${Date.now()}`);
    const formatStatus = photo.full.type === 'image/webp' ? 'Фото подготовлено в WebP.' : 'Фото подготовлено в JPEG.';
    localMediaStatus = hasRemoteTreeWriteAccess()
      ? `${formatStatus} Сохраните черновик, затем опубликуйте изменения в древо.`
      : `${formatStatus} Нажмите «Сохранить локально», чтобы оставить его в браузере.`;
    editStatus = 'dirty';
    rawDraftDirty = false;
    refreshEditableModel();
    renderProfile(currentProfileTab);
  } catch (error) {
    localMediaStatus = error?.message || 'Не удалось подготовить фотографию.';
    renderProfile(currentProfileTab);
  }
}

function removeLocalPersonPhoto(person) {
  pendingChildUndo = null;
  if (!localTreeDraft || !hasDisplayPhoto(person)) return;
  if (!window.confirm(`Удалить фотографию ${person.name} из ${hasRemoteTreeWriteAccess() ? 'черновика древа' : 'локального черновика'}?`)) return;
  const oldUrl = localPhotoUrls.get(person.id);
  if (oldUrl) URL.revokeObjectURL(oldUrl);
  const oldFullUrl = localPhotoFullUrls.get(person.id);
  if (oldFullUrl) URL.revokeObjectURL(oldFullUrl);
  localPhotoUrls.delete(person.id);
  localPhotoFullUrls.delete(person.id);
  pendingLocalPhotoWrites.delete(person.id);
  pendingLocalPhotoDeletes.add(person.id);
  setPersonPhotoKey(editableDraftRoot(), person.id, null);
  localMediaStatus = hasRemoteTreeWriteAccess()
    ? 'Фотография будет удалена из черновика после сохранения и с сайта после публикации.'
    : 'Фотография будет удалена из локальной копии после сохранения. Прод не меняется.';
  editStatus = 'dirty';
  rawDraftDirty = false;
  refreshEditableModel();
  renderProfile(currentProfileTab);
}

function createLocalPhotoPicker(person) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.hidden = true;
  input.setAttribute('aria-label', `Выбрать фотографию для ${person.name}`);
  input.addEventListener('change', () => {
    const [file] = input.files || [];
    void openPhotoCrop(person.id, file);
    input.value = '';
  });
  return input;
}

function buildLocalPhotoControls(person, { showDraftActions = true, showAvatarHint = false } = {}) {
  const controls = document.createElement('div');
  controls.className = 'mock-editor local-photo-editor';
  const title = document.createElement('strong');
  title.textContent = hasRemoteTreeWriteAccess() ? 'Фотография в черновике древа' : 'Фотография в локальной копии';
  const actions = document.createElement('div');
  actions.className = 'mock-edit-actions';
  if (showDraftActions && ['dirty', 'saving'].includes(editStatus)) {
    const save = document.createElement('button');
    save.type = 'button';
    save.textContent = editStatus === 'saving' ? 'Сохраняется…' : syntheticFixture ? 'Сохранить демо-черновик' : hasRemoteTreeWriteAccess() ? 'Сохранить черновик' : 'Сохранить локально';
    save.disabled = editStatus === 'saving';
    save.dataset.profileFocus = 'action:save';
    save.addEventListener('click', submitMockSave);
    actions.append(save);
  }
  if (showDraftActions) appendAccountPublishButton(actions);
  if (showDraftActions && editStatus === 'error') {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Повторить сохранение';
    retry.dataset.profileFocus = 'action:retry';
    retry.addEventListener('click', submitMockSave);
    actions.append(retry);
  } else if (showDraftActions && editStatus === 'conflict') {
    const reload = document.createElement('button');
    reload.type = 'button';
    reload.textContent = hasRemoteTreeWriteAccess() && accountPublishConflict ? 'Загрузить текущую версию сайта' : 'Загрузить сохранённую версию';
    reload.dataset.profileFocus = 'action:reload-saved';
    reload.addEventListener('click', () => hasRemoteTreeWriteAccess() && accountPublishConflict ? reloadAccountServerVersion() : reloadLocalDraftFromStorage());
    actions.append(reload);
  }
  if (showDraftActions) actions.append(buildDraftRecoveryActions());
  if (hasDisplayPhoto(person)) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Убрать фотографию';
    remove.addEventListener('click', () => removeLocalPersonPhoto(person));
    actions.append(remove);
  }
  const status = document.createElement('p');
  status.className = `mock-edit-status${editStatus === 'error' || editStatus === 'conflict' || localMediaStatus.includes('Не удалось') ? ' status-error' : ''}`;
  status.setAttribute('aria-live', 'polite');
  status.textContent = editStatus === 'saving' ? 'Сохраняются дерево и фото…'
    : editStatus === 'conflict' ? 'Древо изменилось в другой вкладке. Сначала загрузите сохранённую версию.'
      : editStatus === 'error' ? localDraftPersistenceError || 'Не удалось сохранить локальную копию.'
        : editStatus === 'dirty' ? localMediaStatus || 'Фото готово к сохранению.'
          : localMediaStatus || (showAvatarHint ? 'Добавить или заменить фото можно значком камеры на аватаре человека.' : 'Изображение останется только в этом браузере.');
  controls.append(actions, status);
  controls.prepend(title);
  return controls;
}

function setProfileCollapsed(collapsed) {
  ui.profile.classList.toggle('collapsed', collapsed);
  ui.profile.parentElement.classList.toggle('profile-collapsed', collapsed);
  ui.profileReopen.hidden = !collapsed;
  ui.profileReopen.setAttribute('aria-expanded', String(!collapsed));
  requestAnimationFrame(() => {
    syncCameraLayout();
    centerVisiblePerson();
  });
  const focusTarget = collapsed ? ui.profileReopen : ui.profile.querySelector('.profile-close');
  focusTarget?.focus({ preventScroll: true });
}

function buildEditControls(person, { open = editDisclosureOpen } = {}) {
  const section = document.createElement('details'); section.className = 'mock-editor';
  section.open = open;
  section.addEventListener('toggle', () => { editDisclosureOpen = section.open; });
  const title = document.createElement('summary'); title.className = 'mock-editor-summary';
  title.textContent = syntheticFixture ? 'Редактировать демо-запись'
    : hasRemoteTreeWriteAccess() ? 'Редактировать данные древа' : 'Редактировать данные в локальном черновике'; section.append(title);
  const form = document.createElement('form'); form.className = 'mock-edit-form';
  const nameInput = addField(form, 'Полное имя', 'name', person.name);
  nameInput.required = true;
  addField(form, 'Тейп', 'teip', person.teip || '');
  const bornInput = addField(form, 'Год рождения', 'born', person.born, 'text');
  addYearClearButton(form, 'born', bornInput);
  const diedInput = addField(form, 'Год смерти', 'died', person.died, 'text');
  addYearClearButton(form, 'died', diedInput);
  addGenderField(form, person.gender);
  addField(form, 'Биография', 'bio', person.bio || '');
  if (syntheticFixture) {
    const failureLabel = document.createElement('label'); failureLabel.className = 'mock-edit-failure';
    const failure = document.createElement('input'); failure.type = 'checkbox'; failure.checked = nextSaveFails;
    failure.dataset.profileFocus = 'action:simulate-error';
    failure.addEventListener('change', () => { nextSaveFails = failure.checked; });
    failureLabel.append(failure, document.createTextNode('Имитировать ошибку следующего сохранения')); form.append(failureLabel);
  }
  const actions = document.createElement('div'); actions.className = 'mock-edit-actions';
  const save = document.createElement('button'); save.type = 'submit'; save.textContent = editStatus === 'saving' ? 'Сохраняется…' : syntheticFixture ? 'Сохранить демо-черновик' : hasRemoteTreeWriteAccess() ? 'Сохранить черновик' : 'Сохранить локально'; save.disabled = editStatus === 'saving' || editStatus === 'conflict';
  save.hidden = !['dirty', 'saving'].includes(editStatus);
  save.dataset.profileFocus = 'action:save';
  const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Повторить'; retry.hidden = editStatus !== 'error'; retry.dataset.profileFocus = 'action:retry'; retry.addEventListener('click', () => { nextSaveFails = false; submitMockSave(); });
  const reloadSaved = document.createElement('button'); reloadSaved.type = 'button'; reloadSaved.textContent = hasRemoteTreeWriteAccess() && accountPublishConflict ? 'Загрузить текущую версию сайта' : 'Загрузить сохранённую версию'; reloadSaved.hidden = editStatus !== 'conflict'; reloadSaved.dataset.profileFocus = 'action:reload-saved'; reloadSaved.addEventListener('click', () => hasRemoteTreeWriteAccess() && accountPublishConflict ? reloadAccountServerVersion() : reloadLocalDraftFromStorage());
  const publish = appendAccountPublishButton(actions);
  const recovery = buildDraftRecoveryActions({ resetText: syntheticFixture ? 'Сбросить демо-дерево' : 'Вернуть исходное древо' });
  actions.append(save, retry, reloadSaved, recovery); form.append(actions);
  const status = document.createElement('p'); status.className = `mock-edit-status status-${editStatus}`; status.setAttribute('aria-live', 'polite'); status.dataset.profileFocus = 'action-status'; status.tabIndex = -1;
  const messages = () => ({
    clean: syntheticFixture ? 'Данные демонстрационные. Несохранённых изменений нет.' : hasRemoteTreeWriteAccess()
      ? hasAccountPublishChanges() ? 'Черновик сохранён в этом браузере. Его можно опубликовать в древо.' : localDraftPersistenceError || 'Древо загружено с сервера.'
      : familyWriteRestrictionMessage() || 'Это локальная копия; прод не меняется.',
    dirty: hasRemoteTreeWriteAccess() ? 'Есть несохранённые изменения. Сохраните черновик, затем опубликуйте его в древо.' : familyWriteRestrictionMessage() || 'Есть несохранённые изменения.',
    saving: hasRemoteTreeWriteAccess() ? 'Сохраняется черновик…' : 'Обновляется локальный черновик…',
    saved: syntheticFixture ? 'Изменения сохранены только в памяти этой страницы.' : hasRemoteTreeWriteAccess()
      ? localDraftPersistenceError || (hasAccountPublishChanges() ? 'Черновик сохранён в этом браузере. Его можно опубликовать в древо.' : localMediaStatus || 'Нет неопубликованных изменений.')
      : familyWriteRestrictionMessage() || 'Локальная копия сохранена в этом браузере. Прод не меняется.',
    error: hasRemoteTreeWriteAccess() ? localDraftPersistenceError || 'Не удалось сохранить. Можно повторить.' : 'Не удалось сохранить черновик. Изменения остались на странице; можно повторить.',
    conflict: hasRemoteTreeWriteAccess() && accountPublishConflict
      ? 'На сайте появилась новая версия. Ваш черновик оставлен в этом браузере; загрузите текущую версию сайта, чтобы продолжить.'
      : 'Древо изменилось в другой вкладке. Загрузите последнюю сохранённую версию, чтобы продолжить.'
  })[editStatus];
  const syncActions = () => {
    save.hidden = !['dirty', 'saving'].includes(editStatus);
    save.disabled = editStatus === 'saving' || editStatus === 'conflict';
    save.textContent = editStatus === 'saving' ? 'Сохраняется…' : syntheticFixture ? 'Сохранить демо-черновик' : hasRemoteTreeWriteAccess() ? 'Сохранить черновик' : 'Сохранить локально';
    retry.hidden = editStatus !== 'error';
    reloadSaved.hidden = editStatus !== 'conflict';
    syncDraftRecoveryActions(recovery);
    syncAccountPublishButton(publish);
    status.textContent = messages();
    status.className = `mock-edit-status status-${editStatus}`;
  };
  syncActions();
  form.addEventListener('input', () => {
    pendingChildUndo = null;
    rawDraftDirty = true;
    const values = Object.fromEntries(new FormData(form).entries());
    try {
      updatePerson(editableDraftRoot(), person.id, values);
      rawDraftDirty = false;
      editStatus = isDirty(originalFixtureRoot, editableDraftRoot()) ? 'dirty' : 'clean';
      syncActions();
    } catch (error) {
      rawDraftDirty = true;
      syncActions();
      status.textContent = error.message;
      status.className = 'mock-edit-status status-error';
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      updatePerson(editableDraftRoot(), person.id, Object.fromEntries(new FormData(form).entries()));
      rawDraftDirty = false;
      editStatus = isDirty(originalFixtureRoot, editableDraftRoot()) ? 'dirty' : 'clean';
    }
    catch (error) { status.textContent = error.message; return; }
    if (editStatus === 'dirty') submitMockSave();
    else syncActions();
  });
  section.append(form, status); return section;
}

function buildRelationshipControls(person) {
  const section = document.createElement('details'); section.className = 'mock-editor relationship-tools';
  const title = document.createElement('summary'); title.className = 'mock-editor-summary'; title.textContent = 'Другие действия'; section.append(title);
  const content = document.createElement('div'); content.className = 'relationship-tools-content'; section.append(content);
  const dragToggle = document.createElement('button'); dragToggle.type = 'button';
  dragToggle.textContent = relationshipDragEnabled ? 'Завершить перенос перетаскиванием' : 'Включить перенос карточек';
  dragToggle.setAttribute('aria-pressed', String(relationshipDragEnabled));
  dragToggle.addEventListener('click', () => {
    relationshipDragEnabled = !relationshipDragEnabled;
    drawTree();
    renderProfile('relatives');
    announce(relationshipDragEnabled
      ? 'Режим переноса включён. Перетащите карточку на нового отца и подтвердите связь.'
      : 'Режим переноса выключен.');
  });
  const dragNote = document.createElement('p'); dragNote.className = 'reparent-mode-note';
  dragNote.textContent = relationshipDragEnabled
    ? 'Карточки можно переносить только после проверки новой связи. Корень переносить нельзя; самого человека и его потомка нельзя назначить новым отцом.'
    : 'Включите перенос, чтобы изменить родителя.';
  content.append(dragToggle, dragNote);
  const candidates = records.filter(item => item.id !== person.id);
  const moveForm = document.createElement('form'); moveForm.className = 'mock-edit-form';
  const addSelect = (name, accessibleName, placeholder) => {
    const select = document.createElement('select'); select.name = name;
    select.dataset.profileFocus = `field:${name}`;
    select.setAttribute('aria-label', accessibleName);
    const empty = document.createElement('option'); empty.value = ''; empty.textContent = placeholder; select.append(empty);
    candidates.forEach(item => { const option = document.createElement('option'); option.value = item.id; option.textContent = `${item.name} (${item.id})`; select.append(option); });
    return select;
  };
  const moving = addSelect('personId', 'Человек, которого нужно перенести', 'Человека для переноса'); const parent = addSelect('parentId', 'Новый родитель', 'Нового родителя');
  moveForm.append(moving, parent);
  const preview = document.createElement('p'); preview.className = 'mock-edit-status'; preview.textContent = 'Выберите человека и родителя для проверки связи.'; moveForm.append(preview);
  const apply = document.createElement('button'); apply.type = 'button'; apply.textContent = 'Применить перенос'; apply.disabled = true; apply.dataset.profileFocus = 'action:move'; moveForm.append(apply);
  let proposed = null;
  const showPreview = () => {
    proposed = null;
    try {
      const candidate = cloneTree(editableDraftRoot());
      reparentPerson(candidate, moving.value, parent.value);
      proposed = { personId: moving.value, parentId: parent.value };
      preview.textContent = `Предпросмотр: ${byId.get(moving.value)?.name || moving.value} станет ребёнком ${byId.get(parent.value)?.name || parent.value}.`;
      apply.disabled = false;
    } catch (error) { preview.textContent = error.message; apply.disabled = true; }
  };
  moving.addEventListener('change', showPreview);
  parent.addEventListener('change', showPreview);
  apply.addEventListener('click', () => {
    if (!proposed) return;
    try { reparentPerson(editableDraftRoot(), proposed.personId, proposed.parentId); markRelationshipDirty(); }
    catch (error) { preview.textContent = error.message; }
  });
  content.append(moveForm);
  const deleteForm = document.createElement('form'); deleteForm.className = 'mock-edit-form';
  const target = addSelect('deleteId', 'Листовой человек для удаления', 'Человека без потомков для удаления'); deleteForm.append(target);
  const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Удалить человека без потомков';
  remove.dataset.profileFocus = 'action:delete';
  remove.addEventListener('click', () => {
    if (!target.value) { announce('Сначала выберите человека.'); return; }
    if (!window.confirm(`Удалить выбранного человека без потомков из ${draftSubject()}?`)) return;
    try {
      const removedPerson = byId.get(target.value);
      deleteLeaf(editableDraftRoot(), target.value);
      if (localTreeDraft && removedPerson?.hasPhoto) {
        const oldUrl = localPhotoUrls.get(target.value);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        const oldFullUrl = localPhotoFullUrls.get(target.value);
        if (oldFullUrl) URL.revokeObjectURL(oldFullUrl);
        localPhotoUrls.delete(target.value);
        localPhotoFullUrls.delete(target.value);
        pendingLocalPhotoWrites.delete(target.value);
        pendingLocalPhotoDeletes.add(target.value);
      }
      markRelationshipDirty();
    }
    catch (error) { announce(error.message); }
  });
  deleteForm.append(remove); content.append(deleteForm);
  return section;
}

function markRelationshipDirty({ preserveChildUndo = false, focusId = selectedId } = {}) {
  if (!preserveChildUndo) pendingChildUndo = null;
  editStatus = 'dirty'; refreshEditableModel(); renderProfile('relatives');
  animateTreeLayer(ui.lines, 0.5, 220);
  const changed = focusId && ui.nodes.querySelector(`[data-person-id="${CSS.escape(focusId)}"]`);
  if (changed) animateTreeLayer(changed, 0.35, 240);
  announce(hasRemoteTreeWriteAccess() ? 'Черновик изменён. Сохраните его, затем опубликуйте кнопкой «Опубликовать в древо».' : 'Черновик изменён. Сохраните его через вкладку «Информация».');
}

function refreshEditableModel() {
  records = preparePreviewRecords(editableDraftRoot());
  byId = new Map(records.map(person => [person.id, person]));
  const lostSelf = Boolean(myPersonId && !byId.has(myPersonId));
  if (lostSelf) {
    myPersonId = null;
  }
  if (!byId.has(selectedId) && records.length) selectedId = records[0].id;
  childrenById = new Map(records.map(person => [person.id, []]));
  for (const item of records) if (item.parentId) childrenById.get(item.parentId)?.push(item);
  fullDataDepth = Math.max(...records.map(person => person.generation));
  if (lostSelf && mode === 'path') {
    mode = 'all-tree';
    resetGenerationFilters();
    contextAnchorId = selectedId;
    syncModeButtons(mode);
  }
  syncWhoAmIButton();
  drawTree();
}

function blobToDataUrl(blob) {
  if (!(blob instanceof Blob)) return Promise.reject(new Error('Не найден файл фотографии для публикации.'));
  if (blob.size > 480_000) return Promise.reject(new Error('Фотография больше лимита 480 КБ. Уменьшите изображение и добавьте его снова.'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string'
      ? resolve(reader.result)
      : reject(new Error('Не удалось прочитать фотографию.'));
    reader.onerror = () => reject(new Error('Не удалось прочитать фотографию.'));
    reader.readAsDataURL(blob);
  });
}

async function blobToJpegDataUrl(blob, size, quality) {
  if (blob?.type === 'image/jpeg') return blobToDataUrl(blob);
  if (!globalThis.createImageBitmap) throw new Error('Этот браузер не поддерживает подготовку фото для публикации.');
  const bitmap = await createImageBitmap(blob);
  try {
    const jpeg = await squareJpegBlob(bitmap, size, quality);
    return await blobToDataUrl(jpeg);
  } finally {
    bitmap.close?.();
  }
}

async function collectAccountPhotoChanges() {
  if (!accountBaseTree || !editableDraftRoot()) throw new Error('Не удалось определить исходную версию фото.');
  const before = new Map(flattenTree(accountBaseTree).map(person => [person.id, person]));
  const after = new Map(flattenTree(editableDraftRoot()).map(person => [person.id, person]));
  const storedPhotos = new Map((await listLocalTreePhotos(localDraftKey)).map(photo => [photo.personId, photo]));
  const photos = [];
  const photoDeletes = [];

  for (const [personId, person] of after) {
    if (!person.photoKey || before.get(personId)?.photoKey === person.photoKey) continue;
    const stored = storedPhotos.get(personId);
    if (!stored?.full || !stored?.thumb) {
      throw new Error(`Не найдены локальные файлы фото для ${person.name}. Добавьте фотографию ещё раз.`);
    }
    photos.push({
      personId,
      // The current publish endpoint writes .jpg files; convert local WebP only at that boundary.
      full: await blobToJpegDataUrl(stored.full, 800, 0.84),
      thumb: await blobToJpegDataUrl(stored.thumb, 320, 0.82)
    });
  }

  for (const [personId, person] of before) {
    if (person.photoKey && !after.get(personId)?.photoKey) photoDeletes.push(personId);
  }
  if (photos.length > 20) throw new Error('За одну публикацию можно загрузить не больше 20 фотографий.');
  return { photos, photoDeletes };
}

async function reloadAccountServerVersion() {
  if (!hasRemoteTreeWriteAccess()) return;
  if (!accountPublishConflict?.serverTreeJson) {
    localDraftPersistenceError = 'Сервер не вернул актуальное дерево. Черновик сохранён; обновите страницу или повторите публикацию позже.';
    editStatus = 'error';
    renderProfile(currentProfileTab);
    return;
  }
  if (!window.confirm('Загрузить текущую версию сайта в редактор? Черновик с вашими правками останется в локальном снимке этого браузера.')) return;
  try {
    const serverTree = JSON.parse(accountPublishConflict.serverTreeJson);
    flattenTree(serverTree);
    accountServerTreeJson = accountPublishConflict.serverTreeJson;
    accountServerActivityJson = accountPublishConflict.serverActivityJson || '[]';
    accountServerFingerprint = accountPublishConflict.serverFingerprint || '';
    accountBaseTree = cloneTree(serverTree);
    accountBaseFingerprint = accountServerFingerprint;
    accountBaseActivityJson = accountServerActivityJson;
    sourceFixtureRoot = cloneTree(serverTree);
    fixtureRoot = cloneTree(serverTree);
    originalFixtureRoot = cloneTree(serverTree);
    editStatus = 'saving';
    accountPublishConflict = null;
    const saved = await saveLocalTreeDraft(localDraftKey, fixtureRoot, localDraftRevision, {}, accountDraftMetadata());
    localDraftRevision = saved.revision;
    localDraftPersistenceError = '';
    localMediaStatus = 'Загружена текущая версия сайта. Старые правки сохранены в локальном снимке.';
    editStatus = 'clean';
    rawDraftDirty = false;
    pendingLocalPhotoWrites.clear();
    pendingLocalPhotoDeletes.clear();
    await restoreLocalPhotoUrls();
    refreshEditableModel();
    renderProfile(currentProfileTab);
  } catch (error) {
    editStatus = error?.code === 'LOCAL_DRAFT_CONFLICT' ? 'conflict' : 'error';
    localDraftPersistenceError = error?.message || 'Не удалось загрузить версию сайта.';
    renderProfile(currentProfileTab);
  }
}

async function publishAccountDraft() {
  if (!hasRemoteTreeWriteAccess() || editStatus === 'saving' || editStatus === 'conflict') return;
  if (!accountBaseTree || !accountBaseFingerprint) {
    localDraftPersistenceError = 'Нет подтверждённой исходной версии сайта. Перезагрузите древо перед публикацией.';
    editStatus = 'error';
    renderProfile(currentProfileTab);
    return;
  }
  if (!hasAccountPublishChanges()) return;

  editStatus = 'saving';
  localDraftPersistenceError = '';
  renderProfile(currentProfileTab);
  try {
    const savedDraft = await saveLocalTreeDraft(localDraftKey, editableDraftRoot(), localDraftRevision, {
      puts: [...pendingLocalPhotoWrites.values()],
      deletes: [...pendingLocalPhotoDeletes]
    }, accountDraftMetadata());
    localDraftRevision = savedDraft.revision;
    pendingLocalPhotoWrites.clear();
    pendingLocalPhotoDeletes.clear();
    originalFixtureRoot = cloneTree(editableDraftRoot());
    rawDraftDirty = false;

    const photoChanges = await collectAccountPhotoChanges();
    const payload = buildWaydeanPublishPayload({
      baseTree: accountBaseTree,
      draftTree: editableDraftRoot(),
      baseActivityJson: accountBaseActivityJson,
      baseFingerprint: accountBaseFingerprint,
      ...photoChanges
    });
    const published = accountPreview
      ? await callWaydeanAdminAction('waydean-admin-publish', payload, accountAdminAccess)
      : await callFamilyTreeAction('publish', payload, {
        endpoint: familyEndpoint(), treeDir: activeTreeDir, sessionToken: familySessionTokenMemory
      });
    const nextTree = JSON.parse(published.treeJson);
    flattenTree(nextTree);
    accountServerTreeJson = published.treeJson;
    accountServerActivityJson = published.activityJson || '[]';
    accountServerFingerprint = published.fingerprint;
    accountBaseTree = cloneTree(nextTree);
    accountBaseFingerprint = accountServerFingerprint;
    accountBaseActivityJson = accountServerActivityJson;
    fixtureRoot = cloneTree(nextTree);
    originalFixtureRoot = cloneTree(nextTree);
    sourceFixtureRoot = cloneTree(nextTree);
    accountPublishConflict = null;
    pendingChildUndo = null;
    const savedBase = await saveLocalTreeDraft(localDraftKey, fixtureRoot, localDraftRevision, {}, accountDraftMetadata());
    localDraftRevision = savedBase.revision;
    localDraftPersistenceError = '';
    localMediaStatus = published.merged
      ? 'Изменения опубликованы и объединены с версией сайта.'
      : 'Изменения опубликованы в семейном древе.';
    editStatus = 'saved';
    refreshEditableModel();
    if (!ui.history.hidden) await renderLocalHistory();
    if (!ui.backups.hidden) await renderLocalBackups();
  } catch (error) {
    if (error?.code === 'WAYDEAN_PUBLISH_CONFLICT') {
      accountPublishConflict = error.details || null;
      accountServerTreeJson = error.details?.serverTreeJson || accountServerTreeJson;
      accountServerActivityJson = error.details?.serverActivityJson || accountServerActivityJson;
      accountServerFingerprint = error.details?.serverFingerprint || accountServerFingerprint;
      editStatus = 'conflict';
      localDraftPersistenceError = 'Версия сайта изменилась. Ваш черновик сохранён отдельно; сначала сравните или загрузите текущую версию сайта.';
    } else {
      editStatus = error?.code === 'LOCAL_DRAFT_CONFLICT' ? 'conflict' : 'error';
      localDraftPersistenceError = error?.message || 'Не удалось опубликовать древо. Черновик сохранён в этом браузере.';
    }
  }
  renderProfile(currentProfileTab);
}

async function submitMockSave() {
  if (!canEditDraft() || editStatus === 'saving') return;
  editStatus = 'saving'; renderProfile(currentProfileTab);
  const fail = syntheticFixture && nextSaveFails; nextSaveFails = false;
  try {
    if (syntheticFixture) await mockSave({ shouldFail: fail });
    else {
      const result = await saveLocalTreeDraft(localDraftKey, editableDraftRoot(), localDraftRevision, {
        puts: [...pendingLocalPhotoWrites.values()],
        deletes: [...pendingLocalPhotoDeletes]
      }, accountDraftMetadata());
      localDraftRevision = result.revision;
      localDraftPersistenceError = '';
      pendingLocalPhotoWrites.clear();
      pendingLocalPhotoDeletes.clear();
      localMediaStatus = hasRemoteTreeWriteAccess()
        ? 'Черновик и фотографии сохранены в этом браузере. Нажмите «Опубликовать в древо», чтобы обновить сайт.'
        : 'Изменения и фотографии сохранены в этом браузере. Прод не меняется.';
    }
    originalFixtureRoot = cloneTree(editableDraftRoot()); editStatus = 'saved'; rawDraftDirty = false; refreshEditableModel(); renderProfile(currentProfileTab);
    if (localTreeDraft && !ui.history.hidden) await renderLocalHistory();
    if (localTreeDraft && !ui.backups.hidden) await renderLocalBackups();
  } catch (error) {
    editStatus = error?.code === 'LOCAL_DRAFT_CONFLICT' ? 'conflict' : 'error';
    localDraftPersistenceError = error?.message || '';
    renderProfile(currentProfileTab);
  }
}

async function reloadLocalDraftFromStorage() {
  if (!localTreeDraft) return;
  if ((rawDraftDirty || isDirty(originalFixtureRoot, editableDraftRoot()))
    && !window.confirm('Заменить несохранённые изменения последней версией из этого браузера?')) return;
  try {
    pendingChildUndo = null;
    const stored = await loadLocalTreeDraft(localDraftKey);
    if (!stored) throw new Error('Сохранённая локальная версия не найдена. Обновите страницу.');
    fixtureRoot = cloneTree(stored.tree);
    originalFixtureRoot = cloneTree(stored.tree);
    localDraftRevision = stored.revision;
    localDraftPersistenceError = '';
    pendingLocalPhotoWrites.clear();
    pendingLocalPhotoDeletes.clear();
    localMediaStatus = '';
    await restoreLocalPhotoUrls();
    editStatus = 'saved';
    rawDraftDirty = false;
    refreshEditableModel();
    renderProfile(currentProfileTab);
  } catch (error) {
    localDraftPersistenceError = error?.message || 'Не удалось прочитать локальную версию.';
    editStatus = 'error';
    renderProfile(currentProfileTab);
  }
}

async function cancelDraft() {
  if (!canEditDraft()) return;
  if ((rawDraftDirty || isDirty(originalFixtureRoot, editableDraftRoot())) && !window.confirm('Отменить изменения и вернуть последнюю версию черновика?')) return;
  if (localTreeDraft) {
    pendingLocalPhotoWrites.clear();
    pendingLocalPhotoDeletes.clear();
    localMediaStatus = '';
    try { await restoreLocalPhotoUrls(); }
    catch (error) { localDraftPersistenceError = error?.message || ''; }
  }
  pendingChildUndo = null;
  fixtureRoot = cloneTree(originalFixtureRoot); editStatus = 'clean'; rawDraftDirty = false; refreshEditableModel(); renderProfile(currentProfileTab);
}

async function resetFixture() {
  if (!canEditDraft()) return;
  if ((rawDraftDirty || isDirty(originalFixtureRoot, editableDraftRoot())) && !window.confirm(`Вернуть исходное состояние ${draftSubject()}?`)) return;
  if (localTreeDraft) {
    try {
      await clearLocalTreeDraft(localDraftKey, localDraftRevision);
      localDraftRevision = 0;
      localDraftPersistenceError = '';
      pendingLocalPhotoWrites.clear();
      pendingLocalPhotoDeletes.clear();
      localMediaStatus = '';
      for (const url of localPhotoUrls.values()) URL.revokeObjectURL(url);
      for (const url of localPhotoFullUrls.values()) URL.revokeObjectURL(url);
      localPhotoUrls.clear();
      localPhotoFullUrls.clear();
    } catch (error) {
      editStatus = error?.code === 'LOCAL_DRAFT_CONFLICT' ? 'conflict' : 'error';
      localDraftPersistenceError = error?.message || '';
      renderProfile(currentProfileTab);
      return;
    }
  }
  fixtureRoot = cloneTree(sourceFixtureRoot); originalFixtureRoot = cloneTree(sourceFixtureRoot); editStatus = 'clean'; rawDraftDirty = false;
  if (hasRemoteTreeWriteAccess()) {
    accountBaseTree = cloneTree(sourceFixtureRoot);
    accountBaseFingerprint = accountServerFingerprint;
    accountBaseActivityJson = accountServerActivityJson;
  }
  refreshEditableModel(); renderProfile(currentProfileTab);
}

window.addEventListener('beforeunload', event => {
  if (!allowUnsavedExit && canEditDraft() && (rawDraftDirty || isDirty(originalFixtureRoot, editableDraftRoot()))) { event.preventDefault(); event.returnValue = ''; }
});
window.addEventListener('pagehide', event => {
  if (event.persisted && (familySessionTokenMemory || accountAdminAccess)) $('.app-shell').style.visibility = 'hidden';
});
window.addEventListener('pageshow', event => {
  if (event.persisted && (familySessionTokenMemory || accountAdminAccess)) location.reload();
});

function centerPerson(id) {
  const card = ui.nodes.querySelector('[data-person-id="' + CSS.escape(id) + '"]');
  if (!card) return;
  const cardCenterX = currentCameraLayout.offsetX + (parseFloat(card.style.left) + card.offsetWidth / 2) * zoom;
  const cardCenterY = currentCameraLayout.offsetY + (parseFloat(card.style.top) + card.offsetHeight / 2) * zoom;
  ui.viewport.scrollTo({
    left: Math.max(0, cardCenterX - ui.viewport.clientWidth / 2),
    top: Math.max(0, cardCenterY - ui.viewport.clientHeight / 2),
    behavior: 'instant'
  });
}

function centerVisiblePerson() {
  const selected = ui.nodes.querySelector('[data-person-id="' + CSS.escape(selectedId) + '"]');
  const target = selected || ui.nodes.querySelector('.person-node');
  if (target) centerPerson(target.dataset.personId);
}

function selectPerson(id, { preserveContext = false } = {}) {
  if (!byId.has(id)) return;
  const selectionChanged = selectedId !== id;
  if (!showWomen && !filterPeopleByWomen(records, false).some(person => person.id === String(id))) {
    setWomenVisibility(true);
  }
  if (id === 'demo-ali') masterMobileOverview = false;
  if (mode === 'path' && !preserveContext && !ancestors(myPersonId).includes(id)) {
    mode = 'all-tree';
    resetGenerationFilters();
    syncModeButtons(mode);
  }
  if (!preserveContext) contextAnchorId = mode === 'path' ? myPersonId : id;
  const filterResult = includePersonInFilters(filters, byId.get(id));
  filters = filterResult.filters;
  $('#minGeneration').value = String(filters.min);
  $('#maxGeneration').value = String(Number.isFinite(filters.max) ? filters.max : fullDataDepth);
  $('#photosOnly').checked = filters.photosOnly;
  selectedId = id;
  ui.app.classList.remove('profile-open');
  ui.profile.classList.remove('collapsed');
  ui.profile.parentElement.classList.remove('profile-collapsed');
  ui.profileReopen.hidden = true;
  ui.profileReopen.setAttribute('aria-expanded', 'true');
  closePopovers();
  drawTree();
  renderProfile();
  if (selectionChanged) animateTreeLayer(ui.profile, 0.8, 180);
  syncWhoAmIButton();
  if (zoom < 0.9 && mode !== 'all-tree') setZoom(0.9);
  centerPerson(id);
  if (filterResult.changed) announce('Фильтр расширен, чтобы показать выбранного человека.');
}

function exportPreparationErrorMessage(error) {
  const message = String(error?.message || '');
  if (/out of memory|not enough memory|insufficient memory|недостаточно памяти|не хватает памяти/i.test(message)) {
    return 'Браузеру не хватает оперативной памяти для снимка древа. Закройте лишние вкладки и повторите.';
  }
  if (error?.name === 'QuotaExceededError' || error?.code === 22 || /quota|storage.{0,20}full/i.test(message)) {
    return 'Во временном хранилище браузера не хватает места. Закройте лишние вкладки сайта и повторите.';
  }
  if (error?.name === 'SecurityError') {
    return 'Браузер запретил временное хранилище. Разрешите хранение данных для сайта и повторите.';
  }
  return 'Не удалось подготовить снимок древа для экспорта. Обновите страницу и повторите.';
}

function openExportWorkshop(initialMode = 'print') {
  if (!Array.isArray(records) || records.length === 0) {
    announce('Древо ещё загружается. Повторите через несколько секунд.');
    return;
  }
  const treeId = activeTreeId;
  const scopeType = mode === 'path' || mode === 'branch' ? mode : 'all';
  const selectedPersonId = scopeType === 'path' ? (myPersonId || selectedId) : selectedId;
  const returnContext = accountPreview ? 'account' : familyPreview ? 'family' : 'preview';
  try {
    const handoff = createExportWorkshopHandoff(records, {
      treeId,
      scopeType,
      selectedPersonId,
      returnContext,
      returnView: mode === 'all' ? 'all-tree' : mode,
      returnPersonId: selectedId,
      depth: scopeType === 'path' ? fullDataDepth : Math.min(5, fullDataDepth),
      aspectRatio: window.matchMedia('(max-width: 700px)').matches ? '9:16' : '16:9',
      printPeople: demoMode ? records.map(person => ({ ...person, hasPhoto: false, photoKey: null })) : records
    });
    writeExportWorkshopHandoff(window.sessionStorage, handoff);
    const workshopUrl = new URL('../drewo/waydean-preview.html?view=export-workshop', window.location.href);
    workshopUrl.searchParams.set('mode', initialMode === 'video' ? 'video' : 'print');
    closePopovers();
    window.location.assign(workshopUrl.href);
  } catch (error) {
    console.error('[Waydean] Export handoff preparation failed', error?.name || 'Error', error?.message || '');
    announce(exportPreparationErrorMessage(error));
  }
}

function openPrintStudio() { openExportWorkshop('print'); }
function openVideoStudio() { openExportWorkshop('video'); }

function openPopover(popover) {
  if (window.matchMedia('(max-width: 700px)').matches) ui.app.classList.remove('profile-open');
  closePopovers();
  lastFocus = document.activeElement;
  popover.hidden = false;
  ui.backdrop.hidden = false;
  if (popover === ui.search) $('#searchInput').focus();
}

function closePopovers() {
  const popovers = $$('.popover');
  const wasOpen = popovers.some(popover => !popover.hidden);
  popovers.forEach(popover => { popover.hidden = true; });
  ui.backdrop.hidden = true;
  if (wasOpen && lastFocus?.isConnected) lastFocus.focus();
}

function announce(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('visible'), 2200);
}

function renderPwaStatus(state = pwaController?.getState()) {
  if (!state) return;
  const installStatus = $('#pwaInstallStatus');
  const installHelp = $('#pwaInstallHelp');
  const installButton = $('#pwaInstall');
  const offlineStatus = $('#pwaOfflineStatus');
  const networkStatus = $('#pwaNetworkStatus');
  const notificationStatus = $('#pwaNotificationStatus');
  const notificationEnable = $('#pwaNotificationEnable');
  const notificationTest = $('#pwaNotificationTest');
  const canInstall = state.localPreview || state.sharedFamilyApp;
  const appName = state.sharedFamilyApp ? 'Древо' : 'Waydean';

  installStatus.textContent = state.installed
    ? 'Приложение уже установлено'
    : canInstall ? 'Можно добавить на главный экран' : 'Установка доступна в локальном preview';
  installHelp.textContent = state.installed
    ? `Откройте «${appName}» с главного экрана или из списка приложений.`
    : !canInstall
      ? 'Установка отдельного приложения появится после выпуска Waydean.'
      : state.installPromptAvailable
        ? `Браузер предлагает установить «${appName}» отдельным приложением.`
        : state.installInstructions;
  installButton.textContent = state.installed
    ? 'Приложение установлено'
    : state.installPromptAvailable ? `Установить ${appName}` : 'Как установить';
  installButton.disabled = state.installed || !canInstall;

  offlineStatus.textContent = !state.localPreview
    ? 'Подключим вместе с выпуском Waydean'
    : state.offlineReady
      ? 'Демо доступно офлайн'
      : state.serviceWorkerError
        ? 'Не удалось включить кеш интерфейса'
        : 'Для семейных данных нужен вход и интернет';
  networkStatus.textContent = state.online ? 'В сети' : 'Нет сети';
  $('#pwaOfflineNote').hidden = !state.localPreview;

  const permissionText = {
    unsupported: 'не поддерживаются',
    denied: 'запрещены в браузере',
    default: 'ещё не разрешены',
    granted: 'разрешены'
  };
  notificationStatus.textContent = permissionText[state.notificationPermission] || 'статус неизвестен';
  $('#pwaLocalNotificationArea').hidden = state.serverPushAvailable;
  notificationEnable.hidden = state.serverPushAvailable || state.notificationPermission === 'granted' || state.notificationPermission === 'unsupported';
  notificationEnable.disabled = !state.localPreview || state.notificationPermission === 'denied';
  notificationTest.hidden = !state.localPreview;
  notificationTest.disabled = !state.localPreview || state.notificationPermission !== 'granted' || !state.serviceWorkerReady;
  $('#pwaLocalPushNote').hidden = state.serverPushAvailable;
  $('#pwaServerPush').hidden = !state.serverPushAvailable;
  $('#pwaServerPushStatus').textContent = state.serverPushAvailable
    ? state.serverPushSubscribed ? 'Подключены на этом устройстве' : 'Не подключены на этом устройстве'
    : 'Недоступно';
  $('#pwaServerPushNote').textContent = state.accountPushAvailable
    ? 'Подписка создаётся после вашего действия и подтверждается администраторской учётной записью. Она привязана к этому устройству.'
    : state.familyPushAvailable
      ? 'Семейный вход уже подтверждён. Подписка привяжется к этому устройству после вашего действия.'
      : 'Подписка создаётся только после вашего действия и ввода пароля редактора. Она привязана к этому устройству.';
  $('#pwaServerPushEnable').hidden = !state.serverPushAvailable || state.serverPushSubscribed;
  $('#pwaServerPushEnable').disabled = !state.online || !state.serviceWorkerReady;
  $('#pwaServerPushDisable').hidden = !state.serverPushAvailable || !state.serverPushSubscribed;
  $('#pwaServerPushDisable').disabled = !state.online || !state.serviceWorkerReady;
  if (state.notificationPermission === 'denied') {
    notificationEnable.textContent = 'Разрешение отключено в настройках браузера';
  } else {
    notificationEnable.textContent = 'Разрешить уведомления';
  }
}

function hasUncommittedDraft() {
  return Boolean(localTreeDraft && editableDraftRoot()
    && (rawDraftDirty || isDirty(originalFixtureRoot, editableDraftRoot())));
}

function openPwaPushDialog(action) {
  pwaPushAction = action;
  const dialog = $('#pwaPushDialog');
  const subscribing = action === 'subscribe';
  const pushState = pwaController?.getState() || {};
  const accountPush = Boolean(pushState.accountPushAvailable && accountAdminAccess);
  const familyPush = Boolean(pushState.familyPushAvailable && familyPreview && familySessionTokenMemory);
  const sessionPush = accountPush || familyPush;
  $('#pwaPushDialogTitle').textContent = subscribing ? 'Включить push-уведомления' : 'Отключить push-уведомления';
  $('#pwaPushDialogHelp').textContent = sessionPush
    ? subscribing
      ? `${familyPush ? 'Семейный вход подтверждён. ' : ''}Подписка привяжется к этому устройству. Браузер также попросит разрешить уведомления.`
      : 'Подписка этого устройства будет удалена с сервера и из браузера.'
    : subscribing
      ? 'Введите пароль редактора. Браузер также попросит разрешить уведомления.'
      : 'Введите пароль редактора, чтобы удалить подписку этого устройства с сервера.';
  $('#pwaPushSubmit').textContent = subscribing ? 'Включить' : 'Отключить';
  const passwordLabel = $('#pwaPushForm label[for="pwaPushPassword"]');
  passwordLabel.hidden = sessionPush;
  $('#pwaPushPassword').hidden = sessionPush;
  $('#pwaPushPassword').required = !sessionPush;
  $('#pwaPushPassword').value = '';
  $('#pwaPushError').hidden = true;
  if (dialog.showModal) dialog.showModal();
  else announce('Браузер не поддерживает окно подтверждения уведомлений.');
  (sessionPush ? $('#pwaPushSubmit') : $('#pwaPushPassword')).focus();
}

function formatLocalDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Дата неизвестна' : date.toLocaleString('ru-RU', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

async function renderLocalHistory() {
  const list = $('#localHistoryList');
  list.replaceChildren();
  if (hasRemoteTreeWriteAccess()) {
    $('#historyTitle').textContent = 'История сайта и устройства';
    $('#historyNote').textContent = 'Журнал сайта загружен из текущего древа. Локальная история хранится отдельно в этом браузере.';
    const serverHeading = document.createElement('h3');
    serverHeading.className = 'local-history-section-title';
    serverHeading.textContent = 'Журнал сайта';
    list.append(serverHeading);
    const serverEntries = parseWaydeanActivity(accountServerActivityJson);
    if (!serverEntries.length) {
      const empty = document.createElement('p');
      empty.className = 'local-data-empty';
      empty.textContent = 'В журнале сайта пока нет записей.';
      list.append(empty);
    } else {
      for (const entry of serverEntries) {
        const row = document.createElement('article'); row.className = 'local-history-row';
        const title = document.createElement('strong'); title.textContent = describeWaydeanActivity(entry);
        const date = document.createElement('time');
        date.dateTime = typeof entry.at === 'string' ? entry.at : '';
        date.textContent = formatLocalDate(entry.at);
        const details = [
          typeof entry.father === 'string' && entry.father ? `Родитель: ${entry.father}` : '',
          entry.type === 'year' && entry.field === 'born' ? 'Дата рождения' : '',
          entry.type === 'year' && entry.field === 'died' ? 'Дата смерти' : ''
        ].filter(Boolean).join(' · ');
        const meta = document.createElement('small'); meta.textContent = details || 'Изменение опубликовано в семейном древе';
        row.append(title, date, meta); list.append(row);
      }
    }
    const localHeading = document.createElement('h3');
    localHeading.className = 'local-history-section-title';
    localHeading.textContent = 'Черновик этого устройства';
    list.append(localHeading);
  } else {
    $('#historyTitle').textContent = 'История локальных действий';
    $('#historyNote').textContent = 'Сохранения черновика и операции с локальными снимками в этом браузере.';
  }
  if (!localTreeDraft) {
    const empty = document.createElement('p'); empty.className = 'local-data-empty'; empty.textContent = 'Локальная история доступна только в рабочей копии на этом компьютере.'; list.append(empty); return;
  }
  try {
    const entries = await listLocalTreeHistory(localDraftKey);
    if (!entries.length) {
      const empty = document.createElement('p'); empty.className = 'local-data-empty'; empty.textContent = hasRemoteTreeWriteAccess()
        ? 'Локальных действий пока нет.'
        : 'История появится после первого локального сохранения или снимка.';
      list.append(empty); return;
    }
    for (const entry of entries) {
      const row = document.createElement('article'); row.className = 'local-history-row';
      const title = document.createElement('strong'); title.textContent = entry.label;
      const date = document.createElement('time'); date.dateTime = entry.createdAt; date.textContent = formatLocalDate(entry.createdAt);
      const meta = document.createElement('small'); meta.textContent = `${entry.personCount ?? records.length} человек${entry.revision ? ` · ревизия ${entry.revision}` : ''}`;
      row.append(title, date, meta); list.append(row);
    }
  } catch (error) {
    const message = document.createElement('p'); message.className = 'local-data-empty is-error'; message.textContent = error?.message || 'Не удалось прочитать локальную историю.'; list.append(message);
  }
}

async function renderLocalBackups() {
  const list = $('#localBackupList');
  const status = $('#localBackupStatus');
  const create = $('#createLocalBackup');
  list.replaceChildren();
  const dirty = hasUncommittedDraft();
  create.disabled = !localTreeDraft || dirty || editStatus === 'saving' || editStatus === 'conflict';
  status.textContent = dirty ? 'Сначала сохраните или отмените несохранённые изменения.' : 'Снимки содержат локальное дерево и отметки фото; сами фотофайлы не входят.';
  if (!localTreeDraft) {
    const empty = document.createElement('p'); empty.className = 'local-data-empty'; empty.textContent = 'Локальные резервные копии доступны только в рабочей копии на этом компьютере.'; list.append(empty); return;
  }
  try {
    const backups = await listLocalTreeBackups(localDraftKey);
    if (!backups.length) {
      const empty = document.createElement('p'); empty.className = 'local-data-empty'; empty.textContent = 'Снимков пока нет. Перед первым сохранением предыдущей версии ещё не существует.'; list.append(empty); return;
    }
    for (const backup of backups) {
      const row = document.createElement('article'); row.className = 'local-backup-row';
      const heading = document.createElement('div'); heading.className = 'local-backup-heading';
      const title = document.createElement('strong'); title.textContent = backup.label;
      const date = document.createElement('time'); date.dateTime = backup.createdAt; date.textContent = formatLocalDate(backup.createdAt);
      heading.append(title, date);
      const details = document.createElement('small'); details.textContent = `${backup.personCount} человек · ${backup.photoCount} отметок фото${backup.pinned ? ' · закреплён' : ''}${backup.safety ? ' · страховочный снимок' : ''}`;
      const actions = document.createElement('div'); actions.className = 'local-backup-actions';
      const restore = document.createElement('button'); restore.type = 'button'; restore.textContent = 'Восстановить'; restore.disabled = dirty || editStatus === 'saving' || editStatus === 'conflict';
      restore.addEventListener('click', () => restoreLocalBackup(backup));
      const pin = document.createElement('button'); pin.type = 'button'; pin.textContent = backup.pinned ? 'Открепить' : 'Закрепить';
      pin.addEventListener('click', () => toggleLocalBackupPin(backup));
      actions.append(restore, pin); row.append(heading, details, actions); list.append(row);
    }
  } catch (error) {
    status.textContent = error?.message || 'Не удалось прочитать локальные снимки.';
  }
}

async function renderAccountBackups() {
  const group = $('#accountBackupGroup');
  const list = $('#accountBackupList');
  const status = $('#accountBackupStatus');
  const create = $('#createAccountBackup');
  if (!group || !list || !status || !create) return;
  group.hidden = !accountPreview;
  if (!accountPreview) return;
  list.replaceChildren();
  const dirty = hasUncommittedDraft();
  const unpublished = hasAccountPublishChanges();
  create.disabled = dirty || unpublished || !accountBaseFingerprint || editStatus === 'saving' || editStatus === 'conflict';
  status.textContent = dirty
    ? 'Сначала сохраните черновик и опубликуйте его или отмените изменения.'
    : editStatus === 'conflict'
      ? 'Обновите текущую версию сайта, прежде чем создавать или восстанавливать снимок.'
      : unpublished
        ? 'Сначала опубликуйте или отмените изменения аккаунтного черновика.'
        : 'Снимки сайта доступны с этого и других устройств после входа в разрешённый аккаунт.';
  try {
    const result = await callWaydeanAdminAction('waydean-admin-backups', {}, accountAdminAccess);
    const backups = parseWaydeanBackups(result.backups);
    if (!backups.length) {
      const empty = document.createElement('p'); empty.className = 'local-data-empty';
      empty.textContent = 'Серверных снимков пока нет.'; list.append(empty); return;
    }
    for (const backup of backups) {
      const row = document.createElement('article'); row.className = 'local-backup-row';
      const heading = document.createElement('div'); heading.className = 'local-backup-heading';
      const title = document.createElement('strong'); title.textContent = backup.label;
      const date = document.createElement('time'); date.dateTime = backup.savedAt; date.textContent = formatLocalDate(backup.savedAt);
      heading.append(title, date);
      const details = document.createElement('small'); details.textContent = `${backup.personCount} человек${backup.pinned ? ' · закреплён на сервере' : ''}`;
      const actions = document.createElement('div'); actions.className = 'local-backup-actions';
      const restore = document.createElement('button'); restore.type = 'button'; restore.textContent = 'Восстановить';
      restore.disabled = dirty || unpublished || !accountBaseFingerprint || editStatus === 'saving' || editStatus === 'conflict';
      restore.addEventListener('click', () => restoreAccountBackup(backup));
      const pin = document.createElement('button'); pin.type = 'button'; pin.textContent = backup.pinned ? 'Открепить' : 'Закрепить';
      pin.disabled = editStatus === 'saving';
      pin.addEventListener('click', () => toggleAccountBackupPin(backup));
      actions.append(restore, pin); row.append(heading, details, actions); list.append(row);
    }
  } catch (error) {
    status.textContent = error?.message || 'Не удалось загрузить серверные снимки.';
  }
}

function renderAccountAdminTools() {
  const panel = $('#accountAdminPanel');
  const state = $('#accountAdminLockState');
  const detail = $('#accountAdminLockDetail');
  const toggle = $('#accountAdminLockToggle');
  panel.hidden = !accountPreview || !accountAdminAccess;
  if (panel.hidden) return;

  if (typeof accountTreeLocked !== 'boolean') {
    state.textContent = 'Статус правок недоступен';
    detail.textContent = 'Обновите страницу и повторите попытку.';
    toggle.textContent = 'Статус не загружен';
    toggle.disabled = true;
    $('#accountAdminPasswordSubmit').disabled = accountAdminPasswordBusy;
    return;
  }

  const presentation = accountLockPresentation(accountTreeLocked, accountTreeLockReason, accountCanToggleLock);
  state.textContent = presentation.state;
  detail.textContent = presentation.detail;
  toggle.textContent = presentation.buttonLabel;
  toggle.disabled = accountAdminLockBusy || !presentation.canToggle;
  $('#accountAdminPasswordSubmit').disabled = accountAdminPasswordBusy;
}

async function toggleAccountTreeLock() {
  if (!accountPreview || !accountAdminAccess || typeof accountTreeLocked !== 'boolean' || !accountCanToggleLock || accountAdminLockBusy) return;
  const nextLocked = !accountTreeLocked;
  const actionLabel = nextLocked ? 'закрыть' : 'разрешить';
  if (!window.confirm(`Вы уверены, что хотите ${actionLabel} правки семейного древа?`)) return;

  const message = $('#accountAdminLockMessage');
  accountAdminLockBusy = true;
  message.textContent = nextLocked ? 'Закрываю правки…' : 'Открываю правки…';
  renderAccountAdminTools();
  try {
    const result = await callWaydeanAdminAction('waydean-admin-lock', {
      locked: nextLocked,
      reason: ''
    }, accountAdminAccess);
    if (typeof result.locked !== 'boolean') throw new Error('Сервер не подтвердил новое состояние правок.');
    accountTreeLocked = result.locked;
    accountTreeLockReason = typeof result.lockedReason === 'string' ? result.lockedReason : '';
    accountCanToggleLock = result.canToggleLock === true;
    message.textContent = result.locked === nextLocked
      ? (result.locked ? 'Правки закрыты для семейного входа.' : 'Правки снова разрешены.')
      : 'Правки остаются ограничены тарифом или состоянием дерева.';
    announce(result.locked ? 'Правки семейного древа закрыты.' : 'Правки семейного древа разрешены.');
  } catch (error) {
    message.textContent = error?.message || 'Не удалось изменить доступ к правкам.';
  } finally {
    accountAdminLockBusy = false;
    renderAccountAdminTools();
  }
}

async function changeAccountFamilyPassword(event) {
  event.preventDefault();
  if (!accountPreview || !accountAdminAccess || accountAdminPasswordBusy) return;
  const password = $('#accountAdminNewPassword').value;
  const confirmation = $('#accountAdminPasswordConfirm').value;
  const message = $('#accountAdminPasswordMessage');
  const validation = validateFamilyPasswordChange(password, confirmation);
  if (!validation.ok) {
    message.textContent = validation.error;
    return;
  }
  if (!window.confirm('Сменить пароль семейного входа? Всем, кто входит в старое древо, понадобится новый пароль.')) return;

  accountAdminPasswordBusy = true;
  message.textContent = 'Обновляю семейный пароль…';
  renderAccountAdminTools();
  try {
    const result = await callWaydeanAdminAction('waydean-admin-password', {
      newPassword: validation.normalizedPassword
    }, accountAdminAccess);
    if (result.passwordChanged !== true) throw new Error('Сервер не подтвердил смену пароля.');
    $('#accountAdminPasswordForm').reset();
    $('#accountAdminPasswordDialog').close();
    announce('Пароль семейного входа изменён.');
  } catch (error) {
    message.textContent = error?.message || 'Не удалось изменить семейный пароль.';
  } finally {
    accountAdminPasswordBusy = false;
    renderAccountAdminTools();
  }
}

async function createAccountBackup() {
  if (!accountPreview || hasUncommittedDraft() || hasAccountPublishChanges() || !accountBaseFingerprint || editStatus === 'saving' || editStatus === 'conflict') {
    await renderAccountBackups();
    return;
  }
  const create = $('#createAccountBackup');
  const status = $('#accountBackupStatus');
  create.disabled = true;
  status.textContent = 'Создаю снимок древа на сайте…';
  try {
    const label = `Waydean · ${new Date().toLocaleString('ru-RU')}`;
    await callWaydeanAdminAction('waydean-admin-snapshot', { label }, accountAdminAccess);
    await Promise.all([renderAccountBackups(), renderLocalHistory()]);
    status.textContent = 'Серверный снимок создан. Он доступен после входа в аккаунт на другом устройстве.';
    announce('Снимок древа сохранён на сайте.');
  } catch (error) {
    status.textContent = error?.message || 'Не удалось создать серверный снимок.';
    create.disabled = false;
  }
}

async function toggleAccountBackupPin(backup) {
  const status = $('#accountBackupStatus');
  status.textContent = backup.pinned ? 'Открепляю снимок на сервере…' : 'Закрепляю снимок на сервере…';
  try {
    await callWaydeanAdminAction('waydean-admin-pin-backup', {
      backup: backup.name,
      pinned: !backup.pinned
    }, accountAdminAccess);
    await renderAccountBackups();
    status.textContent = backup.pinned ? 'Снимок откреплён на сервере.' : 'Снимок закреплён на сервере.';
    announce(backup.pinned ? 'Снимок сайта откреплён.' : 'Снимок сайта закреплён.');
  } catch (error) {
    status.textContent = error?.message || 'Не удалось изменить закрепление снимка.';
  }
}

async function restoreAccountBackup(backup) {
  if (!accountPreview || hasUncommittedDraft() || hasAccountPublishChanges() || !accountBaseFingerprint || editStatus === 'saving' || editStatus === 'conflict') {
    await renderAccountBackups();
    return;
  }
  const confirmed = window.confirm(`Восстановить серверное древо из снимка «${backup.label}» от ${formatLocalDate(backup.savedAt)}? Текущая версия будет автоматически сохранена отдельным снимком перед восстановлением.`);
  if (!confirmed) return;
  const status = $('#accountBackupStatus');
  status.textContent = 'Проверяю версию сайта и восстанавливаю снимок…';
  let serverRestoreCommitted = false;
  try {
    const restored = await callWaydeanAdminAction('waydean-admin-restore', {
      backup: backup.name,
      expectedFingerprint: accountBaseFingerprint,
      expectedActivityJson: accountBaseActivityJson
    }, accountAdminAccess);
    serverRestoreCommitted = true;
    const root = JSON.parse(restored.treeJson);
    flattenTree(root);
    accountServerTreeJson = restored.treeJson;
    accountServerActivityJson = restored.activityJson || '[]';
    accountServerFingerprint = restored.fingerprint;
    accountBaseTree = cloneTree(root);
    accountBaseFingerprint = restored.fingerprint;
    accountBaseActivityJson = accountServerActivityJson;
    accountPublishConflict = null;
    sourceFixtureRoot = cloneTree(root);
    fixtureRoot = cloneTree(root);
    originalFixtureRoot = cloneTree(root);
    pendingLocalPhotoWrites.clear(); pendingLocalPhotoDeletes.clear();
    rawDraftDirty = false; editStatus = 'saved';
    let localPersistenceError = '';
    try {
      const stored = await saveLocalTreeDraft(localDraftKey, fixtureRoot, localDraftRevision, {}, accountDraftMetadata());
      localDraftRevision = stored.revision;
      localDraftPersistenceError = '';
    } catch (error) {
      editStatus = 'error';
      localDraftPersistenceError = error?.message || 'Не удалось обновить локальный черновик.';
      localPersistenceError = localDraftPersistenceError;
    }
    await restoreLocalPhotoUrls();
    for (const id of ['minGeneration', 'maxGeneration']) document.getElementById(id).replaceChildren();
    populateGenerationFilters(); resetGenerationFilters(); refreshEditableModel();
    if (!byId.has(selectedId)) selectedId = records[0]?.id ?? null;
    renderProfile();
    await Promise.all([renderAccountBackups(), renderLocalBackups(), renderLocalHistory()]);
    status.textContent = localPersistenceError
      ? `Снимок восстановлен на сайте, но локальную копию не удалось обновить: ${localPersistenceError}`
      : 'Снимок восстановлен на сайте. Текущая версия сохранена в отдельном серверном снимке.';
    announce('Серверная копия восстановлена. Текущая версия сохранена отдельно.');
  } catch (error) {
    if (error?.code === 'WAYDEAN_PUBLISH_CONFLICT') {
      accountPublishConflict = error.details || null;
      accountServerTreeJson = error.details?.serverTreeJson || accountServerTreeJson;
      accountServerActivityJson = error.details?.serverActivityJson || accountServerActivityJson;
      accountServerFingerprint = error.details?.serverFingerprint || accountServerFingerprint;
      editStatus = 'conflict';
      localDraftPersistenceError = 'Сайт изменился после загрузки. Ваш локальный черновик сохранён; загрузите текущую версию сайта перед повтором.';
      renderProfile(currentProfileTab);
    }
    status.textContent = serverRestoreCommitted
      ? `Снимок уже восстановлен на сайте, но локальная копия или экран не обновились: ${error?.message || 'повторите загрузку страницы.'}`
      : error?.message || 'Не удалось восстановить серверный снимок.';
    await renderAccountBackups();
  }
}

async function makeLocalBackup() {
  if (!localTreeDraft || hasUncommittedDraft() || editStatus === 'saving' || editStatus === 'conflict') {
    await renderLocalBackups();
    return;
  }
  const create = $('#createLocalBackup');
  const status = $('#localBackupStatus');
  create.disabled = true;
  status.textContent = 'Создаю снимок локального дерева…';
  try {
    await createLocalTreeBackup(localDraftKey, editableDraftRoot(), localDraftRevision);
    status.textContent = 'Локальный снимок создан.';
    await Promise.all([renderLocalBackups(), renderLocalHistory()]);
    announce('Создан локальный снимок. Он хранится только в этом браузере.');
  } catch (error) {
    status.textContent = error?.message || 'Не удалось создать локальный снимок.';
    create.disabled = false;
  }
}

async function toggleLocalBackupPin(backup) {
  try {
    await setLocalTreeBackupPinned(localDraftKey, backup.id, !backup.pinned);
    await Promise.all([renderLocalBackups(), renderLocalHistory()]);
    announce(backup.pinned ? 'Снимок откреплён.' : 'Снимок закреплён.');
  } catch (error) {
    $('#localBackupStatus').textContent = error?.message || 'Не удалось изменить снимок.';
  }
}

async function restoreLocalBackup(backup) {
  if (!localTreeDraft || hasUncommittedDraft() || editStatus === 'saving' || editStatus === 'conflict') {
    await renderLocalBackups();
    return;
  }
  const confirmed = window.confirm(`Восстановить локальное дерево из снимка «${backup.label}» от ${formatLocalDate(backup.createdAt)}? Текущее сохранённое дерево автоматически останется в снимках. Фотофайлы из этой копии не восстанавливаются.`);
  if (!confirmed) return;
  const status = $('#localBackupStatus');
  status.textContent = 'Восстанавливаю локальную копию…';
  try {
    const result = await restoreLocalTreeBackup(localDraftKey, backup.id, localDraftRevision);
    fixtureRoot = cloneTree(result.tree);
    originalFixtureRoot = cloneTree(result.tree);
    localDraftRevision = result.revision;
    editStatus = 'saved'; rawDraftDirty = false;
    pendingLocalPhotoWrites.clear(); pendingLocalPhotoDeletes.clear();
    await restoreLocalPhotoUrls();
    for (const id of ['minGeneration', 'maxGeneration']) document.getElementById(id).replaceChildren();
    populateGenerationFilters();
    resetGenerationFilters();
    refreshEditableModel();
    if (!byId.has(selectedId)) selectedId = records[0]?.id ?? null;
    renderProfile();
    await Promise.all([renderLocalBackups(), renderLocalHistory()]);
    status.textContent = 'Снимок восстановлен. Текущая версия сохранена автоматически.';
    announce('Локальный снимок восстановлен. Текущая версия осталась в списке снимков.');
  } catch (error) {
    editStatus = error?.code === 'LOCAL_DRAFT_CONFLICT' ? 'conflict' : 'error';
    localDraftPersistenceError = error?.message || 'Не удалось восстановить локальный снимок.';
    renderProfile(currentProfileTab);
    status.textContent = localDraftPersistenceError;
  }
}

function startHijriYearPulse() {
  window.setInterval(() => document.body.classList.toggle('years-hijri'), 3000);
}

async function shareLocalPreview() {
  const localPreview = isLoopbackHost(location.hostname);
  const payload = buildTreeSharePayload({
    href: location.href,
    title: $('.brand strong')?.textContent || 'WAYDEAN',
    localPreview,
    treeDir: activeTreeDir
  });
  try {
    const result = await shareTreeLink({
      payload,
      share: typeof navigator.share === 'function' ? navigator.share.bind(navigator) : null,
      copy: async text => {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          return;
        }
        const field = document.createElement('textarea');
        field.value = text;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.append(field);
      field.select();
      let copied = false;
      try { copied = document.execCommand('copy'); }
      finally { field.remove(); }
      if (!copied) throw new Error('Clipboard copy was rejected.');
      }
    });
    if (result === 'copied') {
      announce(localPreview
        ? 'Скопирована ссылка на локальный просмотр. Она работает только там, где доступен этот компьютер.'
        : 'Ссылка на семейное древо скопирована.');
    }
  } catch {
    window.prompt(
      localPreview ? 'Скопируйте ссылку на локальный просмотр:' : 'Скопируйте ссылку на семейное древо:',
      `${payload.text}\n${payload.url}`
    );
  }
}

function reloadPreviewPage() {
  if (editStatus === 'saving') {
    announce('Идёт сохранение. Дождитесь его завершения и обновите страницу ещё раз.');
    return;
  }
  if (hasUncommittedDraft() && !window.confirm('Есть несохранённые изменения. Обновить страницу и потерять их?')) return;
  allowUnsavedExit = true;
  window.location.replace(buildPreviewReloadUrl(location.href, Date.now()));
}

function syncModeButtons(activeMode = mode) {
  $$('.rail-action[data-mode],.mobile-nav [data-mode]').forEach(button => {
    const active = button.dataset.mode === activeMode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $$('.nav-item[data-nav="tree"],.mobile-nav [data-nav="tree"]').forEach(button => {
    button.classList.toggle('active', activeMode === 'all-tree');
  });
  $$('.nav-item[data-nav="people"],.mobile-nav [data-nav="people"]').forEach(button => {
    button.classList.remove('active');
  });
}

function resetGenerationFilters() {
  filters = { min: 1, max: fullDataDepth, photosOnly: false };
  $('#minGeneration').value = '1';
  $('#maxGeneration').value = String(fullDataDepth);
  $('#photosOnly').checked = false;
}

// Keep motion on the visual layers only: the camera, layout, and hit testing
// are controlled by the existing tree renderer. Cancel stale effects on repeat.
const drewoMotionAnimations = new WeakMap();
function animateTreeLayer(element, fromOpacity = 0.72, duration = 220) {
  if (!element || typeof element.animate !== 'function') return;
  drewoMotionAnimations.get(element)?.cancel();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const animation = element.animate(
    [{ opacity: fromOpacity }, { opacity: 1 }],
    { duration, easing: 'cubic-bezier(.2,.75,.25,1)' }
  );
  drewoMotionAnimations.set(element, animation);
  animation.onfinish = () => {
    if (drewoMotionAnimations.get(element) === animation) drewoMotionAnimations.delete(element);
  };
}

function setMode(next, announceMode = true) {
  masterMobileOverview = false;
  if (next === 'path' && (!myPersonId || !byId.has(myPersonId))) {
    openPopover(ui.search);
    $('#searchInput').focus({ preventScroll: true });
    announce('Сначала выберите человека и отметьте его в профиле как себя.');
    return;
  }
  if (next === 'all-tree') resetGenerationFilters();
  mode = next;
  if (next === 'path') {
    selectedId = myPersonId;
    resetGenerationFilters();
  }
  const nextUrl = previewUrlForMode(location.href, next);
  if (nextUrl) history.replaceState(history.state, '', nextUrl);
  contextAnchorId = next === 'path' ? myPersonId : selectedId;
  ui.app.classList.remove('profile-open');
  closePopovers();
  syncModeButtons(next);
  drawTree();
  fitTree();
  animateTreeLayer(ui.nodes, 0.65, 240);
  animateTreeLayer(ui.lines, 0.65, 240);
  syncWhoAmIButton();
  const labels = { path: 'Подсвечен путь от старшего известного предка.', branch: 'Показана выбранная ветвь.', all: 'Показаны ближайшие три поколения.', 'all-tree': 'Всё дерево доступно. Мини-карта поможет перейти к другим ветвям.' };
  if (announceMode) announce(labels[next] || labels.all);
}

function updateSearch(value) {
  const q = value.trim().toLocaleLowerCase('ru');
  const nameQuery = q.replace(/1/g, 'i');
  const found = records.filter(person => {
    const name = String(person.name ?? '').toLocaleLowerCase('ru');
    const teip = String(person.teip ?? '').trim().toLocaleLowerCase('ru');
    const years = `${person.born ?? ''} ${person.died ?? ''}`.toLocaleLowerCase('ru');
    return !q || name.includes(nameQuery) || years.includes(q) || teip.includes(q);
  });
  const list = $('#searchResults');
  list.replaceChildren();
  if (!found.length) {
    const empty = document.createElement('p'); empty.className = 'empty-search'; empty.textContent = q ? `По запросу «${value}» никого не найдено.` : 'Введи имя, год или тейп.'; list.append(empty); return;
  }
  const shown = found.slice(0, 35);
  for (const person of shown) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'search-result';
    button.append(createAvatar(person, 'search-avatar'));
    const copy = document.createElement('span'); copy.className = 'result-copy';
    const name = document.createElement('strong'); name.textContent = person.name;
    const meta = document.createElement('small'); meta.textContent = `${formatYears(person)} · поколение ${person.generation}`;
    copy.append(name, meta); button.append(copy);
    const teip = String(person.teip ?? '').trim();
    if (teip) {
      const teipLabel = document.createElement('small');
      teipLabel.className = 'result-teip';
      teipLabel.textContent = `Тейп: ${teip}`;
      teipLabel.title = teipLabel.textContent;
      copy.append(teipLabel);
    }
    const arrow = document.createElement('span'); arrow.className = 'result-arrow'; arrow.append(editorIcon('chevron-right')); button.append(arrow);
    button.addEventListener('click', () => selectPerson(person.id));
    list.append(button);
  }
  if (found.length > shown.length) {
    const more = document.createElement('p'); more.className = 'result-count'; more.textContent = `Показаны первые ${shown.length} из ${found.length} совпадений.`; list.append(more);
  }
}

function updateStats() {
  const generations = Math.max(...records.map(person => person.generation));
  const branches = childrenById.get(records[0]?.id)?.length || 0;
  const photos = records.filter(hasDisplayPhoto).length;
  $('#statsGrid').replaceChildren();
  for (const [value, label] of [
    [records.length, 'человек'],
    [generations, russianPlural(generations, 'поколение', 'поколения', 'поколений')],
    [branches, 'линии первого уровня'],
    [photos, 'фотографий']
  ]) {
    const card = document.createElement('div'); card.className = 'stat-card';
    const number = document.createElement('strong'); number.textContent = String(value);
    const caption = document.createElement('small'); caption.textContent = label;
    card.append(number, caption); $('#statsGrid').append(card);
  }
  if (familyPreview && familySessionTokenMemory && !demoMode) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'branch-button';
    button.textContent = 'Мой род в атласе';
    button.onclick = async () => {
      try {
        const {prepareFamilyView} = await import('../atlas/family-view.mjs?v=4');
        prepareFamilyView(activeTreeDir,records);
        location.assign('/atlas/#/family');
      } catch { announce('Не удалось открыть семейную карту в этой вкладке'); }
    };
    $('#statsGrid').append(button);
  }
  const visibleCount = ui.nodes.querySelectorAll('.person-node').length;
  const earliest = records.reduce((first, person) => person.born > 0 && (!first || person.born < first.born) ? person : first, null);
  const dateNote = earliest ? ` Самая ранняя известная дата рождения — ${earliest.born}, ${earliest.name}.` : '';
  $('#statsNote').textContent = `На схеме сейчас ${russianCount(visibleCount, 'человек', 'человека', 'человек')}.` + dateNote;
}

function updateMiniViewport() {
  if (!currentCameraLayout || !ui.miniSvg.querySelector('.mini-dot')) return;
  const frame = miniMapViewport({
    graphWidth: ui.graph.offsetWidth, graphHeight: ui.graph.offsetHeight, zoom,
    scrollLeft: ui.viewport.scrollLeft, scrollTop: ui.viewport.scrollTop,
    viewWidth: ui.viewport.clientWidth, viewHeight: ui.viewport.clientHeight,
    offsetX: currentCameraLayout.offsetX, offsetY: currentCameraLayout.offsetY
  });
  let rect = ui.miniSvg.querySelector('.mini-window');
  if (!rect) {
    rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('class', 'mini-window');
    ui.miniSvg.append(rect);
  }
  for (const key of ['x', 'y', 'width', 'height']) rect.setAttribute(key, String(frame[key]));
}

function miniPoint(clientX, clientY) {
  const point = ui.miniSvg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  return point.matrixTransform(ui.miniSvg.getScreenCTM().inverse());
}

function moveFromMiniMap(clientX, clientY) {
  if (!currentCameraLayout || !ui.miniSvg.querySelector('.mini-dot')) return;
  const point = miniPoint(clientX, clientY);
  const target = miniMapScrollTarget({
    miniX: point.x, miniY: point.y,
    graphWidth: ui.graph.offsetWidth, graphHeight: ui.graph.offsetHeight, zoom,
    viewWidth: ui.viewport.clientWidth, viewHeight: ui.viewport.clientHeight,
    offsetX: currentCameraLayout.offsetX, offsetY: currentCameraLayout.offsetY
  });
  ui.viewport.scrollTo({ left: target.left, top: target.top, behavior: 'instant' });
  scheduleMiniViewportUpdate();
}

function populateGenerationFilters() {
  const max = Math.max(...records.map(person => person.generation));
  for (const id of ['minGeneration','maxGeneration']) {
    const select = document.getElementById(id);
    for (let generation = 1; generation <= max; generation++) {
      const option = document.createElement('option'); option.value = String(generation); option.textContent = String(generation); select.append(option);
    }
  }
  $('#maxGeneration').value = String(max);
  filters.max = max;
}

function bindControls() {
  bindPhotoCropControls();
  ui.personSheetClose.addEventListener('click', closePersonSheet);
  ui.personSheet.addEventListener('close', () => {
    const hadPerson = Boolean(personSheetId);
    resetCameraGestureState();
    if (personSheetId) suppressNextPersonClick(personSheetId);
    personSheetId = null;
    if (hadPerson) renderProfile(currentProfileTab);
  });
  ui.personSheet.addEventListener('click', event => { if (event.target === ui.personSheet) closePersonSheet(); });
  ui.photoLightboxClose.addEventListener('click', closePhotoLightbox);
  ui.photoLightbox.addEventListener('cancel', event => { event.preventDefault(); closePhotoLightbox(); });
  ui.photoLightbox.addEventListener('click', event => { if (event.target === ui.photoLightbox) closePhotoLightbox(); });
  ui.miniMapToggle.addEventListener('click', () => {
    setMiniMapCollapsed(!ui.miniMap.classList.contains('collapsed'));
  });
  ui.railToggle.addEventListener('click', () => {
    const collapsed = !ui.profile.parentElement.classList.contains('rail-hidden');
    setRailCollapsed(collapsed, { persist: true });
  });
  ui.profileReopen.addEventListener('click', () => setProfileCollapsed(false));
  ui.mobileSelected.addEventListener('click', () => {
    setProfileCollapsed(false);
    ui.app.classList.add('profile-open');
    closePopovers();
    ui.profile.querySelector('.profile-close')?.focus();
  });
  ui.mobileSearch.addEventListener('click', () => {
    ui.app.classList.remove('profile-open');
    openPopover(ui.search);
  });
  $('#searchOpen').addEventListener('click', () => openPopover(ui.search));
  $('#railSearch').addEventListener('click', () => openPopover(ui.search));
  $('#searchInput').addEventListener('input', event => updateSearch(event.target.value));
  $('#filtersOpen').addEventListener('click', () => openPopover(ui.filters));
  $('#moreFilters').addEventListener('click', () => openPopover(ui.filters));
  $('#mobileFilters').addEventListener('click', () => openPopover(ui.filters));
  $('#mobileWhoAmI').addEventListener('click', () => $('#whoAmI').click());
  $('#statsOpen').addEventListener('click', () => openPopover(ui.stats));
  $('#railStats').addEventListener('click', () => openPopover(ui.stats));
  $('#moreStats').addEventListener('click', () => openPopover(ui.stats));
  $('#moreOpen').addEventListener('click', () => openPopover(ui.more));
  $('#mobileMore').addEventListener('click', () => openPopover(ui.more));
  $('#familyLogout').addEventListener('click', () => void leaveEditorAccount(false));
  $('#switchAccount').addEventListener('click', () => void leaveEditorAccount(true));
  $('#morePwa').addEventListener('click', () => { openPopover(ui.pwa); renderPwaStatus(); });
  $('#pwaInstall').addEventListener('click', async () => {
    try {
      const result = await pwaController.install();
      if (result === 'accepted' || result === 'installed') announce('Waydean добавлен на устройство.');
      else if (result === 'dismissed') announce('Установка отменена.');
      else announce(pwaController.getState().installInstructions);
      renderPwaStatus();
    } catch (error) {
      announce(error?.message || 'Не удалось установить Waydean.');
    }
  });
  $('#pwaNotificationEnable').addEventListener('click', async () => {
    try {
      const permission = await pwaController.requestNotificationPermission();
      announce(permission === 'granted'
        ? 'Разрешение получено. Теперь можно отправить тестовое уведомление.'
        : permission === 'denied'
          ? 'Уведомления запрещены в настройках браузера.'
          : 'Браузер не поддерживает уведомления.');
      renderPwaStatus();
    } catch (error) {
      announce(error?.message || 'Не удалось запросить разрешение на уведомления.');
    }
  });
  $('#pwaNotificationTest').addEventListener('click', async () => {
    try {
      await pwaController.sendTestNotification();
      announce('Отправлено тестовое уведомление на это устройство.');
    } catch (error) {
      announce(error?.message || 'Не удалось отправить тестовое уведомление.');
    }
  });
  $('#pwaServerPushEnable').addEventListener('click', () => openPwaPushDialog('subscribe'));
  $('#pwaServerPushDisable').addEventListener('click', () => openPwaPushDialog('unsubscribe'));
  $('#pwaPushCancel').addEventListener('click', () => $('#pwaPushDialog').close());
  $('#pwaPushClose').addEventListener('click', () => $('#pwaPushDialog').close());
  $('#pwaPushForm').addEventListener('submit', async event => {
    event.preventDefault();
    const submit = $('#pwaPushSubmit');
    const error = $('#pwaPushError');
    const password = $('#pwaPushPassword').value;
    submit.disabled = true;
    $('#pwaPushCancel').disabled = true;
    $('#pwaPushClose').disabled = true;
    error.hidden = true;
    try {
      if (pwaPushAction === 'subscribe') await pwaController.subscribeServerPush(password, activeTreeDir);
      else await pwaController.unsubscribeServerPush(password, activeTreeDir);
      $('#pwaPushDialog').close();
      announce(pwaPushAction === 'subscribe' ? 'Push-уведомления включены для этого устройства.' : 'Push-уведомления отключены для этого устройства.');
      renderPwaStatus();
    } catch (failure) {
      error.textContent = failure?.message || 'Не удалось изменить подписку.';
      error.hidden = false;
    } finally {
      submit.disabled = false;
      $('#pwaPushCancel').disabled = false;
      $('#pwaPushClose').disabled = false;
    }
  });
  $('#moreRefresh').addEventListener('click', reloadPreviewPage);
  $('#moreHistory').addEventListener('click', () => { openPopover(ui.history); renderLocalHistory(); });
  $('#moreBackups').addEventListener('click', () => { openPopover(ui.backups); renderLocalBackups(); renderAccountBackups(); });
  $('#accountAdminLockToggle').addEventListener('click', toggleAccountTreeLock);
  $('#accountAdminPasswordOpen').addEventListener('click', () => {
    if (!accountPreview || !accountAdminAccess) return;
    const dialog = $('#accountAdminPasswordDialog');
    $('#accountAdminPasswordForm').reset();
    $('#accountAdminPasswordMessage').textContent = '';
    dialog.showModal();
    $('#accountAdminNewPassword').focus();
  });
  $('#accountAdminPasswordCancel').addEventListener('click', () => $('#accountAdminPasswordDialog').close());
  $('#accountAdminPasswordClose').addEventListener('click', () => $('#accountAdminPasswordDialog').close());
  $('#accountAdminPasswordDialog').addEventListener('close', () => {
    $('#accountAdminPasswordForm').reset();
    $('#accountAdminPasswordMessage').textContent = '';
  });
  $('#accountAdminPasswordForm').addEventListener('submit', changeAccountFamilyPassword);
  $('#createLocalBackup').addEventListener('click', makeLocalBackup);
  $('#createAccountBackup').addEventListener('click', createAccountBackup);
  $('#moreTreesCabinet').addEventListener('click', () => window.location.assign(new URL('../trees/', location.href)));
  $('#openCurrentTree').addEventListener('click', () => {
    const legacyUrl = new URL(`../${activeTreeDir}/legacy.html`, location.href);
    window.location.assign(legacyUrl.href);
  });
  $('#shareOpen').addEventListener('click', shareLocalPreview);
  $('#printOpen').addEventListener('click', openPrintStudio);
  $('#moreExport').addEventListener('click', openPrintStudio);
  $('#moreVideo').addEventListener('click', openVideoStudio);
  $$('.popover [data-close]').forEach(button => button.addEventListener('click', closePopovers));
  ui.backdrop.addEventListener('click', closePopovers);
  $$('.nav-item[data-mode],.more-item[data-mode],.rail-action[data-mode],.mobile-nav [data-mode]').forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
  $('#showFullTree').addEventListener('click', () => setMode('all-tree'));
  $$('.nav-item[data-nav],.mobile-nav [data-nav]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.nav === 'tree') setMode('all-tree');
    if (button.dataset.nav === 'people') openPopover(ui.search);
  }));
  $('#applyFilters').addEventListener('click', () => {
    masterMobileOverview = false;
    const previousSelectedId = selectedId;
    filters = { min: Number($('#minGeneration').value), max: Number($('#maxGeneration').value), photosOnly: $('#photosOnly').checked };
    const womenChanged = showWomen !== $('#showWomen').checked;
    setWomenVisibility($('#showWomen').checked);
    let pathFiltersAdjusted = false;
    if (mode === 'path' && myPersonId) {
      const pathPeople = ancestors(myPersonId).map(id => byId.get(id)).filter(Boolean);
      if (pathPeople.length) {
        const firstGeneration = Math.min(...pathPeople.map(person => person.generation));
        const lastGeneration = Math.max(...pathPeople.map(person => person.generation));
        const requested = filters;
        filters = {
          min: Math.min(filters.min, firstGeneration),
          max: Math.max(filters.max, lastGeneration),
          photosOnly: false
        };
        pathFiltersAdjusted = filters.min !== requested.min || filters.max !== requested.max || requested.photosOnly;
        $('#minGeneration').value = String(filters.min);
        $('#maxGeneration').value = String(filters.max);
        $('#photosOnly').checked = false;
      }
    }
    selectedId = fallbackSelectedPersonId(selectedId, currentRecords());
    closePopovers();
    if (selectedId !== previousSelectedId) renderProfile();
    drawTree(); fitTree();
    if (selectedId !== previousSelectedId) announce('Выбранный человек скрыт фильтром. Выбрана первая карточка в результатах.');
    else if (pathFiltersAdjusted) announce('Фильтры скорректированы, чтобы показать всю линию предков.');
    else if (womenChanged) announce(showWomen ? 'Показаны все женщины и их ветви.' : 'Женщины и их ветви скрыты только из вида. Данные дерева сохранены.');
  });
  $('#resetFilters').addEventListener('click', () => {
    masterMobileOverview = false;
    resetGenerationFilters();
    closePopovers(); drawTree(); fitTree();
  });
  $('#emptyReset').addEventListener('click', () => $('#resetFilters').click());
  $('#zoomIn').addEventListener('click', () => setZoom(zoom + 0.1));
  $('#zoomOut').addEventListener('click', () => setZoom(zoom - 0.1));
  $('#fitTree').addEventListener('click', fitTree);
  $('#whoAmI').addEventListener('click', () => {
    if (myPersonId && byId.has(myPersonId)) {
      setMode(mode === 'path' ? 'all-tree' : 'path');
      return;
    }
    openPopover(ui.search);
    $('#searchInput').focus({ preventScroll: true });
    announce('Выберите человека, откройте его карточку и нажмите «Отметить как меня».');
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (ui.personSheet.open || ui.photoCrop.open || ui.photoLightbox.open) return;
    if (ui.app.classList.contains('profile-open')) {
      ui.app.classList.remove('profile-open');
      ui.mobileSelected.focus();
    }
    closePopovers();
  });
  ui.viewport.addEventListener('scroll', scheduleMiniViewportUpdate, { passive: true });
  window.addEventListener('resize', () => {
    const nextMetrics = nodeMetrics();
    if (nextMetrics.width !== lastNodeMetrics?.width || nextMetrics.height !== lastNodeMetrics?.height) {
      drawTree();
      fitTree();
    } else {
      syncCameraLayout();
      centerVisiblePerson();
    }
    scheduleMiniViewportUpdate();
  });
  bindCameraGestures();
}

function initialRailCollapsed() {
  try {
    const preference = localStorage.getItem(railPreferenceKey);
    if (preference === 'open') return false;
    if (preference === 'collapsed') return true;
  } catch {
    // Private browsing or storage restrictions should not block the preview.
  }
  return window.matchMedia('(min-width: 701px)').matches;
}

function setRailCollapsed(collapsed, { persist = false } = {}) {
  ui.profile.parentElement.classList.toggle('rail-hidden', collapsed);
  ui.railToggle.setAttribute('aria-expanded', String(!collapsed));
  ui.railToggle.setAttribute('aria-label', collapsed ? 'Показать панель действий' : 'Скрыть панель действий');
  ui.railToggle.title = collapsed ? 'Показать панель действий' : 'Скрыть панель действий';
  if (!persist) return;
  try {
    localStorage.setItem(railPreferenceKey, collapsed ? 'collapsed' : 'open');
  } catch {
    // The panel remains usable for this session if storage is unavailable.
  }
}

function setMiniMapCollapsed(collapsed) {
  ui.miniMap.classList.toggle('collapsed', collapsed);
  ui.miniMapToggle.setAttribute('aria-expanded', String(!collapsed));
  ui.miniMapToggle.setAttribute('aria-label', `${collapsed ? 'Развернуть' : 'Свернуть'} мини-карту`);
  ui.miniMapToggle.title = `${collapsed ? 'Развернуть' : 'Свернуть'} мини-карту`;
}

function bindCameraGestures() {
  ui.viewport.addEventListener('touchmove', preventNativeTouchScroll, { passive: false });
  let miniDrag = null;
  ui.miniSvg.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    markCameraMoving();
    miniDrag = event.pointerId;
    ui.miniSvg.setPointerCapture(event.pointerId);
    moveFromMiniMap(event.clientX, event.clientY);
    event.preventDefault();
  });
  ui.miniSvg.addEventListener('pointermove', event => {
    if (miniDrag === event.pointerId) {
      markCameraMoving();
      moveFromMiniMap(event.clientX, event.clientY);
    }
  });
  const endMiniDrag = event => {
    if (miniDrag !== event.pointerId) return;
    miniDrag = null;
    markCameraMoving();
    if (ui.miniSvg.hasPointerCapture(event.pointerId)) ui.miniSvg.releasePointerCapture(event.pointerId);
  };
  ui.miniSvg.addEventListener('pointerup', endMiniDrag);
  ui.miniSvg.addEventListener('pointercancel', endMiniDrag);
  ui.miniSvg.addEventListener('keydown', event => {
    const delta = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0],
      ArrowUp: [0, -1], ArrowDown: [0, 1]
    }[event.key];
    if (!delta) return;
    event.preventDefault();
    markCameraMoving();
    ui.viewport.scrollBy({
      left: delta[0] * Math.max(48, ui.viewport.clientWidth * 0.18),
      top: delta[1] * Math.max(48, ui.viewport.clientHeight * 0.18),
      behavior: 'instant'
    });
  });

  const pointers = new Map();
  let pinchStart = null;
  const pinchUpdates = createLatestFrameCoalescer(requestAnimationFrame, update => {
    const origin = update.origin;
    setZoom(
      update.nextZoom,
      update.anchorX,
      update.anchorY,
      origin.anchorX,
      origin.anchorY,
      origin
    );
  });
  const pair = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  const beginPinch = () => {
    if (pointers.size < 2) return;
    for (const pointer of pointers.values()) {
      clearTimeout(pointer.longPressTimer);
      pointer.longPressTimer = 0;
      clearReparentDrag(pointer);
      pointer.reparentDragging = false;
      pointer.dragging = true;
    }
    markCameraMoving();
    const start = pair();
    const bounds = ui.viewport.getBoundingClientRect();
    pinchStart = {
      distance: Math.max(1, start.distance),
      zoom,
      scrollLeft: ui.viewport.scrollLeft,
      scrollTop: ui.viewport.scrollTop,
      anchorX: start.x - bounds.left,
      anchorY: start.y - bounds.top,
      boundsLeft: bounds.left,
      boundsTop: bounds.top,
      dimensions: {
        viewWidth: ui.viewport.clientWidth,
        viewHeight: ui.viewport.clientHeight,
        graphWidth: ui.graph.offsetWidth,
        graphHeight: ui.graph.offsetHeight
      },
      layout: { ...currentCameraLayout }
    };
  };
  const cancelLongPress = pointer => {
    clearTimeout(pointer?.longPressTimer);
    if (pointer) pointer.longPressTimer = 0;
  };
  const clearReparentDrag = pointer => {
    pointer?.ghost?.remove();
    pointer?.sourceNode?.classList.remove('reparent-source');
    pointer?.sourceNode?.classList.remove('reparent-drop-target', 'reparent-drop-invalid');
    document.querySelectorAll('.person-node.reparent-drop-target,.person-node.reparent-drop-invalid')
      .forEach(node => node.classList.remove('reparent-drop-target', 'reparent-drop-invalid'));
    if (pointer) { pointer.ghost = null; pointer.dropTargetId = null; }
  };
  resetCameraGestureState = () => {
    for (const [pointerId, pointer] of pointers) {
      cancelLongPress(pointer);
      clearReparentDrag(pointer);
      if (pointer.personId && (pointer.longPressFired || pointer.dragging || pointer.reparentDragging)) {
        suppressNextPersonClick(pointer.personId);
      }
      try {
        if (pointer.captureTarget?.hasPointerCapture(pointerId)) pointer.captureTarget.releasePointerCapture(pointerId);
      } catch { /* The browser may already have canceled this pointer. */ }
    }
    pointers.clear();
    pinchStart = null;
    ui.viewport.classList.remove('camera-panning');
  };
  const startReparentDrag = (pointer, clientX, clientY) => {
    const sourceNode = pointer.captureTarget;
    if (!sourceNode?.isConnected) return;
    const bounds = sourceNode.getBoundingClientRect();
    const ghost = sourceNode.cloneNode(true);
    ghost.classList.remove('selected', 'reparent-draggable');
    ghost.classList.add('person-reparent-ghost');
    ghost.style.left = `${clientX}px`;
    ghost.style.top = `${clientY}px`;
    ghost.style.width = `${bounds.width}px`;
    ghost.style.height = `${bounds.height}px`;
    document.body.append(ghost);
    sourceNode.classList.add('reparent-source');
    pointer.sourceNode = sourceNode;
    pointer.ghost = ghost;
    pointer.reparentDragging = true;
  };
  const updateReparentDrag = (pointer, clientX, clientY) => {
    if (!pointer.ghost) return;
    pointer.ghost.style.left = `${clientX}px`;
    pointer.ghost.style.top = `${clientY}px`;
    document.querySelectorAll('.person-node.reparent-drop-target,.person-node.reparent-drop-invalid')
      .forEach(node => node.classList.remove('reparent-drop-target', 'reparent-drop-invalid'));
    pointer.dropTargetId = null;
    const target = document.elementFromPoint(clientX, clientY)?.closest('.person-node');
    if (!target || target.dataset.personId === pointer.personId || !editableDraftRoot()) return;
    if (byId.get(pointer.personId)?.parentId === target.dataset.personId) return;
    try {
      reparentPerson(cloneTree(editableDraftRoot()), pointer.personId, target.dataset.personId);
      target.classList.add('reparent-drop-target');
      pointer.dropTargetId = target.dataset.personId;
    } catch {
      target.classList.add('reparent-drop-invalid');
    }
  };
  const applyReparentDrop = (personId, parentId) => {
    const child = byId.get(personId);
    const oldParent = child?.parentId ? byId.get(child.parentId) : null;
    const newParent = byId.get(parentId);
    if (!child || !newParent || !editableDraftRoot() || child.parentId === parentId) return;
    try {
      reparentPerson(cloneTree(editableDraftRoot()), personId, parentId);
    } catch (error) {
      announce(error?.message || 'Нельзя применить эту родственную связь.');
      return;
    }
    const preview = `Предпросмотр переноса:\n«${child.name}»\nОтец: ${oldParent?.name || 'не указан'} → ${newParent.name}.`;
    if (!window.confirm(`${preview}\n\nПрименить новую связь?`)) return;
    try {
      reparentPerson(editableDraftRoot(), personId, parentId);
      markRelationshipDirty();
    } catch (error) {
      announce(error?.message || 'Не удалось перенести карточку.');
    }
  };
  ui.viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    suppressPersonClick = null;
    clearTimeout(suppressPersonClickTimer);
    const personNode = event.target.closest('.person-node');
    const captureTarget = personNode || ui.viewport;
    const pointer = {
      x: event.clientX, y: event.clientY,
      startX: event.clientX, startY: event.clientY,
      dragging: false,
      panThreshold: pointerPanThreshold(event.pointerType),
      personId: personNode?.dataset.personId || null,
      longPressFired: false,
      reparentCandidate: Boolean(personNode && relationshipDragEnabled && canEditDraft() && personNode.dataset.personId !== fixtureRoot?.id),
      captureTarget
    };
    pointers.set(event.pointerId, pointer);
    if (pointer.personId) {
      pointer.longPressTimer = window.setTimeout(() => {
        if (pointers.get(event.pointerId) !== pointer || pointer.dragging || pointers.size !== 1) return;
        pointer.longPressTimer = 0;
        pointer.longPressFired = true;
        suppressNextPersonClick(pointer.personId);
        try { navigator.vibrate?.(12); } catch { /* vibration is optional */ }
        openPersonSheet(pointer.personId);
      }, 750);
    }
    captureTarget.setPointerCapture(event.pointerId);
    if (pointers.size === 2) beginPinch();
  });
  ui.viewport.addEventListener('contextmenu', event => {
    const personNode = event.target.closest('.person-node');
    if (!personNode) return;
    event.preventDefault();
    event.stopPropagation();
    suppressNextPersonClick(personNode.dataset.personId);
    openPersonSheet(personNode.dataset.personId);
  });
  ui.viewport.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    if (pointers.size === 1) {
      const distance = Math.hypot(event.clientX - previous.startX, event.clientY - previous.startY);
      if (!previous.dragging && distance >= previous.panThreshold) {
        cancelLongPress(previous);
        if (previous.reparentCandidate) {
          startReparentDrag(previous, event.clientX, event.clientY);
          previous.dragging = true;
          previous.x = event.clientX;
          previous.y = event.clientY;
          updateReparentDrag(previous, event.clientX, event.clientY);
          event.preventDefault();
          return;
        }
        previous.dragging = true;
        markCameraMoving();
        ui.viewport.classList.add('camera-panning');
        panViewportByPointer(ui.viewport, { x: previous.startX, y: previous.startY }, { x: event.clientX, y: event.clientY });
      } else if (previous.reparentDragging) {
        updateReparentDrag(previous, event.clientX, event.clientY);
        previous.x = event.clientX;
        previous.y = event.clientY;
        event.preventDefault();
        return;
      } else if (previous.dragging) {
        markCameraMoving();
        panViewportByPointer(ui.viewport, { x: previous.x, y: previous.y }, { x: event.clientX, y: event.clientY });
      }
      previous.x = event.clientX;
      previous.y = event.clientY;
    } else {
      for (const pointer of pointers.values()) {
        cancelLongPress(pointer);
        clearReparentDrag(pointer);
        pointer.reparentDragging = false;
        pointer.dragging = true;
      }
      markCameraMoving();
      ui.viewport.classList.add('camera-panning');
      previous.x = event.clientX;
      previous.y = event.clientY;
      const after = pair();
      if (!pinchStart || after.distance <= 0) return;
      pinchUpdates.schedule({
        origin: pinchStart,
        nextZoom: pinchStart.zoom * (after.distance / pinchStart.distance),
        anchorX: after.x - pinchStart.boundsLeft,
        anchorY: after.y - pinchStart.boundsTop
      });
    }
    event.preventDefault();
  });
  const endPan = event => {
    const pointer = pointers.get(event.pointerId);
    cancelLongPress(pointer);
    if (pointer?.reparentDragging && event.type === 'pointerup') updateReparentDrag(pointer, event.clientX, event.clientY);
    const wasReparentDragging = Boolean(pointer?.reparentDragging);
    const dropTargetId = pointer?.dropTargetId || null;
    if ((pointer?.dragging && pointer.personId) || wasReparentDragging || pointer?.longPressFired) suppressNextPersonClick(pointer.personId);
    clearReparentDrag(pointer);
    const wasPinching = pointers.size >= 2;
    if (pointer?.dragging || wasPinching) markCameraMoving();
    if (wasPinching) pinchUpdates.flush();
    pointers.delete(event.pointerId);
    if (wasPinching && pointers.size >= 2) beginPinch();
    else if (pointers.size < 2) pinchStart = null;
    if (![...pointers.values()].some(active => active.dragging && !active.reparentDragging)) {
      ui.viewport.classList.remove('camera-panning');
    }
    const captureTarget = pointer?.captureTarget || ui.viewport;
    if (captureTarget.hasPointerCapture(event.pointerId)) captureTarget.releasePointerCapture(event.pointerId);
    if (wasReparentDragging && event.type === 'pointerup' && dropTargetId) applyReparentDrop(pointer.personId, dropTargetId);
  };
  ui.viewport.addEventListener('pointerup', endPan);
  ui.viewport.addEventListener('pointercancel', endPan);
  ui.viewport.addEventListener('scroll', markCameraMoving, { passive: true });
  ui.viewport.addEventListener('wheel', event => {
    event.preventDefault();
    const bounds = ui.viewport.getBoundingClientRect();
    setZoom(zoom * wheelZoomFactor(event.deltaY), event.clientX - bounds.left, event.clientY - bounds.top);
  }, { passive: false });
}

function setZoom(
  next,
  anchorX = ui.viewport.clientWidth / 2,
  anchorY = ui.viewport.clientHeight / 2,
  previousAnchorX = anchorX,
  previousAnchorY = anchorY,
  gestureOrigin = null
) {
  markCameraMoving();
  const previousZoom = gestureOrigin?.zoom ?? zoom;
  const previousLayout = gestureOrigin?.layout ?? currentCameraLayout;
  const scrollLeft = gestureOrigin?.scrollLeft ?? ui.viewport.scrollLeft;
  const scrollTop = gestureOrigin?.scrollTop ?? ui.viewport.scrollTop;
  const minimumZoom = window.matchMedia('(max-width: 700px)').matches
    ? MIN_MOBILE_ZOOM
    : MIN_DESKTOP_ZOOM;
  zoom = clampZoom(next, { minimum: minimumZoom });
  syncCameraLayout(gestureOrigin?.dimensions ?? null);
  const target = zoomAroundAnchor({
    previousZoom, nextZoom: zoom, scrollLeft, scrollTop, anchorX, anchorY, previousAnchorX, previousAnchorY,
    previousOffsetX: previousLayout.offsetX, previousOffsetY: previousLayout.offsetY,
    nextOffsetX: currentCameraLayout.offsetX, nextOffsetY: currentCameraLayout.offsetY,
    maxScrollLeft: currentCameraLayout.extentWidth - (gestureOrigin?.dimensions?.viewWidth ?? ui.viewport.clientWidth),
    maxScrollTop: currentCameraLayout.extentHeight - (gestureOrigin?.dimensions?.viewHeight ?? ui.viewport.clientHeight)
  });
  ui.viewport.scrollTo({ left: target.left, top: target.top, behavior: 'instant' });
  const zoomLabel = `${Math.round(zoom * 100)}%`;
  const zoomValue = $('#zoomValue');
  if (zoomValue.textContent !== zoomLabel) zoomValue.textContent = zoomLabel;
  scheduleMiniViewportUpdate();
}

function fitTree() {
  if (!ui.nodes.querySelector('.person-node')) return;
  const compactMobileMaster = syntheticFixture && window.matchMedia('(max-width: 700px)').matches;
  setZoom(readableFitZoom(
    ui.viewport.clientWidth, ui.viewport.clientHeight,
    ui.graph.offsetWidth, ui.graph.offsetHeight,
    compactMobileMaster ? { minimumZoom: 0.65 } : undefined
  ));
  const scaledWidth = ui.graph.offsetWidth * zoom;
  const scaledHeight = ui.graph.offsetHeight * zoom;
  if (scaledWidth <= ui.viewport.clientWidth && scaledHeight <= ui.viewport.clientHeight) {
    // If the entire layout fits, center it as a whole.
    ui.viewport.scrollTo({
      left: currentCameraLayout.offsetX + scaledWidth / 2 - ui.viewport.clientWidth / 2,
      top: currentCameraLayout.offsetY + scaledHeight / 2 - ui.viewport.clientHeight / 2,
      behavior: 'instant'
    });
  } else {
    // A large tree stays readable and opens around the selected person.
    centerVisiblePerson();
  }
  scheduleMiniViewportUpdate();
}

function showError(error) {
  const loading = $('#treeLoading');
  if (loading) loading.hidden = true;
  ui.error.hidden = false;
  const title = $('#loadErrorTitle');
  const loginForm = $('#waydeanAdminLoginForm');
  const familyLoginForm = $('#waydeanFamilyLoginForm');
  const retryButton = $('#retryTreeLoad');
  const loginRequired = error?.code === 'WAYDEAN_AUTH_REQUIRED';
  const accessDenied = error?.code === 'WAYDEAN_ACCESS_DENIED';
  const familyAuthError = familyPreview && String(error?.code || '').startsWith('WAYDEAN_FAMILY_AUTH_');
  const accountHint = $('#waydeanAccountHint');
  if (accountHint) {
    accountHint.hidden = true;
    accountHint.textContent = '';
    if (accessDenied) {
      void readWaydeanAdminEmail(drewoManagerAuth).then((email) => {
        if (!email) return;
        accountHint.textContent = `В этой вкладке выполнен вход как ${email}.`;
        accountHint.hidden = false;
      });
    }
  }
  const showLogin = !familyPreview && (loginRequired || accessDenied);
  if (title) {
    title.textContent = error?.code === 'WAYDEAN_PREVIEW_LOCAL_ONLY'
      ? 'Полное древо доступно на этом компьютере'
      : familyAuthError
      ? 'Вход в семейное древо'
      : loginRequired
      ? 'Вход в Waydean'
      : accessDenied ? 'Нет доступа к этому аккаунту' : 'Не удалось загрузить дерево';
  }
  if (loginForm) loginForm.hidden = !showLogin;
  if (familyLoginForm) familyLoginForm.hidden = !familyAuthError;
  const familyLoginError = $('#waydeanFamilyLoginError');
  if (familyLoginError && familyAuthError && error?.code !== 'WAYDEAN_FAMILY_AUTH_REQUIRED') {
    familyLoginError.textContent = error?.message || 'Не удалось подтвердить семейную сессию.';
    familyLoginError.hidden = false;
  }
  if (retryButton) retryButton.hidden = showLogin || familyAuthError;
  if (error?.code === 'WAYDEAN_PREVIEW_LOCAL_ONLY') {
    $('#loadErrorText').textContent = 'Откройте локальную версию проекта на компьютере, где хранятся данные древа.';
  } else if (familyAuthError) {
    $('#loadErrorText').textContent = error?.code === 'WAYDEAN_FAMILY_AUTH_REQUIRED'
      ? demoMode
        ? 'Сессия демо завершилась. Данные для входа уже заполнены.'
        : 'Семейный вход действует только в текущей вкладке. Войдите заново, если сессия завершилась.'
      : error?.message || 'Не удалось проверить семейный вход.';
  } else if (loginRequired) {
    $('#loadErrorText').textContent = 'Полное дерево откроется после входа в разрешённую администраторскую учётную запись.';
  } else if (accessDenied) {
    $('#loadErrorText').textContent = 'Войдите с учётной записью, которой разрешён просмотр Waydean.';
  } else if (typeof error?.code === 'string' && error.code.startsWith('WAYDEAN_AUTH_')) {
    $('#loadErrorText').textContent = error.message || 'Проверка доступа временно недоступна.';
  } else {
    $('#loadErrorText').textContent = error instanceof TypeError && error.message.includes('fetch')
      ? 'Не удалось загрузить данные древа. Откройте страницу по локальной ссылке проекта.'
      : 'Не удалось загрузить данные древа. Обновите страницу и попробуйте ещё раз.';
  }
  if (retryButton) retryButton.onclick = () => window.location.reload();
  console.error('Waydean read-only preview failed to load.');
}

function bindWaydeanAdminLogin() {
  const form = $('#waydeanAdminLoginForm');
  if (!form || form.dataset.bound === 'true') return;
  form.dataset.bound = 'true';

  const emailInput = $('#waydeanAdminEmail');
  const passwordInput = $('#waydeanAdminPassword');
  const rememberInput = $('#waydeanAdminRemember');
  const errorMessage = $('#waydeanAdminLoginError');
  const submitButton = $('#waydeanAdminLoginSubmit');
  const authLock = window.AuthLock;
  const authLockScope = 'admin';
  let authLockTimer = 0;

  function renderAuthLockState() {
    if (!authLock) return;
    const state = authLock.getState(authLockScope);
    if (submitButton) submitButton.disabled = state.locked;
    if (state.locked || state.fails > 0) {
      if (errorMessage) {
        errorMessage.textContent = state.locked
          ? state.message
          : `Неверные данные для входа. Осталось попыток: ${state.attemptsLeft}`;
        errorMessage.hidden = false;
      }
    } else if (/Слишком много попыток|Осталось попыток|Неверные данные для входа/.test(errorMessage?.textContent || '')) {
      errorMessage.hidden = true;
    }
    if (state.locked && !authLockTimer) {
      authLockTimer = window.setInterval(() => {
        const current = authLock.getState(authLockScope);
        if (current.locked) {
          if (errorMessage) errorMessage.textContent = current.message;
          return;
        }
        window.clearInterval(authLockTimer);
        authLockTimer = 0;
        renderAuthLockState();
      }, 1000);
    }
  }

  restoreRememberedIdentifier(emailInput, rememberInput, ACCOUNT_EMAIL_KEY, { checkChoice: false });
  renderAuthLockState();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (errorMessage) errorMessage.hidden = true;
    try {
      authLock?.assertAllowed(authLockScope);
    } catch (error) {
      if (errorMessage) {
        errorMessage.textContent = error?.message || 'Слишком много попыток. Подождите и попробуйте снова.';
        errorMessage.hidden = false;
      }
      renderAuthLockState();
      return;
    }
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'Проверяем вход…';
    }

    try {
      await window.ensureWaydeanAdminSupabase?.();
      if (!drewoManagerAuth.isEnabled()) throw new Error('Supabase auth is unavailable');
      await drewoManagerAuth.signIn(emailInput.value.trim(), passwordInput.value, rememberInput?.checked);
      authLock?.clear(authLockScope);
      rememberIdentifier(ACCOUNT_EMAIL_KEY, emailInput.value, rememberInput?.checked);
      passwordInput.value = '';
      window.location.reload();
    } catch (error) {
      passwordInput.value = '';
      if (errorMessage) {
        if (/хранилище/i.test(error?.message || '')) {
          errorMessage.textContent = error.message;
        } else if (authLock) {
          const state = authLock.recordFailure(authLockScope);
          errorMessage.textContent = state.locked
            ? state.message
            : `Не удалось войти. Проверьте email и пароль от раздела управления. Осталось попыток: ${state.attemptsLeft}`;
        } else {
          errorMessage.textContent = 'Не удалось войти. Проверьте email и пароль от раздела управления.';
        }
        errorMessage.hidden = false;
      }
      renderAuthLockState();
      passwordInput.focus();
    } finally {
      if (submitButton) {
        submitButton.textContent = 'Войти и открыть древо';
      }
      renderAuthLockState();
    }
  });
}

function familyEndpoint() {
  const value = document.querySelector('meta[name="waydean-publish-api"]')?.content?.trim() || '';
  if (!value) throw new Error('Семейный вход Waydean не настроен.');
  return new URL(value, window.location.origin).href;
}

function familySessionStorage() {
  try { return window.sessionStorage; } catch { return null; }
}

function bindWaydeanFamilyLogin() {
  const form = $('#waydeanFamilyLoginForm');
  if (form && form.dataset.bound !== 'true') {
    form.dataset.bound = 'true';
    const loginInput = $('#waydeanFamilyLogin');
    const passwordInput = $('#waydeanFamilyPassword');
    const rememberInput = $('#waydeanFamilyRemember');
    const errorMessage = $('#waydeanFamilyLoginError');
    const submitButton = $('#waydeanFamilyLoginSubmit');
    restoreRememberedIdentifier(loginInput, rememberInput, FAMILY_LOGIN_KEY);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (errorMessage) errorMessage.hidden = true;
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = 'Проверяем вход…';
      }
      try {
        const result = await loginFamilySession({
          endpoint: familyEndpoint(),
          login: loginInput.value,
          password: passwordInput.value,
          treeDir: activeTreeDir,
          allowTreeRedirect: !demoMode,
          storage: familySessionStorage()
        });
        if (!demoMode) rememberIdentifier(FAMILY_LOGIN_KEY, loginInput.value, rememberInput?.checked);
        passwordInput.value = '';
        if (result.redirect) {
          window.location.assign(result.redirectUrl);
          return;
        }
        if (!result.stored) {
          const handoff = new URL(window.location.href);
          handoff.searchParams.delete('nek');
          handoff.searchParams.set('source', 'family');
          handoff.hash = `nek=${encodeURIComponent(result.sessionToken)}`;
          window.history.replaceState(window.history.state, '', handoff);
          window.location.reload();
          return;
        }
        window.location.reload();
      } catch (error) {
        passwordInput.value = demoMode ? 'демо' : '';
        if (errorMessage) {
          errorMessage.textContent = error?.message || 'Не удалось войти. Проверьте логин семьи и пароль.';
          errorMessage.hidden = false;
        }
        passwordInput.focus();
      } finally {
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = demoMode ? 'Войти в демо' : 'Войти и открыть древо';
        }
      }
    });
  }

}

let accountExitPending = false;

async function leaveEditorAccount(switchAccount) {
  if (accountExitPending || (!familyPreview && !accountAdminAccess)) return;
  if (editStatus === 'saving') {
    announce('Дождитесь окончания сохранения.');
    return;
  }
  if (hasUncommittedDraft() && !window.confirm('На сайте есть несохранённые правки. Выйти из древа?')) return;

  accountExitPending = true;
  const url = new URL(location.href);
  url.hash = '';
  for (const key of ['nek', 'invite', 'person', 'switch']) url.searchParams.delete(key);
  url.searchParams.set('state', 'all-tree');
  let revocation;
  if (familyPreview) {
    const token = familySessionTokenMemory || readFamilySession(familySessionStorage(), activeTreeDir);
    clearFamilyAccess(activeTreeDir);
    familySessionTokenMemory = '';
    const endpoint = document.querySelector('meta[name="waydean-publish-api"]')?.content?.trim();
    revocation = revokeFamilySession({ endpoint, treeDir: activeTreeDir, token });
    url.searchParams.set('source', 'family');
  } else if (accountAdminAccess) {
    try {
      await drewoManagerAuth.signOut();
    } catch {
      accountExitPending = false;
      announce('Не удалось выйти. Проверьте подключение и повторите попытку.');
      return;
    }
    accountAdminAccess = null;
    url.searchParams.set('source', 'account');
  }
  clearPrivatePhotos();
  allowUnsavedExit = true;
  $('.app-shell').style.visibility = 'hidden';
  if (revocation && !(await revocation)) window.alert(FAMILY_LOGOUT_UNCONFIRMED);
  if (switchAccount && familyPreview) {
    location.replace('/atlas/?login=1&switch=1');
    return;
  }
  if (switchAccount) url.searchParams.set('switch', '1');
  location.replace(url.href);
}

async function requireFamilyPreviewSession(params, setLoadingText) {
  if (params.has('invite') && !demoMode) {
    setLoadingText('Проверяем приглашение');
    const invite = await resolveFamilyInvite({ endpoint: familyEndpoint(), code: params.get('invite') });
    const target = new URL(invite.invitePath, window.location.origin);
    window.location.replace(`${target.pathname}${target.search}${target.hash}`);
    return false;
  }

  const fromUrl = consumeFamilyTokenFromUrl(window.location.href);
  if (fromUrl.token) {
    window.history.replaceState(window.history.state, '', fromUrl.cleanUrl);
    familySessionTokenMemory = fromUrl.token;
    storeFamilySession(familySessionStorage(), activeTreeDir, fromUrl.token);
  }
  const token = familySessionTokenMemory || readFamilySession(familySessionStorage(), activeTreeDir);
  setLoadingText('Проверяем семейный доступ');
  if (token) {
    familySessionTokenMemory = token;
    storeFamilySession(familySessionStorage(), activeTreeDir, token);
    return true;
  }
  try {
    const access = await resolveFamilyPreviewAccess({
    endpoint: familyEndpoint(), treeDir: activeTreeDir, token: '',
    });
    const session = access.session;
    familySessionTokenMemory = session.sessionToken;
    familySessionRole = String(session.role || '').trim();
    storeFamilySession(familySessionStorage(), activeTreeDir, session.sessionToken);
    return true;
  } catch (error) {
    if (error?.code === 'WAYDEAN_FAMILY_AUTH_REQUIRED') {
      familySessionTokenMemory = '';
      storeFamilySession(familySessionStorage(), activeTreeDir, '');
      familySessionRole = '';
    }
    throw error;
  }
}

async function initialize() {
  bindWaydeanAdminLogin();
  bindWaydeanFamilyLogin();
  initializeAppearanceControls();
  initializeWeatherControls();
  try {
    const loading = $('#treeLoading');
    const loadingText = $('#treeLoadingText');
    const setLoadingText = (message) => { if (loadingText) loadingText.textContent = message; };
    setRailCollapsed(initialRailCollapsed());
    setMiniMapCollapsed(false);
    const familyRoute = resolveFamilyPreviewRoute(location.href, location.hostname);
    if (familyRoute.href !== location.href) window.history.replaceState(window.history.state, '', familyRoute.href);
    const params = new URL(familyRoute.href).searchParams;
    const requestedState = params.get('state');
    syntheticFixture = isMasterFixtureQuery(location.search);
    accountPreview = params.get('source') === 'account';
    familyPreview = familyRoute.enabled;
    activeTreeDir = familyRoute.treeDir;
    const sharedFamilyPage = familyPreview && params.has('familyPath');
    $('#openCurrentTree').hidden = !familyPreview || sharedFamilyPage;
    if (sharedFamilyPage) {
      const home = new URL(familyRoute.href);
      home.search = new URLSearchParams({ source: 'family', familyPath: params.get('familyPath'), state: 'all-tree' });
      home.hash = '';
      $('.brand').href = home.href;
    }
    activeTreeId = syntheticFixture ? 'demo' : activeTreeDir === 'drewo' ? 'hoti' : activeTreeDir;
    demoMode = !syntheticFixture && familyRoute.demoMode;
    if (demoMode && params.has('invite')) {
      params.delete('invite');
      const cleanUrl = new URL(familyRoute.href);
      cleanUrl.searchParams.delete('invite');
      window.history.replaceState(window.history.state, '', cleanUrl);
    }
    document.body.classList.toggle('demo-mode', demoMode);
    $('#demoModeNotice').hidden = !demoMode;
    $('#demoLoginHint').hidden = !demoMode;
    if (demoMode) {
      $('#waydeanFamilyRemember').closest('label').hidden = true;
      $('#waydeanFamilyLogin').value = 'demo';
      $('#waydeanFamilyPassword').value = 'демо';
      $('#waydeanFamilyLoginSubmit').textContent = 'Войти в демо';
      $('.load-error-actions a').hidden = true;
    }
    familySessionLocked = familyPreview;
    familySessionLockReason = '';
    $('#familyLogout').hidden = true;
    localTreeDraft = !syntheticFixture && (accountPreview || isLoopbackHost(location.hostname));
    $('#moreHistory').hidden = !localTreeDraft;
    $('#moreBackups').hidden = !localTreeDraft;
    $('#moreSectionSaving').hidden = !localTreeDraft;
    $('#accountBackupGroup').hidden = !accountPreview;
    $('#historyTitle').textContent = accountPreview ? 'История сайта и устройства' : 'История локальных действий';
    $('#historyNote').textContent = accountPreview
      ? 'Журнал сайта синхронизирован с древом. История черновика хранится только в этом браузере.'
      : 'Сохранения черновика и операции с локальными снимками в этом браузере.';
    $('#moreHistory').querySelector('strong').textContent = accountPreview ? 'История сайта и черновика' : 'История локальных действий';
    $('#moreHistory').querySelector('small').textContent = accountPreview
      ? 'Журнал опубликованного древа и локальные правки'
      : 'Сохранения и восстановление в этом браузере';
    $('#moreBackups').querySelector('strong').textContent = accountPreview ? 'Резервные копии' : 'Резервные копии · локально';
    $('#moreBackups').querySelector('small').textContent = accountPreview
      ? 'Снимки сайта и локального черновика'
      : 'Создать снимок, закрепить или восстановить';
    $('#localBackupHeading').textContent = accountPreview ? 'Черновик на этом устройстве' : 'Копии на этом устройстве';
    $('#createLocalBackup').textContent = accountPreview ? 'Создать снимок черновика' : 'Создать снимок сейчас';
    $('#moreVideo').hidden = true;
    if (accountPreview && isLoopbackHost(location.hostname)) {
      throw new Error('Режим аккаунта открывается на сайте. Для локального просмотра выберите обычное древо.');
    }
    if (!canLoadPreviewTree(location.hostname, syntheticFixture) && !accountPreview && !familyPreview) {
      window.location.replace(accountPreviewUrl(window.location.href));
      return;
    }
    if (accountPreview) {
      setLoadingText('Проверяем доступ к данным');
      await window.ensureWaydeanAdminSupabase?.();
      accountAdminAccess = await requireWaydeanAdminAccess('drewo', drewoManagerAuth);
    }
    $('#moreTreesCabinet').hidden = !accountAdminAccess;
    if (familyPreview && !(await requireFamilyPreviewSession(params, setLoadingText))) return;
    let initialFamilySnapshot = null;
    if (familyPreview) {
      setLoadingText('Загружаем данные древа');
      try {
        initialFamilySnapshot = await callFamilyTreeAction('family-load', {}, {
          endpoint: familyEndpoint(), treeDir: activeTreeDir, sessionToken: familySessionTokenMemory
        });
        accountServerTreeJson = initialFamilySnapshot.treeJson;
        accountServerActivityJson = initialFamilySnapshot.activityJson || '[]';
        accountServerFingerprint = initialFamilySnapshot.fingerprint;
        familySessionRole = String(initialFamilySnapshot.role || '').trim();
        familySessionLocked = initialFamilySnapshot.locked !== false;
        familySessionLockReason = typeof initialFamilySnapshot.lockedReason === 'string' ? initialFamilySnapshot.lockedReason : '';
        if (!demoMode && /^drewo(?:-[a-z0-9-]+)?$/.test(activeTreeDir)) {
          try { sessionStorage.setItem('drewo:return-tree', `/${activeTreeDir}/`); } catch { /* Optional navigation shortcut. */ }
        }
      } catch (error) {
        if (error?.code === 'WAYDEAN_FAMILY_AUTH_REQUIRED' || error?.code === 'WAYDEAN_FAMILY_ACCESS_DENIED') {
          familySessionTokenMemory = '';
          storeFamilySession(familySessionStorage(), activeTreeDir, '');
          familySessionRole = '';
        }
        throw error;
      }
    }
    localTreeDraft = !syntheticFixture && (accountPreview || isLoopbackHost(location.hostname)
      || (familyPreview && canEditFamilyTreeRole(familySessionRole)));
    $('#moreHistory').hidden = !localTreeDraft;
    $('#moreBackups').hidden = !localTreeDraft;
    $('#moreSectionSaving').hidden = !localTreeDraft;
    const remoteEditor = hasRemoteTreeWriteAccess();
    $('#historyTitle').textContent = remoteEditor ? 'История сайта и устройства' : 'История локальных действий';
    $('#historyNote').textContent = remoteEditor
      ? 'Журнал сайта синхронизирован с древом. История черновика хранится только в этом браузере.'
      : 'Сохранения черновика и операции с локальными снимками в этом браузере.';
    $('#moreHistory').querySelector('strong').textContent = remoteEditor ? 'История сайта и черновика' : 'История локальных действий';
    $('#moreHistory').querySelector('small').textContent = remoteEditor
      ? 'Журнал опубликованного древа и локальные правки'
      : 'Сохранения и восстановление в этом браузере';
    $('#moreBackups').querySelector('strong').textContent = accountPreview ? 'Резервные копии' : 'Резервные копии · локально';
    $('#moreBackups').querySelector('small').textContent = accountPreview
      ? 'Снимки сайта и локального черновика'
      : 'Создать снимок, закрепить или восстановить';
    $('#localBackupHeading').textContent = remoteEditor ? 'Черновик на этом устройстве' : 'Копии на этом устройстве';
    $('#createLocalBackup').textContent = remoteEditor ? 'Создать снимок черновика' : 'Создать снимок сейчас';
    document.body.classList.toggle('local-tree-draft', localTreeDraft);
    const hasAccount = Boolean(accountAdminAccess || (familyPreview && familySessionTokenMemory));
    $('#familyLogout').hidden = !hasAccount;
    $('#switchAccount').hidden = !hasAccount;
    pwaController = createWaydeanPwaController(renderPwaStatus, {
      allowServerPush: accountPreview || familyPreview,
      accountAdminAction: accountPreview && accountAdminAccess
        ? (action, payload) => callWaydeanAdminAction(action, payload, accountAdminAccess)
        : null,
      familySessionAction: familyPreview && familySessionTokenMemory
        ? (action, payload) => callFamilyTreeAction(action, payload, {
          endpoint: familyEndpoint(), treeDir: activeTreeDir, sessionToken: familySessionTokenMemory
        })
        : null
    });
    renderPwaStatus();
    const initialView = initialPreviewView(requestedState, {
      mobile: window.matchMedia('(max-width: 700px)').matches
    });
    mode = initialView.mode;
    syncModeButtons(mode);
    masterMobileOverview = syntheticFixture
      && window.matchMedia('(max-width: 700px)').matches
      && !params.has('state')
      && !params.has('person');
    document.body.classList.toggle('synthetic-fixture', syntheticFixture);
    document.body.classList.toggle('local-tree-draft', localTreeDraft);
    document.title = 'Древо — семейная родословная';
    const dataUrl = syntheticFixture
      ? '../docs/design/waydean/fixtures/master-tree.json'
      : demoMode && !familyPreview
        ? '../drewo-reklama/family-tree.json'
        : `../${activeTreeDir}/family-tree.json`;
    setLoadingText('Загружаем данные рода');
    let root;
    if (accountPreview) {
      const serverSnapshot = await callWaydeanAdminAction('waydean-admin-load', {}, accountAdminAccess);
      accountServerTreeJson = serverSnapshot.treeJson;
      accountServerActivityJson = serverSnapshot.activityJson || '[]';
      accountServerFingerprint = serverSnapshot.fingerprint;
      accountTreeLocked = typeof serverSnapshot.locked === 'boolean' ? serverSnapshot.locked : null;
      accountTreeLockReason = typeof serverSnapshot.lockedReason === 'string' ? serverSnapshot.lockedReason : '';
      accountCanToggleLock = serverSnapshot.canToggleLock === true;
      renderAccountAdminTools();
      root = JSON.parse(accountServerTreeJson);
      accountBaseTree = cloneTree(root);
      accountBaseFingerprint = accountServerFingerprint;
      accountBaseActivityJson = accountServerActivityJson;
    } else if (familyPreview) {
      const serverSnapshot = initialFamilySnapshot;
      accountServerTreeJson = serverSnapshot.treeJson;
      accountServerActivityJson = serverSnapshot.activityJson || '[]';
      accountServerFingerprint = serverSnapshot.fingerprint;
      familySessionRole = String(serverSnapshot.role || familySessionRole).trim();
      familySessionLocked = serverSnapshot.locked !== false;
      familySessionLockReason = typeof serverSnapshot.lockedReason === 'string' ? serverSnapshot.lockedReason : '';
      const familyRemoteEditor = hasRemoteTreeWriteAccess();
      $('#historyTitle').textContent = familyRemoteEditor ? 'История сайта и устройства' : 'История локальных действий';
      $('#historyNote').textContent = familyRemoteEditor
        ? 'Журнал сайта синхронизирован с древом. История черновика хранится только в этом браузере.'
        : 'Сохранения черновика и операции с локальными снимками в этом браузере.';
      $('#moreHistory').querySelector('strong').textContent = familyRemoteEditor ? 'История сайта и черновика' : 'История локальных действий';
      $('#moreHistory').querySelector('small').textContent = familyRemoteEditor
        ? 'Журнал опубликованного древа и локальные правки'
        : 'Сохранения и восстановление в этом браузере';
      $('#localBackupHeading').textContent = familyRemoteEditor ? 'Черновик на этом устройстве' : 'Копии на этом устройстве';
      $('#createLocalBackup').textContent = familyRemoteEditor ? 'Создать снимок черновика' : 'Создать снимок сейчас';
      root = JSON.parse(accountServerTreeJson);
      if (hasRemoteTreeWriteAccess()) {
        accountBaseTree = cloneTree(root);
        accountBaseFingerprint = accountServerFingerprint;
        accountBaseActivityJson = accountServerActivityJson;
      }
    } else {
      // Only loopback development or a synthetic fixture may load static data.
      if (!syntheticFixture && !isLoopbackHost(location.hostname)) {
        const error = new Error('Для семейного древа требуется действующий вход.');
        error.code = 'WAYDEAN_FAMILY_AUTH_REQUIRED';
        throw error;
      }
      const response = await fetch(dataUrl, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Tree data request failed: ${response.status}`);
      root = await response.json();
    }
    setLoadingText('Собираем поколения и связи');
    if (syntheticFixture) {
      sourceFixtureRoot = cloneTree(root);
      originalFixtureRoot = cloneTree(root);
      fixtureRoot = cloneTree(root);
    } else if (localTreeDraft) {
      localDraftKey = new URL(dataUrl, location.href).pathname
        + `::${activeTreeDir}`
        + (accountPreview ? '::admin-account' : familyPreview ? '::family-session' : '');
      sourceFixtureRoot = cloneTree(root);
      let storedDraft = null;
      try {
        storedDraft = await loadLocalTreeDraft(localDraftKey);
      } catch (error) {
        localDraftPersistenceError = error?.message || 'Локальное сохранение пока недоступно.';
      }
      if (hasRemoteTreeWriteAccess() && storedDraft) {
        const metadata = storedDraft.metadata;
        if (metadata?.accountBaseTreeJson && metadata.accountBaseFingerprint) {
          try {
            const savedBase = JSON.parse(metadata.accountBaseTreeJson);
            flattenTree(savedBase);
            accountBaseTree = cloneTree(savedBase);
            accountBaseFingerprint = String(metadata.accountBaseFingerprint);
            accountBaseActivityJson = String(metadata.accountActivityJson || '[]');
          } catch {
            accountBaseFingerprint = '';
            localDraftPersistenceError = 'Черновик сохранён, но его исходная версия повреждена. Сначала загрузите версию сайта.';
          }
        } else {
          accountBaseFingerprint = '';
          localDraftPersistenceError = 'Найден черновик без версии сайта, от которой он был создан. Загрузите версию сайта перед публикацией.';
        }
        if (accountBaseFingerprint && accountServerFingerprint
          && (accountBaseFingerprint !== accountServerFingerprint
            || !sameJsonSnapshot(accountBaseActivityJson, accountServerActivityJson))) {
          accountPublishConflict = {
            serverFingerprint: accountServerFingerprint,
            serverTreeJson: accountServerTreeJson,
            serverActivityJson: accountServerActivityJson,
          };
          localDraftPersistenceError = 'После сохранения черновика на сайте появилась новая версия. Ваши правки сохранены отдельно; загрузите текущую версию, чтобы продолжить.';
        }
      }
      localDraftRevision = storedDraft?.revision || 0;
      fixtureRoot = cloneTree(hasRemoteTreeWriteAccess() && storedDraft && !storedDraft.metadata?.accountBaseTreeJson
        ? root
        : storedDraft?.tree || root);
      originalFixtureRoot = cloneTree(fixtureRoot);
      editStatus = accountPublishConflict ? 'conflict' : storedDraft ? 'saved' : 'clean';
      try {
        await restoreLocalPhotoUrls();
      } catch (error) {
        localDraftPersistenceError = error?.message || 'Не удалось прочитать локальные фотографии.';
      }
    }
    records = preparePreviewRecords(syntheticFixture || localTreeDraft ? fixtureRoot : root);
    $('#moreVideo').hidden = !(localTreeDraft || accountPreview || demoMode);
    fullDataDepth = Math.max(...records.map(person => person.generation));
    byId = new Map(records.map(person => [person.id, person]));
    childrenById = new Map(records.map(person => [person.id, []]));
    for (const person of records) if (person.parentId) childrenById.get(person.parentId)?.push(person);
    loadWomenPreference();
    loadMyPersonPreference();
    const workshopReturn = params.get('workshopReturn') === '1'
      ? readExportWorkshopHandoff(window.sessionStorage)
      : null;
    const expectedReturnContext = accountPreview ? 'account' : familyPreview ? 'family' : 'preview';
    const workshopReturnId = workshopReturn?.returnContext === expectedReturnContext
      && workshopReturn.treeId === activeTreeId
      && byId.has(workshopReturn.returnPersonId)
      ? workshopReturn.returnPersonId
      : null;
    if (workshopReturn?.returnContext === expectedReturnContext
      && workshopReturn.treeId === activeTreeId) {
      mode = ['path', 'branch', 'all-tree'].includes(workshopReturn.returnView)
        ? workshopReturn.returnView
        : 'all-tree';
      syncModeButtons(mode);
      const returnUrl = new URL(window.location.href);
      returnUrl.searchParams.delete('workshopReturn');
      window.history.replaceState(window.history.state, '', returnUrl);
    }
    const initial = records.find(person => person.generation === 3) || records[0];
    const requestedPerson = params.get('person');
    const fixturePerson = syntheticFixture ? masterFixtureFocus(window.innerWidth) : null;
    selectedId = workshopReturnId
      ? workshopReturnId
      : mode === 'path' && myPersonId
      ? myPersonId
      : requestedPerson && byId.has(requestedPerson)
      ? requestedPerson
      : fixturePerson && byId.has(fixturePerson) ? fixturePerson : initial.id;
    contextAnchorId = selectedId;
    populateGenerationFilters();
    bindControls();
    syncWhoAmIButton();
    renderProfile();
    const started = performance.now();
    drawTree();
    startHijriYearPulse();
    if (initialView.fit) fitTree();
    else centerPerson(selectedId);
    const renderDuration = performance.now() - started;
    $('#statsNote').dataset.initialRenderMs = renderDuration.toFixed(1);
    $('#miniMapSummary').textContent = `${russianCount(records.length, 'человек', 'человека', 'человек')} · показано ${ui.nodes.querySelectorAll('.person-node').length}`;
    if (requestedState === 'filtersEmpty') { filters.photosOnly = true; $('#photosOnly').checked = true; drawTree(); openPopover(ui.filters); }
    if (requestedState === 'search') { openPopover(ui.search); updateSearch(''); }
    if (requestedState === 'stats') openPopover(ui.stats);
    window.waydeanPreview = { records, drawTree, selectPerson, get initialRenderMs() { return renderDuration; } };
    scheduleMiniViewportUpdate();
    if (loading) {
      loading.classList.add('is-done');
      window.setTimeout(() => { loading.hidden = true; }, 260);
    }
  } catch (error) {
    showError(error);
  }
}

function initializeAppearanceControls() {
  const themeSelect = $('#appearanceTheme');
  const skySelect = $('#appearanceSky');
  const colorSchemeSelect = $('#appearanceColorScheme');
  if (!themeSelect || !skySelect || !colorSchemeSelect) return;

  let storage = null;
  try { storage = window.localStorage; } catch { /* private browsing can deny storage access */ }
  const initial = readAppearance(storage);
  const initialColorScheme = readColorScheme(storage);
  themeSelect.value = initial.theme;
  skySelect.value = initial.skyMode;
  colorSchemeSelect.value = initialColorScheme;

  const apply = ({ persist = false } = {}) => {
    const selected = normalizeAppearance({ theme: themeSelect.value, skyMode: skySelect.value });
    const colorScheme = normalizeColorScheme(colorSchemeSelect.value);
    const appearancePersisted = persist ? writeAppearance(storage, selected).persisted : null;
    const schemePersisted = persist ? writeColorScheme(storage, colorScheme).persisted : null;
    const persisted = persist ? appearancePersisted && schemePersisted : null;
    const appearance = selected;
    const period = resolveColorSchemeSkyPeriod(colorScheme, appearance.skyMode, new Date(), weatherSunTimes);
    document.documentElement.dataset.colorScheme = colorScheme;
    document.documentElement.style.colorScheme = colorScheme;
    document.body.dataset.theme = appearance.theme;
    document.body.dataset.sky = period;
    const lightScheme = colorScheme === 'light';
    skySelect.disabled = lightScheme;
    skySelect.title = lightScheme ? 'Светлая тема использует дневной фон для читаемости.' : '';
    const skyName = lightScheme
      ? 'дневной фон'
      : appearance.skyMode === 'auto' ? 'автоматически' : period === 'day' ? 'днём' : 'ночью';
    const summary = $('#appearanceSummary');
    if (summary) {
      summary.textContent = persisted === false
        ? `Выбор применён, но браузер не сохранил его · ${skyName}`
        : `Выбор действует на этом устройстве · ${skyName}`;
    }
    const themeColor = colorScheme === 'light'
      ? '#f4f0e7'
      : appearance.theme === 'classic'
        ? period === 'day' ? '#172326' : '#081114'
        : period === 'day' ? '#17201d' : '#071014';
    document.querySelectorAll('meta[name="theme-color"]').forEach(meta => meta.setAttribute('content', themeColor));
    document.querySelectorAll('meta[name="color-scheme"]').forEach(meta => meta.setAttribute('content', colorScheme));
  };

  applyAppearancePreferences = apply;
  window.applyWaydeanAppearance = apply;

  themeSelect.addEventListener('change', () => apply({ persist: true }));
  skySelect.addEventListener('change', () => apply({ persist: true }));
  colorSchemeSelect.addEventListener('change', () => apply({ persist: true }));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && skySelect.value === 'auto') apply();
  });
  window.setInterval(() => {
    if (skySelect.value === 'auto') apply();
  }, 60_000);
  apply();
}

function initializeWeatherControls() {
  const action = $('#weatherAction');
  if (!action) return;
  const title = $('#weatherActionTitle');
  const detail = $('#weatherActionDetail');
  let storage = null;
  try { storage = window.localStorage; } catch { /* Weather stays available without a cache. */ }

  const renderWeather = state => {
    weatherSunTimes = state.fresh ? state.sunTimes : null;
    action.dataset.weatherStatus = state.status;
    if (state.status === 'loading') {
      title.textContent = 'Ищем погоду рядом…';
      detail.textContent = 'Определяем местоположение для погоды';
    } else if (state.tempText) {
      title.textContent = `${state.tempText} · ${state.place || 'Погода рядом'}`;
      detail.textContent = state.message || `${state.subText || 'погода'} · Нажмите, чтобы обновить`;
    } else {
      title.textContent = 'Погода рядом';
      detail.textContent = state.message || 'Нажмите, чтобы узнать погоду по геолокации';
    }
    action.setAttribute('aria-label', `${title.textContent}. ${detail.textContent}`);
    if (state.sunTimes && $('#appearanceSky')?.value === 'auto') applyAppearancePreferences?.();
  };

  const weatherController = createWeatherController({
    storage,
    geolocation: globalThis.navigator?.geolocation,
    onChange: renderWeather
  });
  renderWeather(weatherController.getState());
  if (weatherSunTimes && $('#appearanceSky')?.value === 'auto') applyAppearancePreferences?.();
  action.addEventListener('click', () => weatherController.load({ force: true }));
}

initialize();
