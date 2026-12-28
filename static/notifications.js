function showNotification(title, body) {
  const container = document.getElementById('notif-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'notification';
  el.innerHTML = `<div class="n-title">${title}</div><div class="n-body">${body}</div>`;
  container.appendChild(el);

  let startX = 0, currentX = 0, dragging = false;

  const onStart = (x) => {
    startX = x;
    dragging = true;
    el.style.transition = 'none';
  };
  const onMove = (x) => {
    if (!dragging) return;
    currentX = x - startX;
    el.style.transform = `translate3d(${currentX}px,0,0)`;
    el.style.opacity = Math.max(0, 1 - Math.abs(currentX) / 140);
  };
  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    el.style.transition = 'transform 0.15s ease-out, opacity 0.15s ease-out';
    if (Math.abs(currentX) > 60) {
      el.style.transform = `translate3d(${currentX > 0 ? 300 : -300}px,0,0)`;
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 150);
    } else {
      el.style.transform = 'translate3d(0,0,0)';
      el.style.opacity = '1';
    }
    currentX = 0;
  };

  el.addEventListener('touchstart', e => onStart(e.touches[0].clientX), {passive: true});
  el.addEventListener('touchmove', e => onMove(e.touches[0].clientX), {passive: true});
  el.addEventListener('touchend', onEnd);
  el.addEventListener('mousedown', e => onStart(e.clientX));
  window.addEventListener('mousemove', e => onMove(e.clientX));
  window.addEventListener('mouseup', onEnd);

  setTimeout(() => {
    if (!el.classList.contains('hide')) {
      el.classList.add('hide');
      setTimeout(() => el.remove(), 200);
    }
  }, 6000);
}

async function loadServerNotifications() {
  try {
    const student = localStorage.getItem('student_name') || '';
    const res = await fetch(`/notifications?student=${encodeURIComponent(student)}`);
    const list = await res.json();
    const todayKey = new Date().toISOString().slice(0, 10);
    const seenKey = 'seen_notifs_' + todayKey;
    const seen = JSON.parse(localStorage.getItem(seenKey) || '[]');
    list.forEach(n => {
      const uid = n.id || `${n.time}_${n.title}`;
      if (seen.includes(uid)) return;
      seen.push(uid);
      showNotification(n.title, n.body);
    });
    localStorage.setItem(seenKey, JSON.stringify(seen));
  } catch (e) {}
}

document.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('test-notif-btn');
  if (btn) btn.onclick = () => showNotification('🔔 Тест', 'Уведомление работает.');
  setTimeout(loadServerNotifications, 300);
});