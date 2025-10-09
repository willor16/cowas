// --- IMPORTACIÓN DE LIBRERÍAS DE FIREBASE ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/9.15.0/firebase-app.js";
import { getDatabase, ref, onValue, set, update, push, remove } from "https://www.gstatic.com/firebasejs/9.15.0/firebase-database.js";

// --- CONFIGURACIÓN DE FIREBASE ---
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

// --- ESTADO INICIAL DE LA APLICACIÓN ---
let appState = {
    isSystemPaused: false,
    zones: [],
    nextIrrigation: {
        zoneId: null,
        countdownSeconds: 0,
        reason: 'Calculando...',
        status: 'calculating'
    },
    activityLog: [ { icon: 'wifi', text: "Inicializando conexión...", time: "Ahora" } ],
    global: {
        totalSavings: 1250,
        location: { name: 'Ciudad de Guatemala', lat: 14.63, lon: -90.50 },
        weather: { condition: 'Cargando...', temperature: '--', rainProbability: 0 },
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

let humidityChart = null, savingsChart = null;

// --- FUNCIONES DE RENDERIZADO ---
function createZoneCardHTML(zone) {
    let currentStatus = zone.status || 'ok';
    if (zone.comando === "REGAR") {
        currentStatus = 'watering';
    } else if (zone.humedad < 40 && currentStatus !== 'error') {
        currentStatus = 'needs_water';
    } else if (zone.humedad > 85 && currentStatus !== 'error') {
        currentStatus = 'rain_pause';
    }

    const statusInfo = appState.isSystemPaused ? statusMap.paused : statusMap[currentStatus];
    const zoneName = zone.name || `Zona`;

    const actionButton = currentStatus === 'error'
        ? `<button class="reactivate-btn font-bold py-2 px-4 rounded-lg w-full flex items-center justify-center transition-transform transform hover:scale-105 bg-yellow-500 hover:bg-yellow-600" data-zone-id="${zone.id}"><i data-lucide="refresh-cw" class="w-5 h-5 mr-2"></i> Reactivar</button>`
        : `<button class="water-now-btn font-bold py-2 px-4 rounded-lg w-full flex items-center justify-center transition-transform transform hover:scale-105 bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none" data-zone-id="${zone.id}" ${appState.isSystemPaused ? 'disabled' : ''}><i data-lucide="play" class="w-5 h-5 mr-2"></i> Regar Ahora</button>`;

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
                    <p class="text-sm text-slate-400 -mt-2">${zone.plantProfile || 'Perfil Desconocido'}</p>
                    <div class="my-6 text-center">
                        <p class="text-base font-medium text-slate-300">${statusInfo.text}</p>
                        <p class="text-5xl font-extrabold text-white mt-2">${zone.humedad !== undefined ? zone.humedad : '--'}%</p>
                        <p class="text-xs text-slate-500">Humedad del Suelo</p>
                    </div>
                </div>
                <div class="flex flex-col gap-2">
                    ${actionButton}
                    <div class="flex gap-2">
                        <button class="stats-btn bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold py-2 px-4 rounded-lg w-full flex items-center justify-center" data-zone-id="${zone.id}"><i data-lucide="bar-chart-3" class="w-5 h-5 mr-2"></i> Gráficos</button>
                        <button class="delete-zone-btn bg-red-900/50 hover:bg-red-900/80 text-red-400 p-2 rounded-lg transition-transform transform hover:scale-110" data-zone-id="${zone.id}"><i data-lucide="trash-2" class="w-5 h-5"></i></button>
                    </div>
                </div>
            </div>
        </div>`;
}

function renderNextIrrigation() {
    if (appState.isSystemPaused || !appState.nextIrrigation.zoneId) {
        let reason = appState.isSystemPaused ? 'El riego automático está pausado.' : appState.nextIrrigation.reason;
        let icon = appState.isSystemPaused ? 'pause-circle' : 'check-circle-2';
        let subtext = 'El sistema está monitoreando activamente.';

        if (appState.nextIrrigation.status === 'ok') {
            subtext = 'El sistema no programará riegos hasta que la humedad baje del umbral (40%).';
        } else if (appState.isSystemPaused) {
            subtext = 'Activa el modo automático para reanudar la programación.';
        } else if (appState.nextIrrigation.status === 'rain_pause') {
            icon = 'cloud-rain';
            subtext = `El riego se pospone debido al pronóstico de lluvia (${appState.global.weather.rainProbability}%).`;
        }

        DOMElements.nextIrrigationContent.innerHTML = `
            <div class="text-center text-slate-400 py-8 flex flex-col items-center justify-center h-full">
                <i data-lucide="${icon}" class="w-12 h-12 mx-auto mb-4 ${icon === 'check-circle-2' ? 'text-green-500' : ''}"></i>
                <p class="font-bold text-white text-lg">${reason}</p>
                <p class="text-xs mt-1 px-4">${subtext}</p>
            </div>`;
        lucide.createIcons();
        return;
    }
    const zone = appState.zones.find(z => z.id === appState.nextIrrigation.zoneId);
    if (!zone) return;

    const s = appState.nextIrrigation.countdownSeconds;
    const h = Math.floor(s / 3600).toString().padStart(2, '0');
    const m = Math.floor((s % 3600) / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');

    DOMElements.nextIrrigationContent.innerHTML = `
        <div class="flex items-center gap-4">
            <div class="p-3 bg-blue-500/20 rounded-lg"><i data-lucide="clock" class="w-10 h-10 text-blue-400"></i></div>
            <div>
                <p class="font-bold text-white text-xl">${zone.name}</p>
                <p class="text-3xl font-extrabold text-cyan-400">${h}:${m}:${sec}</p>
                <p class="text-xs text-slate-400">Motivo: ${appState.nextIrrigation.reason}</p>
            </div>
        </div>
        <button id="skip-irrigation-btn" class="modal-btn-secondary w-full mt-4">Omitir este Riego</button>`;

    document.getElementById('skip-irrigation-btn').addEventListener('click', () => {
        logActivity('skip-forward', `Riego de '${zone.name}' omitido por el usuario.`);
        appState.nextIrrigation = { zoneId: null, reason: 'Riego omitido.', status: 'ok' };
        renderAll();
    });
    lucide.createIcons();
}

function renderActivityLog() {
    DOMElements.activityLogList.innerHTML = appState.activityLog.map(log => `
        <li class="flex items-center gap-3">
            <div class="p-2 bg-slate-700 rounded-full"><i data-lucide="${log.icon}" class="w-4 h-4 text-slate-400"></i></div>
            <div class="flex-1">
                <p class="text-sm text-slate-300">${log.text}</p>
                <p class="text-xs text-slate-500">${log.time}</p>
            </div>
        </li>
    `).join('');
    lucide.createIcons();
}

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

// --- LÓGICA DE CONEXIÓN Y AUTODIAGNÓSTICO ---
function connectToFirebase() {
    const TIEMPO_VERIFICACION_MS = 60000; // 1 minuto en milisegundos

    const zonesRef = ref(database, 'zonas/');
    onValue(zonesRef, (snapshot) => {
        const data = snapshot.val();
        if (data) {
            const previousZones = [...appState.zones];
            appState.zones = Object.keys(data).map(key => ({
                id: key,
                name: data[key].nombre,
                plantProfile: data[key].perfilPlanta,
                ...data[key]
            }));

            appState.zones.forEach(currentZone => {
                const prevZone = previousZones.find(p => p.id === currentZone.id);

                if (prevZone && prevZone.verificandoRiego && currentZone.comando !== "REGAR") {
                    const humidityBefore = prevZone.humedad;
                    const zoneRef = ref(database, `zonas/${currentZone.id}`);

                    logActivity('hourglass', `Riego en '${currentZone.name}' finalizado. Verificando absorción en ${TIEMPO_VERIFICACION_MS / 60000} minuto(s).`);

                    setTimeout(() => {
                        const latestZoneState = appState.zones.find(z => z.id === currentZone.id);
                        if (!latestZoneState) return;

                        const humidityAfter = latestZoneState.humedad;
                        logActivity('search', `Verificando '${currentZone.name}'. Humedad antes: ${humidityBefore}%, después: ${humidityAfter}%.`);

                        if (humidityAfter <= humidityBefore + 5) {
                            const newFailureCount = (latestZoneState.contadorFallos || 0) + 1;
                            logActivity('alert-triangle', `Fallo de riego detectado en '${currentZone.name}'. Conteo: ${newFailureCount}.`);

                            if (newFailureCount >= 2) {
                                update(zoneRef, { contadorFallos: newFailureCount, status: 'error' });
                                logActivity('shield-alert', `Zona '${currentZone.name}' desactivada por fallos recurrentes.`);
                            } else {
                                update(zoneRef, { contadorFallos: newFailureCount });
                            }
                        } else {
                            update(zoneRef, { contadorFallos: 0 });
                            logActivity('check-circle-2', `Riego exitoso en '${currentZone.name}'. Humedad recuperada.`);
                        }
                    }, TIEMPO_VERIFICACION_MS);

                    update(zoneRef, { verificandoRiego: false });
                }
            });

            if (appState.activityLog[0].text.startsWith("Inicializando")) {
                logActivity('database', 'Conexión con Firebase exitosa.');
            }
        } else {
            appState.zones = [];
            logActivity('alert-triangle', 'No hay zonas en la base de datos.');
        }

        logicEngine();
        renderAll();
    }, (error) => {
        console.error("Error al leer datos de Firebase:", error);
        logActivity('wifi-off', 'Error de conexión con Firebase.');
    });
}


// --- MANEJADORES DE EVENTOS ---
function addEventListenersToCards() {
    DOMElements.zonesContainer.querySelectorAll('.water-now-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const zoneId = e.currentTarget.dataset.zoneId;
            const zone = appState.zones.find(z => z.id === zoneId);
            if (zone) {
                const zoneRef = ref(database, `zonas/${zoneId}`);
                update(zoneRef, { comando: "REGAR", verificandoRiego: true });
                logActivity('send', `Orden de riego enviada a ${zone.name}.`);

                setTimeout(() => {
                    const latestZoneState = appState.zones.find(z => z.id === zoneId);
                    if (latestZoneState && latestZoneState.comando === "REGAR") {
                        logActivity('alert-triangle', `Dispositivo de '${zone.name}' no respondió.`);
                        update(zoneRef, { comando: "NINGUNO" });
                    }
                }, 30000);
            }
        });
    });

    DOMElements.zonesContainer.querySelectorAll('.reactivate-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const zoneId = e.currentTarget.dataset.zoneId;
            const zone = appState.zones.find(z => z.id === zoneId);
            if (zone) {
                zone.status = 'ok';
                zone.contadorFallos = 0;
                renderAll();

                const zoneRef = ref(database, `zonas/${zoneId}`);
                update(zoneRef, { status: 'ok', contadorFallos: 0 });
                logActivity('check-circle-2', `Zona '${zone.name}' reactivada manualmente.`);
            }
        });
    });

    DOMElements.zonesContainer.querySelectorAll('.stats-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const zoneId = e.currentTarget.dataset.zoneId;
            const zone = appState.zones.find(z => z.id === zoneId);
            if(zone) {
                document.getElementById('stats-modal-title').textContent = `Estadísticas de: ${zone.name}`;
                renderCharts(zone);
                DOMElements.statsModal.classList.remove('hidden');
            }
        });
    });

    DOMElements.zonesContainer.querySelectorAll('.delete-zone-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const zoneId = e.currentTarget.dataset.zoneId;
            appState.ui.zoneToDeleteId = zoneId;
            DOMElements.deleteConfirmModal.classList.remove('hidden');
            lucide.createIcons();
        });
    });
}

function logActivity(icon, text) {
    appState.activityLog.unshift({ icon, text, time: "Ahora" });
    if (appState.activityLog.length > 15) appState.activityLog.pop();
    appState.activityLog.forEach((log, i) => { if (i > 0 && log.time.startsWith("Ahora")) log.time = "hace 1m"; });
    renderActivityLog();
}

function renderCharts(zone) {
    const humidityCtx = document.getElementById('humidity-chart').getContext('2d');
    if (humidityChart) humidityChart.destroy();
    const hLabels = Array.from({ length: 16 }, (_, i) => `-${i * 3}h`).reverse();
    const hData = Array.from({ length: 16 }, () => Math.floor(Math.random() * 50) + 30);
    if(zone && zone.humedad) hData[15] = zone.humedad;
    humidityChart = new Chart(humidityCtx, { type: 'line', data: { labels: hLabels, datasets: [{ label: 'Humedad %', data: hData, borderColor: '#22d3ee', backgroundColor: 'rgba(34, 211, 238, 0.1)', fill: true, tension: 0.4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, max: 100, grid: { color: 'rgba(255, 255, 255, 0.1)' }, ticks: { color: '#94a3b8' } }, x: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#94a3b8' } } } } });

    const savingsCtx = document.getElementById('savings-chart').getContext('2d');
    if (savingsChart) savingsChart.destroy();
    const sLabels = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const sIntelligent = Array.from({ length: 7 }, () => Math.floor(Math.random() * 40) + 10);
    const sConventional = sIntelligent.map(usage => usage + Math.floor(Math.random() * 25) + 5);
    savingsChart = new Chart(savingsCtx, { type: 'bar', data: { labels: sLabels, datasets: [{ label: 'Uso Inteligente (L)', data: sIntelligent, backgroundColor: '#22d3ee', borderRadius: 5 }, { label: 'Uso Convencional (L)', data: sConventional, backgroundColor: '#475569', borderRadius: 5 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: true, labels: { color: '#94a3b8' } } }, scales: { y: { grid: { color: 'rgba(255, 255, 255, 0.1)' }, ticks: { color: '#94a3b8' } }, x: { grid: { display: false }, ticks: { color: '#94a3b8' } } } } });
}

async function fetchWeatherData(location) {
    try {
        const { lat, lon } = location;
        const apiUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,precipitation&hourly=shortwave_radiation,precipitation_probability&timezone=auto`;
        const response = await fetch(apiUrl);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();

        appState.global.weather.temperature = Math.round(data.current.temperature_2m);
        appState.global.weather.condition = weatherCodeToString(data.current.weather_code);
        appState.global.weather.rainProbability = data.hourly.precipitation_probability[new Date().getHours()];

        logicEngine();
    } catch (error) {
        console.error("Error fetching weather data:", error);
        logActivity('alert-circle', `Error al actualizar datos del clima.`);
    } finally {
        renderAll();
    }
}
function weatherCodeToString(code) {
    const codes = { 0: 'Despejado', 1: 'Principalmente despejado', 2: 'Parcialmente nublado', 3: 'Nublado', 45: 'Niebla', 48: 'Niebla con escarcha', 51: 'Llovizna ligera', 53: 'Llovizna moderada', 55: 'Llovizna densa', 61: 'Lluvia ligera', 63: 'Lluvia moderada', 65: 'Lluvia fuerte', 80: 'Chubascos ligeros', 81: 'Chubascos moderados', 82: 'Chubascos violentos', 95: 'Tormenta', 96: 'Tormenta con granizo ligero', 99: 'Tormenta con granizo fuerte' };
    return codes[code] || 'Clima desconocido';
}


function initEventListeners() {
    document.getElementById('add-zone-btn').addEventListener('click', () => DOMElements.addZoneModal.classList.remove('hidden'));
    document.getElementById('cancel-add-zone').addEventListener('click', () => DOMElements.addZoneModal.classList.add('hidden'));

    DOMElements.addZoneForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const formData = new FormData(e.target);
        const newZoneName = formData.get('zone-name');
        const newPlantProfile = formData.get('plant-profile');

        const zonesRef = ref(database, 'zonas');
        const newZoneRef = push(zonesRef);
        set(newZoneRef, {
            nombre: newZoneName,
            perfilPlanta: newPlantProfile,
            // ✅ CAMBIO 1: La humedad inicial de una nueva zona ahora es 0.
            humedad: 0,
            comando: "NINGUNO",
            status: "ok",
            contadorFallos: 0,
            verificandoRiego: false
        }).then(() => {
            logActivity('plus-circle', `Nueva zona '${newZoneName}' añadida.`);
            DOMElements.addZoneForm.reset();
            DOMElements.addZoneModal.classList.add('hidden');
        }).catch((error) => {
            logActivity('alert-circle', `Error al añadir zona.`);
            console.error(error);
        });
    });

    document.getElementById('confirm-delete').addEventListener('click', () => {
        if (appState.ui.zoneToDeleteId) {
            const zoneRef = ref(database, `zonas/${appState.ui.zoneToDeleteId}`);
            remove(zoneRef).then(() => {
                logActivity('trash-2', `Zona eliminada.`);
                DOMElements.deleteConfirmModal.classList.add('hidden');
                appState.ui.zoneToDeleteId = null;
            }).catch((error) => {
                logActivity('alert-circle', `Error al eliminar zona.`);
                console.error(error);
            });
        }
    });
    document.getElementById('cancel-delete').addEventListener('click', () => { DOMElements.deleteConfirmModal.classList.add('hidden'); appState.ui.zoneToDeleteId = null; });

    document.getElementById('close-stats-modal').addEventListener('click', () => {
        DOMElements.statsModal.classList.add('hidden');
        if (humidityChart) humidityChart.destroy();
        if (savingsChart) savingsChart.destroy();
    });

    DOMElements.systemModeToggle.addEventListener('change', (e) => {
        appState.isSystemPaused = !e.target.checked;
        DOMElements.systemModeText.textContent = appState.isSystemPaused ? 'Pausado' : 'Automático';
        DOMElements.systemModeText.classList.toggle('text-red-400', appState.isSystemPaused);
        DOMElements.systemModeText.classList.toggle('text-green-400', !appState.isSystemPaused);
        logActivity('power', `Sistema en modo ${appState.isSystemPaused ? 'Pausa' : 'Automático'}.`);
        logicEngine();
        renderAll();
    });
}

// --- MOTOR DE LÓGICA DE RIEGO INTELIGENTE ---
function logicEngine() {
    if (appState.isSystemPaused || appState.zones.length === 0) {
        appState.nextIrrigation = { zoneId: null, reason: 'Sistema en pausa o sin zonas.', status: 'paused' };
        return;
    }
    
    // ✅ CAMBIO 3: Cancela un riego de emergencia si la humedad se recupera.
    if (appState.nextIrrigation.zoneId && appState.nextIrrigation.reason.includes('Crítica')) {
        const scheduledZone = appState.zones.find(z => z.id === appState.nextIrrigation.zoneId);
        if (scheduledZone && scheduledZone.humedad > 10) {
            logActivity('check-circle', `Humedad en '${scheduledZone.name}' recuperada. Riego de emergencia cancelado.`);
            appState.nextIrrigation = { zoneId: null, reason: 'Todas las zonas están húmedas.', status: 'ok' };
        }
    }

    if (appState.nextIrrigation.countdownSeconds > 0) {
        return; // Si ya hay un riego programado (y no fue cancelado arriba), no hagas nada más.
    }

    // Nivel 1: Emergencia
    // ✅ CAMBIO 2: No se programan riegos para zonas con error.
    const criticalZones = appState.zones.filter(z => z.humedad <= 10 && z.status !== 'error');
    if (criticalZones.length > 0) {
        const targetZone = criticalZones.sort((a, b) => a.humedad - b.humedad)[0];

        appState.nextIrrigation = {
            zoneId: targetZone.id,
            countdownSeconds: 120, // 2 minutos
            reason: `¡Humedad Crítica! (${targetZone.humedad}%)`,
            status: 'scheduled'
        };
        renderNextIrrigation();
        return;
    }

    // Nivel 2: Riego Normal Programado
    const needyZones = appState.zones
        .filter(z => z.status !== 'error' && z.humedad < 40)
        .sort((a, b) => a.humedad - b.humedad);

    if (needyZones.length === 0) {
        appState.nextIrrigation = { zoneId: null, reason: 'Todas las zonas están húmedas.', status: 'ok' };
        return;
    }
    const targetZone = needyZones[0];

    if (appState.global.weather.rainProbability > 60 && targetZone.humedad > 20) {
        appState.nextIrrigation = { zoneId: null, reason: 'Riego automático suspendido.', status: 'rain_pause' };
        return;
    }

    const now = new Date();
    const nextWateringTime = new Date();
    nextWateringTime.setHours(5, 0, 0, 0);

    if (now.getHours() >= 5) {
        nextWateringTime.setDate(now.getDate() + 1);
    }

    const countdownSeconds = Math.round((nextWateringTime - now) / 1000);

    appState.nextIrrigation = {
        zoneId: targetZone.id,
        countdownSeconds: countdownSeconds,
        reason: `Humedad baja (${targetZone.humedad}%)`,
        status: 'scheduled'
    };
}

// --- INICIALIZACIÓN ---
document.addEventListener('DOMContentLoaded', () => {
    initEventListeners();
    renderAll();

    try {
        connectToFirebase();
    } catch(e) {
        console.error("Error al inicializar Firebase:", e);
        logActivity('alert-triangle', 'Error de configuración de Firebase.');
    }

    // Countdown y Riego Automático
    setInterval(() => {
        if (appState.nextIrrigation.countdownSeconds > 0 && !appState.isSystemPaused) {
            appState.nextIrrigation.countdownSeconds--;

            if (appState.nextIrrigation.countdownSeconds <= 0) {
                const targetZoneId = appState.nextIrrigation.zoneId;
                const zone = appState.zones.find(z => z.id === targetZoneId);
                
                if (zone) {
                    // ✅ CAMBIO 2: Se verifica el estado de la bomba antes de iniciar el riego.
                    if (zone.status === 'error') {
                        logActivity('x-circle', `Riego omitido en '${zone.name}' porque está fuera de servicio.`);
                    } else {
                        const zoneRef = ref(database, `zonas/${targetZoneId}`);
                        update(zoneRef, { comando: "REGAR", verificandoRiego: true });
                        logActivity('play-circle', `Riego automático iniciado en '${zone.name}'.`);
                    }
                }
                appState.nextIrrigation.zoneId = null; // Limpiar la tarea, ya sea que se ejecutó o se omitió
            }
        }
        renderNextIrrigation();
    }, 1000);

    fetchWeatherData(appState.global.location);
    setInterval(() => fetchWeatherData(appState.global.location), 30 * 60 * 1000);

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