const form = document.getElementById('task-form');
const taskList = document.getElementById('task-list');
const calendarList = document.getElementById('calendar-list');
const taskTemplate = document.getElementById('task-template');
const calendarDayTemplate = document.getElementById('calendar-day-template');

const storageKey = 'task-flow-planner-items-v1';
let tasks = loadTasks();

setDefaultDate();
render();

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const formData = new FormData(form);

  tasks.push({
    id: crypto.randomUUID(),
    title: String(formData.get('title')).trim(),
    notes: String(formData.get('notes')).trim(),
    priority: String(formData.get('priority')),
    duration: Number(formData.get('duration')),
    date: String(formData.get('date')),
  });

  saveTasks();
  form.reset();
  setDefaultDate();
  render();
});

function render() {
  renderTaskList();
  renderCalendar();
}

function renderTaskList() {
  taskList.innerHTML = '';

  if (tasks.length === 0) {
    taskList.innerHTML = '<p class="empty">No tasks yet. Add one above.</p>';
    return;
  }

  tasks.forEach((task, index) => {
    const node = taskTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector('.task-name').textContent = task.title;
    node.querySelector('.task-meta').textContent = `${task.priority} priority • ${task.duration} min • ${formatDate(task.date)}`;
    node.querySelector('.task-notes').textContent = task.notes || 'No details provided.';

    node.querySelector('.move-up').disabled = index === 0;
    node.querySelector('.move-down').disabled = index === tasks.length - 1;

    node.querySelector('.move-up').addEventListener('click', () => moveTask(index, index - 1));
    node.querySelector('.move-down').addEventListener('click', () => moveTask(index, index + 1));
    node.querySelector('.delete').addEventListener('click', () => deleteTask(task.id));

    taskList.append(node);
  });
}

function renderCalendar() {
  calendarList.innerHTML = '';

  if (tasks.length === 0) {
    calendarList.innerHTML = '<p class="empty">Your calendar is empty.</p>';
    return;
  }

  const grouped = tasks.reduce((acc, task) => {
    if (!acc[task.date]) acc[task.date] = [];
    acc[task.date].push(task);
    return acc;
  }, {});

  Object.keys(grouped)
    .sort((a, b) => a.localeCompare(b))
    .forEach((date) => {
      const node = calendarDayTemplate.content.firstElementChild.cloneNode(true);
      node.querySelector('.calendar-date').textContent = formatDate(date);

      const tasksListNode = node.querySelector('.calendar-tasks');
      grouped[date].forEach((task) => {
        const item = document.createElement('li');
        item.textContent = `${task.title} (${task.duration} min, ${task.priority})`;
        tasksListNode.append(item);
      });

      calendarList.append(node);
    });
}

function moveTask(from, to) {
  const [moved] = tasks.splice(from, 1);
  tasks.splice(to, 0, moved);
  saveTasks();
  render();
}

function deleteTask(id) {
  tasks = tasks.filter((task) => task.id !== id);
  saveTasks();
  render();
}

function setDefaultDate() {
  const dateInput = document.getElementById('task-date');
  dateInput.value = new Date().toISOString().split('T')[0];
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
    return parsed.filter((task) => task && task.id && task.title && task.date);
  } catch {
    return [];
  }
}

function formatDate(date) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
