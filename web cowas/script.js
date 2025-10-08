// --- ESTADO INICIAL DE LA APLICACIÓN ---
let appState = {
    isSystemPaused: false,
    zones: [
        { id: 1, name: 'Césped Frontal', plantProfile: 'Césped', humidity: 75, status: 'ok' },
        { id: 2, name: 'Hortalizas', plantProfile: 'Hortalizas', humidity: 45, status: 'needs_water' },
        { id: 3, name: 'Suculentas', plantProfile: 'Suculentas', humidity: 80, status: 'rain_pause' },
        { id: 4, name: 'Jardín Trasero', plantProfile: 'Césped', humidity: 30, status: 'error', errorCount: 2 },
    ],
    nextIrrigation: {
        zoneId: 2,
        countdownSeconds: 11700, // 3h 15m
        reason: 'Humedad baja proyectada'
    },
    activityLog: [
        { icon: 'cloud-rain', text: "Riego suspendido por pronóstico de lluvia.", time: "hace 5m" },
        { icon: 'check-circle-2', text: "Riego completado en 'Suculentas'.", time: "hace 2h" },
        { icon: 'alert-triangle', text: "Humedad baja detectada en 'Hortalizas'.", time: "hace 3h" },
        { icon: 'user', text: "Sistema reactivado a modo Automático.", time: "hace 8h" }
    ],
    global: {
        totalSavings: 1250,
        location: { name: 'Ciudad de Guatemala', lat: 14.63, lon: -90.50 },
        weather: { condition: 'Cargando...', temperature: '--' },
        energy: { 
            projection: { sunHours: '--', generatedWh: '---', finalCharge: '--' },
            batteryLevel: 85 // Simulación inicial de la batería
        }
    },
    ui: {
        zoneToDeleteId: null,
        selectedLocation: null // Almacena la ubicación seleccionada de la búsqueda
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
    const statusInfo = appState.isSystemPaused ? statusMap.paused : statusMap[zone.status];
    const actionButton = zone.status === 'error'
        ? `<button class="reactivate-btn font-bold py-2 px-4 rounded-lg w-full flex items-center justify-center transition-transform transform hover:scale-105 bg-yellow-500 hover:bg-yellow-600" data-id="${zone.id}"><i data-lucide="refresh-cw" class="w-5 h-5 mr-2"></i> Reactivar</button>`
        : `<button class="water-now-btn font-bold py-2 px-4 rounded-lg w-full flex items-center justify-center transition-transform transform hover:scale-105 bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none" data-id="${zone.id}" ${appState.isSystemPaused ? 'disabled' : ''}><i data-lucide="play" class="w-5 h-5 mr-2"></i> Regar Ahora</button>`;
    
    return `
        <div class="glass-card ${statusInfo.cardClass}">
            <div class="card-top-bar" style="background: ${statusInfo.gradient};"></div>
            <div class="p-4 sm:p-6 flex flex-col justify-between gap-4 h-full">
                <div>
                    <div class="flex justify-between items-start">
                        <h3 class="text-lg sm:text-xl font-bold text-white pr-2">${zone.name}</h3>
                        <div class="status-icon-bg p-3 rounded-full" style="background-color: ${statusInfo.colorHex}20;">
                            <i data-lucide="${statusInfo.icon}" class="w-6 h-6 sm:h-8 sm:w-8" style="color: ${statusInfo.colorHex};"></i>
                        </div>
                    </div>
                    <p class="text-sm text-slate-400 -mt-2">${zone.plantProfile}</p>
                    <div class="my-6 text-center">
                        <p class="text-base font-medium text-slate-300">${statusInfo.text}</p>
                        <p class="text-5xl font-extrabold text-white mt-2">${zone.humidity}%</p>
                        <p class="text-xs text-slate-500">Humedad del Suelo</p>
                    </div>
                </div>
                <div class="flex flex-col gap-2">
                    ${actionButton}
                    <div class="flex gap-2">
                        <button class="stats-btn bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold py-2 px-4 rounded-lg w-full flex items-center justify-center" data-id="${zone.id}">
                            <i data-lucide="bar-chart-3" class="w-5 h-5 mr-2"></i> Gráficos
                        </button>
                        <button class="delete-zone-btn bg-red-900/50 hover:bg-red-900/80 text-red-400 p-2 rounded-lg transition-transform transform hover:scale-110" data-id="${zone.id}">
                            <i data-lucide="trash-2" class="w-5 h-5"></i>
                        </button>
                    </div>
                </div>
            </div>
        </div>`;
}

function renderNextIrrigation() {
    if (appState.isSystemPaused || !appState.nextIrrigation.zoneId) {
        DOMElements.nextIrrigationContent.innerHTML = `<div class="text-center text-slate-400 py-8 flex flex-col items-center justify-center h-full"><i data-lucide="${appState.isSystemPaused ? 'pause-circle' : 'check-circle-2'}" class="w-12 h-12 mx-auto mb-2 ${!appState.isSystemPaused ? 'text-green-500' : ''}"></i><p>${appState.isSystemPaused ? 'El riego automático está pausado.' : 'No hay riegos programados.'}</p></div>`;
        return;
    }
    const zone = appState.zones.find(z => z.id === appState.nextIrrigation.zoneId);
    if (!zone) return;

    const s = appState.nextIrrigation.countdownSeconds;
    const h = Math.floor(s / 3600).toString().padStart(2, '0');
    const m = Math.floor((s % 3600) / 60).toString().padStart(2, '0');
    
    DOMElements.nextIrrigationContent.innerHTML = `
        <div class="flex items-center gap-4">
            <div class="p-3 bg-blue-500/20 rounded-lg"><i data-lucide="clock" class="w-10 h-10 text-blue-400"></i></div>
            <div>
                <p class="font-bold text-white text-xl">${zone.name}</p>
                <p class="text-3xl font-extrabold text-cyan-400">${h}:${m}</p>
                <p class="text-xs text-slate-400">Motivo: ${appState.nextIrrigation.reason}</p>
            </div>
        </div>
        <button id="skip-irrigation-btn" class="modal-btn-secondary w-full mt-4">Omitir este Riego</button>`;
    
    document.getElementById('skip-irrigation-btn').addEventListener('click', () => {
        logActivity('skip-forward', `Riego de '${zone.name}' omitido por el usuario.`);
        appState.nextIrrigation.zoneId = null;
        renderAll();
    });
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
}

function renderAll() {
    document.getElementById('total-savings').textContent = appState.global.totalSavings.toLocaleString('es-GT');
    document.getElementById('active-zones').textContent = `${appState.zones.filter(z => z.status !== 'error').length} / ${appState.zones.length}`;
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

// --- LÓGICA DE GRÁFICOS Y MODALES ---

function renderCharts(zone) {
    const humidityCtx = document.getElementById('humidity-chart').getContext('2d');
    if (humidityChart) humidityChart.destroy();
    const hLabels = Array.from({ length: 16 }, (_, i) => `-${i * 3}h`).reverse();
    const hData = Array.from({ length: 16 }, () => Math.floor(Math.random() * 50) + 30);
    hData[15] = zone.humidity;
    humidityChart = new Chart(humidityCtx, { type: 'line', data: { labels: hLabels, datasets: [{ label: 'Humedad %', data: hData, borderColor: '#22d3ee', backgroundColor: 'rgba(34, 211, 238, 0.1)', fill: true, tension: 0.4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, max: 100, grid: { color: 'rgba(255, 255, 255, 0.1)' }, ticks: { color: '#94a3b8' } }, x: { grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#94a3b8' } } } } });

    const savingsCtx = document.getElementById('savings-chart').getContext('2d');
    if (savingsChart) savingsChart.destroy();
    const sLabels = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    const sIntelligent = Array.from({ length: 7 }, () => Math.floor(Math.random() * 40) + 10);
    const sConventional = sIntelligent.map(usage => usage + Math.floor(Math.random() * 25) + 5);
    savingsChart = new Chart(savingsCtx, { type: 'bar', data: { labels: sLabels, datasets: [{ label: 'Uso Inteligente (L)', data: sIntelligent, backgroundColor: '#22d3ee', borderRadius: 5 }, { label: 'Uso Convencional (L)', data: sConventional, backgroundColor: '#475569', borderRadius: 5 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: true, labels: { color: '#94a3b8' } } }, scales: { y: { grid: { color: 'rgba(255, 255, 255, 0.1)' }, ticks: { color: '#94a3b8' } }, x: { grid: { display: false }, ticks: { color: '#94a3b8' } } } } });
}

function logActivity(icon, text) {
    appState.activityLog.unshift({ icon, text, time: "Ahora" });
    if (appState.activityLog.length > 10) appState.activityLog.pop();
    appState.activityLog.forEach((log, i) => { if (i > 0 && log.time.startsWith("Ahora")) log.time = "hace 1m"; });
    renderActivityLog();
    lucide.createIcons();
}

// --- LÓGICA DE API Y DATOS EN TIEMPO REAL ---

const debounce = (func, delay) => {
    let timeoutId;
    return (...args) => {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => {
            func.apply(this, args);
        }, delay);
    };
};

function weatherCodeToString(code) {
    const codes = {
        0: 'Despejado', 1: 'Principalmente despejado', 2: 'Parcialmente nublado', 3: 'Nublado',
        45: 'Niebla', 48: 'Niebla con escarcha', 51: 'Llovizna ligera', 53: 'Llovizna moderada', 55: 'Llovizna densa',
        61: 'Lluvia ligera', 63: 'Lluvia moderada', 65: 'Lluvia fuerte', 80: 'Chubascos ligeros', 81: 'Chubascos moderados', 82: 'Chubascos violentos',
        95: 'Tormenta', 96: 'Tormenta con granizo ligero', 99: 'Tormenta con granizo fuerte',
    };
    return codes[code] || 'Clima desconocido';
}

async function fetchWeatherData(location) {
    try {
        const { lat, lon } = location;
        const apiUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&hourly=shortwave_radiation,precipitation_probability&timezone=auto`;
        const response = await fetch(apiUrl);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();

        // Update weather
        appState.global.weather.temperature = Math.round(data.current.temperature_2m);
        appState.global.weather.condition = weatherCodeToString(data.current.weather_code);

        // Update energy projection
        const panelArea = 0.8; // m²
        const panelEfficiency = 0.18; // 18%
        const now = new Date();
        const currentHour = now.getHours();
        
        const todayHourlyData = data.hourly.time.map((time, index) => ({
            time: new Date(time),
            radiation: data.hourly.shortwave_radiation[index]
        })).filter(d => d.time.getDate() === now.getDate() && d.time.getHours() >= currentHour);

        const sunHours = todayHourlyData.filter(d => d.radiation > 0).length;
        const generatedWh = todayHourlyData.reduce((sum, d) => sum + (d.radiation * panelArea * panelEfficiency), 0);
        
        const potentialChargeGain = Math.round(generatedWh / 20); // Simulación simplificada
        const finalCharge = Math.min(100, appState.global.energy.batteryLevel + potentialChargeGain);

        appState.global.energy.projection = {
            sunHours: sunHours.toFixed(1),
            generatedWh: Math.round(generatedWh),
            finalCharge: finalCharge
        };
        
        logActivity('cloud-sun', `Datos del clima actualizados para ${location.name}.`);

    } catch (error) {
        console.error("Error fetching weather data:", error);
        logActivity('alert-circle', `Error al actualizar datos del clima.`);
    } finally {
        renderAll();
    }
}

async function getCitySuggestions(query, country) {
    if (query.length < 3) {
        DOMElements.citySuggestions.innerHTML = '';
        DOMElements.citySuggestions.classList.add('hidden');
        return;
    }
    DOMElements.searchSpinner.classList.remove('hidden');

    try {
        const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=10&language=es&format=json`);
        const data = await response.json();
        
        DOMElements.citySuggestions.innerHTML = '';
        if (data.results) {
            const filteredResults = data.results.filter(res => res.country === country);
            if (filteredResults.length > 0) {
                filteredResults.forEach(location => {
                    const li = document.createElement('li');
                    li.className = 'p-3 hover:bg-slate-700 cursor-pointer text-sm';
                    li.textContent = `${location.name}, ${location.admin1 || ''} (${location.country})`;
                    li.dataset.location = JSON.stringify({
                        name: location.name,
                        lat: location.latitude,
                        lon: location.longitude
                    });
                    DOMElements.citySuggestions.appendChild(li);
                });
                DOMElements.citySuggestions.classList.remove('hidden');
            } else {
                 DOMElements.citySuggestions.classList.add('hidden');
            }
        }
    } catch (error) {
        console.error("Error fetching city suggestions:", error);
    } finally {
        DOMElements.searchSpinner.classList.add('hidden');
    }
}

const debouncedGetCitySuggestions = debounce(getCitySuggestions, 500);

async function populateCountries() {
    try {
        DOMElements.countrySelect.innerHTML = '<option value="" disabled selected>Cargando países...</option>';
        const response = await fetch('https://countriesnow.space/api/v0.1/countries/iso');
        const data = await response.json();
        if (data.error) throw new Error(data.msg);
        
        DOMElements.countrySelect.innerHTML = '<option value="" disabled selected>País</option>';
        const sortedCountries = data.data.sort((a, b) => a.name.localeCompare(b.name));
        
        sortedCountries.forEach(countryData => {
            const option = document.createElement('option');
            option.value = countryData.name;
            option.textContent = countryData.name;
            DOMElements.countrySelect.appendChild(option);
        });
    } catch (error) {
        console.error("Error fetching countries:", error);
        DOMElements.countrySelect.innerHTML = '<option value="" disabled selected>Error al cargar países</option>';
    }
}

// --- MANEJADORES DE EVENTOS ---
function addEventListenersToCards() {
    DOMElements.zonesContainer.querySelectorAll('button').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const button = e.currentTarget;
            const zoneId = parseInt(button.dataset.id);
            const zone = appState.zones.find(z => z.id === zoneId);
            if (!zone) return;

            if (button.classList.contains('water-now-btn')) {
                logActivity('cloud-drizzle', `Riego manual iniciado en '${zone.name}'.`);
                zone.status = 'watering'; renderAll();
                setTimeout(() => { zone.status = 'ok'; zone.humidity = Math.min(100, zone.humidity + 30); logActivity('check-circle-2', `Riego manual completado en '${zone.name}'.`); renderAll(); }, 10000);
            } else if (button.classList.contains('reactivate-btn')) {
                logActivity('check-circle-2', `Zona '${zone.name}' reactivada manualmente.`);
                zone.status = 'ok'; zone.errorCount = 0; renderAll();
            } else if (button.classList.contains('stats-btn')) {
                document.getElementById('stats-modal-title').textContent = `Estadísticas de: ${zone.name}`;
                renderCharts(zone); DOMElements.statsModal.classList.remove('hidden');
            } else if (button.classList.contains('delete-zone-btn')) {
                appState.ui.zoneToDeleteId = zoneId; DOMElements.deleteConfirmModal.classList.remove('hidden'); lucide.createIcons();
            }
        });
    });
}

function initEventListeners() {
    document.getElementById('add-zone-btn').addEventListener('click', () => DOMElements.addZoneModal.classList.remove('hidden'));
    document.getElementById('cancel-add-zone').addEventListener('click', () => DOMElements.addZoneModal.classList.add('hidden'));
    DOMElements.addZoneForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const formData = new FormData(e.target);
        const newZone = { id: Date.now(), name: formData.get('zone-name'), plantProfile: formData.get('plant-profile'), humidity: 60, status: 'ok' };
        appState.zones.push(newZone);
        logActivity('plus-circle', `Nueva zona '${newZone.name}' añadida.`);
        renderAll();
        DOMElements.addZoneForm.reset();
        DOMElements.addZoneModal.classList.add('hidden');
    });

    document.getElementById('confirm-delete').addEventListener('click', () => {
        if (appState.ui.zoneToDeleteId !== null) {
            const zoneName = appState.zones.find(z => z.id === appState.ui.zoneToDeleteId)?.name;
            appState.zones = appState.zones.filter(zone => zone.id !== appState.ui.zoneToDeleteId);
            logActivity('trash-2', `Zona '${zoneName}' eliminada.`);
            renderAll();
            DOMElements.deleteConfirmModal.classList.add('hidden');
            appState.ui.zoneToDeleteId = null;
        }
    });
    document.getElementById('cancel-delete').addEventListener('click', () => { DOMElements.deleteConfirmModal.classList.add('hidden'); appState.ui.zoneToDeleteId = null; });

    document.getElementById('close-stats-modal').addEventListener('click', () => {
        DOMElements.statsModal.classList.add('hidden');
        if (humidityChart) humidityChart.destroy();
        if (savingsChart) savingsChart.destroy();
    });

    // --- Eventos del Modal de Ubicación ---
    document.getElementById('location-btn').addEventListener('click', () => {
        DOMElements.locationModal.classList.remove('hidden');
        if (DOMElements.countrySelect.options.length <= 1) {
            populateCountries();
        }
    });
    document.getElementById('cancel-location').addEventListener('click', () => DOMElements.locationModal.classList.add('hidden'));
    
    DOMElements.countrySelect.addEventListener('change', () => {
        DOMElements.citySearchInput.disabled = false;
        DOMElements.citySearchInput.value = '';
        DOMElements.citySearchInput.focus();
    });

    DOMElements.citySearchInput.addEventListener('input', (e) => {
        const country = DOMElements.countrySelect.value;
        debouncedGetCitySuggestions(e.target.value, country);
    });

    DOMElements.citySuggestions.addEventListener('click', (e) => {
        if (e.target && e.target.nodeName === "LI") {
            const locationData = JSON.parse(e.target.dataset.location);
            appState.ui.selectedLocation = locationData;
            DOMElements.citySearchInput.value = e.target.textContent;
            DOMElements.citySuggestions.classList.add('hidden');
            DOMElements.locationForm.querySelector('button[type="submit"]').disabled = false;
        }
    });
    
    DOMElements.locationForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (appState.ui.selectedLocation) {
            appState.global.location = appState.ui.selectedLocation;
            await fetchWeatherData(appState.global.location);
            DOMElements.locationModal.classList.add('hidden');
            appState.ui.selectedLocation = null;
            DOMElements.locationForm.reset();
            DOMElements.citySearchInput.disabled = true;
            DOMElements.locationForm.querySelector('button[type="submit"]').disabled = true;
        }
    });

    DOMElements.systemModeToggle.addEventListener('change', (e) => {
        appState.isSystemPaused = !e.target.checked;
        DOMElements.systemModeText.textContent = appState.isSystemPaused ? 'Pausado' : 'Automático';
        DOMElements.systemModeText.classList.toggle('text-red-400', appState.isSystemPaused);
        DOMElements.systemModeText.classList.toggle('text-green-400', !appState.isSystemPaused);
        logActivity('power', `Sistema puesto en modo ${appState.isSystemPaused ? 'Pausa' : 'Automático'}.`);
        renderAll();
    });
}

// --- SIMULACIÓN Y CICLO PRINCIPAL ---
function simulateRealTimeUpdates() {
    setInterval(() => {
        if (!appState.isSystemPaused) {
            appState.zones.forEach(zone => {
                if (zone.status !== 'watering' && zone.status !== 'error') {
                    zone.humidity = Math.max(20, zone.humidity - 1);
                    if (zone.humidity < 40 && zone.status === 'ok') {
                        zone.status = 'needs_water';
                        logActivity('alert-triangle', `Humedad baja en '${zone.name}'.`);
                    }
                }
            });
            if (appState.nextIrrigation.countdownSeconds > 0) {
                appState.nextIrrigation.countdownSeconds--;
            }
        }
        renderAll();
    }, 1000);
}

// --- INICIALIZACIÓN ---
document.addEventListener('DOMContentLoaded', () => {
    initEventListeners();
    fetchWeatherData(appState.global.location); // Fetch initial weather data
    simulateRealTimeUpdates();

    // Periodic weather update
    setInterval(() => fetchWeatherData(appState.global.location), 30 * 60 * 1000); // 30 minutes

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

