const form = document.getElementById('task-form');
const workspace = document.getElementById('workspace');
const detailsContent = document.getElementById('details-content');
const emptyWorkspace = document.getElementById('workspace-empty');
const lineLayer = document.getElementById('line-layer');
const clearLinesButton = document.getElementById('clear-lines');

const calendarDialog = document.getElementById('calendar-dialog');
const openCalendarButton = document.getElementById('open-calendar');
const closeCalendarButton = document.getElementById('close-calendar');
const prevMonthButton = document.getElementById('prev-month');
const nextMonthButton = document.getElementById('next-month');
const monthLabel = document.getElementById('month-label');
const calendarGrid = document.getElementById('calendar-grid');

const taskCardTemplate = document.getElementById('task-card-template');

const storageKey = 'task-flow-planner-items-v2';
const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

let state = loadState();
let selectedTaskId = null;
let linkFromId = null;
let dragging = null;
let currentMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

initializeLineDefs();
setDefaultDate();
render();

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(form);

  const task = {
    id: crypto.randomUUID(),
    title: String(data.get('title')).trim(),
    notes: String(data.get('notes')).trim(),
    priority: String(data.get('priority')),
    duration: Number(data.get('duration')),
    date: String(data.get('date')),
    x: 40 + (state.tasks.length % 3) * 250,
    y: 30 + Math.floor(state.tasks.length / 3) * 120,
  };

  state.tasks.push(task);
  saveState();
  form.reset();
  setDefaultDate();
  render();
});

clearLinesButton.addEventListener('click', () => {
  state.links = [];
  linkFromId = null;
  saveState();
  renderLines();
});

openCalendarButton.addEventListener('click', () => {
  calendarDialog.showModal();
  renderCalendar();
});

closeCalendarButton.addEventListener('click', () => calendarDialog.close());
prevMonthButton.addEventListener('click', () => {
  currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
  renderCalendar();
});
nextMonthButton.addEventListener('click', () => {
  currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
  renderCalendar();
});

function render() {
  renderWorkspace();
  renderDetails();
  renderCalendar();
}

function renderWorkspace() {
  workspace.querySelectorAll('.task-card').forEach((el) => el.remove());

  emptyWorkspace.style.display = state.tasks.length === 0 ? 'block' : 'none';

  state.tasks.forEach((task) => {
    const card = taskCardTemplate.content.firstElementChild.cloneNode(true);
    card.dataset.taskId = task.id;
    card.style.left = `${task.x}px`;
    card.style.top = `${task.y}px`;

    const taskColor = getTaskColor(task.priority, task.date);
    card.style.backgroundColor = taskColor;

    card.querySelector('.task-name').textContent = task.title;
    card.querySelector('.task-meta').textContent = `${task.priority} • ${task.duration} min • ${formatDate(task.date)}`;
    card.querySelector('.delete').addEventListener('click', (event) => {
      event.stopPropagation();
      deleteTask(task.id);
    });

    card.addEventListener('click', () => {
      selectedTaskId = task.id;
      handleLinkSelection(task.id);
      renderDetails();
      highlightSelection();
      renderLines();
    });

    card.addEventListener('pointerdown', (event) => beginDrag(event, task.id));

    workspace.append(card);
  });

  highlightSelection();
  renderLines();
}

function beginDrag(event, taskId) {
  const card = event.currentTarget;
  card.setPointerCapture(event.pointerId);

  const task = state.tasks.find((item) => item.id === taskId);
  dragging = {
    task,
    pointerId: event.pointerId,
    offsetX: event.clientX - task.x,
    offsetY: event.clientY - task.y,
  };

  card.addEventListener('pointermove', handleDragMove);
  card.addEventListener('pointerup', handleDragEnd);
  card.addEventListener('pointercancel', handleDragEnd);
}

function handleDragMove(event) {
  if (!dragging) return;

  const bounds = workspace.getBoundingClientRect();
  const maxX = Math.max(0, bounds.width - 235);
  const maxY = Math.max(0, bounds.height - 95);

  dragging.task.x = clamp(event.clientX - bounds.left - dragging.offsetX, 0, maxX);
  dragging.task.y = clamp(event.clientY - bounds.top - dragging.offsetY, 0, maxY);

  renderWorkspace();
}

function handleDragEnd(event) {
  const card = event.currentTarget;
  card.releasePointerCapture(event.pointerId);
  card.removeEventListener('pointermove', handleDragMove);
  card.removeEventListener('pointerup', handleDragEnd);
  card.removeEventListener('pointercancel', handleDragEnd);

  if (dragging) saveState();
  dragging = null;
}

function handleLinkSelection(clickedId) {
  if (!linkFromId) {
    linkFromId = clickedId;
    return;
  }

  if (linkFromId === clickedId) {
    linkFromId = null;
    return;
  }

  const exists = state.links.some((link) => link.from === linkFromId && link.to === clickedId);
  if (!exists) {
    state.links.push({ from: linkFromId, to: clickedId });
    saveState();
  }
  linkFromId = null;
}

function renderLines() {
  while (lineLayer.lastChild && lineLayer.lastChild.tagName === 'line') {
    lineLayer.removeChild(lineLayer.lastChild);
  }

  state.links = state.links.filter((link) =>
    state.tasks.some((task) => task.id === link.from) && state.tasks.some((task) => task.id === link.to),
  );

  state.links.forEach((link) => {
    const from = state.tasks.find((task) => task.id === link.from);
    const to = state.tasks.find((task) => task.id === link.to);
    if (!from || !to) return;

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(from.x + 115));
    line.setAttribute('y1', String(from.y + 45));
    line.setAttribute('x2', String(to.x + 115));
    line.setAttribute('y2', String(to.y + 45));
    line.classList.add('dependency-line');
    lineLayer.append(line);
  });
}

function renderDetails() {
  const task = state.tasks.find((item) => item.id === selectedTaskId);
  if (!task) {
    detailsContent.className = 'details-content empty';
    detailsContent.textContent = 'Click a task card in the workspace to view details.';
    return;
  }

  detailsContent.className = 'details-content';
  detailsContent.innerHTML = `
    <p><span class="label">Title:</span> ${escapeHtml(task.title)}</p>
    <p><span class="label">Priority:</span> ${escapeHtml(task.priority)}</p>
    <p><span class="label">Date:</span> ${formatDate(task.date)}</p>
    <p><span class="label">Estimate:</span> ${task.duration} minutes</p>
    <p><span class="label">Notes:</span> ${escapeHtml(task.notes || 'No details provided.')}</p>
    <p><span class="label">Dependency mode:</span> ${linkFromId ? 'Select another task to complete a line.' : 'Click this then another task to add line.'}</p>
  `;
}

function renderCalendar() {
  calendarGrid.innerHTML = '';

  weekdayNames.forEach((name) => {
    const day = document.createElement('div');
    day.className = 'day-name';
    day.textContent = name;
    calendarGrid.append(day);
  });

  monthLabel.textContent = currentMonth.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstDayIndex = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  for (let i = 0; i < firstDayIndex; i += 1) {
    calendarGrid.append(createCell(''));
  }

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum += 1) {
    const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const tasksForDay = state.tasks.filter((task) => task.date === date);
    calendarGrid.append(createCell(dayNum, tasksForDay));
  }
}

function createCell(dayNumber, tasks = []) {
  const cell = document.createElement('div');
  cell.className = 'calendar-cell';

  if (!dayNumber) return cell;

  const dateNumber = document.createElement('div');
  dateNumber.className = 'date-number';
  dateNumber.textContent = String(dayNumber);
  cell.append(dateNumber);

  tasks.forEach((task) => {
    const item = document.createElement('div');
    item.className = 'calendar-task';
    item.style.backgroundColor = getTaskColor(task.priority, task.date);
    item.textContent = task.title;
    cell.append(item);
  });

  return cell;
}

function deleteTask(taskId) {
  state.tasks = state.tasks.filter((task) => task.id !== taskId);
  state.links = state.links.filter((link) => link.from !== taskId && link.to !== taskId);
  if (selectedTaskId === taskId) selectedTaskId = null;
  if (linkFromId === taskId) linkFromId = null;
  saveState();
  render();
}

function setDefaultDate() {
  document.getElementById('task-date').value = new Date().toISOString().split('T')[0];
}

function highlightSelection() {
  workspace.querySelectorAll('.task-card').forEach((card) => {
    card.classList.toggle('selected', card.dataset.taskId === selectedTaskId || card.dataset.taskId === linkFromId);
  });
}

function initializeLineDefs() {
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
  marker.setAttribute('id', 'arrow');
  marker.setAttribute('viewBox', '0 0 10 10');
  marker.setAttribute('refX', '9');
  marker.setAttribute('refY', '5');
  marker.setAttribute('markerWidth', '7');
  marker.setAttribute('markerHeight', '7');
  marker.setAttribute('orient', 'auto-start-reverse');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M 0 0 L 10 5 L 0 10 z');
  path.setAttribute('fill', '#526487');

  marker.append(path);
  defs.append(marker);
  lineLayer.append(defs);
}

function getTaskColor(priority, date) {
  const base = {
    High: [242, 106, 106],
    Medium: [245, 190, 93],
    Low: [113, 197, 129],
  }[priority] || [160, 170, 190];

  const daysUntil = Math.floor((new Date(`${date}T00:00:00`) - startOfToday()) / 86400000);
  const proximity = clamp(1 - daysUntil / 14, 0, 1);
  const darkenFactor = 0.35 * proximity;

  const shaded = base.map((channel) => Math.round(channel * (1 - darkenFactor)));
  return `rgb(${shaded[0]}, ${shaded[1]}, ${shaded[2]})`;
}

function startOfToday() {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate());
}

function loadState() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { tasks: [], links: [] };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.links)) return { tasks: [], links: [] };
    return {
      tasks: parsed.tasks.filter((task) => task && task.id && task.title && task.date),
      links: parsed.links.filter((link) => link && link.from && link.to),
    };
  } catch {
    return { tasks: [], links: [] };
  }
}

function saveState() {
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function formatDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
