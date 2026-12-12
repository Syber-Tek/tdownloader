import { sortFiles } from './file-sort.js';

/* =========================================================================
   TDownloader — renderer
   UI logic for theme, login, scan, download, settings, file table.
========================================================================= */

const api = window.tdapi;

// ---------- DOM refs ----------
const views = {
  connect: document.getElementById('view-connect'),
  login: document.getElementById('view-login'),
  main: document.getElementById('view-main'),
  settings: document.getElementById('view-settings'),
};
const workspaceHeader = document.querySelector('.workspace > .app-header');
const workspaceContent = document.querySelector('.workspace > .workspace-content');
const btnConnect = document.getElementById('btnConnect');
const btnLogin = document.getElementById('btnLogin');
const btnResend = document.getElementById('btnResend');
const btnDisconnect = document.getElementById('btnDisconnect');
const btnSettings = document.getElementById('btnSettings');
const btnThemeToggle = document.getElementById('btnThemeToggle');
const btnSaveSettings = document.getElementById('btnSaveSettings');
const btnTestConnection = document.getElementById('btnTestConnection');
const settingsStatus = document.getElementById('settingsStatus');
const btnCheckUpdates = document.getElementById('btnCheckUpdates');
const btnDownloadUpdate = document.getElementById('btnDownloadUpdate');
const btnInstallUpdate = document.getElementById('btnInstallUpdate');
const appVersion = document.getElementById('appVersion');
const updateStatus = document.getElementById('updateStatus');

// connect form
const iApiId = document.getElementById('apiId');
const iApiHash = document.getElementById('apiHash');
const iPhone = document.getElementById('phone');
const connectError = document.getElementById('connectError');

// login form
const loginStep = document.getElementById('loginStep');
const iLoginCode = document.getElementById('loginCode');
const group2fa = document.getElementById('group2fa');
const iLoginPassword = document.getElementById('loginPassword');
const loginError = document.getElementById('loginError');

// main
const channelInput = document.getElementById('channelInput');
const channelHistory = document.getElementById('channelHistory');
const btnScan = document.getElementById('btnScan');
const scanStatus = document.getElementById('scanStatus');
const btnSelectAll = document.getElementById('btnSelectAll');
const btnSelectNone = document.getElementById('btnSelectNone');
const btnInvert = document.getElementById('btnInvert');
const btnRetryFailed = document.getElementById('btnRetryFailed');
const btnClearFiles = document.getElementById('btnClearFiles');
const filterInput = document.getElementById('filterInput');
const selectedCount = document.getElementById('selectedCount');
const statusLine = document.getElementById('statusLine');
const accountLabel = document.querySelector('.app-subtitle');

// table
const fileTableBody = document.getElementById('fileTableBody');
const tableTitle = document.getElementById('tableTitle');
const queueCountBadge = document.getElementById('queueCountBadge');
const sortHeaders = document.querySelectorAll('.table-sort');
const statusFilter = document.getElementById('statusFilter');
const queueNavLinks = document.querySelectorAll('.sidebar-nav-link[data-queue-status]');
const sidebarAllCount = document.getElementById('sidebarAllCount');
const sidebarDownloadingCount = document.getElementById('sidebarDownloadingCount');
const sidebarCompletedCount = document.getElementById('sidebarCompletedCount');
const sidebarFailedCount = document.getElementById('sidebarFailedCount');
const selectVisibleFiles = document.getElementById('selectVisibleFiles');
const filePagination = document.getElementById('filePagination');
const paginationSummary = document.getElementById('paginationSummary');
const paginationPrevious = document.getElementById('paginationPrevious');
const paginationNext = document.getElementById('paginationNext');
const paginationPages = document.getElementById('paginationPages');
const toastRegion = document.getElementById('toastRegion');

// download controls
const btnStart = document.getElementById('btnStart');
const btnPause = document.getElementById('btnPause');
const btnResume = document.getElementById('btnResume');
const btnStop = document.getElementById('btnStop');
const pausedTag = document.getElementById('pausedTag');
const overallText = document.getElementById('overallText');
const overallBar = document.getElementById('overallBar');
const currentText = document.getElementById('currentText');
const currentBar = document.getElementById('currentBar');
const speedText = document.getElementById('speedText');
const etaText = document.getElementById('etaText');

// log
const btnClearLog = document.getElementById('btnClearLog');
const logView = document.getElementById('logView');

// settings
const sApiId = document.getElementById('sApiId');
const sApiHash = document.getElementById('sApiHash');
const sFolder = document.getElementById('sFolder');
const sBtnBrowse = document.getElementById('sBtnBrowse');
const sConcurrency = document.getElementById('sConcurrency');
const sConnections = document.getElementById('sConnections');
const sRetries = document.getElementById('sRetries');
const sTypeVideo = document.getElementById('sTypeVideo');
const sTypeDocument = document.getElementById('sTypeDocument');
const sTypePhoto = document.getElementById('sTypePhoto');
const themeOptions = document.querySelectorAll('input[name="themeMode"]');

// stats
const statFound = document.getElementById('statFound');
const statSelected = document.getElementById('statSelected');
const statDownloaded = document.getElementById('statDownloaded');
const statFailed = document.getElementById('statFailed');
const statFailedChange = document.getElementById('statFailedChange');
const statFailedSub = document.getElementById('statFailedSub');
const statRemaining = document.getElementById('statRemaining');
const statBytes = document.getElementById('statBytes');

// ---------- state ----------
let channelId = null;
let files = [];            // { message_id, filename, ... status }
let selected = new Set();
let downloadRunning = false;
let downloadPaused = false;
let downloadStopping = false;
let downloadBatchIds = [];
let themeMode = 'dark';
let updaterState = { state: 'idle' };
let sortColumn = 'status';
let sortAsc = true;
let currentPage = 1;
const pageSize = 10;

// ---------- theme (mirrors church-presenter) ----------
function applyTheme(mode) {
  themeMode = mode;
  const effective = mode === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : mode;
  document.documentElement.setAttribute('data-theme', effective);
  localStorage.setItem('tdownloader_theme', mode);
  themeOptions.forEach((option) => { option.checked = option.value === mode; });
  const label = effective === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  btnThemeToggle.setAttribute('aria-label', label);
  btnThemeToggle.title = label;
  updateStats(); // re-render so stat colors pick up new vars
}

async function initTheme() {
  const saved = localStorage.getItem('tdownloader_theme');
  let mode = saved || 'dark';
  if (!['dark', 'light', 'system'].includes(mode)) mode = 'dark';
  try {
    const cur = await api.getTheme();
    if (cur && cur.themeMode) mode = cur.themeMode;
  } catch (e) { /* main may not be ready yet; localStorage wins */ }
  applyTheme(mode);

  // Follow OS changes when in system mode
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeMode === 'system') applyTheme('system');
  });

  api.onThemeChanged((e) => {
    // Theme was changed from another window or the main process
    applyTheme(e.themeMode || themeMode);
  });
}

// ---------- navigation ----------
function show(viewName) {
  const isSettings = viewName === 'settings';
  Object.values(views).forEach((view) => view.classList.add('hidden'));
  if (isSettings) {
    views.main.classList.remove('hidden');
    views.settings.classList.remove('hidden');
  } else {
    views[viewName].classList.remove('hidden');
  }
  workspaceHeader.classList.toggle('hidden', isSettings);
  workspaceContent.classList.toggle('hidden', isSettings);
  btnSettings.classList.toggle('active', isSettings);
  if (isSettings) btnSettings.setAttribute('aria-current', 'page');
  else btnSettings.removeAttribute('aria-current');

  if (viewName === 'main') {
    renderTable();
    updateStats();
    api.status()
      .then((state) => {
        setDownloadUI(state.running, state.paused, state.stopping);
        updateOverallProgress();
      })
      .catch((error) => log(`Could not read download status: ${error.message}`));
  }
}

// ---------- logging ----------
function log(text) {
  const entry = document.createElement('div');
  entry.className = 'log-entry';
  const ts = document.createElement('span');
  ts.className = 'ts';
  ts.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const msg = document.createElement('span');
  msg.textContent = text;
  entry.appendChild(ts);
  entry.appendChild(msg);
  logView.prepend(entry);
}

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast-message toast-${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const indicator = document.createElement('span');
  indicator.className = 'toast-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  indicator.textContent = type === 'error' ? '!' : '✓';

  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = message;

  const dismiss = document.createElement('button');
  dismiss.className = 'toast-dismiss';
  dismiss.type = 'button';
  dismiss.setAttribute('aria-label', 'Dismiss notification');
  dismiss.textContent = '×';
  dismiss.addEventListener('click', () => toast.remove());

  toast.append(indicator, text, dismiss);
  toastRegion.appendChild(toast);
  window.setTimeout(() => toast.remove(), 4500);
}

// ---------- settings ----------
async function loadSettings() {
  try {
    const s = await api.getSettings();
    iApiId.value = s.apiId || '';
    iApiHash.value = s.apiHash || '';
    iPhone.value = s.phone || '';
    sFolder.value = s.downloadFolder || '';
    sApiId.value = s.apiId || '';
    sApiHash.value = s.apiHash || '';
    sConcurrency.value = s.concurrency || '2';
    sConnections.value = s.connectionsPerFile || '4';
    sRetries.value = s.retries || '3';
    sTypeVideo.checked = (s.fileTypes || 'video,document,photo').split(',').includes('video');
    sTypeDocument.checked = (s.fileTypes || 'video,document,photo').split(',').includes('document');
    sTypePhoto.checked = (s.fileTypes || 'video,document,photo').split(',').includes('photo');
    return s;
  } catch (e) {
    log('Could not load settings: ' + e.message);
    return null;
  }
}

async function saveSettings() {
  const fileTypes = [];
  if (sTypeVideo.checked) fileTypes.push('video');
  if (sTypeDocument.checked) fileTypes.push('document');
  if (sTypePhoto.checked) fileTypes.push('photo');

  await api.setSetting('concurrency', sConcurrency.value);
  await api.setSetting('connectionsPerFile', sConnections.value);
  await api.setSetting('retries', sRetries.value);
  await api.setSetting('fileTypes', fileTypes.join(','));
  await api.setSetting('downloadFolder', sFolder.value);
  const allowedTypes = new Set(fileTypes);
  files = files.filter((file) => allowedTypes.has(file.file_type));
  selected = new Set([...selected].filter((id) => files.some((file) => file.message_id === id)));
  renderTable();
  updateStats();
  settingsStatus.textContent = 'Settings saved.';
  showToast('Settings saved.');
  setTimeout(() => { settingsStatus.textContent = ''; }, 2000);
}

function renderUpdateStatus(status) {
  updaterState = status;
  btnDownloadUpdate.classList.toggle('hidden', status.state !== 'available');
  btnInstallUpdate.classList.toggle('hidden', status.state !== 'downloaded');
  btnCheckUpdates.disabled = ['checking', 'downloading', 'downloaded'].includes(status.state);

  if (status.state === 'checking') {
    updateStatus.textContent = 'Checking GitHub for updates…';
  } else if (status.state === 'available') {
    updateStatus.textContent = `Version ${status.version} is available.`;
  } else if (status.state === 'not-available') {
    updateStatus.textContent = 'You’re up to date.';
  } else if (status.state === 'downloading') {
    updateStatus.textContent = `Downloading update… ${status.percent || 0}%`;
  } else if (status.state === 'downloaded') {
    updateStatus.textContent = `Version ${status.version} is ready to install.`;
  } else if (status.state === 'development') {
    updateStatus.textContent = 'Update checks are available in the installed app.';
  } else if (status.state === 'error') {
    updateStatus.textContent = status.message || 'Could not check for updates.';
  } else if (status.state === 'installing') {
    updateStatus.textContent = 'Restarting TDownloader to install the update…';
  } else {
    updateStatus.textContent = '';
  }
}

// ---------- connect / login ----------
async function finishTelegramLogin(user) {
  statusLine.textContent = 'Telegram: Connected';
  statusLine.style.color = 'var(--status-completed)';
  accountLabel.textContent = `Account: ${user.firstName || user.id}`;
  show('main');
  await loadSettings();
  await restoreLastChannel();
}

btnConnect.addEventListener('click', async () => {
  connectError.textContent = '';
  btnConnect.disabled = true;
  btnConnect.textContent = 'Connecting…';
  try {
    const res = await api.connect({
      apiId: iApiId.value.trim(),
      apiHash: iApiHash.value.trim(),
      phone: iPhone.value.trim(),
    });
    if (res.authorized) {
      await finishTelegramLogin(res.user);
    } else {
      const codeResult = await api.sendCode({ phone: iPhone.value.trim() });
      if (codeResult.authorized) {
        await finishTelegramLogin(codeResult.user);
      } else {
        loginStep.textContent = codeResult.isCodeViaApp
          ? 'Enter the login code sent to your Telegram app.'
          : 'Enter the login code sent to your phone.';
        group2fa.classList.add('hidden');
        show('login');
      }
    }
  } catch (e) {
    connectError.textContent = e.message || 'Connection failed';
  } finally {
    btnConnect.disabled = false;
    btnConnect.textContent = 'Connect to Telegram';
  }
});

btnLogin.addEventListener('click', async () => {
  loginError.textContent = '';
  btnLogin.disabled = true;
  btnLogin.textContent = 'Signing in…';
  try {
    if (group2fa.classList.contains('hidden')) {
      const res = await api.signInCode({
        phone: iPhone.value.trim(),
        code: iLoginCode.value.trim(),
      });
      if (res.needs === 'password') {
        group2fa.classList.remove('hidden');
        loginStep.textContent = 'Two-step verification: enter your password.';
        iLoginCode.value = '';
        return;
      }
      if (!res.ok) throw new Error(res.error || 'Telegram sign-in failed');
    } else {
      const result = await api.signInPassword({ password: iLoginPassword.value });
      if (!result.ok) throw new Error(result.error || 'Telegram sign-in failed');
    }

    const me = await api.isAuthorized();
    if (!me.authorized || !me.user) throw new Error('Telegram did not authorize this session');
    await finishTelegramLogin(me.user);
  } catch (e) {
    loginError.textContent = e.message || 'Sign in failed';
  } finally {
    btnLogin.disabled = false;
    btnLogin.textContent = 'Sign in';
  }
});

btnResend.addEventListener('click', async () => {
  try {
    const result = await api.sendCode({ phone: iPhone.value.trim() });
    if (result.authorized) {
      await finishTelegramLogin(result.user);
    } else {
      loginStep.textContent = result.isCodeViaApp
        ? 'Enter the new login code sent to your Telegram app.'
        : 'Enter the new login code sent to your phone.';
      loginError.textContent = 'A new code was sent.';
    }
  } catch (e) {
    loginError.textContent = e.message || 'Resend failed';
  }
});

btnDisconnect.addEventListener('click', async () => {
  await api.disconnect();
  statusLine.textContent = 'Telegram: not connected';
  statusLine.style.color = '';
  accountLabel.textContent = 'Account: -';
  show('connect');
});

// ---------- settings view wiring ----------
btnSettings.addEventListener('click', () => { loadSettings(); show('settings'); });
api.getAppVersion()
  .then((version) => { appVersion.textContent = `Current version ${version}`; })
  .catch((error) => { updateStatus.textContent = `Could not read app version: ${error.message}`; });

api.onUpdateStatus(renderUpdateStatus);
btnCheckUpdates.addEventListener('click', async () => {
  renderUpdateStatus({ state: 'checking' });
  try {
    renderUpdateStatus(await api.checkForUpdates());
  } catch (error) {
    renderUpdateStatus({ state: 'error', message: error.message });
  }
});
btnDownloadUpdate.addEventListener('click', async () => {
  btnDownloadUpdate.disabled = true;
  renderUpdateStatus({ state: 'downloading', percent: 0 });
  try {
    await api.downloadUpdate();
  } catch (error) {
    renderUpdateStatus({ state: 'error', message: error.message });
  } finally {
    btnDownloadUpdate.disabled = false;
  }
});
btnInstallUpdate.addEventListener('click', async () => {
  btnInstallUpdate.disabled = true;
  renderUpdateStatus({ state: 'installing' });
  try {
    await api.installUpdate();
  } catch (error) {
    renderUpdateStatus({ state: 'error', message: error.message });
    btnInstallUpdate.disabled = false;
  }
});

btnSaveSettings.addEventListener('click', async () => {
  try {
    await saveSettings();
  } catch (error) {
    settingsStatus.textContent = `Could not save settings: ${error.message}`;
    showToast(`Could not save settings: ${error.message}`, 'error');
  }
});
sBtnBrowse.addEventListener('click', async () => {
  const folder = await api.selectFolder();
  if (folder) sFolder.value = folder;
});
btnTestConnection.addEventListener('click', async () => {
  try {
    const me = await api.isAuthorized();
    settingsStatus.textContent = me.authorized
      ? `Connected as ${me.user.firstName || me.user.id}`
      : 'Not connected';
  } catch (e) {
    settingsStatus.textContent = 'Test failed: ' + e.message;
  }
});

themeOptions.forEach((option) => {
  option.addEventListener('change', async () => {
    if (!option.checked) return;
    try {
      await api.setTheme(option.value);
      applyTheme(option.value);
    } catch (error) {
      log(`Could not update appearance: ${error.message}`);
      showToast(`Could not update appearance: ${error.message}`, 'error');
    }
  });
});

// Global dark / light toggle button
btnThemeToggle.addEventListener('click', async () => {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  try { await api.setTheme(next); } catch (e) { /* main not ready; still apply locally */ }
  applyTheme(next);
});

// ---------- scanned channels ----------
function selectedFileTypes() {
  const fileTypes = [];
  if (sTypeVideo.checked) fileTypes.push('video');
  if (sTypeDocument.checked) fileTypes.push('document');
  if (sTypePhoto.checked) fileTypes.push('photo');
  return fileTypes;
}

async function refreshChannelHistory(selectedId = channelId) {
  try {
    const channels = await api.listChannels();
    const options = channels.map((channel) => {
      const label = channel.title || channel.username || `Channel ${channel.id}`;
      const selected = Number(channel.id) === Number(selectedId) ? ' selected' : '';
      const username = escapeHtml(channel.username || '');
      return `<option value="${channel.id}" data-username="${username}"${selected}>${escapeHtml(label)} · ${channel.file_count} file(s)</option>`;
    });
    channelHistory.innerHTML =
      '<option value="">Previously scanned channels…</option>' + options.join('');
  } catch (e) { /* the picker is a convenience; scanning still works without it */ }
}

channelHistory.addEventListener('change', async () => {
  const id = Number(channelHistory.value);
  if (!id) return;
  const option = channelHistory.selectedOptions[0];
  const channel = option?.dataset.username || '';
  channelId = id;
  if (channel) channelInput.value = channel;
  const fileTypes = selectedFileTypes();
  files = (await api.getFiles(id)).filter((file) => fileTypes.includes(file.file_type));
  selected.clear();
  currentPage = 1;
  statusFilter.value = '';
  updateQueueNavigation();
  tableTitle.textContent = `Files — ${channel || option?.textContent || id}`;
  renderTable();
  updateStats();
  refreshChannelHistory(id);
});

// ---------- scan ----------
btnScan.addEventListener('click', async () => {
  const channel = channelInput.value.trim();
  if (!channel) return;
  const fileTypes = selectedFileTypes();
  if (fileTypes.length === 0) {
    showToast('Select at least one file type in Settings before scanning.', 'error');
    return;
  }

  btnScan.disabled = true;
  scanStatus.textContent = 'Scanning…';
  try {
    await api.setSetting('fileTypes', fileTypes.join(','));
    const res = await api.scan({ channel, fileTypes });
    channelId = res.channelId;
    channelInput.value = res.channel || channel;
    files = (await api.getFiles(channelId)).filter((file) => fileTypes.includes(file.file_type));
    selected.clear();
    currentPage = 1;
    statusFilter.value = '';
    updateQueueNavigation();
    scanStatus.textContent = `Found ${res.found} file(s)`;
    tableTitle.textContent = `Files — ${res.title || channel}`;
    renderTable();
    updateStats();
    showToast(`Found ${res.found} matching file${res.found === 1 ? '' : 's'}.`);
    const mediaSummary = Object.entries(res.mediaKinds || {})
      .map(([kind, total]) => `${kind}: ${total}`)
      .join(', ');
    log(
      `Scanned ${channel}: ${res.found} file(s) from ${res.scanned} message(s), ${res.media} with media` +
      `${mediaSummary ? ` (${mediaSummary})` : ''}`
    );
    await refreshChannelHistory(channelId);
  } catch (e) {
    scanStatus.textContent = 'Scan failed';
    log('Scan error: ' + e.message);
    showToast(`Scan failed: ${e.message}`, 'error');
  } finally {
    btnScan.disabled = false;
  }
});

// ---------- selection helpers ----------
function getFilteredRows() {
  const filter = filterInput.value.toLowerCase();
  const statusFilterVal = statusFilter.value;

  let rows = [...files];
  if (filter) rows = rows.filter((f) => String(f.filename || '').toLowerCase().includes(filter));
  if (statusFilterVal) rows = rows.filter((f) => f.status === statusFilterVal);
  return sortFiles(rows, sortColumn, sortAsc);
}

function renderTable() {
  fileTableBody.innerHTML = '';
  const rows = getFilteredRows();
  const totalPages = Math.ceil(rows.length / pageSize);
  currentPage = Math.min(Math.max(currentPage, 1), Math.max(totalPages, 1));
  const start = (currentPage - 1) * pageSize;
  const pageRows = rows.slice(start, start + pageSize);
  updateSortHeaders();

  if (pageRows.length === 0) {
    const emptyRow = document.createElement('tr');
    const emptyCell = document.createElement('td');
    emptyCell.className = 'empty-state';
    emptyCell.colSpan = 7;
    emptyCell.textContent = rows.length || files.length
      ? 'No files match these filters.'
      : 'Scan a channel to build your download queue.';
    emptyRow.appendChild(emptyCell);
    fileTableBody.appendChild(emptyRow);
  }

  for (const f of pageRows) {
    const tr = document.createElement('tr');
    const isSelected = selected.has(f.message_id);
    const checked = isSelected ? 'checked' : '';
    const filename = String(f.filename || 'Untitled file');
    const size = Number(f.file_size) > 0 ? formatBytes(Number(f.file_size)) : '-';
    const typeLabel = (f.file_type || 'other').toUpperCase();
    const status = downloadPaused && f.status === 'downloading' ? 'paused' : (f.status || 'pending');
    const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
    const progress = Math.max(0, Math.min(100, Number(f.progress) || 0));
    const progressValue = f.status === 'completed' ? 100 : progress;
    const progressLabel = f.status === 'completed'
      ? 'Complete'
      : f.status === 'downloading'
        ? `${progressValue}%`
        : f.status === 'pending'
          ? 'Queued'
          : statusLabel;
    const statusTone = {
      pending: 'badge-ghost',
      downloading: 'badge-info',
      paused: 'badge-warning',
      completed: 'badge-success',
      failed: 'badge-error',
      cancelled: 'badge-warning',
      skipped: 'badge-ghost',
    }[status] || 'badge-ghost';

    tr.innerHTML = `
      <td class="col-checkbox"><input class="checkbox checkbox-primary" type="checkbox" ${checked} data-id="${f.message_id}" aria-label="Select ${escapeHtml(filename)}"></td>
      <td class="filename-cell" title="${escapeHtml(filename)}">${escapeHtml(filename)}</td>
      <td class="size-cell">${size}</td>
      <td class="date-cell">${(f.message_date || '').slice(0, 10)}</td>
      <td class="type-cell">${escapeHtml(typeLabel)}</td>
      <td class="status-cell"><span class="badge ${statusTone} status-badge status-${escapeHtml(status)}">${escapeHtml(statusLabel)}</span></td>
      <td class="progress-cell">
        <div class="file-progress" role="progressbar" aria-label="Progress for ${escapeHtml(filename)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressValue}">
          <span class="file-progress-track"><span class="file-progress-fill" style="width:${progressValue}%"></span></span>
          <span class="progress-value">${escapeHtml(progressLabel)}</span>
        </div>
      </td>
    `;
    tr.classList.toggle('selected-row', isSelected);
    fileTableBody.appendChild(tr);
  }
  selectedCount.textContent = `Selected: ${selected.size} / ${files.length}`;
  queueCountBadge.textContent = `${files.length} ${files.length === 1 ? 'file' : 'files'}`;
  btnSelectAll.disabled = pageRows.length === 0;
  btnSelectNone.disabled = selected.size === 0;
  btnInvert.disabled = pageRows.length === 0;
  btnClearFiles.disabled = downloadRunning || !channelId;
  renderPagination(rows.length, totalPages, start);
  updateSelectionHeader();
}

function updateSelectionHeader() {
  const checkboxes = fileTableBody.querySelectorAll('input[type="checkbox"][data-id]');
  const selectedVisible = Array.from(checkboxes).filter((checkbox) => selected.has(Number(checkbox.dataset.id))).length;
  selectVisibleFiles.checked = checkboxes.length > 0 && selectedVisible === checkboxes.length;
  selectVisibleFiles.indeterminate = selectedVisible > 0 && selectedVisible < checkboxes.length;
  selectVisibleFiles.disabled = checkboxes.length === 0;
}

function getPageNumbers(page, totalPages) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1);
  if (page <= 3) return [1, 2, 3, 4, 'ellipsis', totalPages];
  if (page >= totalPages - 2) return [1, 'ellipsis', totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  return [1, 'ellipsis', page - 1, page, page + 1, 'ellipsis', totalPages];
}

function renderPagination(totalRows, totalPages, start) {
  filePagination.classList.toggle('hidden', totalPages <= 1);
  paginationSummary.textContent = totalRows
    ? `Showing ${start + 1}–${Math.min(start + pageSize, totalRows)} of ${totalRows}`
    : 'No files';
  paginationPrevious.disabled = currentPage <= 1;
  paginationNext.disabled = currentPage >= totalPages;
  paginationPages.replaceChildren();

  for (const page of getPageNumbers(currentPage, totalPages)) {
    if (typeof page !== 'number') {
      const ellipsis = document.createElement('span');
      ellipsis.className = 'pagination-ellipsis';
      ellipsis.setAttribute('aria-hidden', 'true');
      ellipsis.textContent = '…';
      paginationPages.appendChild(ellipsis);
      continue;
    }

    const button = document.createElement('button');
    button.className = 'pagination-page';
    button.type = 'button';
    button.textContent = page;
    button.setAttribute('aria-label', `Go to page ${page}`);
    if (page === currentPage) {
      button.classList.add('active');
      button.setAttribute('aria-current', 'page');
    }
    button.addEventListener('click', () => {
      currentPage = page;
      renderTable();
    });
    paginationPages.appendChild(button);
  }
}

function updateSortHeaders() {
  sortHeaders.forEach((button) => {
    const active = button.dataset.sort === sortColumn;
    button.classList.toggle('active', active);
    button.setAttribute('aria-sort', active ? (sortAsc ? 'ascending' : 'descending') : 'none');
  });
}

// ---------- selection events ----------
fileTableBody.addEventListener('change', (e) => {
  if (e.target.type === 'checkbox') {
    const id = Number(e.target.dataset.id);
    if (e.target.checked) selected.add(id); else selected.delete(id);
    e.target.closest('tr').classList.toggle('selected-row', e.target.checked);
    updateSelectedUI();
  }
});

selectVisibleFiles.addEventListener('change', () => {
  const visibleIds = Array.from(fileTableBody.querySelectorAll('input[type="checkbox"][data-id]'))
    .map((checkbox) => Number(checkbox.dataset.id));
  visibleIds.forEach((id) => {
    if (selectVisibleFiles.checked) selected.add(id);
    else selected.delete(id);
  });
  renderTable();
  updateSelectedUI();
});

btnSelectAll.addEventListener('click', () => {
  getCurrentPageRows().forEach((f) => selected.add(f.message_id));
  renderTable();
  updateSelectedUI();
});
btnSelectNone.addEventListener('click', () => {
  selected.clear();
  renderTable();
  updateSelectedUI();
});
btnInvert.addEventListener('click', () => {
  getCurrentPageRows().forEach((f) => {
    if (selected.has(f.message_id)) selected.delete(f.message_id); else selected.add(f.message_id);
  });
  renderTable();
  updateSelectedUI();
});

function getCurrentPageRows() {
  const start = (currentPage - 1) * pageSize;
  return getFilteredRows().slice(start, start + pageSize);
}

paginationPrevious.addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage--;
    renderTable();
  }
});
paginationNext.addEventListener('click', () => {
  const totalPages = Math.ceil(getFilteredRows().length / pageSize);
  if (currentPage < totalPages) {
    currentPage++;
    renderTable();
  }
});

btnClearFiles.addEventListener('click', async () => {
  if (!channelId || downloadRunning) return;
  const confirmed = window.confirm('Clear the scanned file list for this channel? Downloaded files on disk will not be deleted.');
  if (!confirmed) return;
  btnClearFiles.disabled = true;
  try {
    await api.clearFiles(channelId);
    files = [];
    selected.clear();
    currentPage = 1;
    renderTable();
    updateStats();
    await refreshChannelHistory(channelId);
    showToast('Scanned file list cleared.');
  } catch (error) {
    showToast(`Could not clear the file list: ${error.message}`, 'error');
  } finally {
    btnClearFiles.disabled = downloadRunning || !channelId;
  }
});

filterInput.addEventListener('input', () => {
  currentPage = 1;
  renderTable();
});
statusFilter.addEventListener('change', () => {
  currentPage = 1;
  updateQueueNavigation();
  renderTable();
});
queueNavLinks.forEach((link) => {
  link.addEventListener('click', () => {
    if (!views.settings.classList.contains('hidden')) show('main');
    statusFilter.value = link.dataset.queueStatus;
    currentPage = 1;
    updateQueueNavigation();
    renderTable();
  });
});

function updateQueueNavigation() {
  queueNavLinks.forEach((link) => {
    const active = link.dataset.queueStatus === statusFilter.value;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

sortHeaders.forEach((button) => {
  button.addEventListener('click', () => {
    const column = button.dataset.sort;
    if (column === sortColumn) {
      sortAsc = !sortAsc;
    } else {
      sortColumn = column;
      sortAsc = !['size', 'date', 'progress'].includes(column);
    }
    currentPage = 1;
    renderTable();
  });
});

function updateSelectedUI() {
  const checkboxes = fileTableBody.querySelectorAll('input[type="checkbox"]');
  checkboxes.forEach((cb) => {
    const id = Number(cb.dataset.id);
    cb.checked = selected.has(id);
  });
  selectedCount.textContent = `Selected: ${selected.size} / ${files.length}`;
  statSelected.textContent = selected.size;
  btnStart.disabled = downloadRunning || downloadStarting || selected.size === 0;
  updateSelectionHeader();
}

// ---------- download ----------
function setDownloadUI(running, paused = false, stopping = false) {
  downloadRunning = running;
  downloadPaused = paused;
  downloadStopping = stopping;
  btnStart.disabled = running || downloadStarting || selected.size === 0;
  btnClearFiles.disabled = running || !channelId;
  btnPause.disabled = !running || paused || stopping;
  btnResume.disabled = !running || !paused || stopping;
  btnStop.disabled = !running || stopping;
  btnRetryFailed.disabled = running || !files.some((file) => file.status === 'failed');
  pausedTag.textContent = stopping ? 'STOPPING…' : 'PAUSED';
  pausedTag.style.display = paused || stopping ? 'inline-flex' : 'none';
  pausedTag.classList.toggle('stopping-tag', stopping);
  renderTable();
  updateOverallProgress();
}

let downloadStarting = false;

async function startDownload(ids) {
  if (ids.length === 0 || downloadRunning || downloadStarting) return;
  const folder = sFolder.value.trim();
  if (!folder) {
    log('Choose a download folder before starting.');
    return;
  }

  downloadStarting = true;
  btnStart.disabled = true;
  try {
    const result = await api.download({ channelId, messageIds: ids, folder });
    if (!result.ok) throw new Error(result.error || 'Could not start the download queue');
    downloadBatchIds = ids;
    updateOverallProgress();
    log(`Download queue started: ${result.queued || ids.length} file(s)`);
  } catch (error) {
    log(`Download error: ${error.message}`);
    setDownloadUI(false, false);
  } finally {
    downloadStarting = false;
    btnStart.disabled = downloadRunning || selected.size === 0;
  }
}

btnStart.addEventListener('click', () => startDownload([...selected]));

async function runDownloadAction(action, label) {
  try {
    const result = await action();
    if (!result.ok) throw new Error(result.error || `Could not ${label.toLowerCase()}`);
  } catch (error) {
    log(`${label} error: ${error.message}`);
  }
}

btnPause.addEventListener('click', async () => {
  await runDownloadAction(() => api.pause(), 'Pause');
});
btnResume.addEventListener('click', async () => {
  await runDownloadAction(() => api.resume(), 'Resume');
});
btnStop.addEventListener('click', async () => {
  await runDownloadAction(() => api.stop(), 'Stop');
});
btnRetryFailed.addEventListener('click', async () => {
  if (!channelId) return;
  const failed = files.filter((f) => f.status === 'failed').map((f) => f.message_id);
  if (failed.length === 0) return;
  await startDownload(failed);
});

// listen for download events from main
api.onDownloadEvent((ev) => {
  const { message_id: id, status, progress, current, total, error } = ev;
  const f = files.find((x) => x.message_id === id);
  if (f) {
    f.status = status;
    if (progress !== undefined) f.progress = progress;
    if (Number(total) > 0) f.file_size = Number(total);
  }
  renderTable();

  currentText.textContent = f ? f.filename : `File ${id}`;
  currentBar.value = Math.max(0, Math.min(100, Number(progress) || 0));
  updateTransferTelemetry(id, Number(current) || 0, Number(total) || 0);

  if (status === 'completed') {
    log(`Completed: ${f ? f.filename : id}`);
  } else if (status === 'failed') {
    log(`Failed: ${f ? f.filename : id} — ${error || ''}`);
  } else if (status === 'cancelled') {
    log(`Stopped: ${f ? f.filename : id}`);
  }

  updateStats();
});

api.onDownloadState((state) => {
  const wasRunning = downloadRunning;
  const wasStopping = downloadStopping;
  setDownloadUI(state.running, state.paused, state.stopping);

  if (state.error) log(`Download manager error: ${state.error}`);
  if (wasRunning && !state.running) {
    log(wasStopping ? 'Download queue stopped.' : 'Download queue finished.');
  }
});

function updateTransferTelemetry(messageId, current, total) {
  const now = Date.now();
  if (lastTransferSample && lastTransferSample.messageId === messageId && now > lastTransferSample.time) {
    const bytesPerSecond = Math.max(0, (current - lastTransferSample.bytes) * 1000 / (now - lastTransferSample.time));
    speedText.textContent = bytesPerSecond > 0 ? `${formatBytes(bytesPerSecond)}/s` : '';
    const remaining = total > current && bytesPerSecond > 0
      ? Math.ceil((total - current) / bytesPerSecond)
      : 0;
    etaText.textContent = remaining ? `About ${formatDuration(remaining)} left` : '';
  } else {
    speedText.textContent = '';
    etaText.textContent = '';
  }
  lastTransferSample = { messageId, bytes: current, time: now };
}

function updateOverallProgress() {
  const batch = downloadBatchIds
    .map((id) => files.find((file) => file.message_id === id))
    .filter(Boolean);
  const totalBytes = batch.reduce((sum, file) => sum + Math.max(0, Number(file.file_size) || 0), 0);
  const transferredBytes = batch.reduce((sum, file) => {
    const size = Math.max(0, Number(file.file_size) || 0);
    if (file.status === 'completed') return sum + size;
    if (file.status === 'downloading') {
      return sum + size * Math.max(0, Math.min(100, Number(file.progress) || 0)) / 100;
    }
    return sum;
  }, 0);
  const completed = batch.filter((file) => file.status === 'completed').length;
  const percent = totalBytes > 0
    ? Math.min(100, transferredBytes / totalBytes * 100)
    : batch.length ? completed / batch.length * 100 : 0;
  const state = downloadStopping
    ? 'Stopping'
    : downloadPaused
      ? 'Paused'
      : downloadRunning
        ? 'Downloading'
        : 'Ready';

  overallText.textContent = batch.length
    ? `${state} · ${formatBytes(transferredBytes)} / ${formatBytes(totalBytes)} · ${completed}/${batch.length} files`
    : `${state} · 0 of ${selected.size} files`;
  overallBar.value = percent;
}

let lastTransferSample = null;

function formatDuration(seconds) {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return remainingSeconds ? `${minutes}m ${remainingSeconds}s` : `${minutes}m`;
}

// ---------- stats ----------
function updateStats() {
  const counts = { pending: 0, downloading: 0, completed: 0, failed: 0, skipped: 0, cancelled: 0 };
  let bytesDone = 0;
  for (const f of files) {
    counts[f.status] = (counts[f.status] || 0) + 1;
    if (f.status === 'completed') bytesDone += Number(f.file_size || 0);
  }
  const found = Object.values(counts).reduce((a, b) => a + b, 0);
  statFound.textContent = found;
  sidebarAllCount.textContent = files.length;
  sidebarDownloadingCount.textContent = counts.downloading;
  sidebarCompletedCount.textContent = counts.completed;
  sidebarFailedCount.textContent = counts.failed;
  statDownloaded.textContent = counts.completed;
  statSelected.textContent = selected.size;
  statFailed.textContent = counts.failed;
  statFailedChange.textContent = counts.failed ? 'Needs attention' : 'All clear';
  statFailedSub.textContent = counts.failed ? 'retry failed files' : 'no retries needed';
  statRemaining.textContent = counts.pending + counts.downloading + counts.cancelled;
  statBytes.textContent = formatBytes(bytesDone);
  btnRetryFailed.disabled = downloadRunning || counts.failed === 0;
  updateOverallProgress();
}

// ---------- restore last channel ----------
async function restoreLastChannel() {
  try {
    const s = await api.getSettings();
    if (s.lastChannel) {
      channelInput.value = s.lastChannel;
      channelId = s.lastChannelId;
      const fileTypes = (s.fileTypes || 'video,document,photo').split(',').filter(Boolean);
      files = (await api.getFiles(channelId)).filter((file) => fileTypes.includes(file.file_type));
      tableTitle.textContent = `Files — ${s.lastChannel}`;
      renderTable();
      updateStats();
    }
  } catch (e) { /* ignore */ }
  await refreshChannelHistory(channelId);
}

// ---------- misc ----------
btnClearLog.addEventListener('click', () => { logView.innerHTML = ''; });

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '-';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(1) + ' MB';
  return (bytes / 1024 ** 3).toFixed(2) + ' GB';
}

function escapeHtml(s) {
  if (s == null) return '';
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ---------- boot ----------
initTheme().then(async () => {
  const settings = await loadSettings();
  show('connect');
  if (!settings || !settings.apiId || !settings.apiHash) return;

  btnConnect.disabled = true;
  btnConnect.textContent = 'Restoring session…';
  connectError.textContent = '';
  try {
    const result = await api.connect({
      apiId: settings.apiId,
      apiHash: settings.apiHash,
      phone: settings.phone || '',
    });
    if (result.authorized) {
      await finishTelegramLogin(result.user);
    }
  } catch (error) {
    connectError.textContent = `Could not restore the Telegram session: ${error.message}`;
  } finally {
    btnConnect.disabled = false;
    btnConnect.textContent = 'Connect to Telegram';
  }
});
