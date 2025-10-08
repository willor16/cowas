// --- IMPORTACIÓN DE LIBRERÍAS DE FIREBASE ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/9.15.0/firebase-app.js";
import { getDatabase, ref, onValue, set } from "https://www.gstatic.com/firebasejs/9.15.0/firebase-database.js";

// --- CONFIGURACIÓN DE FIREBASE (Tus credenciales completas) ---
const firebaseConfig = {
  apiKey: "AIzaSyDWojamkDFMzdXtnc5jVFdJTzAgV3CXZsc",
  authDomain: "sistema-de-riego-f304d.firebaseapp.com",
  databaseURL: "https://sistema-de-riego-f304d-default-rtdb.firebaseio.com",
  projectId: "sistema-de-riego-f304d",
  storageBucket: "sistema-de-riego-f304d.appspot.com",
  messagingSenderId: "1068658591053",
  appId: "1:1068658591053:web:78d82c1e7cc4637b312304"
};

// --- INICIALIZACIÓN DE FIREBASE ---
const app = initializeApp(firebaseConfig);
const database = getDatabase(app);

// --- ESTADO INICIAL DE LA APLICACIÓN (Datos de simulación para carga rápida) ---
let appState = {
    isSystemPaused: false,
    zones: [
        { id: 'zona1', name: 'Cargando Zona...', plantProfile: 'Césped', humidity: 0, status: 'ok' },
    ],
    nextIrrigation: {
        zoneId: null,
        countdownSeconds: 0,
        reason: 'Esperando datos...'
    },
    activityLog: [
        { icon: 'wifi', text: "Inicializando conexión con Firebase...", time: "Ahora" }
    ],
    global: {
        totalSavings: 1250,
        location: { name: 'Ciudad de Guatemala', lat: 14.63, lon: -90.50 },
        weather: { condition: 'Cargando...', temperature: '--' },
        energy: { 
            projection: { sunHours: '--', generatedWh: '---', finalCharge: '--' },
            batteryLevel: 85
        }
    },
    ui: {
        zoneToDeleteId: null,
        selectedLocation: null
    }
};

// --- MAPEO DE ESTADOS Y COLORES ---
const statusMap = {
    ok: { text: 'Suelo húmedo', icon: 'check-circle-2', gradient: 'linear-gradient(90deg, #22c55e, #16a34a)', colorHex: '#22c55e', cardClass: 'status-ok' },
    needs_water: { text: 'Necesita riego', icon: 'alert-triangle', gradient: 'linear-gradient(90deg, #f97316, #ea580c)', colorHex: '#f97316', cardClass: 'status-needs-water' },
    watering: { text: 'Regando ahora...', icon: 'cloud-drizzle', gradient: 'linear-gradient(90deg, #38bdf8, #0ea5e9)', colorHex: '#38bdf8', cardClass: 'status-watering' },
    rain_pause: { text: 'Pausa por lluvia', icon: 'cloud-rain', gradient: 'linear-gradient(90deg, #64748b, #475569)', colorHex: '#64748b', cardClass: 'status-rain-pause' },
    error: { text: '¡FUERA DE SERVICIO!', icon: 'shield-alert', gradient: 'linear-gradient(90deg, #ef4444, #dc2626)', colorHex: '#ef4444', cardClass: 'status-error' },
    paused: { text: 'En Pausa', icon: 'pause-circle', gradient: 'linear-gradient(90deg, #64748b, #475569)', colorHex: '#64748b', cardClass: 'status-paused' }
};

// --- ELEMENTOS DEL DOM ---
const DOMElements = {
    zonesContainer: document.getElementById('zones-container'),
    addZoneModal: document.getElementById('add-zone-modal'),
    addZoneForm: document.getElementById('add-zone-form'),
    deleteConfirmModal: document.getElementById('delete-confirm-modal'),
    statsModal: document.getElementById('stats-modal'),
    locationModal: document.getElementById('location-modal'),
    locationForm: document.getElementById('location-form'),
    countrySelect: document.getElementById('country-select'),
    citySearchInput: document.getElementById('city-search-input'),
    citySuggestions: document.getElementById('city-suggestions'),
    searchSpinner: document.getElementById('search-spinner'),
    systemModeToggle: document.getElementById('system-mode-toggle'),
    systemModeText: document.getElementById('system-mode-text'),
    nextIrrigationContent: document.getElementById('next-irrigation-content'),
    activityLogList: document.getElementById('activity-log-list'),
};

// --- INSTANCIAS DE GRÁFICOS ---
let humidityChart = null, savingsChart = null;

// --- FUNCIONES DE RENDERIZADO ---
function createZoneCardHTML(zone) {
    const plantProfile = zone.perfilPlanta || 'Perfil Desconocido';
    const zoneName = zone.nombre || zone.name || `Zona ${zone.id}`;

    let status = 'ok';
    if (zone.humedad < 40) status = 'needs_water';
    if (zone.humedad > 85) status = 'rain_pause';
    if (zone.comando === "REGAR") status = 'watering';
    if (zone.status === 'error') status = 'error';
    
    const statusInfo = appState.isSystemPaused ? statusMap.paused : statusMap[status];
    const actionButton = `<button class="water-now-btn font-bold py-2 px-4 rounded-lg w-full flex items-center justify-center transition-transform transform hover:scale-105 bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none" data-zone-id="${zone.id}"><i data-lucide="play" class="w-5 h-5 mr-2"></i> Regar Ahora</button>`;
    
    return `
        <div class="glass-card ${statusInfo.cardClass}">
            <div class="card-top-bar" style="background: ${statusInfo.gradient};"></div>
            <div class="p-4 sm:p-6 flex flex-col justify-between gap-4 h-full">
                <div>
                    <div class="flex justify-between items-start">
                        <h3 class="text-lg sm:text-xl font-bold text-white pr-2">${zoneName}</h3>
                        <div class="status-icon-bg p-3 rounded-full" style="background-color: ${statusInfo.colorHex}20;">
                            <i data-lucide="${statusInfo.icon}" class="w-6 h-6 sm:h-8 sm:w-8" style="color: ${statusInfo.colorHex};"></i>
                        </div>
                    </div>
                    <p class="text-sm text-slate-400 -mt-2">${plantProfile}</p>
                    <div class="my-6 text-center">
                        <p class="text-base font-medium text-slate-300">${statusInfo.text}</p>
                        <p class="text-5xl font-extrabold text-white mt-2">${zone.humedad !== undefined ? zone.humedad : '--'}%</p>
                        <p class="text-xs text-slate-500">Humedad del Suelo</p>
                    </div>
                </div>
                <div class="flex flex-col gap-2">
                    ${actionButton}
                     <div class="flex gap-2">
                        <button class="stats-btn bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold py-2 px-4 rounded-lg w-full flex items-center justify-center" data-zone-id="${zone.id}">
                            <i data-lucide="bar-chart-3" class="w-5 h-5 mr-2"></i> Gráficos
                        </button>
                    </div>
                </div>
            </div>
        </div>`;
}

function renderNextIrrigation() { /* ... Tu código original aquí ... */ }
function renderActivityLog() { /* ... Tu código original aquí ... */ }

function renderAll() {
    document.getElementById('total-savings').textContent = appState.global.totalSavings.toLocaleString('es-GT');
    document.getElementById('active-zones').textContent = `${appState.zones.length > 0 ? appState.zones.filter(z => (z.status || 'ok') !== 'error').length : 0} / ${appState.zones.length}`;
    document.getElementById('weather-status').textContent = appState.global.weather.condition;
    document.getElementById('weather-temp').textContent = `${appState.global.weather.temperature}°C`;
    document.getElementById('location-name').textContent = appState.global.location.name;
    document.getElementById('sun-hours').textContent = appState.global.energy.projection.sunHours;
    document.getElementById('energy-generated').textContent = appState.global.energy.projection.generatedWh;
    document.getElementById('projected-charge').textContent = appState.global.energy.projection.finalCharge;
    
    renderNextIrrigation();
    renderActivityLog();

    DOMElements.zonesContainer.innerHTML = appState.zones.map(createZoneCardHTML).join('');
    lucide.createIcons();
    addEventListenersToCards();
}

// --- LÓGICA DE CONEXIÓN CON FIREBASE ---
function connectToFirebase() {
    const zonesRef = ref(database, 'zonas/');
    onValue(zonesRef, (snapshot) => {
        const data = snapshot.val();
        if (data) {
            appState.zones = Object.keys(data).map(key => ({
                id: key,
                ...data[key]
            }));
            if (appState.activityLog[0].text.startsWith("Inicializando")) {
                logActivity('database', 'Conexión con Firebase exitosa. Mostrando datos reales.');
            }
        } else {
            appState.zones = []; // Si no hay zonas, vaciamos el array
            logActivity('alert-triangle', 'No se encontraron zonas en la base de datos.');
        }
        renderAll(); // Volvemos a dibujar toda la interfaz con los datos reales
    }, (error) => {
        console.error("Error al leer datos de Firebase:", error);
        logActivity('wifi-off', 'Error de conexión con Firebase. Revisa la configuración y las reglas de seguridad.');
    });
}

// --- MANEJADORES DE EVENTOS ---
function addEventListenersToCards() {
    DOMElements.zonesContainer.querySelectorAll('.water-now-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const zoneId = e.currentTarget.dataset.zoneId;
            if (zoneId) {
                const commandRef = ref(database, `zonas/${zoneId}/comando`);
                set(commandRef, "REGAR")
                    .then(() => {
                        logActivity('send', `Orden de riego enviada a ${zoneId}.`);
                    })
                    .catch((error) => {
                        console.error("Error al enviar orden:", error);
                        logActivity('alert-circle', `Error al enviar orden a ${zoneId}.`);
                    });
            }
        });
    });
    // ... aquí irían los listeners de los otros botones como 'stats-btn'
}

function logActivity(icon, text) {
    appState.activityLog.unshift({ icon, text, time: "Ahora" });
    if (appState.activityLog.length > 10) appState.activityLog.pop();
    appState.activityLog.forEach((log, i) => { if (i > 0 && log.time.startsWith("Ahora")) log.time = "hace 1m"; });
    renderActivityLog();
    lucide.createIcons();
}

function initEventListeners() {
    // Aquí se deben pegar TODOS los event listeners de tu versión original:
    // - add-zone-btn
    // - cancel-add-zone
    // - add-zone-form
    // - delete-confirm-modal (confirm-delete, cancel-delete)
    // - stats-modal (close-stats-modal)
    // - location-modal (location-btn, cancel-location, country-select, city-search-input, city-suggestions, location-form)
    // - system-mode-toggle
}

// --- INICIALIZACIÓN ---
document.addEventListener('DOMContentLoaded', () => {
    // 1. Renderiza la UI inmediatamente con los datos de simulación
    renderAll();
    
    // 2. Inicializa todos los event listeners
    initEventListeners();
    
    // 3. Conecta a Firebase para empezar a recibir datos reales
    try {
        connectToFirebase();
    } catch(e) {
        console.error("Error al inicializar Firebase. Revisa tu configuración y el App ID.", e);
        logActivity('alert-triangle', 'Error de configuración de Firebase.');
    }

    // 4. El resto de la lógica de UI (reloj, fondo, etc.)
    function updateClock() {
        const now = new Date();
        document.getElementById('current-time').textContent = now.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' });
        document.getElementById('current-date').textContent = now.toLocaleDateString('es-GT', { day: '2-digit', month: 'long', year: 'numeric' });
    }
    setInterval(updateClock, 1000);
    updateClock();

    const canvas = document.getElementById('background-canvas'); const ctx = canvas.getContext('2d');
    let particlesArray;
    function setupCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
    setupCanvas();
    class Particle { constructor() { this.x = Math.random() * canvas.width; this.y = Math.random() * canvas.height; this.size = Math.random() * 2 + 1; this.speedX = Math.random() * 0.4 - 0.2; this.speedY = Math.random() * 0.4 - 0.2; } update() { if (this.x > canvas.width || this.x < 0) this.speedX = -this.speedX; if (this.y > canvas.height || this.y < 0) this.speedY = -this.speedY; this.x += this.speedX; this.y += this.speedY; } draw() { ctx.fillStyle = 'rgba(56, 189, 248, 0.2)'; ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2); ctx.fill(); } }
    function initParticles() { particlesArray = []; let num = (canvas.height * canvas.width) / 9000; for (let i = 0; i < num; i++) particlesArray.push(new Particle()); }
    initParticles();
    function connectParticles() { for (let a = 0; a < particlesArray.length; a++) { for (let b = a; b < particlesArray.length; b++) { let dist = ((particlesArray[a].x - particlesArray[b].x) ** 2) + ((particlesArray[a].y - particlesArray[b].y) ** 2); if (dist < (canvas.width / 7) * (canvas.height / 7)) { let opacity = 1 - (dist / 20000); ctx.strokeStyle = `rgba(56, 189, 248, ${opacity * 0.1})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(particlesArray[a].x, particlesArray[a].y); ctx.lineTo(particlesArray[b].x, particlesArray[b].y); ctx.stroke(); } } } }
    function animate() { ctx.clearRect(0, 0, canvas.width, canvas.height); particlesArray.forEach(p => { p.update(); p.draw(); }); connectParticles(); requestAnimationFrame(animate); }
    animate();
    window.addEventListener('resize', () => { setupCanvas(); initParticles(); });
});

// --- COPIA AQUÍ LAS FUNCIONES COMPLETAS QUE FALTAN DE TU VERSIÓN ORIGINAL ---
// - renderNextIrrigation
// - renderActivityLog
// - initEventListeners
// - renderCharts
// - etc.

