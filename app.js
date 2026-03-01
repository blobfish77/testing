const form = document.getElementById('task-form');
const taskBoard = document.getElementById('task-board');
const detailPanel = document.getElementById('task-detail');
const taskNodeTemplate = document.getElementById('task-node-template');
const linkLayer = document.getElementById('link-layer');

const toggleCalendarButton = document.getElementById('toggle-calendar');
const closeCalendarButton = document.getElementById('close-calendar');
const calendarPanel = document.getElementById('calendar-panel');
const calendarGrid = document.getElementById('calendar-grid');
const monthLabel = document.getElementById('calendar-month');
const prevMonthButton = document.getElementById('prev-month');
const nextMonthButton = document.getElementById('next-month');

const storageKey = 'task-flow-planner-items-v2';
let tasks = loadTasks();
let selectedTaskId = null;
let linkModeFrom = null;
let currentMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

setDefaultDate();
render();

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = new FormData(form);

  const task = {
    id: crypto.randomUUID(),
    title: String(formData.get('title')).trim(),
    notes: String(formData.get('notes')).trim(),
    priority: String(formData.get('priority')),
    duration: Number(formData.get('duration')),
    date: String(formData.get('date')),
    x: 24 + (tasks.length % 4) * 190,
    y: 24 + Math.floor(tasks.length / 4) * 110,
    linksTo: [],
  };

  tasks.push(task);
  saveTasks();
  form.reset();
  setDefaultDate();
  render();
});

toggleCalendarButton.addEventListener('click', () => {
  const willOpen = calendarPanel.classList.contains('hidden');
  calendarPanel.classList.toggle('hidden');
  toggleCalendarButton.textContent = willOpen ? 'Hide calendar view' : 'Open calendar view';
});

closeCalendarButton.addEventListener('click', () => {
  calendarPanel.classList.add('hidden');
  toggleCalendarButton.textContent = 'Open calendar view';
});

prevMonthButton.addEventListener('click', () => {
  currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
  renderCalendar();
});

nextMonthButton.addEventListener('click', () => {
  currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
  renderCalendar();
});

window.addEventListener('resize', renderLinks);

function render() {
  renderBoard();
  renderDetails();
  renderCalendar();
}

function renderBoard() {
  taskBoard.innerHTML = '';

  if (tasks.length === 0) {
    taskBoard.innerHTML = '<p class="helper" style="padding: 0.7rem;">No tasks yet. Add one to start building your map.</p>';
    renderLinks();
    return;
  }

  tasks.forEach((task) => {
    const node = taskNodeTemplate.content.firstElementChild.cloneNode(true);
    node.dataset.taskId = task.id;
    node.classList.add(priorityClass(task.priority));
    node.style.setProperty('--shade', String(shadeForDate(task.date)));
    node.style.left = `${task.x}px`;
    node.style.top = `${task.y}px`;

    if (selectedTaskId === task.id) node.classList.add('selected');
    if (linkModeFrom && linkModeFrom !== task.id) node.classList.add('link-target');

    node.querySelector('.task-node-title').textContent = task.title;
    node.querySelector('.task-node-meta').textContent = `${task.priority} • ${task.duration} min • ${formatShortDate(task.date)}`;

    node.addEventListener('pointerdown', startDrag);
    node.addEventListener('click', () => {
      if (linkModeFrom && linkModeFrom !== task.id) {
        createLink(linkModeFrom, task.id);
        linkModeFrom = null;
      }
      selectedTaskId = task.id;
      render();
    });

    taskBoard.append(node);
  });

  renderLinks();
}

function renderDetails() {
  const task = tasks.find((item) => item.id === selectedTaskId);

  if (!task) {
    detailPanel.className = 'detail empty';
    detailPanel.textContent = 'No task selected.';
    return;
  }

  detailPanel.className = 'detail';
  const linkedTitles = tasks.filter((item) => task.linksTo.includes(item.id)).map((item) => item.title);
  detailPanel.innerHTML = `
    <h3>${escapeHtml(task.title)}</h3>
    <p><strong>Priority:</strong> ${task.priority}</p>
    <p><strong>Scheduled:</strong> ${formatDate(task.date)}</p>
    <p><strong>Estimate:</strong> ${task.duration} minutes</p>
    <p><strong>Details:</strong> ${escapeHtml(task.notes || 'No details provided.')}</p>
    <p><strong>Leads to:</strong> ${linkedTitles.length > 0 ? escapeHtml(linkedTitles.join(', ')) : 'No linked task yet.'}</p>
    <div class="detail-actions">
      <button id="start-link" type="button">${linkModeFrom === task.id ? 'Pick target task…' : 'Create order line'}</button>
      <button id="clear-links" type="button">Clear outgoing lines</button>
      <button id="delete-task" type="button">Delete task</button>
    </div>
    <p class="helper">Tip: Click "Create order line", then click another task on the canvas.</p>
  `;

  detailPanel.querySelector('#start-link').addEventListener('click', () => {
    linkModeFrom = task.id;
    renderBoard();
    renderDetails();
  });

  detailPanel.querySelector('#clear-links').addEventListener('click', () => {
    task.linksTo = [];
    saveTasks();
    render();
  });

  detailPanel.querySelector('#delete-task').addEventListener('click', () => {
    deleteTask(task.id);
  });
}

function renderLinks() {
  linkLayer.innerHTML = `
    <defs>
      <marker id="arrowhead" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" fill="#2f5de7"></polygon>
      </marker>
    </defs>
  `;

  tasks.forEach((task) => {
    task.linksTo.forEach((targetId) => {
      const startNode = taskBoard.querySelector(`[data-task-id="${task.id}"]`);
      const endNode = taskBoard.querySelector(`[data-task-id="${targetId}"]`);
      if (!startNode || !endNode) return;

      const x1 = startNode.offsetLeft + startNode.offsetWidth;
      const y1 = startNode.offsetTop + startNode.offsetHeight / 2;
      const x2 = endNode.offsetLeft;
      const y2 = endNode.offsetTop + endNode.offsetHeight / 2;
      const curve = Math.max(40, Math.abs(x2 - x1) / 2);

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', `M ${x1} ${y1} C ${x1 + curve} ${y1}, ${x2 - curve} ${y2}, ${x2} ${y2}`);
      linkLayer.append(path);
    });
  });
}

function renderCalendar() {
  calendarGrid.innerHTML = '';
  monthLabel.textContent = currentMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  weekdayNames.forEach((name) => {
    const head = document.createElement('div');
    head.className = 'day-head';
    head.textContent = name;
    calendarGrid.append(head);
  });

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const first = new Date(year, month, 1);
  const startDay = first.getDay();
  const startDate = new Date(year, month, 1 - startDay);

  for (let i = 0; i < 42; i += 1) {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() + i);
    const dateKey = toDateKey(date);

    const cell = document.createElement('article');
    cell.className = 'calendar-cell';
    if (date.getMonth() !== month) cell.classList.add('muted');

    const num = document.createElement('p');
    num.className = 'calendar-date-num';
    num.textContent = String(date.getDate());
    cell.append(num);

    tasks
      .filter((task) => task.date === dateKey)
      .forEach((task) => {
        const taskBadge = document.createElement('p');
        taskBadge.className = `calendar-task ${priorityClass(task.priority)}`;
        taskBadge.style.setProperty('--shade', String(shadeForDate(task.date)));
        taskBadge.textContent = task.title;
        cell.append(taskBadge);
      });

    calendarGrid.append(cell);
  }
}

function createLink(fromId, toId) {
  if (fromId === toId) return;
  const fromTask = tasks.find((task) => task.id === fromId);
  if (!fromTask) return;
  if (!fromTask.linksTo.includes(toId)) fromTask.linksTo.push(toId);
  saveTasks();
}

function deleteTask(id) {
  tasks = tasks
    .filter((task) => task.id !== id)
    .map((task) => ({ ...task, linksTo: (task.linksTo || []).filter((targetId) => targetId !== id) }));

  if (selectedTaskId === id) selectedTaskId = null;
  if (linkModeFrom === id) linkModeFrom = null;

  saveTasks();
  render();
}

function startDrag(event) {
  const node = event.currentTarget;
  const id = node.dataset.taskId;
  const task = tasks.find((item) => item.id === id);
  if (!task) return;

  selectedTaskId = id;

  const boardRect = taskBoard.getBoundingClientRect();
  const nodeRect = node.getBoundingClientRect();
  const offsetX = event.clientX - nodeRect.left;
  const offsetY = event.clientY - nodeRect.top;

  const onMove = (moveEvent) => {
    task.x = clamp(moveEvent.clientX - boardRect.left - offsetX, 4, boardRect.width - nodeRect.width - 4);
    task.y = clamp(moveEvent.clientY - boardRect.top - offsetY, 4, boardRect.height - nodeRect.height - 4);

    node.style.left = `${task.x}px`;
    node.style.top = `${task.y}px`;
    renderLinks();
  };

  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    saveTasks();
    renderDetails();
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

function setDefaultDate() {
  document.getElementById('task-date').value = toDateKey(new Date());
}

function saveTasks() {
  localStorage.setItem(storageKey, JSON.stringify(tasks));
}

function loadTasks() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((task) => task && task.id && task.title && task.date)
      .map((task, index) => ({
        ...task,
        x: Number.isFinite(task.x) ? task.x : 24 + (index % 4) * 190,
        y: Number.isFinite(task.y) ? task.y : 24 + Math.floor(index / 4) * 110,
        linksTo: Array.isArray(task.linksTo) ? task.linksTo : [],
      }));
  } catch {
    return [];
  }
}

function priorityClass(priority) {
  if (priority === 'High') return 'priority-high';
  if (priority === 'Low') return 'priority-low';
  return 'priority-medium';
}

function shadeForDate(dateString) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const taskDate = new Date(`${dateString}T00:00:00`);
  const ms = taskDate.getTime() - today.getTime();
  const daysAway = Math.max(0, Math.round(ms / 86400000));

  if (daysAway <= 1) return 0.65;
  if (daysAway <= 3) return 0.52;
  if (daysAway <= 7) return 0.4;
  return 0.28;
}

function formatDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatShortDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function toDateKey(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().split('T')[0];
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
