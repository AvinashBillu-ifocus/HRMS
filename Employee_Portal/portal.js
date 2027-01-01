const byId = id => document.getElementById(id);
import { loadHRMSState, saveHRMSState, STORAGE_KEY } from '/src/services/storageService.ts';
import { loadLeaveData, employeeTypes, balances, approvalPlan, recordLeaveChanges, storageKey } from '/src/components/leave/leaveData.ts';

const dayMs = 86400000;
function localDay() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}
let today = localDay();
const relative = offset => new Date(today + offset * dayMs).toISOString().slice(0, 10);
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'
});
const format = date => dateFormat.format(new Date(date));
const duration = item => (Date.parse(item.end) - Date.parse(item.start)) / dayMs + 1;
const range = item => item.start === item.end ? format(item.start) : format(item.start) + ' – ' + format(item.end);
const dayLabel = n => n + (n === 1 ? ' day' : ' days');

// Fixed preview identity until employee sign-in is available.
const employeeId = '20261778';
const icons = new Map([['EL','case'], ['CL','sun'], ['SL','medical'], ['CO','clock']]);
let data;
let types = [];
let applications = [];
let client;

function renderBalances() {
  const cards = byId('balances');
  cards.replaceChildren();
  const assigned = data.clientFor(employeeId);
  if (!data.clientTypes?.[assigned?.id] && !data.allowances[employeeId] &&
      !types.some(type => type.balance && type.defaultDays > 0)) {
    const notice = document.createElement('p');
    notice.className = 'balance-notice';
    notice.textContent = 'No saved leave allowances found for ' + client.name +
      '. Open the employee portal in the browser profile where Admin configured the allowances.';
    cards.append(notice);
    return;
  }
  for (const type of types.filter(t => t.balance)) {
    const totals = balances(data, employeeId, type);
    const monthly = type.grantFrequency === 'Monthly';
    const used = monthly ? totals.takenThisMonth : totals.taken;
    const grant = monthly ? totals.grantedThisMonth : totals.granted;
    const percent = totals.granted ? Math.min(100, 100 * totals.left / totals.granted) : 0;
    const card = document.createElement('article');
    card.innerHTML = `
      <div class="card-title"><div></div><span><svg aria-hidden="true"><use href="#${icons.get(type.code) ?? 'calendar'}"/></svg></span></div>
      <p class="total"><strong>${totals.left}</strong> days left</p>
      <div class="track"><div style="width:${percent}%"></div></div>
      <div class="usage"><span>${monthly ? 'Monthly' : 'Yearly'}</span><b>${used}/${grant}<em>${totals.carried ? ' +' + totals.carried : ''}</em></b></div>`;
    card.querySelector('.card-title div').textContent = type.name;
    card.querySelector('.usage b').title = `${used} taken / ${grant} granted this ${monthly ? 'month' : 'year'}`;
    card.querySelector('.usage em').title = `${totals.carried} carried forward from previous months`;
    cards.append(card);
  }
  if (!cards.children.length) cards.textContent = 'No leave balances configured for this client.';
}

function refreshLeave() {
  try {
    const state = loadHRMSState();
    const employee = state.masterEmployees.find(e => e.employeeId === employeeId);
    if (!employee) throw new Error('Employee not found');
    hrms = state;
    data = loadLeaveData(state.masterEmployees, state.clients);
    const name = data.clientFor(employeeId)?.clientName || employee.clientName || 'Unassigned';
    client = { name, opensOn: name.toLowerCase() === 'amagi' ? 20 : 25 };
    byId('initials').textContent = (employee.firstName.charAt(0) + employee.lastName.charAt(0)).toUpperCase();
    byId('employee-name').textContent = (employee.firstName + ' ' + employee.lastName).trim();
    byId('employee-code').textContent = 'Employee · ' + employeeId;
    const assigned = employeeTypes(data, employeeId);
    types = assigned.filter(t => t.active);
    applications = data.requests.filter(r => r.employeeId === employeeId)
      .sort((a, b) => Date.parse(b.applied) - Date.parse(a.applied))
      .map(r => ({
        ...r, code: assigned.find(t => t.id === r.type)?.code, type: assigned.find(t => t.id === r.type)?.name ?? r.type, reason: r.reason || '—'
      }));
    const select = byId('type');
    const selected = select.value;
    select.replaceChildren(new Option('Select leave type', ''));
    for (const type of types) select.add(new Option(type.name, type.id));
    select.value = types.some(t => t.id === selected) ? selected : '';
    byId('apply').disabled = !types.length;
    byId('data-error').textContent = '';
    renderBalances();
    showMonth(calendarMonth);
    render();
    if (byId('application').open) form.dispatchEvent(new Event('input'));
    return true;
  } catch (error) {
    console.error(error);
    byId('apply').disabled = true;
    byId('data-error').textContent = 'Unable to load employee ' + employeeId + '. Check the Admin employee record and browser storage.';
    return false;
  }
}

function badge(status) {
  const span = document.createElement('span');
  span.className = 'badge ' + status;
  span.textContent = status;
  return span;
}

function showDetails(item) {
  const list = byId('detail-list');
  list.replaceChildren();
  const entries = [
    ['Leave Type', item.type], ['Status', badge(item.status)], ['Leave Dates', range(item)],
    ['Duration', dayLabel(duration(item))], ['Applied On', format(item.applied)], ['Reason', item.reason]
  ];
  const decision = item.history?.slice().reverse().find(event =>
    ['Approved', 'Approved after rejection', 'Rejected'].includes(event.action));
  if (decision?.at) entries.push([item.status + ' On', format(decision.at)]);
  if (item.comment) entries.push(['HR comment', item.comment]);
  for (const [name, value] of entries) {
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = name;
    description.append(value);
    list.append(term, description);
  }
  byId('details').showModal();
}

const monthFormat = new Intl.DateTimeFormat('en-GB', {
  month: 'long', year: 'numeric', timeZone: 'UTC'
});
let calendarMonth = new Date(today);

let hrms;
const monthKey = () => calendarMonth.toISOString().slice(0, 7);
const sheetForMonth = () => hrms?.timesheets.find(t => t.employeeId === employeeId && t.month === monthKey());
const isSubmitted = sheet => !!sheet && !['Draft', 'Returned to Employee'].includes(sheet.status);
const leaveFor = iso => applications.find(a => a.status !== 'Rejected' && a.start <= iso && iso <= a.end);

function calendarEntry(iso, weekend, request) {
  if (request) {
    // Preserve exact labels alongside Finance's existing attendance codes.
    return ({ WFH: '8hrs', SL: 'SL', LOP: 'ONL' })[request.code] || 'AL';
  }
  if (weekend) return weekendEntries.get(iso) ?? sheetForMonth()?.employeeEntries?.[iso] ?? '';
  return iso < relative(0) ? '8hrs' : '';
}
const weekendEntries = new Map();
const submitMonth = byId('submit-month');

function updateSubmission() {
  const first = calendarMonth.getTime();
  const opens = first + (client.opensOn - 1) * dayMs;
  const ends = Date.UTC(calendarMonth.getUTCFullYear(), calendarMonth.getUTCMonth() + 1, 0);
  const submitted = isSubmitted(sheetForMonth());
  submitMonth.disabled = submitted || today < opens || today > ends;
  submitMonth.textContent = submitted ? 'Submitted' : sheetForMonth()?.status === 'Returned to Employee' ? 'Resubmit' : 'Submit';
  submitMonth.classList.toggle('submitted', submitted);
  const windowLabel = submitted ? sheetForMonth().status
    : today > ends ? 'Closed on ' + format(ends)
    : today < opens ? 'Submit ' + client.opensOn + '–' + format(ends)
    : 'Due ' + format(ends);
  byId('submission-window').textContent = client.name + ' · ' + windowLabel;
}

submitMonth.onclick = () => {
  refreshToday();
  if (!refreshLeave() || submitMonth.disabled) return;
  const previous = sheetForMonth();
  const employee = hrms.masterEmployees.find(e => e.employeeId === employeeId);
  const employeeName = byId('employee-name').textContent;
  const month = monthKey();
  const entries = {};
  const portalDays = {};
  const now = new Date().toISOString();
  const date = new Date(calendarMonth);
  while (date.getUTCMonth() === calendarMonth.getUTCMonth()) {
    const iso = date.toISOString().slice(0, 10);
    const request = leaveFor(iso);
    const code = calendarEntry(iso, [0, 6].includes(date.getUTCDay()), request);
    entries[iso] = code;
    if (request) portalDays[iso] = { code, label: request.type, status: request.status };
    date.setUTCDate(date.getUTCDate() + 1);
  }
  const sheet = {
    ...previous, id: previous?.id ?? crypto.randomUUID(), month,
    employeeRecordId: employee.id, employeeId, employeeName,
    designation: employee.designation, department: employee.department,
    reportingManager: employee.reportingManager, entries, employeeEntries: { ...entries }, portalDays,
    status: 'Employee Submitted', submittedAt: now, submittedByEmployeeId: employeeId,
    submittedByEmployeeName: employeeName, createdAt: previous?.createdAt ?? now, updatedAt: now,
    auditHistory: [...(previous?.auditHistory ?? []), {
      id: crypto.randomUUID(), modifiedAt: now, modifiedBy: employeeName,
      action: previous?.status === 'Returned to Employee' ? 'Resubmitted' : 'Submitted'
    }]
  };
  const timesheets = previous ? hrms.timesheets.map(t => t === previous ? sheet : t) : [...hrms.timesheets, sheet];
  const next = { ...hrms, timesheets };
  if (!saveHRMSState(next)) {
    showToast('Timesheet could not be saved. Refresh and try again.');
    return;
  }
  hrms = next;
  showMonth(calendarMonth);
  showToast(monthFormat.format(calendarMonth) + ' timesheet submitted for Finance Review');
};

function showMonth(date) {
  calendarMonth = new Date(date);
  calendarMonth.setUTCDate(1);
  byId('month').textContent = monthFormat.format(calendarMonth);
  updateSubmission();
  const sheet = sheetForMonth();
  const locked = isSubmitted(sheet);
  const grid = byId('calendar-days');
  grid.replaceChildren();
  const offset = (calendarMonth.getUTCDay() + 6) % 7;
  const last = new Date(calendarMonth);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const days = last.getUTCDate();
  const weeks = Math.ceil((offset + days) / 7);
  for (let week = 0; week < weeks; week++) {
    const row = grid.insertRow();
    for (let column = 0; column < 7; column++) {
      const cell = row.insertCell();
      const day = week * 7 + column - offset + 1;
      if (day < 1 || day > days) continue;
      const iso = new Date(calendarMonth.getTime() + (day - 1) * dayMs).toISOString().slice(0, 10);
      const live = leaveFor(iso);
      const saved = sheet?.portalDays?.[iso];
      const request = !locked ? live : saved && saved.code === sheet.entries[iso]
        ? { type: saved.label, status: saved.status } : undefined;
      const code = locked ? sheet.entries[iso] : calendarEntry(iso, column >= 5, request);
      const number = document.createElement('span');
      number.className = 'day-number';
      number.textContent = day;
      if (column >= 5 && !request) {
        const weekend = document.createElement('div');
        weekend.className = 'day weekend';
        if (iso === relative(0)) weekend.setAttribute('aria-current', 'date');
        const entry = document.createElement('select');
        entry.setAttribute('aria-label', 'Weekend entry for ' + format(iso));
        entry.dataset.date = iso;
        entry.add(new Option('-- Select --', ''));
        for (const code of ['8hrs', 'SL', 'AL', 'ONL']) entry.add(new Option(code, code));
        entry.value = code || '';
        entry.disabled = locked;
        entry.onchange = () => {
          if (entry.value) weekendEntries.set(iso, entry.value);
          else weekendEntries.set(iso, '');
        };
        if (iso >= relative(0) && !entry.disabled) {
          const apply = document.createElement('button');
          apply.title = 'Apply for leave on ' + format(iso);
          apply.setAttribute('aria-label', apply.title);
          apply.append(number);
          apply.onclick = () => openApplication(iso);
          weekend.append(apply);
        } else weekend.append(number);
        weekend.append(entry);
        cell.append(weekend);
        continue;
      }
      const button = document.createElement('button');
      button.className = 'day';
      button.dataset.date = iso;
      if (iso === relative(0)) button.setAttribute('aria-current', 'date');
      button.append(number);
      if (request) {
        const label = badge(request.status);
        label.textContent = request.type;
        label.dataset.short = request.type.split(' ').map(word => word[0]).join('');
        button.append(label);
        button.disabled = !live || live.type !== request.type;
      } else if (code) {
        const worked = document.createElement('span');
        worked.className = 'worked';
        worked.textContent = code;
        button.append(worked);
        button.disabled = true;
      }
      if (locked && !request) button.disabled = true;
      const description = request ? request.type + ' · ' + request.status
        : button.disabled ? (code || 'Blank') + ' - Locked' : 'Apply for leave';
      button.title = format(iso) + ' · ' + description;
      button.setAttribute('aria-label', button.title);
      if (!button.disabled) button.onclick = () => request ? showDetails(live) : openApplication(iso);
      cell.append(button);
    }
  }
}

byId('previous-month').onclick = () => showMonth(calendarMonth.setUTCMonth(calendarMonth.getUTCMonth() - 1));
byId('next-month').onclick = () => showMonth(calendarMonth.setUTCMonth(calendarMonth.getUTCMonth() + 1));
byId('today').onclick = () => showMonth(today);

const pageSize = 6;
function render(page = 1) {
  const query = byId('query').value.trim().toLowerCase();
  const status = byId('status').value;
  const filtered = applications.filter(a => (!status || a.status === status) &&
    (a.type + ' ' + a.reason).toLowerCase().includes(query));
  const offset = (page - 1) * pageSize;
  const rows = byId('rows');
  rows.replaceChildren();
  for (const item of filtered.slice(offset, offset + pageSize)) {
    const row = rows.insertRow();
    for (const value of [item.type, range(item), duration(item), item.reason, format(item.applied), badge(item.status)]) {
      row.insertCell().append(value);
    }
    const button = document.createElement('button');
    button.className = 'icon';
    button.setAttribute('aria-label', 'View ' + item.type + ' for ' + range(item));
    button.innerHTML = '<svg aria-hidden="true"><use href="#arrow"/></svg>';
    button.onclick = () => showDetails(item);
    row.insertCell().append(button);
  }
  if (!filtered.length) {
    const empty = rows.insertRow().insertCell();
    empty.colSpan = 7;
    empty.textContent = applications.length ? 'No applications match your search or status.' : 'No leave applications yet.';
  }
  byId('count').textContent = filtered.length
    ? `Showing ${offset + 1}–${Math.min(filtered.length, offset + pageSize)} of ${filtered.length}`
    : '0 applications';
  const pages = byId('pages');
  pages.replaceChildren();
  const total = Math.ceil(filtered.length / pageSize);
  if (total <= 1) return;
  function pageButton(target, label, direction) {
    const button = document.createElement('button');
    button.setAttribute('aria-label', label);
    if (direction) {
      button.className = direction;
      button.innerHTML = '<svg aria-hidden="true"><use href="#arrow"/></svg>';
    } else button.textContent = target;
    if (target === page) button.setAttribute('aria-current', 'page');
    button.disabled = target < 1 || target > total;
    button.onclick = () => render(target);
    pages.append(button);
  }
  pageButton(page - 1, 'Previous page', 'prev');
  for (let i = 1; i <= total; i++) pageButton(i, 'Page ' + i);
  pageButton(page + 1, 'Next page', 'next');
}

byId('query').oninput = byId('status').onchange = () => render();
document.querySelectorAll('[data-close]').forEach(button => {
  button.onclick = () => button.closest('dialog').close();
});
const form = byId('leave-form');
const start = byId('start');
const end = byId('end');
function updateDateLimits() {
  start.min = relative(0);
  end.min = start.value > start.min ? start.value : start.min;
}

// Keep an open calendar and any unfinished application current across local midnight.
function refreshToday() {
  const day = localDay();
  if (day === today) return;
  today = day;
  updateDateLimits();
  refreshLeave();
}
function scheduleMidnight() {
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  setTimeout(() => {
    refreshToday();
    scheduleMidnight();
  }, midnight.getTime() - Date.now() + 100);
}
scheduleMidnight();
window.addEventListener('focus', refreshToday);
window.addEventListener('pageshow', event => {
  if (event.persisted) refreshLeave();
});
const selectedType = () => types.find(type => type.id === byId('type').value);
byId('apply').onclick = () => openApplication();
function openApplication(date = '') {
  form.reset();
  start.value = end.value = date;
  updateDateLimits();
  byId('error').textContent = '';
  byId('summary').textContent = date ? '1 day requested' : '';
  byId('application').showModal();
}

form.oninput = event => {
  byId('error').textContent = '';
  updateDateLimits();
  if (event.target === start && end.value < start.value) end.value = start.value;
  const type = selectedType();
  const info = [];
  const days = start.value && end.value >= start.value ? duration({start: start.value, end: end.value}) : 0;
  if (days) info.push(dayLabel(days) + ' requested');
  if (type?.balance) {
    const { left } = balances(data, employeeId, type, start.value || undefined);
    info.push(dayLabel(left) + ' available');
    if (days) {
      const [plan] = approvalPlan(data, [{ employeeId, type: type.id, start: start.value, end: end.value }]);
      if (plan.lopDays) info.push(dayLabel(plan.lopDays) + ' subject to loss of pay');
    }
  }
  byId('summary').textContent = info.join(' · ');
};

let toastTimer;
function showToast(message) {
  byId('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { byId('toast').textContent = ''; }, 3200);
}

form.onsubmit = event => {
  event.preventDefault();
  refreshToday();
  if (!form.reportValidity()) return;
  const reason = byId('reason').value.trim();
  const error = byId('error');
  if (!refreshLeave() || !selectedType()) {
    error.textContent = 'Unable to verify leave settings. Check the leave type and try again.';
    return;
  }
  if (!reason) {
    error.textContent = 'Enter a reason for your leave.';
    return;
  }
  if (applications.some(a => a.status !== 'Rejected' && start.value <= a.end && end.value >= a.start)) {
    error.textContent = 'These dates overlap a pending or approved application.';
    return;
  }
  const request = { id: crypto.randomUUID(), employeeId, type: selectedType().id,
    start: start.value, end: end.value, reason, applied: new Date().toISOString(), status: 'Pending' };
  const next = recordLeaveChanges(data, { ...data, requests: [request, ...data.requests] });
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    error.textContent = 'Unable to save this application. Check browser storage and try again.';
    return;
  }
  byId('query').value = byId('status').value = '';
  byId('application').close();
  calendarMonth = new Date(start.value);
  refreshLeave();
  byId('calendar-days').querySelector('[data-date="' + start.value + '"]')?.scrollIntoView({ block: 'nearest' });
  showToast('Application submitted · Pending approval');
};
window.addEventListener('storage', event => {
  if (!event.key || event.key === storageKey || event.key === STORAGE_KEY) {
    byId('details').close();
    refreshLeave();
  }
});
refreshLeave();
