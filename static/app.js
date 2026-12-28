if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');

const snow = document.getElementById('snow');
for (let i = 0; i < 70; i++) {
  const s = document.createElement('div');
  s.className = 'snowflake';
  const size = 2 + Math.random() * 4;
  s.style.left = Math.random() * 100 + '%';
  s.style.width = s.style.height = size + 'px';
  s.style.opacity = (0.2 + Math.random() * 0.4).toString();
  s.style.animationDuration = (6 + Math.random() * 10) + 's';
  s.style.animationDelay = (Math.random() * 10) + 's';
  snow.appendChild(s);
}

let weekData = null;
let currentDay = null;
let currentView = 'schedule';

const WEEKDAYS = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const MONTHS = ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];

function parseDate(str) {
  const [d, m, y] = str.split('.').map(Number);
  return new Date(y, m - 1, d);
}
function formatDayTab(str) {
  const d = parseDate(str);
  const wd = WEEKDAYS[d.getDay() === 0 ? 6 : d.getDay() - 1];
  return `${wd}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
function isToday(str) {
  const d = parseDate(str);
  const n = new Date();
  return d.getDate() === n.getDate() &&
         d.getMonth() === n.getMonth() &&
         d.getFullYear() === n.getFullYear();
}

function setView(view) {
  currentView = view;
  const lessons = document.getElementById('lessons');
  const grades = document.getElementById('grades-section');
  const weekNav = document.getElementById('week-nav');
  const title = document.getElementById('page-title');
  const btnS = document.getElementById('btn-schedule');
  const btnG = document.getElementById('btn-grades');

  if (view === 'schedule') {
    lessons.classList.remove('hidden');
    grades.classList.add('hidden');
    weekNav.classList.remove('hidden');
    title.textContent = 'Расписание';
    btnS.classList.add('active');
    btnG.classList.remove('active');
    renderDay();
  } else {
    lessons.classList.add('hidden');
    grades.classList.remove('hidden');
    weekNav.classList.add('hidden');
    title.textContent = 'Итоги';
    btnG.classList.add('active');
    btnS.classList.remove('active');
    loadSubjects();
  }
}

document.getElementById('btn-schedule').onclick = () => setView('schedule');
document.getElementById('btn-grades').onclick = () => setView('grades');

async function loadVacation() {
  try {
    const res = await fetch('/vacation');
    const data = await res.json();
    const banner = document.getElementById('vacation-banner');
    if (data.days_left !== null) {
      banner.textContent = `До каникул осталось: ${data.days_left} дн.`;
      banner.classList.remove('hidden');
    }
  } catch (e) {}
}

async function loadWeek() {
  const res = await fetch('/week');
  weekData = await res.json();
  const keys = Object.keys(weekData.days);
  if (!keys.length) {
    document.getElementById('lessons').innerHTML =
      '<div class="card"><div class="title">Нет данных</div></div>';
    return;
  }
  if (!currentDay || !weekData.days[currentDay]) {
    currentDay = keys.find(isToday) || keys[0];
  }
  renderWeekNav();
  if (currentView === 'schedule') renderDay();
}

function renderWeekNav() {
  const nav = document.getElementById('week-nav');
  nav.innerHTML = '';
  Object.keys(weekData.days).forEach(dateStr => {
    const tab = document.createElement('button');
    tab.className = 'day-tab' + (dateStr === currentDay ? ' active' : '');
    tab.textContent = formatDayTab(dateStr);
    tab.onclick = () => {
      currentDay = dateStr;
      renderWeekNav();
      renderDay();
    };
    nav.appendChild(tab);
  });
}

function renderDay() {
  if (!weekData) return;
  const box = document.getElementById('lessons');
  const lessons = weekData.days[currentDay] || [];
  const subs = weekData.substitutions.filter(s => s.date === currentDay);
  const subsByNum = {};
  subs.forEach(s => subsByNum[s.num] = s);
  box.innerHTML = '';

  const allShort = lessons.length > 0 && lessons.every(l => l.status === 'short' || l.duration === 30);
  if (allShort) {
    const info = document.createElement('div');
    info.className = 'card';
    info.style.borderColor = 'rgba(255,255,255,0.35)';
    info.innerHTML = `<div class="title">Сегодня все уроки по 30 минут</div>
      <div class="meta">День: ${formatDayTab(currentDay)}</div>`;
    box.appendChild(info);
  }

  if (!lessons.length) {
    box.innerHTML = '<div class="card"><div class="title">В этот день уроков нет</div></div>';
    return;
  }

  lessons.forEach((l, idx) => {
    const isSub = subsByNum[l.num];
    const isShort = l.status === 'short' || l.duration === 30;
    const isRemoved = l.status === 'removed';
    const card = document.createElement('div');
    let cls = 'card';
    if (isSub) cls += ' status-substitution';
    if (isShort) cls += ' status-short';
    if (isRemoved) cls += ' status-removed';
    card.className = cls;
    card.style.animationDelay = (idx * 0.03) + 's';

    let badges = '';
    if (isSub) badges += '<span class="badge">ЗАМЕНА</span>';
    if (isShort) badges += '<span class="badge">30 МИН</span>';
    if (isRemoved) badges += '<span class="badge">СНЯТ</span>';

    const subjectName = isRemoved ? l.subject : (isSub ? isSub.new_subject : l.subject);
    const cabinet = isSub ? isSub.new_cabinet : l.cabinet;
    const teacher = isSub ? isSub.new_teacher : l.teacher;

    let timeHtml = '';
    if (isRemoved) {
      timeHtml = `<div class="time">Время: — (урок снят)</div>`;
    } else if (l.start_time && l.end_time) {
      timeHtml = `<div class="time">${l.start_time} — ${l.end_time}${isShort ? ' (30 мин)' : ''}</div>`;
    }

    let meta = `каб. ${cabinet || '?'}${teacher ? ' · ' + teacher : ''}`;
    if (isSub) meta += `<br>Вместо: ${isSub.old_subject} (${isSub.reason || 'замена'})`;
    if (isShort) meta += `<br>Урок сокращён до 30 минут`;
    if (isRemoved) meta += `<br>Причина: урок снят`;

    card.innerHTML = `
      <div class="title">
        <span>${l.num}. ${subjectName}</span>
        <div>${badges}</div>
      </div>
      ${timeHtml}
      <div class="meta">${meta}</div>
      <div class="buttons">
        <button class="btn" ${isRemoved ? 'disabled' : ''} onclick="openHomework('${subjectName}')">Домашка</button>
        <button class="btn" ${isRemoved ? 'disabled' : ''} onclick="explainTopic('${subjectName}')">Объясни</button>
      </div>
    `;
    box.appendChild(card);
  });
}

async function loadSubjects() {
  const res = await fetch('/subjects');
  const list = await res.json();
  const box = document.getElementById('subjects-list');
  const detail = document.getElementById('subject-detail');
  detail.classList.add('hidden');
  box.classList.remove('hidden');
  box.innerHTML = '';

  if (!list.length) {
    box.innerHTML = '<div class="card"><div class="title">Оценок нет</div></div>';
    return;
  }

  for (const subj of list) {
    const gRes = await fetch(`/grades?subject=${encodeURIComponent(subj)}`);
    const data = await gRes.json();
    const vals = data.grades.map(g => g.value);
    const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';

    const card = document.createElement('div');
    card.className = 'subject-card';
    card.innerHTML = `
      <div class="subj-name">${subj}</div>
      <div class="subj-avg">${avg}</div>
    `;
    card.onclick = () => showSubject(subj, data);
    box.appendChild(card);
  }
}

function showSubject(subj, data) {
  const box = document.getElementById('subjects-list');
  const detail = document.getElementById('subject-detail');
  box.classList.add('hidden');
  detail.classList.remove('hidden');

  const gradesHtml = data.grades.map(g => {
    const d = g.date.split('.');
    return `
      <div class="grade-row">
        <div>
          <div>${g.type || 'оценка'}</div>
          <div style="color:#888;font-size:12px">${d[0]}.${d[1]}.${d[2]}</div>
        </div>
        <div class="grade-value g${g.value}">${g.value}</div>
      </div>
    `;
  }).join('') || '<div style="color:#888">Оценок нет</div>';

  const attHtml = data.attendance.map(a => {
    const d = a.date.split('.');
    return `
      <div class="attendance-row">
        <div>
          <div>${a.reason || 'пропуск'}</div>
          <div style="font-size:12px;color:#666">${d[0]}.${d[1]}.${d[2]}</div>
        </div>
        <div class="att-status">${a.status}</div>
      </div>
    `;
  }).join('') || '<div style="color:#888">Пропусков нет</div>';

  detail.innerHTML = `
    <button class="back-btn" id="back-to-subjects">Назад к предметам</button>
    <div class="card" style="margin-top:12px">
      <div class="title" style="margin-bottom:14px">${subj}</div>
      <div style="font-size:13px;color:#888;margin-bottom:8px">Оценки</div>
      ${gradesHtml}
      <div style="font-size:13px;color:#888;margin:14px 0 8px">Пропуски</div>
      ${attHtml}
    </div>
  `;
  document.getElementById('back-to-subjects').onclick = () => {
    detail.classList.add('hidden');
    box.classList.remove('hidden');
  };
}

const modal = document.getElementById('ai-modal');
const messagesBox = document.getElementById('ai-messages');
const input = document.getElementById('ai-text');

document.getElementById('btn-ai').onclick = () => modal.classList.remove('hidden');
document.getElementById('close-ai').onclick = () => modal.classList.add('hidden');

async function askAI(text, subject = null, image = null) {
  if (!text.trim() && !image) return;
  if (text.trim()) addMessage('user', text);
  input.value = '';
  addMessage('ai', 'Думаю...');
  const lastMsg = messagesBox.lastChild;
  try {
    const res = await fetch('/ai/chat', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({message: text || 'Реши задание на фото', subject, image})
    });
    const data = await res.json();
    lastMsg.textContent = data.answer;
  } catch (e) {
    lastMsg.textContent = 'Ошибка связи с ИИ';
  }
  messagesBox.scrollTop = messagesBox.scrollHeight;
}

function addMessage(role, text) {
  const div = document.createElement('div');
  div.className = 'ai-msg ' + role;
  div.textContent = text;
  messagesBox.appendChild(div);
  messagesBox.scrollTop = messagesBox.scrollHeight;
}

document.getElementById('ai-send').onclick = () => askAI(input.value);
input.addEventListener('keypress', e => {
  if (e.key === 'Enter') askAI(input.value);
});

function openHomework(subject) {
  modal.classList.remove('hidden');
  messagesBox.innerHTML = '';
  askAI(`Помоги с домашкой по предмету "${subject}".`, subject);
}
function explainTopic(subject) {
  modal.classList.remove('hidden');
  messagesBox.innerHTML = '';
  askAI(`Объясни тему по предмету "${subject}" простыми словами.`, subject);
}

// Кнопка фото ВНУТРИ чата
const photoBtn = document.createElement('button');
photoBtn.textContent = '📷';
photoBtn.style.cssText = 'background:rgba(255,255,255,0.15);border:none;color:#fff;width:52px;border-radius:16px;font-size:20px;cursor:pointer;';
document.querySelector('.ai-input').appendChild(photoBtn);

photoBtn.onclick = () => {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = () => {
    const file = inp.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => askAI('Реши задание на фото и объясни по шагам.', null, reader.result);
    reader.readAsDataURL(file);
  };
  inp.click();
};

loadVacation();
loadWeek();
setView('schedule');