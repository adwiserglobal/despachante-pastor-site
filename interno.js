import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

import { createKanban } from './interno-kanban.js';
import { buildVisaSections, exportVisaDocx, exportVisaPdf } from './interno-export.js';

const firebaseConfig = {
  apiKey: 'AIzaSyD05n9UT7vPVswl699-DXDJ-YZhiqSqVEU',
  authDomain: 'despachante-pastor-4e8fa.firebaseapp.com',
  projectId: 'despachante-pastor-4e8fa',
  storageBucket: 'despachante-pastor-4e8fa.firebasestorage.app',
  messagingSenderId: '195381885372',
  appId: '1:195381885372:web:d564095721a79e91a553b9',
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });
await setPersistence(auth, browserSessionPersistence);

const ALLOWED_EMAILS = new Set([
  'despachantepastorinterno@gmail.com',
  'desp.pastor@gmail.com',
]);

const gate = document.querySelector('#internal-gate');
const app = document.querySelector('#internal-app');
const loginButton = document.querySelector('#google-login');
const loginButtonText = loginButton.querySelector('span');
const loginMessage = document.querySelector('#internal-login-message');
const logoutButton = document.querySelector('#internal-logout');
const userEmailEl = document.querySelector('#internal-user-email');
const refreshButton = document.querySelector('#refresh-data');
const navButtons = [...document.querySelectorAll('.internal-nav-item')];
const contactsView = document.querySelector('#contacts-view');
const visasView = document.querySelector('#visas-view');
const viewTitle = document.querySelector('#view-title');
const kanbanRoot = document.querySelector('#kanban-root');
const overviewView = document.querySelector('#overview-view');
const overviewMetrics = document.querySelector('#overview-metrics');
const overviewToday = document.querySelector('#overview-today');
const overviewLastUpdated = document.querySelector('#overview-last-updated');
const overviewQueue = document.querySelector('#overview-queue');
const overviewQueueTitle = document.querySelector('#overview-queue-title');
const overviewQueueDescription = document.querySelector('#overview-queue-description');
const overviewQueueCount = document.querySelector('#overview-queue-count');
const overviewContactFunnel = document.querySelector('#overview-contact-funnel');
const overviewVisaFunnel = document.querySelector('#overview-visa-funnel');
const contactStats = document.querySelector('#contact-stats');
const visasBody = document.querySelector('#visas-table-body');
const visasEmpty = document.querySelector('#visas-empty');
const visaStats = document.querySelector('#visa-stats');
const visaSearchInput = document.querySelector('#visa-search');
const visaDateFrom = document.querySelector('#visa-date-from');
const visaDateTo = document.querySelector('#visa-date-to');
const visaFilterSummary = document.querySelector('#visa-filter-summary');
const visaClearFilters = document.querySelector('#visa-clear-filters');
const detailDialog = document.querySelector('#visa-detail-dialog');
const detailTitle = document.querySelector('#visa-detail-title');
const detailMeta = document.querySelector('#visa-detail-meta');
const detailContent = document.querySelector('#visa-detail-content');
const closeDetail = document.querySelector('#close-visa-detail');
const releaseNotesDialog = document.querySelector('#release-notes-dialog');
const releaseNotesDismiss = document.querySelector('#release-notes-dismiss');
const RELEASE_NOTES_VERSION = '2026-12-overview';

let currentUser = null;
let currentView = 'overview';
let overviewQueueMode = 'stale';
let overviewStaleDays = 3;
let contactRows = [];
let visaRows = [];
let loadingData = false;

function showLoginMessage(message, type = 'error') {
  loginMessage.textContent = message;
  loginMessage.className = `internal-message show ${type}`;
}

function clearLoginMessage() {
  loginMessage.textContent = '';
  loginMessage.className = 'internal-message';
}

function setLoginBusy(busy) {
  loginButton.disabled = busy;
  loginButtonText.textContent = busy ? 'Entrando...' : 'Entrar com Google';
}

function createText(tag, text, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = text == null || text === '' ? '—' : String(text);
  return el;
}

function fmtDate(value) {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  } catch {
    return '—';
  }
}

function readableService(value) {
  return ({
    'documentacao-veicular': 'Documentação veicular',
    transferencia: 'Transferência de veículo',
    regularizacao: 'Regularização',
    vistos: 'Vistos e internacionais',
    outro: 'Outro serviço',
  })[value] || value || 'Não informado';
}

function labelStatus(value) {
  return ({
    new: 'Novo', contacted: 'Contatado', in_progress: 'Em andamento', won: 'Convertido', closed: 'Encerrado',
    draft: 'Rascunho', submitted: 'Enviado', in_review: 'Em análise', needs_information: 'Pedir informação', completed: 'Concluído', archived: 'Arquivado',
  })[value] || value || '—';
}

async function api(action, payload = {}) {
  if (!currentUser) throw new Error('Sessão não encontrada.');
  const token = await currentUser.getIdToken(false);
  const response = await fetch('/api/internal', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify({ action, ...payload }),
  });

  let result = {};
  try { result = await response.json(); } catch {}

  if (response.status === 401) {
    await signOut(auth);
    throw new Error(result.error || 'Sua sessão expirou. Entre novamente.');
  }
  if (!response.ok) throw new Error(result.error || 'Não foi possível concluir a operação.');
  return result;
}

async function confirmServerAccess(user) {
  const email = String(user?.email || '').toLowerCase();
  if (!ALLOWED_EMAILS.has(email)) return false;
  if (!user.emailVerified) return false;
  currentUser = user;
  const result = await api('whoami');
  return result?.ok === true && String(result.email || '').toLowerCase() === email;
}

async function showReleaseNotesIfNeeded() {
  if (!currentUser || !releaseNotesDialog || releaseNotesDialog.open) return;
  try {
    const result = await api('release_note_status', { version: RELEASE_NOTES_VERSION });
    if (result?.seen) return;
  } catch (error) {
    console.warn('Não foi possível consultar as notas de atualização:', error);
  }
  if (!releaseNotesDialog.open) releaseNotesDialog.showModal();
}

releaseNotesDismiss?.addEventListener('click', () => {
  if (releaseNotesDialog?.open) releaseNotesDialog.close();
});

releaseNotesDialog?.addEventListener('close', () => {
  if (!currentUser) return;
  api('acknowledge_release_note', { version: RELEASE_NOTES_VERSION })
    .catch((error) => console.warn('Não foi possível registrar a leitura das notas:', error));
});

async function enterApp(user) {
  currentUser = user;
  userEmailEl.textContent = user.email || '';
  clearLoginMessage();
  gate.hidden = true;
  app.hidden = false;
  await loadAllData();
  await window.PastorLoader?.hide?.(550);
  await showReleaseNotesIfNeeded();
}

async function rejectSession(message) {
  try { await signOut(auth); } catch {}
  await window.PastorLoader?.hide?.(350);
  currentUser = null;
  app.hidden = true;
  gate.hidden = false;
  showLoginMessage(message || 'Esta conta Google não possui acesso à área interna.');
}

loginButton.addEventListener('click', async () => {
  clearLoginMessage();
  setLoginBusy(true);
  window.PastorLoader?.show();
  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;
    if (!await confirmServerAccess(user)) {
      await rejectSession('Esta conta Google não está autorizada para a área interna.');
      return;
    }
    await enterApp(user);
  } catch (error) {
    console.error(error);
    if (error?.code === 'auth/popup-closed-by-user') {
      showLoginMessage('Login cancelado.');
    } else if (error?.code === 'auth/unauthorized-domain') {
      showLoginMessage('Este domínio ainda não foi autorizado no Firebase Authentication.');
    } else {
      showLoginMessage(error?.message || 'Não foi possível entrar com Google.');
    }
  } finally {
    setLoginBusy(false);
  }
});

logoutButton.addEventListener('click', async () => {
  await signOut(auth);
  window.location.replace('/interno');
});

refreshButton.addEventListener('click', loadAllData);

visaSearchInput?.addEventListener('input', renderVisas);
visaDateFrom?.addEventListener('change', renderVisas);
visaDateTo?.addEventListener('change', renderVisas);
visaClearFilters?.addEventListener('click', () => {
  if (visaSearchInput) visaSearchInput.value = '';
  if (visaDateFrom) visaDateFrom.value = '';
  if (visaDateTo) visaDateTo.value = '';
  renderVisas();
});

function setInternalView(view) {
  currentView = view;
  navButtons.forEach((item) => item.classList.toggle('active', item.dataset.view === view));
  overviewView.hidden = view !== 'overview';
  contactsView.hidden = view !== 'contacts';
  visasView.hidden = view !== 'visas';
  viewTitle.textContent = ({
    overview: 'Visão geral',
    contacts: 'Contatos recebidos',
    visas: 'Formulários de visto',
  })[view] || 'Área interna';
}

// Atualiza o quadro automaticamente a cada minuto, sem interromper arrastes ou janelas abertas
setInterval(() => {
  if (document.hidden || !currentUser || loadingData || (kanban && kanban.busy)) return;
  loadAllData();
}, 60000);

document.addEventListener('internal:open-card', (event) => kanban?.openCard(event.detail));

navButtons.forEach((button) => {
  button.addEventListener('click', () => setInternalView(button.dataset.view));
});

document.querySelectorAll('[data-overview-action]').forEach((button) => {
  button.addEventListener('click', () => {
    const view = button.dataset.overviewAction;
    setInternalView(view);
    if (view === 'contacts') kanban?.setStatusFilter('');
    if (view === 'visas' && visaSearchInput) {
      visaSearchInput.value = '';
      renderVisas();
    }
  });
});

function renderStats(container, items) {
  container.replaceChildren();
  items.forEach(([label, value]) => {
    const card = document.createElement('div');
    card.className = 'internal-stat';
    card.append(createText('small', label), createText('strong', value));
    container.appendChild(card);
  });
}

function buildStatusSelect(value, options, onChange) {
  const select = document.createElement('select');
  select.className = 'status-select';
  options.forEach((option) => {
    const el = document.createElement('option');
    el.value = option;
    el.textContent = labelStatus(option);
    el.selected = option === value;
    select.appendChild(el);
  });
  select.addEventListener('change', async () => {
    const previous = value;
    select.disabled = true;
    try {
      await onChange(select.value);
      value = select.value;
    } catch (error) {
      select.value = previous;
      if (!error?.silent) {
        console.error(error);
        window.alert(error?.message || 'Não foi possível atualizar o status.');
      }
    } finally {
      select.disabled = false;
    }
  });
  return select;
}

function askInfoRequest(applicantName) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'info-request-dialog';
    const form = document.createElement('form');
    form.method = 'dialog';
    form.className = 'info-request-form';
    form.append(
      createText('span', 'INFORMAÇÕES ADICIONAIS'),
      createText('h2', 'O que você precisa do cliente?'),
      createText('p', `${applicantName || 'O cliente'} verá este pedido na área do cliente e poderá responder com texto e anexos.`)
    );
    const area = document.createElement('textarea');
    area.maxLength = 4000;
    area.rows = 6;
    area.placeholder = 'Ex.: Envie o comprovante de renda dos últimos 3 meses e o comprovante de residência.';
    area.required = true;
    const actions = document.createElement('div');
    actions.className = 'info-request-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'detail-button secondary-button';
    cancel.textContent = 'Cancelar';
    const send = document.createElement('button');
    send.type = 'submit';
    send.className = 'detail-button';
    send.textContent = 'Enviar pedido';
    actions.append(cancel, send);
    form.append(area, actions);
    dialog.appendChild(form);
    document.body.appendChild(dialog);
    let result = null;
    cancel.addEventListener('click', () => dialog.close());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = area.value.trim();
      if (text.length < 3) { area.focus(); return; }
      result = text;
      dialog.close();
    });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(result); });
    dialog.showModal();
    area.focus();
  });
}

function buildDeleteButton(what, onConfirm) {
  const button = document.createElement('button');
  button.className = 'detail-button danger-button';
  button.type = 'button';
  button.setAttribute('aria-label', 'Excluir formulário');
  button.title = 'Excluir formulário';
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 5v5m4-5v5"/></svg>';
  button.addEventListener('click', async () => {
    if (!window.confirm('Excluir ' + what + '?\n\nEsta ação é permanente e não pode ser desfeita.')) return;
    button.disabled = true;
    try {
      await onConfirm();
    } catch (error) {
      console.error(error);
      window.alert(error?.message || 'Não foi possível excluir.');
      button.disabled = false;
    }
  });
  return button;
}

let kanban = null;

function renderContacts() {
  const stages = kanban?.getStages?.() || [];
  const firstStageId = stages[0]?.id;
  const today = new Date().toISOString().slice(0, 10);
  renderStats(contactStats, [
    ['Total de contatos', contactRows.length],
    ['Na primeira coluna', contactRows.filter((row) => row.stage_id === firstStageId).length],
    ['Recebidos hoje', contactRows.filter((row) => String(row.created_at || '').slice(0, 10) === today).length],
  ]);
}

function publishData() {
  document.dispatchEvent(new CustomEvent('internal:data', {
    detail: { contacts: kanban?.getCards?.() || contactRows, stages: kanban?.getStages?.() || [], visas: visaRows },
  }));
}

function normalizeVisaSearch(value) {
  return String(value == null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function visaUpdateDateKey(row) {
  const value = row.updated_at || row.created_at;
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function visaMatchesFilters(row) {
  const query = normalizeVisaSearch(visaSearchInput?.value);
  if (query) {
    const searchableValues = [
      row.id,
      row.country,
      row.status,
      labelStatus(row.status),
      row.applicant_name,
      row.applicant_email,
      ...(Array.isArray(row.search_values) ? row.search_values : []),
    ];
    const normalizedValues = searchableValues.map(normalizeVisaSearch).filter(Boolean);
    const queryTokens = query.split(/\s+/).filter(Boolean);
    const allTermsMatch = queryTokens.every((token) =>
      normalizedValues.some((value) => value.includes(token))
    );
    const compactQuery = query.replace(/\s/g, '');
    const compactNumberMatch = normalizedValues.some((value) =>
      value.replace(/\s/g, '').includes(compactQuery)
    );
    if (!allTermsMatch && !compactNumberMatch) return false;
  }

  const updatedDate = visaUpdateDateKey(row);
  const from = visaDateFrom?.value || '';
  const to = visaDateTo?.value || '';
  if (from && (!updatedDate || updatedDate < from)) return false;
  if (to && (!updatedDate || updatedDate > to)) return false;
  return true;
}

function overviewDaysSince(value) {
  if (!value) return 0;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  date.setHours(0, 0, 0, 0);
  return Math.max(0, Math.floor((today.getTime() - date.getTime()) / 86400000));
}

function overviewDateInCurrentMonth(value) {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
}

function overviewRelativeAge(days) {
  if (days <= 0) return 'Atualizado hoje';
  if (days === 1) return 'há 1 dia';
  return `há ${days} dias`;
}

function renderOverviewMetric({ label, value, detail, icon, tone = 'navy', onClick }) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = `overview-metric ${tone}`;
  card.addEventListener('click', onClick);

  const top = document.createElement('span');
  top.className = 'overview-metric-top';
  const title = createText('span', label, 'overview-metric-label');
  const iconNode = document.createElement('span');
  iconNode.className = 'overview-metric-icon';
  iconNode.innerHTML = icon;
  top.append(title, iconNode);

  const count = createText('strong', value, 'overview-metric-value');
  const note = createText('span', detail, 'overview-metric-detail');
  const action = document.createElement('span');
  action.className = 'overview-metric-action';
  action.textContent = 'Ver detalhes';
  const arrow = document.createElement('span');
  arrow.textContent = '→';
  action.appendChild(arrow);
  card.append(top, count, note, action);
  overviewMetrics.appendChild(card);
}

function renderOverviewBreakdown(container, rows, total, onSelect) {
  container.replaceChildren();
  if (!total) {
    container.appendChild(createText('p', 'Nenhum registro nesta categoria.', 'overview-breakdown-empty'));
    return;
  }
  rows.forEach((row) => {
    const line = document.createElement('button');
    line.type = 'button';
    line.className = 'overview-breakdown-row';
    line.addEventListener('click', () => onSelect(row.key));
    const head = document.createElement('span');
    head.className = 'overview-breakdown-head';
    head.append(createText('span', row.label), createText('strong', row.value));
    const track = document.createElement('span');
    track.className = 'overview-breakdown-track';
    const fill = document.createElement('span');
    fill.className = 'overview-breakdown-fill';
    fill.style.width = `${Math.max(0, Math.min(100, (row.value / total) * 100))}%`;
    track.appendChild(fill);
    line.append(head, track);
    container.appendChild(line);
  });
}

function getOverviewQueues() {
  const openContactStatuses = new Set(['new', 'contacted', 'in_progress']);
  const openVisaStatuses = new Set(['draft', 'submitted', 'in_review', 'needs_information']);
  const stale = [];

  contactRows.forEach((row) => {
    if (!openContactStatuses.has(row.status)) return;
    const lastActivity = row.last_activity_at || row.created_at;
    const days = overviewDaysSince(lastActivity);
    if (days <= 3) return;
    stale.push({
      id: row.id,
      type: 'contact',
      name: row.name || 'Contato sem nome',
      subtitle: `${readableService(row.service)} · ${labelStatus(row.status)}`,
      date: lastActivity,
      days,
      open: () => {
        setInternalView('contacts');
        kanban?.openCard(row.id);
      },
    });
  });

  visaRows.forEach((row) => {
    if (!openVisaStatuses.has(row.status)) return;
    const lastActivity = row.last_activity_at || row.updated_at || row.created_at;
    const days = overviewDaysSince(lastActivity);
    if (days <= 3) return;
    stale.push({
      id: row.id,
      type: 'visa',
      name: row.applicant_name || 'Solicitante sem nome',
      subtitle: `Visto EUA · ${labelStatus(row.status)}`,
      date: lastActivity,
      days,
      open: () => {
        setInternalView('visas');
        openVisa(row);
      },
    });
  });

  stale.sort((a, b) => b.days - a.days);
  const completed = [
    ...contactRows
      .filter((row) => row.status === 'won' && overviewDateInCurrentMonth(row.completed_at))
      .map((row) => ({
        id: row.id,
        type: 'contact',
        name: row.name || 'Contato sem nome',
        subtitle: `${readableService(row.service)} · Atendimento concluído`,
        date: row.completed_at,
        days: overviewDaysSince(row.completed_at),
        open: () => {
          setInternalView('contacts');
          kanban?.openCard(row.id);
        },
      })),
    ...visaRows
      .filter((row) => row.status === 'completed' && overviewDateInCurrentMonth(row.completed_at))
      .map((row) => ({
        id: row.id,
        type: 'visa',
        name: row.applicant_name || 'Solicitante sem nome',
        subtitle: 'Visto EUA · Concluído',
        date: row.completed_at,
        days: overviewDaysSince(row.completed_at),
        open: () => {
          setInternalView('visas');
          openVisa(row);
        },
      })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  return { stale, completed };
}

function renderOverviewQueue() {
  const { stale, completed } = getOverviewQueues();
  overviewQueue.replaceChildren();

  const isCompleted = overviewQueueMode === 'completed';
  const rows = isCompleted
    ? completed
    : stale.filter((item) => item.days > overviewStaleDays);
  overviewQueueTitle.textContent = isCompleted
    ? 'Concluídos neste mês'
    : 'Solicitações sem atualização';
  overviewQueueDescription.textContent = isCompleted
    ? 'Atendimentos e vistos finalizados com conclusão registrada neste mês.'
    : `Itens em aberto sem movimentação registrada há mais de ${overviewStaleDays} dias.`;
  overviewQueueCount.textContent = String(rows.length);

  if (!rows.length) {
    const empty = document.createElement('div');
    empty.className = 'overview-queue-empty';
    empty.appendChild(createText('strong', isCompleted ? 'Nenhuma conclusão registrada neste mês.' : 'Tudo em dia por aqui.'));
    empty.appendChild(createText('p', isCompleted
      ? 'Quando um atendimento ou visto for marcado como concluído, ele aparecerá nesta lista.'
      : `Não há solicitações abertas acima de ${overviewStaleDays} dias sem atualização registrada.`));
    overviewQueue.appendChild(empty);
    return;
  }

  rows.slice(0, 8).forEach((item) => {
    const line = document.createElement('article');
    line.className = 'overview-queue-item';
    const info = document.createElement('div');
    info.className = 'overview-queue-info';
    const top = document.createElement('div');
    top.className = 'overview-queue-title-line';
    top.append(createText('strong', item.name), createText('span', item.type === 'visa' ? 'VISTO' : 'CONTATO', 'overview-type-chip'));
    info.append(top);
    info.appendChild(createText('span', item.subtitle, 'overview-queue-subtitle'));
    const meta = createText('span', isCompleted
      ? `Concluído em ${fmtDate(item.date)}`
      : `${overviewRelativeAge(item.days)} · Última movimentação em ${fmtDate(item.date)}`, 'overview-queue-meta');
    info.appendChild(meta);
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'overview-open-button';
    open.textContent = 'Abrir';
    open.addEventListener('click', item.open);
    line.append(info, open);
    overviewQueue.appendChild(line);
  });

  if (rows.length > 8) {
    overviewQueue.appendChild(createText('p', `Mostrando 8 de ${rows.length} registros. Use os indicadores acima para refinar a fila.`, 'overview-queue-more'));
  }
}

function renderOverview() {
  if (!overviewMetrics) return;
  const now = new Date();
  if (overviewToday) {
    overviewToday.textContent = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    }).format(now);
  }
  if (overviewLastUpdated) {
    overviewLastUpdated.textContent = `Dados atualizados às ${new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit', minute: '2-digit',
    }).format(now)}`;
  }

  const newContacts = contactRows.filter((row) => row.status === 'new').length;
  const inProgress = contactRows.filter((row) => ['contacted', 'in_progress'].includes(row.status)).length;
  const awaitingVisaAnalysis = visaRows.filter((row) => row.status === 'submitted').length;
  const pendingDocuments = visaRows.filter((row) =>
    row.status === 'needs_information' && row.info_request !== 'answered'
  ).length;
  const { stale, completed } = getOverviewQueues();
  const idleThreeDays = stale.filter((item) => item.days > 3).length;
  const idleSevenDays = stale.filter((item) => item.days > 7).length;

  overviewMetrics.replaceChildren();
  renderOverviewMetric({
    label: 'Novos contatos',
    value: newContacts,
    detail: 'Aguardando primeiro atendimento',
    tone: 'blue',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"/><path d="M4 20a8 8 0 0 1 16 0M19 8v6m-3-3h6"/></svg>',
    onClick: () => { setInternalView('contacts'); kanban?.setStatusFilter('new'); },
  });
  renderOverviewMetric({
    label: 'Atendimentos em andamento',
    value: inProgress,
    detail: 'Contatados ou em andamento',
    tone: 'gold',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 9h8M8 12h5"/></svg>',
    onClick: () => { setInternalView('contacts'); kanban?.setStatusFilter('active'); },
  });
  renderOverviewMetric({
    label: 'Vistos aguardando análise',
    value: awaitingVisaAnalysis,
    detail: 'Formulários enviados à equipe',
    tone: 'navy',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6V3Z"/><path d="M14 3v5h5M9 12h7M9 16h7"/></svg>',
    onClick: () => {
      setInternalView('visas');
      if (visaSearchInput) visaSearchInput.value = labelStatus('submitted');
      renderVisas();
    },
  });
  renderOverviewMetric({
    label: 'Pendências de documentos',
    value: pendingDocuments,
    detail: 'Aguardando retorno do cliente',
    tone: 'amber',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg>',
    onClick: () => {
      setInternalView('visas');
      if (visaSearchInput) visaSearchInput.value = labelStatus('needs_information');
      renderVisas();
    },
  });
  renderOverviewMetric({
    label: 'Sem atualização há +3 dias',
    value: idleThreeDays,
    detail: 'Solicitações ainda em aberto',
    tone: 'soft',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    onClick: () => { overviewQueueMode = 'stale'; overviewStaleDays = 3; renderOverviewQueue(); overviewQueue.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  });
  renderOverviewMetric({
    label: 'Sem atualização há +7 dias',
    value: idleSevenDays,
    detail: 'Prioridade de retorno',
    tone: 'rose',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg>',
    onClick: () => { overviewQueueMode = 'stale'; overviewStaleDays = 7; renderOverviewQueue(); overviewQueue.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  });
  renderOverviewMetric({
    label: 'Concluídos no mês',
    value: completed.length,
    detail: 'Com data de conclusão registrada',
    tone: 'green',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/><circle cx="12" cy="12" r="10"/></svg>',
    onClick: () => { overviewQueueMode = 'completed'; renderOverviewQueue(); overviewQueue.scrollIntoView({ behavior: 'smooth', block: 'center' }); },
  });

  const contactBreakdown = [
    { key: 'new', label: 'Novo', value: contactRows.filter((row) => row.status === 'new').length },
    { key: 'contacted', label: 'Contatado', value: contactRows.filter((row) => row.status === 'contacted').length },
    { key: 'in_progress', label: 'Em andamento', value: contactRows.filter((row) => row.status === 'in_progress').length },
    { key: 'won', label: 'Convertido', value: contactRows.filter((row) => row.status === 'won').length },
    { key: 'closed', label: 'Encerrado', value: contactRows.filter((row) => row.status === 'closed').length },
  ];
  const visaBreakdown = [
    { key: 'draft', label: 'Rascunho', value: visaRows.filter((row) => row.status === 'draft').length },
    { key: 'submitted', label: 'Enviado', value: visaRows.filter((row) => row.status === 'submitted').length },
    { key: 'in_review', label: 'Em análise', value: visaRows.filter((row) => row.status === 'in_review').length },
    { key: 'needs_information', label: 'Pedir informação', value: visaRows.filter((row) => row.status === 'needs_information').length },
    { key: 'completed', label: 'Concluído', value: visaRows.filter((row) => row.status === 'completed').length },
  ];
  renderOverviewBreakdown(overviewContactFunnel, contactBreakdown, contactRows.length, (status) => {
    setInternalView('contacts');
    kanban?.setStatusFilter(status);
  });
  renderOverviewBreakdown(overviewVisaFunnel, visaBreakdown, visaRows.length, (status) => {
    setInternalView('visas');
    if (visaSearchInput) visaSearchInput.value = labelStatus(status);
    renderVisas();
  });
  renderOverviewQueue();
}

function renderVisas() {
  visasBody.replaceChildren();
  const filteredRows = visaRows.filter(visaMatchesFilters);
  visasEmpty.hidden = filteredRows.length > 0;
  visasEmpty.textContent = visaRows.length
    ? 'Nenhum formulário corresponde à busca ou ao período selecionado.'
    : 'Nenhum formulário de visto encontrado.';
  if (visaFilterSummary) {
    visaFilterSummary.textContent = filteredRows.length === visaRows.length
      ? `Exibindo todos os ${visaRows.length} formulários.`
      : `Exibindo ${filteredRows.length} de ${visaRows.length} formulários.`;
  }
  renderStats(visaStats, [
    ['Total de formulários', visaRows.length],
    ['Enviados', visaRows.filter((row) => row.status === 'submitted').length],
    ['Em análise', visaRows.filter((row) => row.status === 'in_review').length],
  ]);

  filteredRows.forEach((row) => {
    const tr = document.createElement('tr');
    tr.appendChild(createText('td', fmtDate(row.updated_at || row.created_at)));

    const applicant = document.createElement('td');
    applicant.append(createText('strong', row.applicant_name || 'Sem nome'), createText('small', row.applicant_email || 'E-mail não informado'));
    tr.appendChild(applicant);

    tr.appendChild(createText('td', row.country === 'US' ? 'Estados Unidos' : row.country));
    tr.appendChild(createText('td', `${Number(row.current_step || 0) + 1}/5`));

    const statusCell = document.createElement('td');
    statusCell.appendChild(buildStatusSelect(row.status, ['draft', 'submitted', 'in_review', 'needs_information', 'completed', 'archived'], async (status) => {
      if (status === 'needs_information') {
        const message = await askInfoRequest(row.applicant_name);
        if (!message) throw Object.assign(new Error('cancelado'), { silent: true });
        await api('request_info', { id: row.id, message });
        row.info_request = 'open';
      } else {
        await api('update_visa_status', { id: row.id, status });
      }
      row.status = status;
      renderVisas();
    }));
    if (row.info_request === 'answered' && row.status === 'needs_information') {
      statusCell.appendChild(createText('small', '✓ Cliente respondeu'));
    } else if (row.info_request === 'open' && row.status === 'needs_information') {
      statusCell.appendChild(createText('small', 'Aguardando cliente'));
    }
    tr.appendChild(statusCell);

    const action = document.createElement('td');
    const button = document.createElement('button');
    button.className = 'detail-button';
    button.type = 'button';
    button.textContent = 'Abrir formulário';
    button.addEventListener('click', () => openVisa(row));
    action.appendChild(button);
    action.appendChild(buildDeleteButton(`o formulário de ${row.applicant_name || 'este solicitante'} e todos os anexos`, async () => {
      await api('delete_visa', { id: row.id });
      visaRows = visaRows.filter((item) => item.id !== row.id);
      renderVisas();
    }));
    tr.appendChild(action);
    visasBody.appendChild(tr);
  });
}

const fieldLabels = {
  full_name: 'Nome completo', cpf: 'CPF', birth_date: 'Data de nascimento', birth_place: 'Local de nascimento', marital_status: 'Estado civil', nationality: 'Nacionalidade', other_nationality: 'Outra nacionalidade', permanent_resident_elsewhere: 'Residência permanente em outro país', rg: 'RG', address: 'Endereço', city: 'Cidade', state: 'Estado', country: 'País', mailing_same: 'Endereço de correspondência igual', primary_phone: 'Telefone principal', secondary_phone: 'Telefone secundário', email: 'E-mail', social_media: 'Redes sociais', passport_number: 'Número do passaporte', passport_issue_place: 'Local de emissão do passaporte', passport_issue_date: 'Emissão do passaporte', passport_expiry_date: 'Validade do passaporte', passport_lost_stolen: 'Passaporte perdido/roubado', travel_purpose: 'Motivo da viagem', specific_travel_plans: 'Planos específicos de viagem', arrival_date: 'Chegada prevista', stay_duration: 'Duração da estadia', us_stay_address: 'Endereço nos EUA', trip_payer: 'Pagador da viagem', payer_relation: 'Relação com pagador', payer_phone: 'Telefone do pagador', payer_email: 'E-mail do pagador', travel_companions: 'Acompanhantes', been_to_us: 'Já esteve nos EUA', last_us_arrival: 'Última chegada aos EUA', last_us_stay: 'Última permanência', had_us_visa: 'Já teve visto americano', previous_visa_issue_date: 'Emissão do visto anterior', previous_visa_number: 'Número do visto anterior', same_visa_type: 'Mesmo tipo de visto', ten_fingerprints: 'Dez digitais coletadas', visa_lost_stolen: 'Visto perdido/roubado', visa_cancelled: 'Visto cancelado/revogado', visa_refused: 'Visto recusado', immigrant_petition: 'Petição de imigração', us_contact_name: 'Contato nos EUA', us_contact_org: 'Organização nos EUA', us_contact_relation: 'Relação com contato', us_contact_details: 'Dados do contato nos EUA', father_name: 'Nome do pai', father_birth_date: 'Nascimento do pai', father_in_us: 'Pai nos EUA', mother_name: 'Nome da mãe', mother_birth_date: 'Nascimento da mãe', mother_in_us: 'Mãe nos EUA', spouse_name: 'Nome do cônjuge', spouse_birth: 'Nascimento do cônjuge', close_relatives_us: 'Parentes próximos nos EUA', other_relatives_us: 'Outros parentes nos EUA', occupation: 'Ocupação', employer_school: 'Empregador/instituição', role: 'Cargo/função/curso', employment_dates: 'Período de vínculo', employer_address: 'Endereço profissional', employer_phone: 'Telefone profissional', monthly_income: 'Renda mensal', previously_employed: 'Empregos anteriores', education_history: 'Histórico acadêmico', institution_name: 'Instituição', course_name: 'Curso', course_dates: 'Período do curso', languages: 'Idiomas', traveled_last_5_years: 'Viagens nos últimos 5 anos', countries_visited: 'Países visitados', organizations: 'Organizações', military_service: 'Serviço militar', communicable_disease: 'Doença transmissível', mental_physical_threat: 'Condição mental/física relevante', deported: 'Deportação/remoção', additional_notes: 'Observações', declaration: 'Declaração aceita',
};
Object.assign(fieldLabels, { ex_spouse_name: 'Nome do ex-esposo(a)', ex_spouse_birth_place: 'Cidade de nascimento do ex-esposo(a)', ex_spouse_birth_date: 'Nascimento do ex-esposo(a)', marriage_date: 'Data do casamento', divorce_date: 'Data do divórcio', employer_school: 'Empregador atual / CNPJ' });

function humanValue(value) {
  if (value === true || value === 'sim') return 'Sim';
  if (value === false || value === 'nao') return 'Não';
  if (Array.isArray(value)) return value.join(', ');
  if (value && typeof value === 'object') return JSON.stringify(value, null, 2);
  return value == null || value === '' ? '—' : String(value);
}

function normalizeVisaFormData(value) {
  let data = value;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { data = {}; }
  }
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

function showPrintPreparingPage(popup, mode) {
  popup.document.title = 'Preparando impressão';
  const style = popup.document.createElement('style');
  style.textContent = 'body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f7fa;color:#14233b;font:16px Arial,sans-serif}main{max-width:440px;padding:32px;text-align:center}h1{font-size:20px;margin:0 0 10px}p{color:#5b6a80;margin:0}';
  popup.document.head.appendChild(style);
  const main = popup.document.createElement('main');
  const title = popup.document.createElement('h1');
  title.textContent = 'Preparando sua impressão';
  const message = popup.document.createElement('p');
  message.textContent = mode === 'attachments'
    ? 'Estamos organizando os documentos selecionados.'
    : 'Estamos organizando o formulário e os documentos.';
  main.append(title, message);
  popup.document.body.replaceChildren(main);
}

function choosePrintMode() {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'info-request-dialog';
    const content = document.createElement('div');
    content.className = 'info-request-form';
    content.append(
      createText('span', 'OPÇÕES DE IMPRESSÃO'),
      createText('h2', 'O que deseja imprimir?'),
      createText('p', 'Escolha se deseja imprimir o formulário completo ou somente os documentos anexados.')
    );
    const actions = document.createElement('div');
    actions.className = 'info-request-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'detail-button secondary-button';
    cancel.textContent = 'Cancelar';
    const attachments = document.createElement('button');
    attachments.type = 'button';
    attachments.className = 'detail-button secondary-button';
    attachments.textContent = 'Somente anexos';
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'detail-button';
    all.textContent = 'Formulário completo';
    actions.append(cancel, attachments, all);
    content.appendChild(actions);
    dialog.appendChild(content);
    document.body.appendChild(dialog);

    let result = null;
    const selectMode = (mode) => {
      // A nova aba só é criada depois da escolha, diretamente no clique da opção.
      const popup = window.open('', '_blank');
      if (!popup) {
        window.alert('Permita pop-ups para abrir a impressão.');
        return;
      }
      try {
        showPrintPreparingPage(popup, mode);
      } catch (error) {
        popup.close();
        window.alert('Não foi possível abrir a janela de impressão. Tente novamente.');
        return;
      }
      result = { mode, popup };
      dialog.close();
    };

    cancel.addEventListener('click', () => dialog.close());
    attachments.addEventListener('click', () => selectMode('attachments'));
    all.addEventListener('click', () => selectMode('all'));
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    }, { once: true });
    dialog.showModal();
  });
}

async function openVisa(row) {
  try {
    const { row: detail, info_requests: infoRequests = [] } = await api('get_visa', { id: row.id });
    if (!detail?.id) throw new Error('O servidor não retornou os dados desta solicitação.');

    const formData = normalizeVisaFormData(detail.form_data);
    const applicantName = formData.full_name || formData.applicant_name || row.applicant_name || 'Solicitação de visto';
    detailTitle.textContent = applicantName;
    detailMeta.textContent = `${formData.applicant_relationship || 'Titular'} • ${labelStatus(detail.status)} • Atualizado em ${fmtDate(detail.updated_at || detail.created_at)}`;
    detailContent.replaceChildren();

    const sections = buildVisaSections(formData, fieldLabels);
    if (!sections.length) {
      throw new Error('Este registro não contém respostas disponíveis para exibição.');
    }
    const exportData = { title: detailTitle.textContent, meta: detailMeta.textContent, sections };

    const toolbar = document.createElement('div');
    toolbar.className = 'visa-export-bar';
    [
      { label: 'Imprimir', action: 'print', className: 'print-button' },
      { label: 'Exportar PDF', action: 'pdf', className: 'secondary-export-button' },
      { label: 'Exportar DOCX', action: 'docx', className: 'secondary-export-button' },
    ].forEach(({ label, action, className }) => {
      const exportButton = document.createElement('button');
      exportButton.type = 'button';
      exportButton.className = `detail-button ${className}`;
      exportButton.textContent = label;
      exportButton.addEventListener('click', async () => {
        if (action === 'docx') {
          try {
            exportVisaDocx(exportData);
          } catch (error) {
            window.alert(error?.message || 'Não foi possível exportar.');
          }
          return;
        }

        exportButton.disabled = true;
        let printWindow = null;
        let printMode = 'all';

        try {
          if (action === 'print') {
            const choice = await choosePrintMode();
            if (!choice) return;
            printMode = choice.mode;
            printWindow = choice.popup;
          } else {
            printWindow = window.open('', '_blank');
            if (!printWindow) throw new Error('Permita pop-ups para exportar o formulário.');
            showPrintPreparingPage(printWindow, 'all');
          }

          const fileItems = sections
            .flatMap((group) => group.items)
            .filter((item) => item.isFile && item.hasFile && formData[item.key]);

          if (printMode === 'attachments' && !fileItems.length) {
            printWindow.close();
            printWindow = null;
            window.alert('Este formulário não possui documentos anexados.');
            return;
          }

          const attachments = await Promise.all(fileItems.map(async (item) => {
            const { url } = await api('get_visa_document', { id: detail.id, field: item.key });
            if (!url) throw new Error(`Não foi possível acessar o anexo: ${item.label}.`);
            const storagePath = String(formData[item.key]);
            const extension = storagePath.split('.').pop().split('?')[0].toLowerCase();
            return {
              label: item.label,
              fileName: storagePath.split('/').pop() || item.label,
              url,
              kind: extension === 'pdf' ? 'pdf' : 'image',
            };
          }));

          exportVisaPdf({
            ...exportData,
            title: printMode === 'attachments' ? 'Documentos anexados' : exportData.title,
            sections: printMode === 'attachments' ? [] : exportData.sections,
            mode: printMode,
            attachments,
            popup: printWindow,
          });
        } catch (error) {
          if (printWindow && !printWindow.closed) printWindow.close();
          window.alert(error?.message || 'Não foi possível preparar os anexos para impressão.');
        } finally {
          exportButton.disabled = false;
        }
      });
      toolbar.appendChild(exportButton);
    });
    detailContent.appendChild(toolbar);

    const dataSections = sections.map((group) => {
      const section = document.createElement('section');
      section.className = 'visa-data-section';
      section.appendChild(createText('h3', group.title));
      const grid = document.createElement('div');
      grid.className = 'visa-data-grid';
      group.items.forEach((entry) => {
        const item = document.createElement('div');
        const displayValue = String(entry.value ?? '—');
        item.className = `visa-data-item${displayValue.length > 100 ? ' full' : ''}`;
        item.appendChild(createText('small', entry.label));
        if (entry.hasFile) {
          const button = document.createElement('button');
          button.className = 'detail-button';
          button.type = 'button';
          button.textContent = 'Abrir anexo ↗';
          button.addEventListener('click', async () => {
            button.disabled = true;
            const popup = window.open('', '_blank');
            try {
              const {url} = await api('get_visa_document', {id:detail.id,field:entry.key});
              if (popup) { popup.opener = null; popup.location.href = url; } else { window.location.assign(url); }
            } catch (error) {
              if (popup) popup.close();
              window.alert(error?.message || 'Não foi possível abrir este anexo.');
            } finally {
              button.disabled = false;
            }
          });
          item.appendChild(button);
        } else {
          item.appendChild(createText('strong', displayValue));
        }
        grid.appendChild(item);
      });
      section.appendChild(grid);
      return section;
    });
    if (infoRequests.length) {
      const requestsSection = document.createElement('section');
      requestsSection.className = 'visa-data-section';
      requestsSection.appendChild(createText('h3', 'Pedidos de informação'));
      infoRequests.forEach((request) => {
        const box = document.createElement('div');
        box.className = 'visa-data-item full info-thread';
        box.appendChild(createText('small', `Pedido em ${fmtDate(request.created_at)}${request.requested_by ? ' · ' + request.requested_by : ''}`));
        box.appendChild(createText('strong', request.message));
        const reply = document.createElement('div');
        reply.className = 'info-reply';
        if (request.status === 'answered') {
          reply.appendChild(createText('small', `Resposta do cliente em ${fmtDate(request.replied_at)}`));
          if (request.reply_text) reply.appendChild(createText('strong', request.reply_text));
          (request.reply_files || []).forEach((file, index) => {
            const open = document.createElement('button');
            open.className = 'detail-button';
            open.type = 'button';
            open.textContent = `Abrir anexo ${index + 1} ↗`;
            open.addEventListener('click', async () => {
              open.disabled = true;
              const popup = window.open('', '_blank');
              try {
                const { url } = await api('get_info_reply_file', { request_id: request.id, index });
                if (popup) { popup.opener = null; popup.location.href = url; } else { window.location.assign(url); }
              } catch (error) {
                if (popup) popup.close();
                window.alert(error?.message || 'Não foi possível abrir este anexo.');
              } finally { open.disabled = false; }
            });
            reply.appendChild(open);
          });
        } else {
          reply.appendChild(createText('small', 'Aguardando resposta do cliente'));
        }
        box.appendChild(reply);
        requestsSection.appendChild(box);
      });
      detailContent.appendChild(requestsSection);
    }
    dataSections.forEach((section) => detailContent.appendChild(section));
    detailDialog.showModal();
  } catch (error) {
    window.alert(error?.message || 'Não foi possível abrir o formulário.');
  }
}

closeDetail.addEventListener('click', () => detailDialog.close());
detailDialog.addEventListener('click', (event) => {
  if (event.target === detailDialog) detailDialog.close();
});

async function loadAllData() {
  if (!currentUser || loadingData) return;
  loadingData = true;
  refreshButton.disabled = true;
  refreshButton.textContent = 'Atualizando...';
  try {
    const [quotes, visas] = await Promise.all([
      api('list_quotes'),
      api('list_visas'),
    ]);
    contactRows = quotes.rows || [];
    visaRows = visas.rows || [];
    if (!kanban) {
      kanban = createKanban({
        root: kanbanRoot, api, readableService, fmtDate,
        onChange: ({ cards }) => { contactRows = cards; renderContacts(); publishData(); },
      });
    }
    kanban.set(contactRows, quotes.stages || []);
    renderVisas();
    renderOverview();
    publishData();
  } catch (error) {
    console.error(error);
    if (!auth.currentUser) {
      await rejectSession(error?.message || 'Sua sessão expirou. Entre novamente.');
    } else {
      window.alert(error?.message || 'Não foi possível carregar os dados internos.');
    }
  } finally {
    loadingData = false;
    refreshButton.disabled = false;
    refreshButton.textContent = 'Atualizar';
  }
}

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    currentUser = null;
    app.hidden = true;
    gate.hidden = false;
    await window.PastorLoader?.hide?.(0);
    return;
  }

  try {
    setLoginBusy(true);
    window.PastorLoader?.show();
    if (!await confirmServerAccess(user)) {
      await rejectSession('Esta conta Google não está autorizada para a área interna.');
      return;
    }
    await enterApp(user);
  } catch (error) {
    console.error(error);
    await rejectSession(error?.message || 'Não foi possível validar seu acesso.');
  } finally {
    setLoginBusy(false);
  }
});
