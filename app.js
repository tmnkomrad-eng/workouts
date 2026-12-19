import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, set, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import {
    getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
    getRedirectResult, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyBkel4ksDmm5Ex3eVp3t-EJ3-ZxgvTx9_Q",
    authDomain: "workout-48cf2.firebaseapp.com",
    databaseURL: "https://workout-48cf2-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "workout-48cf2",
    storageBucket: "workout-48cf2.firebasestorage.app",
    messagingSenderId: "700883250956",
    appId: "1:700883250956:web:34149103a5a526bbdda329"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();

const DEFAULT_WORKOUTS = 4;
let totalWorkouts = DEFAULT_WORKOUTS;
let remaining = DEFAULT_WORKOUTS;
let history = [];
let archive = [];
let currentUserId = null;
let activeStart = null;
let timerInterval = null;

const $ = (id) => document.getElementById(id);
const loginScreen = $('loginScreen');
const appContent = $('appContent');
const googleBtn = $('googleBtn');
const logoutBtn = $('logoutBtn');
const userNameEl = $('userName');
const userPhotoEl = $('userPhoto');
const counterEl = $('counter');
const counterTextEl = $('counterText');
const historyListEl = $('historyList');
const startBtn = $('startBtn');
const undoBtn = $('undoBtn');
const resetBtn = $('resetBtn');
const exportBtn = $('exportBtn');
const importBtn = $('importBtn');
const importFile = $('importFile');
const settingsBtn = $('settingsBtn');
const modalOverlay = $('modalOverlay');
const workoutsInput = $('workoutsInput');
const cancelBtn = $('cancelBtn');
const saveBtn = $('saveBtn');
const themeToggle = $('themeToggle');
const timerCard = $('timerCard');
const timerDisplay = $('timerDisplay');
const finishBtn = $('finishBtn');
const cancelWorkoutBtn = $('cancelWorkoutBtn');
const statsBtn = $('statsBtn');
const statsModal = $('statsModal');
const statsClose = $('statsClose');
const statsCalendar = $('statsCalendar');
const statsInfo = $('statsInfo');
const statsMonthLabel = $('statsMonthLabel');
const archiveBtn = $('archiveBtn');
const archiveModal = $('archiveModal');
const archiveClose = $('archiveClose');
const archiveFilter = $('archiveFilter');
const archiveList = $('archiveList');

// ===== ТЕМА =====
function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('workoutTheme', theme);
    themeToggle.textContent = theme === 'dark' ? '🌙' : '☀️';
    if (currentUserId) saveDataToFirebase();
}
themeToggle.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
});

// ===== АВТОРИЗАЦИЯ =====
googleBtn.addEventListener('click', async () => {
    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(error.code)) {
            signInWithRedirect(auth, provider);
        } else {
            console.error(error);
            alert('Ошибка входа: ' + error.message);
        }
    }
});
getRedirectResult(auth).catch((err) => console.error(err));

onAuthStateChanged(auth, (user) => {
    if (user) {
        currentUserId = user.uid;
        userNameEl.textContent = user.displayName || user.email || 'Пользователь';
        if (user.photoURL) { userPhotoEl.src = user.photoURL; userPhotoEl.style.display = 'block'; }
        loginScreen.style.display = 'none';
        appContent.style.display = 'block';
        loadDataFromFirebase();
        restoreTimer();
    } else {
        currentUserId = null;
        loginScreen.style.display = 'flex';
        appContent.style.display = 'none';
    }
});
logoutBtn.addEventListener('click', () => { if (confirm('Выйти из аккаунта?')) signOut(auth); });

// ===== ДАННЫЕ =====
function loadDataFromFirebase() {
    const userRef = ref(db, 'users/' + currentUserId);
    onValue(userRef, (snapshot) => {
        const data = snapshot.val();
        if (data) {
            totalWorkouts = data.totalWorkouts || DEFAULT_WORKOUTS;
            remaining = data.remaining !== undefined ? data.remaining : totalWorkouts;
            history = data.history || [];
            archive = data.archive || [];
            if (data.theme) applyThemeSilent(data.theme);
        }
        updateUI();
    });
}
function applyThemeSilent(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('workoutTheme', theme);
    themeToggle.textContent = theme === 'dark' ? '🌙' : '☀️';
}
function saveDataToFirebase() {
    if (!currentUserId) return;
    const userRef = ref(db, 'users/' + currentUserId);
    set(userRef, { totalWorkouts, remaining, history, archive, theme: document.documentElement.getAttribute('data-theme'), lastUpdated: serverTimestamp() });
}

// ===== SERVICE WORKER + УВЕДОМЛЕНИЯ (таймер на экране блокировки) =====
const TIMER_TAG = 'workout-timer';
let swReg = null;

async function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    try {
        swReg = await navigator.serviceWorker.register('./sw.js');
        await navigator.serviceWorker.ready;
    } catch (e) { console.error('SW registration failed:', e); }
}
registerSW();

async function ensureNotifyPermission() {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const res = await Notification.requestPermission();
    return res === 'granted';
}

function postToSW(msg) {
    const target = swReg && swReg.active ? swReg.active : (navigator.serviceWorker && navigator.serviceWorker.controller);
    if (target) target.postMessage(msg);
}

// Страховочный интервал: если Service Worker недоступен, уведомление обновляет страница
let notifInterval = null;
function startLockscreenTimer(startTs) {
    postToSW({ type: 'TIMER_START', start: startTs, tag: TIMER_TAG });
    const swActive = !!(swReg && swReg.active) || !!(navigator.serviceWorker && navigator.serviceWorker.controller);
    if (!swActive && 'Notification' in window && Notification.permission === 'granted') {
        clearInterval(notifInterval);
        let lastSec = -1;
        notifInterval = setInterval(() => {
            const sec = Math.floor((Date.now() - startTs) / 1000);
            if (sec !== lastSec) {
                lastSec = sec;
                try { new Notification('🔥 Тренировка идёт', { body: '⏱ ' + fmt(sec * 1000), tag: TIMER_TAG, icon: './icon-192.png', silent: true, requireInteraction: true }); } catch (e) {}
            }
        }, 1000);
    }
}
function stopLockscreenTimer() {
    postToSW({ type: 'TIMER_STOP', tag: TIMER_TAG });
    clearInterval(notifInterval);
    notifInterval = null;
    if ('Notification' in window) {
        try {
            navigator.serviceWorker.getRegistration().then(r => r && r.getNotifications({ tag: TIMER_TAG }).then(l => l.forEach(n => n.close())));
        } catch (e) {}
    }
}

// ===== ТАЙМЕР =====
function fmt(ms) {
    const s = Math.floor(ms / 1000);
    const h = String(Math.floor(s / 3600)).padStart(2, '0');
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const sec = String(s % 60).padStart(2, '0');
    return `${h}:${m}:${sec}`;
}
function tick() { timerDisplay.textContent = fmt(Date.now() - activeStart); }
function restoreTimer() {
    const saved = localStorage.getItem('activeWorkoutStart');
    if (saved) {
        activeStart = parseInt(saved);
        timerCard.style.display = 'block';
        $('counterCard').style.display = 'none';
        tick();
        timerInterval = setInterval(tick, 1000);
        if ('Notification' in window && Notification.permission === 'granted') startLockscreenTimer(activeStart);
    }
}
startBtn.addEventListener('click', async () => {
    if (remaining <= 0) { alert('Абонемент закончился! Оплатите новый период.'); return; }
    activeStart = Date.now();
    localStorage.setItem('activeWorkoutStart', String(activeStart));
    timerCard.style.display = 'block';
    $('counterCard').style.display = 'none';
    tick();
    timerInterval = setInterval(tick, 1000);
    // Запрашиваем разрешение и запускаем таймер на экране блокировки
    const ok = await ensureNotifyPermission();
    if (ok) startLockscreenTimer(activeStart);
});
cancelWorkoutBtn.addEventListener('click', () => {
    if (confirm('Отменить начатую тренировку?')) stopTimer(false);
});
finishBtn.addEventListener('click', () => stopTimer(true));

function stopTimer(save) {
    clearInterval(timerInterval);
    stopLockscreenTimer();
    const startTs = activeStart;
    activeStart = null;
    localStorage.removeItem('activeWorkoutStart');
    timerCard.style.display = 'none';
    $('counterCard').style.display = 'block';
    if (!save) return;
    const now = new Date();
    const dur = Math.max(1, Math.round((now.getTime() - startTs) / 60000));
    const entry = {
        date: now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }),
        startTime: new Date(startTs).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
        endTime: now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
        duration: dur,
        ts: startTs
    };
    remaining--;
    history.push(entry);
    archive.push(entry);
    saveDataToFirebase();
    updateUI();
}

// ===== UI =====
function updateUI() {
    counterEl.textContent = remaining;
    counterTextEl.textContent = `из ${totalWorkouts} тренировок осталось`;
    counterEl.classList.toggle('zero', remaining === 0);
    undoBtn.style.display = history.length > 0 ? 'block' : 'none';
    startBtn.style.display = activeStart ? 'none' : 'block';

    if (history.length === 0) {
        historyListEl.innerHTML = '<li class="empty-history">Пока нет посещений</li>';
    } else {
        historyListEl.innerHTML = history.map(item => `
            <li class="history-item">
                <span class="history-date">${item.date}</span>
                <span class="history-time">${item.startTime || ''} → ${item.endTime || ''}</span>
                ${item.duration ? `<span class="history-dur">${item.duration} мин</span>` : ''}
            </li>
        `).reverse().join('');
    }
}

undoBtn.addEventListener('click', () => {
    if (history.length > 0 && confirm('Отменить последнюю завершённую тренировку?')) {
        const last = history.pop();
        remaining++;
        if (last && last.ts) {
            const i = archive.findIndex(a => a.ts === last.ts);
            if (i > -1) archive.splice(i, 1);
        }
        saveDataToFirebase();
        updateUI();
    }
});

resetBtn.addEventListener('click', () => {
    if (confirm(`Сбросить счетчик до ${totalWorkouts} тренировок? История за всё время сохранится.`)) {
        remaining = totalWorkouts;
        history = [];
        saveDataToFirebase();
        updateUI();
    }
});

// ===== ЭКСПОРТ / ИМПОРТ =====
exportBtn.addEventListener('click', () => {
    const data = { totalWorkouts, remaining, history, archive, exportDate: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `trenirovki_${new Date().toISOString().split('T')[0]}.json`; a.click();
    URL.revokeObjectURL(url);
});
importBtn.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const data = JSON.parse(ev.target.result);
            if (confirm('Загрузить данные из файла? Текущие будут заменены.')) {
                totalWorkouts = data.totalWorkouts || DEFAULT_WORKOUTS;
                remaining = data.remaining ?? totalWorkouts;
                history = data.history || [];
                archive = data.archive || [];
                saveDataToFirebase();
                updateUI();
            }
        } catch { alert('Некорректный JSON'); }
    };
    reader.readAsText(file);
    importFile.value = '';
});

// ===== НАСТРОЙКИ =====
settingsBtn.addEventListener('click', () => { workoutsInput.value = totalWorkouts; modalOverlay.classList.add('active'); });
cancelBtn.addEventListener('click', () => modalOverlay.classList.remove('active'));
modalOverlay.addEventListener('click', (e) => { if (e.target === modalOverlay) modalOverlay.classList.remove('active'); });
saveBtn.addEventListener('click', () => {
    const v = parseInt(workoutsInput.value);
    if (isNaN(v) || v < 1) { alert('Введите число больше 0'); return; }
    if (v > 999) { alert('Максимум 999'); return; }
    if (confirm(`Новый период с ${v} тренировками? История за всё время сохранится.`)) {
        totalWorkouts = v; remaining = v; history = [];
        saveDataToFirebase(); updateUI(); modalOverlay.classList.remove('active');
    }
});

// ===== СТАТИСТИКА =====
statsBtn.addEventListener('click', () => { renderStats(); statsModal.classList.add('active'); });
statsClose.addEventListener('click', () => statsModal.classList.remove('active'));
statsModal.addEventListener('click', (e) => { if (e.target === statsModal) statsModal.classList.remove('active'); });

function renderStats() {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    statsMonthLabel.textContent = now.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const firstWeekday = (new Date(y, m, 1).getDay() + 6) % 7; // пн=0

    const monthDates = new Set(
        archive.filter(a => { const d = new Date(a.ts); return d.getFullYear() === y && d.getMonth() === m; })
              .map(a => new Date(a.ts).getDate())
    );

    let html = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d => `<div class="weekday">${d}</div>`).join('');
    for (let i = 0; i < firstWeekday; i++) html += '<div class="stats-day empty"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
        const cls = ['stats-day'];
        if (monthDates.has(d)) cls.push('active');
        if (d === now.getDate()) cls.push('today');
        html += `<div class="${cls.join(' ')}">${d}</div>`;
    }
    statsCalendar.innerHTML = html;

    const count = monthDates.size;
    const weeks = daysInMonth / 7;
    const pace = count > 0 ? (count / weeks).toFixed(1) : '0';
    const missed = Math.max(0, now.getDate() - count);
    const streak = bestStreak(monthDates);
    statsInfo.innerHTML = `
        <div class="stat-box"><div class="num">${count}</div><div class="lbl">тренировок</div></div>
        <div class="stat-box"><div class="num">${pace}</div><div class="lbl">в неделю (темп)</div></div>
        <div class="stat-box"><div class="num">${missed}</div><div class="lbl">дней пропущено</div></div>
        <div class="stat-box"><div class="num">${streak}</div><div class="lbl">дней подряд</div></div>
    `;
}
function bestStreak(dateSet) {
    if (dateSet.size === 0) return 0;
    const arr = [...dateSet].sort((a, b) => a - b);
    let best = 1, cur = 1;
    for (let i = 1; i < arr.length; i++) {
        if (arr[i] === arr[i - 1] + 1) { cur++; best = Math.max(best, cur); } else cur = 1;
    }
    return best;
}

// ===== ИСТОРИЯ ЗА ВСЁ ВРЕМЯ =====
archiveBtn.addEventListener('click', () => { renderArchive(); archiveModal.classList.add('active'); });
archiveClose.addEventListener('click', () => archiveModal.classList.remove('active'));
archiveModal.addEventListener('click', (e) => { if (e.target === archiveModal) archiveModal.classList.remove('active'); });
archiveFilter.addEventListener('change', renderArchive);

function renderArchive() {
    const days = parseInt(archiveFilter.value);
    const cutoff = days === NaN || isNaN(days) ? 0 : Date.now() - days * 86400000;
    const list = archive.filter(a => !a.ts || a.ts >= cutoff).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    if (list.length === 0) { archiveList.innerHTML = '<li class="empty-history">Нет записей за этот период</li>'; return; }
    archiveList.innerHTML = list.map(item => `
        <li class="history-item">
            <span class="history-date">${item.date}</span>
            <span class="history-time">${item.startTime || ''} → ${item.endTime || ''}</span>
            ${item.duration ? `<span class="history-dur">${item.duration} мин</span>` : ''}
        </li>
    `).join('');
}
