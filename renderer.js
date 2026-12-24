const currentInfoEl = document.getElementById('current-info');
const refreshBtn = document.getElementById('refresh-btn');
const statusEl = document.getElementById('connection-status');
const form = document.getElementById('settings-form');
const formStatus = document.getElementById('form-status');
const rxEl = document.getElementById('rx-speed');
const txEl = document.getElementById('tx-speed');
const tabTitle = document.getElementById('tab-title');

const speedCanvas = document.getElementById('speedometer');
const speedCtx = speedCanvas.getContext('2d');
const speedMain = document.getElementById('speed-main');
const speedTestBtn = document.getElementById('speed-test-btn');
const speedTestStatus = document.getElementById('speed-test-status');

const profileModal = document.getElementById('profile-modal');
const closeProfileBtn = document.getElementById('close-profile-btn');
const userPanelBtn = document.getElementById('user-panel-btn');

const MAX_SPEED = 100;

function setStatus(text, online = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('online', online);
  statusEl.classList.toggle('offline', !online);
}

function formatSpeed(bytesPerSec) {
  const mbps = (bytesPerSec * 8) / 1_000_000;
  return `${mbps.toFixed(2)} Мбит/с`;
}

function renderInfo(data) {
  currentInfoEl.innerHTML = `
    <div class="port-item selected">
      <div class="port-path">${data.name} (${data.iface})</div>
      <div class="port-info">Тип: ${data.type}</div>
      <div class="port-info">Состояние: ${data.operstate}</div>
      <div class="port-info">Скорость линка: ${data.speed ? data.speed + ' Мбит/с' : '—'}</div>
      <div class="port-info">IP: ${data.ip}</div>
      <div class="port-info">Маска: ${data.mask}</div>
      <div class="port-info">Шлюз: ${data.gateway}</div>
      <div class="port-info">DNS: ${data.dns}</div>
    </div>
  `;

  document.getElementById('ip').value = data.ip;
  document.getElementById('mask').value = data.mask;
  document.getElementById('gateway').value = data.gateway;
  document.getElementById('dns').value = data.dns === '—' ? '' : data.dns;
}

async function loadInfo() {
  currentInfoEl.innerHTML = '<div class="empty">Загрузка...</div>';
  const res = await window.api.getNetworkInfo();

  if (!res.ok) {
    currentInfoEl.innerHTML = `<div class="empty">${res.error}</div>`;
    setStatus('Ошибка');
    return;
  }

  renderInfo(res.data);
  setStatus('Подключено', true);
}

// ===== Спидометр =====

function drawSpeedometer(mbps) {
  const w = speedCanvas.width;
  const h = speedCanvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = 100;

  const startAngle = Math.PI * 0.75;
  const endAngle = Math.PI * 2.25;
  const total = endAngle - startAngle;
  const progress = Math.min(mbps / MAX_SPEED, 1);
  const valueAngle = startAngle + total * progress;

  speedCtx.clearRect(0, 0, w, h);

  speedCtx.beginPath();
  speedCtx.arc(cx, cy, r, startAngle, endAngle);
  speedCtx.lineWidth = 14;
  speedCtx.strokeStyle = '#2b2d31';
  speedCtx.lineCap = 'round';
  speedCtx.stroke();

  const gradient = speedCtx.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, '#23a559');
  gradient.addColorStop(0.6, '#5865f2');
  gradient.addColorStop(1, '#f23f43');

  speedCtx.beginPath();
  speedCtx.arc(cx, cy, r, startAngle, valueAngle);
  speedCtx.lineWidth = 14;
  speedCtx.strokeStyle = gradient;
  speedCtx.lineCap = 'round';
  speedCtx.stroke();

  for (let i = 0; i <= 10; i++) {
    const a = startAngle + (total * i) / 10;
    const x1 = cx + Math.cos(a) * (r - 18);
    const y1 = cy + Math.sin(a) * (r - 18);
    const x2 = cx + Math.cos(a) * (r - 24);
    const y2 = cy + Math.sin(a) * (r - 24);
    speedCtx.beginPath();
    speedCtx.moveTo(x1, y1);
    speedCtx.lineTo(x2, y2);
    speedCtx.strokeStyle = '#4e5058';
    speedCtx.lineWidth = 2;
    speedCtx.stroke();
  }
}

async function updateSpeed() {
  const res = await window.api.getNetworkSpeed();
  if (!res.ok) return;

  const rxMbps = (res.rx_sec * 8) / 1_000_000;
  const txMbps = (res.tx_sec * 8) / 1_000_000;

  rxEl.textContent = formatSpeed(res.rx_sec);
  txEl.textContent = formatSpeed(res.tx_sec);
  speedMain.textContent = rxMbps.toFixed(2);

  drawSpeedometer(rxMbps);
}

refreshBtn.addEventListener('click', loadInfo);

// ===== Тест скорости =====

window.api.onSpeedTestProgress?.((data) => {
  if (data.direction === 'down') {
    rxEl.textContent = `${data.mbps.toFixed(2)} Мбит/с`;
    speedMain.textContent = data.mbps.toFixed(2);
    drawSpeedometer(data.mbps);
    speedTestStatus.textContent = `Загрузка: ${data.mbps.toFixed(2)} Мбит/с`;
  } else {
    txEl.textContent = `${data.mbps.toFixed(2)} Мбит/с`;
    speedTestStatus.textContent = `Отдача: ${data.mbps.toFixed(2)} Мбит/с`;
  }
  speedTestStatus.style.color = 'var(--text-muted)';
});

speedTestBtn.addEventListener('click', async () => {
  speedTestBtn.disabled = true;
  speedTestStatus.textContent = 'Тест загрузки (10 сек)...';
  speedTestStatus.style.color = 'var(--text-muted)';

  const down = await window.api.speedTestDownload();
  if (!down.ok) {
    speedTestStatus.textContent = `Ошибка загрузки: ${down.error}`;
    speedTestStatus.style.color = 'var(--red)';
    speedTestBtn.disabled = false;
    return;
  }

  const rxMbps = down.mbps;
  rxEl.textContent = `${rxMbps.toFixed(2)} Мбит/с`;
  speedMain.textContent = rxMbps.toFixed(2);
  drawSpeedometer(rxMbps);

  speedTestStatus.textContent = 'Тест отдачи (10 сек)...';

  const up = await window.api.speedTestUpload();
  if (!up.ok) {
    speedTestStatus.textContent = `Ошибка отдачи: ${up.error}`;
    speedTestStatus.style.color = 'var(--red)';
    speedTestBtn.disabled = false;
    return;
  }

  txEl.textContent = `${up.mbps.toFixed(2)} Мбит/с`;
  speedTestStatus.textContent = `Готово: ↓ ${rxMbps.toFixed(2)} Мбит/с, ↑ ${up.mbps.toFixed(2)} Мбит/с`;
  speedTestStatus.style.color = 'var(--green)';
  speedTestBtn.disabled = false;
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formStatus.textContent = '';

  const settings = {
    ip: document.getElementById('ip').value.trim(),
    mask: document.getElementById('mask').value.trim(),
    gateway: document.getElementById('gateway').value.trim(),
    dns: document.getElementById('dns').value.trim(),
    routerPassword: document.getElementById('router-password').value
  };

  const res = await window.api.applySettings(settings);
  formStatus.textContent = res.ok ? res.message : `Ошибка: ${res.message}`;
  formStatus.style.color = res.ok ? '#23a559' : '#f23f43';
});

// ===== Вкладки =====

const tabs = document.querySelectorAll('.channel[data-tab]');
const contents = document.querySelectorAll('.tab-content');

const tabNames = {
  status: 'состояние сети',
  params: 'параметры',
  security: 'безопасность'
};

function switchTab(name) {
  tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === name));
  contents.forEach(c => {
    c.style.display = c.dataset.content === name ? 'flex' : 'none';
  });
  tabTitle.textContent = tabNames[name] || name;

  if (name === 'status') {
    updateSpeed();
  }
}

tabs.forEach(tab => {
  tab.addEventListener('click', () => switchTab(tab.dataset.tab));
});

// ===== Панель пользователя =====

let currentUser = null;

function updateUserPanel(user) {
  currentUser = user;

  const nameEl = document.querySelector('.user-name');
  const userStatusEl = document.querySelector('.user-status');
  const avatarEl = document.querySelector('.user-avatar');

  if (user && user.username) {
    nameEl.textContent = user.username;
    userStatusEl.textContent = 'онлайн';
    avatarEl.textContent = user.username[0].toUpperCase();
  } else {
    nameEl.textContent = 'Гость';
    userStatusEl.textContent = 'не зарегистрирован';
    avatarEl.textContent = '?';
  }

  // Обновляем модалку профиля
  updateProfileModal(user);
}

function updateProfileModal(user) {
  const username = user?.username || 'Гость';
  const email = user?.email || '—';
  const isGuest = !user || !user.username;

  document.getElementById('profile-username').textContent = username;
  document.getElementById('profile-status').textContent = isGuest ? 'не зарегистрирован' : 'онлайн';

  document.getElementById('profile-avatar').textContent = isGuest ? '?' : username[0].toUpperCase();
  document.getElementById('profile-username-full').textContent = username;
  document.getElementById('profile-email').textContent = email;
  document.getElementById('profile-status-full').textContent = isGuest ? 'не зарегистрирован' : 'онлайн';
  document.getElementById('profile-date').textContent = isGuest ? '—' : (user.date || '—');
}

document.getElementById('open-register-btn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  window.api.openRegister();
});

userPanelBtn?.addEventListener('click', () => {
  profileModal.style.display = 'flex';
});

closeProfileBtn?.addEventListener('click', () => {
  profileModal.style.display = 'none';
});

profileModal?.addEventListener('click', (e) => {
  if (e.target === profileModal) profileModal.style.display = 'none';
});

document.getElementById('edit-profile-btn')?.addEventListener('click', () => {
  // Пока заглушка
  alert('Редактирование профиля — в разработке');
});

(async () => {
  const user = await window.api.getCurrentUser();
  updateUserPanel(user);
})();

window.api.onUserLoaded?.((user) => updateUserPanel(user));

// Старт
loadInfo();
updateSpeed();
drawSpeedometer(0);
setInterval(updateSpeed, 1500);