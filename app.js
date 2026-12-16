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
let currentUserId = null;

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
const markBtn = $('markBtn');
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

// --- Авторизация ---
googleBtn.addEventListener('click', async () => {
    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        if (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment' || error.code === 'auth/cancelled-popup-request') {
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
        if (user.photoURL) {
            userPhotoEl.src = user.photoURL;
            userPhotoEl.style.display = 'block';
        }
        loginScreen.style.display = 'none';
        appContent.style.display = 'block';
        loadDataFromFirebase();
    } else {
        currentUserId = null;
        loginScreen.style.display = 'flex';
        appContent.style.display = 'none';
    }
});

logoutBtn.addEventListener('click', () => {
    if (confirm('Выйти из аккаунта?')) signOut(auth);
});

// --- Работа с данными ---
function loadDataFromFirebase() {
    const userRef = ref(db, 'users/' + currentUserId);
    onValue(userRef, (snapshot) => {
        const data = snapshot.val();
        if (data) {
            totalWorkouts = data.totalWorkouts || DEFAULT_WORKOUTS;
            remaining = data.remaining !== undefined ? data.remaining : totalWorkouts;
            history = data.history || [];
        }
        updateUI();
    });
}

function saveDataToFirebase() {
    if (!currentUserId) return;
    const userRef = ref(db, 'users/' + currentUserId);
    set(userRef, { totalWorkouts, remaining, history, lastUpdated: serverTimestamp() });
}

function updateUI() {
    counterEl.textContent = remaining;
    counterTextEl.textContent = `из ${totalWorkouts} тренировок осталось`;
    counterEl.classList.toggle('zero', remaining === 0);
    undoBtn.style.display = history.length > 0 ? 'block' : 'none';

    if (history.length === 0) {
        historyListEl.innerHTML = '<li class="empty-history">Пока нет посещений</li>';
    } else {
        historyListEl.innerHTML = history.map(item => `
            <li class="history-item">
                <span class="history-date">${item.date}</span>
                <span class="history-time">${item.time}</span>
            </li>
        `).reverse().join('');
    }
}

// --- Кнопки действий ---
markBtn.addEventListener('click', () => {
    if (remaining <= 0) { alert('Абонемент закончился! Оплатите новый период.'); return; }
    remaining--;
    const now = new Date();
    history.push({
        date: now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }),
        time: now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    });
    saveDataToFirebase();
    updateUI();
});

undoBtn.addEventListener('click', () => {
    if (history.length > 0 && confirm('Отменить последнюю тренировку?')) {
        history.pop();
        remaining++;
        saveDataToFirebase();
        updateUI();
    }
});

resetBtn.addEventListener('click', () => {
    if (confirm(`Сбросить счетчик до ${totalWorkouts} тренировок?`)) {
        remaining = totalWorkouts;
        history = [];
        saveDataToFirebase();
        updateUI();
    }
});

exportBtn.addEventListener('click', () => {
    const data = { totalWorkouts, remaining, history, exportDate: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trenirovki_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
});

importBtn.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const data = JSON.parse(ev.target.result);
            if (confirm('Загрузить данные из файла? Текущие будут заменены.')) {
                totalWorkouts = data.totalWorkouts || DEFAULT_WORKOUTS;
                remaining = data.remaining ?? totalWorkouts;
                history = data.history || [];
                saveDataToFirebase();
                updateUI();
            }
        } catch { alert('Некорректный JSON'); }
    };
    reader.readAsText(file);
    importFile.value = '';
});

// --- Настройки ---
settingsBtn.addEventListener('click', () => {
    workoutsInput.value = totalWorkouts;
    modalOverlay.classList.add('active');
});

cancelBtn.addEventListener('click', () => modalOverlay.classList.remove('active'));

modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) modalOverlay.classList.remove('active');
});

saveBtn.addEventListener('click', () => {
    const newValue = parseInt(workoutsInput.value);
    if (isNaN(newValue) || newValue < 1) { alert('Введите число больше 0'); return; }
    if (newValue > 999) { alert('Максимум 999'); return; }
    if (confirm(`Новый период с ${newValue} тренировками?`)) {
        totalWorkouts = newValue;
        remaining = newValue;
        history = [];
        saveDataToFirebase();
        updateUI();
        modalOverlay.classList.remove('active');
    }
});
