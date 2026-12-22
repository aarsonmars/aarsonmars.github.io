// Main game loop, UI wiring, and state management
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const globalConfig = window.AIRacingConfig || {};
const trainingConfig = globalConfig.training || {};
const mergedSensorConfig = Object.assign({}, globalConfig.sensors || {}, trainingConfig.sensorConfig || {});
const DEFAULT_BATCH_SIZE = globalConfig.simulation?.fastForwardSteps ?? 3;

let logicalCanvasWidth = Math.max(100, canvas.clientWidth || 800);
let logicalCanvasHeight = Math.max(100, canvas.clientHeight || 500);

function getDefaultTrack() {
    const urlParams = new URLSearchParams(window.location.search);
    const trackParam = urlParams.get('track');
    if (trackParam && globalConfig.tracks && globalConfig.tracks[trackParam]) {
        return trackParam;
    }

    const savedTrack = localStorage.getItem('airRacingDefaultTrack');
    if (savedTrack && globalConfig.tracks && globalConfig.tracks[savedTrack]) {
        return savedTrack;
    }

    return globalConfig.defaultTrack || 'oval';
}

// Initialize core objects
let currentTrack = getDefaultTrack();
let track = null;
let playerCar = null;
let trainingMode = false;
let bestModelMode = false;
let showDebugView = false;
let simulationBatchSize = DEFAULT_BATCH_SIZE;
let autoResetTimer = null;
let trainingTimer = null;

function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(100, rect.width || canvas.clientWidth || 800);
    const height = Math.max(100, rect.height || canvas.clientHeight || 500);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    logicalCanvasWidth = width;
    logicalCanvasHeight = height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (track) {
        track.resize(width, height);
        if (!trainingMode && !bestModelMode && playerCar) {
            resetPlayerCar();
        }
    }
}

resizeCanvas();
track = new Track(canvas, currentTrack);
track.resize(logicalCanvasWidth, logicalCanvasHeight);

const startPos = track.getStartPosition();
const PLAYER_START_OFFSET = -40;
playerCar = new Car(
    startPos.x + Math.cos(startPos.angle) * PLAYER_START_OFFSET,
    startPos.y + Math.sin(startPos.angle) * PLAYER_START_OFFSET,
    startPos.angle
);
const controls = new Controls();
const networkVisualizer = new NetworkVisualizer('networkCanvas');

const trainingManager = new TrainingManager(track, {
    populationSize: trainingConfig.populationSize,
    hiddenLayers: trainingConfig.hiddenLayers,
    sensorConfig: mergedSensorConfig,
    mutationRate: trainingConfig.mutationRate,
    mutationAmount: trainingConfig.mutationAmount,
    frameLimit: trainingConfig.frameLimit,
    idleFrameLimit: trainingConfig.idleFrameLimit,
    minProgress: trainingConfig.minProgress,
    simulationSteps: trainingConfig.simulationSteps,
    renderInterval: trainingConfig.renderInterval,
    autoStopEnabled: trainingConfig.autoStopEnabled,
    autoStopLaps: trainingConfig.autoStopLaps,
    autoStopCars: trainingConfig.autoStopCars
});

window.addEventListener('resize', resizeCanvas);

// UI elements
const speedDisplay = document.getElementById('speed');
const lapTimeDisplay = document.getElementById('lapTime');
const bestTimeDisplay = document.getElementById('bestTime');
const modeDisplay = document.getElementById('modeLabel');
const generationDisplay = document.getElementById('generation');
const aliveDisplay = document.getElementById('aliveCount');
const populationDisplay = document.getElementById('population');
const bestFitnessDisplay = document.getElementById('bestFitness');
const viewToggle = document.getElementById('viewToggle');
const trainingToggle = document.getElementById('trainingToggle');
const runModelBtn = document.getElementById('runModelBtn');
const resetCarBtn = document.getElementById('resetCarBtn');
const saveModelBtn = document.getElementById('saveModelBtn');
const trackSelector = document.getElementById('trackSelector');
const changeTrackBtn = document.getElementById('changeTrackBtn');
const resetTrackBtn = document.getElementById('resetTrackBtn');
const settingsBtn = document.getElementById('settingsBtn');
const infoBtn = document.getElementById('infoBtn');
const toggleNetworkVizBtn = document.getElementById('toggleNetworkViz');
const networkVizContainer = document.getElementById('networkVizContainer');
const networkVizHint = document.getElementById('networkVizHint');
const toastContainer = document.getElementById('toastContainer');
const fitnessCanvas = document.getElementById('fitnessCanvas');
const fitnessCtx = fitnessCanvas ? fitnessCanvas.getContext('2d') : null;
const loadDemoModelBtn = document.getElementById('loadDemoModelBtn');
const hudTrackName = document.getElementById('hudTrackName');
const hudTrackDiff = document.getElementById('hudTrackDiff');
const hudLegend = document.getElementById('hudLegend');
const lapProgressPct = document.getElementById('lapProgressPct');
const lapProgressFill = document.getElementById('lapProgressFill');

// Modals
const successModal = document.getElementById('successModal');
const settingsModal = document.getElementById('settingsModal');
const infoModal = document.getElementById('infoModal');
const modelSelectorModal = document.getElementById('modelSelectorModal');
const closeModalBtn = document.getElementById('closeModalBtn');
const testModelBtn = document.getElementById('testModelBtn');
const saveModalBtn = document.getElementById('saveModalBtn');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const resetSettingsBtn = document.getElementById('resetSettingsBtn');
const closeInfoBtn = document.getElementById('closeInfoBtn');
const closeInfoModalBtn = document.getElementById('closeInfoModalBtn');
const closeModelSelectorBtn = document.getElementById('closeModelSelectorBtn');
const runCurrentModelBtn = document.getElementById('runCurrentModelBtn');
const uploadModelBtn = document.getElementById('uploadModelBtn');
const modelFileInput = document.getElementById('modelFileInput');

trackSelector.value = currentTrack;

// Bind touch controls for mobile/tablet manual driving
document.querySelectorAll('[data-control]').forEach(btn => {
    controls.bindTouchButton(btn, btn.getAttribute('data-control'));
});

// Per-track best model persistence in localStorage
const SAVED_MODELS_KEY = 'aiRacing_bestModels';

function readSavedModels() {
    try {
        const raw = localStorage.getItem(SAVED_MODELS_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
        return {};
    }
}

function saveBestModelForTrack(trackId, payload) {
    if (!trackId || !payload) return;
    try {
        const map = readSavedModels();
        map[trackId] = Object.assign({}, payload, {
            metadata: Object.assign({}, payload.metadata, { trackName: trackId })
        });
        localStorage.setItem(SAVED_MODELS_KEY, JSON.stringify(map));
    } catch (e) {
        console.warn('Could not persist best model:', e);
    }
}

function restoreBestModelForTrack(trackId) {
    const map = readSavedModels();
    const saved = map[trackId];
    if (saved && trainingManager.importBrain(saved)) {
        return true;
    }
    trainingManager.bestBrain = null;
    trainingManager.bestScore = -Infinity;
    trainingManager.bestMetadata = null;
    return false;
}

window.onBestBrainUpdated = function(payload) {
    if (payload) {
        saveBestModelForTrack(currentTrack, payload);
    }
};

restoreBestModelForTrack(currentTrack);

// Compact zero-dependency fitness curve chart (Best vs Avg per generation)
let lastHistoryLength = -1;

function resizeFitnessCanvas() {
    if (!fitnessCanvas || !fitnessCtx) return;
    const rect = fitnessCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    fitnessCanvas.width = Math.round(rect.width * dpr);
    fitnessCanvas.height = Math.round(rect.height * dpr);
    fitnessCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lastHistoryLength = -1;
}

function drawFitnessChart(history) {
    if (!fitnessCanvas || !fitnessCtx) return;
    const rect = fitnessCanvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w <= 0 || h <= 0) return;
    if (history.length === lastHistoryLength && history.length > 0) return;
    lastHistoryLength = history.length;

    fitnessCtx.clearRect(0, 0, w, h);

    const pad = { top: 8, right: 6, bottom: 10, left: 6 };
    const cw = Math.max(10, w - pad.left - pad.right);
    const ch = Math.max(10, h - pad.top - pad.bottom);

    // Subtle horizontal gridlines
    fitnessCtx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    fitnessCtx.lineWidth = 1;
    for (let i = 0; i <= 2; i++) {
        const y = pad.top + (ch * i) / 2;
        fitnessCtx.beginPath();
        fitnessCtx.moveTo(pad.left, y);
        fitnessCtx.lineTo(w - pad.right, y);
        fitnessCtx.stroke();
    }

    if (!history || history.length === 0) {
        fitnessCtx.fillStyle = 'rgba(148, 163, 184, 0.7)';
        fitnessCtx.font = '10px "Segoe UI", system-ui, sans-serif';
        fitnessCtx.textAlign = 'center';
        fitnessCtx.textBaseline = 'middle';
        fitnessCtx.fillText('Start training to plot fitness', w / 2, h / 2);
        return;
    }

    let maxVal = 100;
    for (let i = 0; i < history.length; i++) {
        if (history[i].bestFitness > maxVal) maxVal = history[i].bestFitness;
    }

    const toX = (i) => history.length === 1
        ? pad.left + cw / 2
        : pad.left + (i / (history.length - 1)) * cw;
    const toY = (val) => pad.top + ch - (Math.max(0, val) / maxVal) * ch;

    const plotLine = (getter, color, width) => {
        fitnessCtx.strokeStyle = color;
        fitnessCtx.lineWidth = width;
        fitnessCtx.lineJoin = 'round';
        fitnessCtx.beginPath();
        history.forEach((pt, i) => {
            const x = toX(i);
            const y = toY(getter(pt));
            if (i === 0) fitnessCtx.moveTo(x, y);
            else fitnessCtx.lineTo(x, y);
        });
        fitnessCtx.stroke();
        if (history.length === 1) {
            fitnessCtx.fillStyle = color;
            fitnessCtx.beginPath();
            fitnessCtx.arc(toX(0), toY(getter(history[0])), 2.5, 0, Math.PI * 2);
            fitnessCtx.fill();
        }
    };

    plotLine(p => p.averageFitness, '#4a9eff', 1.4);
    plotLine(p => p.bestFitness, '#34d399', 2);
}

resizeFitnessCanvas();
window.addEventListener('resize', resizeFitnessCanvas);

// Toast feedback helper (replaces overwriting toolbar button text)
function showToast(message, variant = 'info', duration = 2200) {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${variant}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('toast-out');
        setTimeout(() => toast.remove(), 220);
    }, duration);
}

function setTrainingButtonState(running) {
    const label = trainingToggle.querySelector('.btn-label');
    if (label) {
        label.textContent = running ? 'Stop' : 'Train AI';
    }
    trainingToggle.classList.toggle('is-running', running);
    trainingToggle.setAttribute('aria-pressed', String(running));
}

function setRunModelButtonState(running) {
    const label = runModelBtn.querySelector('.btn-label');
    if (label) {
        label.textContent = running ? 'Stop Run' : 'Run Model';
    }
    runModelBtn.classList.toggle('is-running', running);
    runModelBtn.setAttribute('aria-pressed', String(running));
}

function updateCanvasHud() {
    const meta = globalConfig.tracks?.[currentTrack];
    if (hudTrackName) hudTrackName.textContent = meta?.name || currentTrack;
    if (hudTrackDiff) hudTrackDiff.textContent = meta?.difficulty || '';
    if (!hudLegend) return;

    if (trainingMode) {
        hudLegend.innerHTML =
            '<span class="hud-legend-item"><span class="swatch swatch-leader"></span>Leader</span>' +
            '<span class="hud-legend-item"><span class="swatch swatch-contender"></span>Top 3</span>' +
            '<span class="hud-legend-item"><span class="swatch swatch-ghost"></span>Ghost</span>' +
            '<span class="hud-legend-item"><span class="swatch swatch-field"></span>Field</span>';
    } else if (bestModelMode) {
        hudLegend.innerHTML = '<span class="hud-legend-item"><span class="swatch swatch-leader"></span>Autopilot</span>';
    } else {
        hudLegend.innerHTML = '<span class="hud-legend-item"><span class="swatch swatch-player"></span>You</span>';
    }
}

updateCanvasHud();

function setModeBadge(modeText, cssClass) {
    modeDisplay.textContent = modeText;
    modeDisplay.className = `mode-badge ${cssClass}`;
    updateCanvasHud();
}

// Auto-stop callback invoked by TrainingManager
window.onTrainingMastered = function(metadata) {
    clearTrainingTimer();
    trainingMode = false;
    setTrainingButtonState(false);
    setModeBadge('Manual', 'mode-manual');
    showSuccessModal(metadata);
};

// Modals
function showSuccessModal(metadata) {
    document.getElementById('modalGeneration').textContent = metadata?.generation ?? '--';
    document.getElementById('modalLaps').textContent = metadata?.lapsCompleted ?? '--';
    document.getElementById('modalFitness').textContent = Number.isFinite(metadata?.fitness)
        ? Math.round(metadata.fitness).toLocaleString()
        : '--';
    successModal.classList.add('show');
}

function hideSuccessModal() {
    successModal.classList.remove('show');
}

function clampInt(raw, min, max, fallback) {
    const val = parseInt(raw, 10);
    return Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : fallback;
}

function clampFloat(raw, min, max, fallback) {
    const val = parseFloat(raw);
    return Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : fallback;
}

function showSettingsModal() {
    document.getElementById('populationSize').value = trainingManager.populationSize;
    document.getElementById('mutationRate').value = trainingManager.mutationRate;
    document.getElementById('frameLimit').value = trainingManager.frameLimit;
    document.getElementById('renderInterval').value = trainingManager.renderInterval;
    document.getElementById('simulationSpeed').value = simulationBatchSize;
    document.getElementById('speedValue').textContent = simulationBatchSize;
    document.getElementById('autoStopEnabled').checked = trainingManager.autoStopEnabled;
    document.getElementById('autoStopLaps').value = trainingManager.autoStopLaps;
    document.getElementById('autoStopCars').value = trainingManager.autoStopCars;
    settingsModal.classList.add('show');
}

function hideSettingsModal() {
    settingsModal.classList.remove('show');
}

function applySettings() {
    const populationSize = clampInt(document.getElementById('populationSize').value, 5, 200, trainingManager.populationSize);
    const mutationRate = clampFloat(document.getElementById('mutationRate').value, 0.01, 0.5, trainingManager.mutationRate);
    const frameLimit = clampInt(document.getElementById('frameLimit').value, 300, 5000, trainingManager.frameLimit);
    const renderInterval = clampInt(document.getElementById('renderInterval').value, 1, 100, trainingManager.renderInterval);
    const simSpeed = clampInt(document.getElementById('simulationSpeed').value, 1, 20, simulationBatchSize);
    const autoStopLaps = clampInt(document.getElementById('autoStopLaps').value, 1, 20, trainingManager.autoStopLaps);
    const autoStopCars = clampInt(document.getElementById('autoStopCars').value, 1, 50, trainingManager.autoStopCars);
    const autoStopEnabled = document.getElementById('autoStopEnabled').checked;

    trainingManager.populationSize = populationSize;
    trainingManager.mutationRate = mutationRate;
    trainingManager.frameLimit = frameLimit;
    trainingManager.renderInterval = renderInterval;
    trainingManager.autoStopEnabled = autoStopEnabled;
    trainingManager.autoStopLaps = autoStopLaps;
    trainingManager.autoStopCars = autoStopCars;
    simulationBatchSize = simSpeed;

    localStorage.setItem('aiRacing_settings', JSON.stringify({
        populationSize,
        mutationRate,
        frameLimit,
        renderInterval,
        simulationSpeed: simSpeed,
        autoStopEnabled,
        autoStopLaps,
        autoStopCars
    }));

    hideSettingsModal();
    showToast('Training settings applied', 'success');
}

function resetSettings() {
    const defaults = globalConfig.training || {};
    document.getElementById('populationSize').value = defaults.populationSize ?? 25;
    document.getElementById('mutationRate').value = defaults.mutationRate ?? 0.12;
    document.getElementById('frameLimit').value = defaults.frameLimit ?? 2800;
    document.getElementById('renderInterval').value = defaults.renderInterval ?? 1;
    document.getElementById('simulationSpeed').value = DEFAULT_BATCH_SIZE;
    document.getElementById('speedValue').textContent = DEFAULT_BATCH_SIZE;
    document.getElementById('autoStopEnabled').checked = defaults.autoStopEnabled ?? true;
    document.getElementById('autoStopLaps').value = defaults.autoStopLaps ?? 2;
    document.getElementById('autoStopCars').value = defaults.autoStopCars ?? 5;
    localStorage.removeItem('aiRacing_settings');
    showToast('Defaults restored — click Apply Settings to save', 'info');
}

function loadSavedSettings() {
    const saved = localStorage.getItem('aiRacing_settings');
    if (!saved) return;
    try {
        const s = JSON.parse(saved);
        trainingManager.populationSize = clampInt(s.populationSize, 5, 200, trainingManager.populationSize);
        trainingManager.mutationRate = clampFloat(s.mutationRate, 0.01, 0.5, trainingManager.mutationRate);
        trainingManager.frameLimit = clampInt(s.frameLimit, 300, 5000, trainingManager.frameLimit);
        trainingManager.renderInterval = clampInt(s.renderInterval, 1, 100, trainingManager.renderInterval);
        trainingManager.autoStopEnabled = s.autoStopEnabled ?? trainingManager.autoStopEnabled;
        trainingManager.autoStopLaps = clampInt(s.autoStopLaps, 1, 20, trainingManager.autoStopLaps);
        trainingManager.autoStopCars = clampInt(s.autoStopCars, 1, 50, trainingManager.autoStopCars);
        if (s.simulationSpeed !== undefined) {
            simulationBatchSize = clampInt(s.simulationSpeed, 1, 20, DEFAULT_BATCH_SIZE);
        }
    } catch (e) {
        console.error('Failed to load saved settings:', e);
    }
}

loadSavedSettings();

// Car & mode lifecycle
function clearAutoResetTimer() {
    if (autoResetTimer !== null) {
        clearTimeout(autoResetTimer);
        autoResetTimer = null;
    }
}

function clearTrainingTimer() {
    if (trainingTimer !== null) {
        clearTimeout(trainingTimer);
        trainingTimer = null;
    }
}

function resetPlayerCar() {
    clearAutoResetTimer();
    const spawn = track.getStartPosition();
    const resetX = spawn.x + Math.cos(spawn.angle) * PLAYER_START_OFFSET;
    const resetY = spawn.y + Math.sin(spawn.angle) * PLAYER_START_OFFSET;
    playerCar.reset(resetX, resetY, spawn.angle);
    controls.reset();
    if (bestModelMode && trainingManager.hasBestBrain()) {
        playerCar.enableAutonomous(trainingManager.getBestBrain());
    } else {
        playerCar.disableAutonomous();
    }
}

function startBestModelRun() {
    const brain = trainingManager.getBestBrain();
    if (!brain) {
        showToast('Train or load a model first', 'warning');
        return false;
    }

    if (trainingMode) {
        stopTraining();
    }

    clearAutoResetTimer();
    bestModelMode = true;
    const spawn = track.getStartPosition();
    playerCar.reset(
        spawn.x + Math.cos(spawn.angle) * PLAYER_START_OFFSET,
        spawn.y + Math.sin(spawn.angle) * PLAYER_START_OFFSET,
        spawn.angle
    );
    playerCar.enableAutonomous(brain);
    controls.reset();
    setRunModelButtonState(true);
    setModeBadge('Autopilot', 'mode-autopilot');
    return true;
}

function stopBestModelRun(reset = true) {
    if (!bestModelMode && !playerCar.isAutonomous) {
        return;
    }
    bestModelMode = false;
    playerCar.disableAutonomous();
    if (reset) {
        resetPlayerCar();
    }
    setRunModelButtonState(false);
    if (!trainingMode) {
        setModeBadge('Manual', 'mode-manual');
    }
}

function showModelSelector() {
    const stats = trainingManager.getStats();
    const hasBest = trainingManager.hasBestBrain();
    const metaEl = document.getElementById('currentModelMeta');

    if (hasBest) {
        const gen = stats.bestMetadata?.generation ?? '--';
        const fitness = Number.isFinite(stats.bestFitness) && stats.bestFitness > -Infinity
            ? Math.round(stats.bestFitness).toLocaleString()
            : '--';
        metaEl.textContent = `Track: ${currentTrack} · Gen: ${gen} · Fitness: ${fitness}`;
        runCurrentModelBtn.disabled = false;
    } else {
        metaEl.textContent = 'No model trained yet — start training first';
        runCurrentModelBtn.disabled = true;
    }

    modelSelectorModal.classList.add('show');
}

function loadModelFromFile(file) {
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const data = JSON.parse(e.target.result);
            if (!data.brain || !data.brain.layers || !data.brain.layerSizes) {
                throw new Error('Invalid model file format');
            }
            if (!trainingManager.importBrain(data)) {
                throw new Error(trainingManager.lastImportError || 'Failed to import model');
            }
            const trackName = data.metadata?.trackName || currentTrack;
            saveBestModelForTrack(currentTrack, trainingManager.exportBestBrain());
            modelSelectorModal.classList.remove('show');
            showToast(`Loaded model (${trackName})`, 'success');
            startBestModelRun();
        } catch (error) {
            console.error('Error loading model:', error);
            showToast(error.message || 'Invalid model JSON file', 'error', 3200);
        }
    };
    reader.readAsText(file);
}

function loadBuiltInDemoModel() {
    const demoData = window.AIRacingDemoModels && window.AIRacingDemoModels.oval;
    if (!demoData) {
        showToast('Demo model unavailable', 'error');
        return;
    }
    if (trainingMode) {
        stopTraining();
    }
    if (currentTrack !== 'oval') {
        applyTrackSelection('oval', false);
    }
    if (!trainingManager.importBrain(demoData)) {
        showToast(trainingManager.lastImportError || 'Could not load demo model', 'error');
        return;
    }
    modelSelectorModal.classList.remove('show');
    showToast('Running built-in Demo AI on Oval Circuit', 'success');
    startBestModelRun();
}

function downloadBestModel() {
    const payload = trainingManager.exportBestBrain();
    if (!payload) {
        showToast('Train or load a model before exporting', 'warning');
        return;
    }

    const trackName = currentTrack || 'unknown';
    const generation = payload.metadata?.generation;
    const fitness = payload.metadata?.bestFitness;

    const parts = ['ai-racing-brain', trackName];
    if (Number.isFinite(generation)) parts.push(`gen${generation}`);
    if (Number.isFinite(fitness)) parts.push(`fit${Math.round(fitness)}`);

    payload.metadata = Object.assign({}, payload.metadata, {
        trackName,
        savedAt: new Date().toISOString()
    });

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${parts.join('-')}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Model exported as JSON', 'success');
}

const TRAINING_UPDATE_RATE = 16;

function startTraining() {
    if (trainingMode) return;
    if (bestModelMode) {
        stopBestModelRun(false);
    }
    clearAutoResetTimer();
    clearTrainingTimer();

    trainingMode = true;
    trainingManager.start(trainingManager.bestBrain);
    setTrainingButtonState(true);
    setModeBadge('Training', 'mode-training');

    function trainLoop() {
        if (!trainingMode) return;
        const steps = showDebugView ? 1 : simulationBatchSize;
        trainingManager.update(track, steps);
        if (trainingMode) {
            trainingTimer = setTimeout(trainLoop, TRAINING_UPDATE_RATE);
        }
    }
    trainLoop();
}

function stopTraining() {
    if (!trainingMode) return;
    trainingMode = false;
    clearTrainingTimer();
    trainingManager.stop();
    setTrainingButtonState(false);
    stopBestModelRun(false);
    resetPlayerCar();
    setModeBadge('Manual', 'mode-manual');
}

function applyTrackSelection(trackId, persistUrl = true) {
    currentTrack = trackId;
    track.loadTrack(currentTrack);
    trainingManager.track = track;
    trainingManager.fitnessHistory = [];
    lastHistoryLength = -1;
    trackSelector.value = currentTrack;
    restoreBestModelForTrack(currentTrack);
    resetPlayerCar();
    updateCanvasHud();

    const url = new URL(window.location);
    if (persistUrl) {
        localStorage.setItem('airRacingDefaultTrack', currentTrack);
        url.searchParams.set('track', currentTrack);
    } else {
        localStorage.removeItem('airRacingDefaultTrack');
        url.searchParams.delete('track');
    }
    window.history.replaceState({}, '', url);
}

// Event listeners
viewToggle.addEventListener('click', () => {
    showDebugView = !showDebugView;
    viewToggle.classList.toggle('active', showDebugView);
    viewToggle.setAttribute('aria-pressed', String(showDebugView));
    showToast(showDebugView ? 'Sensors on (1x training speed)' : 'Sensors hidden', 'info', 1600);
});

trainingToggle.addEventListener('click', () => {
    if (trainingMode) {
        stopTraining();
    } else {
        startTraining();
    }
});

runModelBtn.addEventListener('click', () => {
    if (bestModelMode) {
        stopBestModelRun();
    } else {
        showModelSelector();
    }
});

resetCarBtn.addEventListener('click', () => {
    if (trainingMode) {
        showToast('Stop training to reset the manual car', 'warning');
        return;
    }
    resetPlayerCar();
});

saveModelBtn.addEventListener('click', downloadBestModel);

changeTrackBtn.addEventListener('click', () => {
    if (trainingMode) {
        showToast('Stop training before changing tracks', 'warning');
        return;
    }
    if (bestModelMode) {
        stopBestModelRun(false);
    }
    const selectedTrack = trackSelector.value;
    if (selectedTrack === currentTrack) {
        showToast('Already on this track', 'info', 1400);
        return;
    }
    applyTrackSelection(selectedTrack, true);
    showToast(`Loaded ${globalConfig.tracks?.[selectedTrack]?.name || selectedTrack}`, 'success', 1600);
});

resetTrackBtn.addEventListener('click', () => {
    if (trainingMode) {
        showToast('Stop training before resetting the track', 'warning');
        return;
    }
    if (bestModelMode) {
        stopBestModelRun(false);
    }
    const defaultTrack = globalConfig.defaultTrack || 'oval';
    applyTrackSelection(defaultTrack, false);
    showToast('Reset to default Oval Circuit', 'info', 1600);
});

settingsBtn.addEventListener('click', showSettingsModal);
infoBtn.addEventListener('click', () => infoModal.classList.add('show'));

toggleNetworkVizBtn.addEventListener('click', () => {
    const isEnabled = networkVisualizer.toggle();
    toggleNetworkVizBtn.classList.toggle('active', isEnabled);
    toggleNetworkVizBtn.setAttribute('aria-pressed', String(isEnabled));
    networkVizContainer.classList.toggle('active', isEnabled);
    if (networkVizHint) {
        networkVizHint.style.display = isEnabled ? 'none' : 'flex';
    }
});

closeModelSelectorBtn.addEventListener('click', () => modelSelectorModal.classList.remove('show'));
runCurrentModelBtn.addEventListener('click', () => {
    modelSelectorModal.classList.remove('show');
    startBestModelRun();
});
if (loadDemoModelBtn) {
    loadDemoModelBtn.addEventListener('click', loadBuiltInDemoModel);
}
uploadModelBtn.addEventListener('click', () => modelFileInput.click());
modelFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) {
        loadModelFromFile(file);
    }
    modelFileInput.value = '';
});

closeModalBtn.addEventListener('click', hideSuccessModal);
closeSettingsBtn.addEventListener('click', hideSettingsModal);
closeInfoBtn.addEventListener('click', () => infoModal.classList.remove('show'));
closeInfoModalBtn.addEventListener('click', () => infoModal.classList.remove('show'));
saveSettingsBtn.addEventListener('click', applySettings);
resetSettingsBtn.addEventListener('click', resetSettings);

testModelBtn.addEventListener('click', () => {
    hideSuccessModal();
    startBestModelRun();
});

saveModalBtn.addEventListener('click', () => {
    hideSuccessModal();
    downloadBestModel();
});

[successModal, settingsModal, infoModal, modelSelectorModal].forEach(modal => {
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.classList.remove('show');
        }
    });
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        hideSuccessModal();
        hideSettingsModal();
        infoModal.classList.remove('show');
        modelSelectorModal.classList.remove('show');
        return;
    }
    const tag = e.target && e.target.tagName;
    if ((e.key === 'r' || e.key === 'R') && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        if (!trainingMode) {
            resetPlayerCar();
        }
    }
});

document.getElementById('simulationSpeed').addEventListener('input', (e) => {
    document.getElementById('speedValue').textContent = e.target.value;
});

// Collapsible panels
document.querySelectorAll('.panel-header.collapsible').forEach(header => {
    header.addEventListener('click', () => {
        const targetId = header.getAttribute('data-target');
        const content = document.getElementById(targetId);
        if (content) {
            header.classList.toggle('collapsed');
            content.classList.toggle('collapsed');
        }
    });
});

// Simulation & rendering loop
function updateManualOrAutopilot() {
    if (bestModelMode && playerCar.isAutonomous) {
        playerCar.update(null, track);
        track.updateCarCheckpoint(playerCar);
        if (playerCar.crashed && autoResetTimer === null) {
            autoResetTimer = setTimeout(() => {
                autoResetTimer = null;
                if (bestModelMode) resetPlayerCar();
            }, 1200);
        }
    } else {
        playerCar.update(controls, track);
        if (track.updateCarCheckpoint(playerCar)) {
            if (!playerCar.bestLapTime || playerCar.lapTime < playerCar.bestLapTime) {
                playerCar.bestLapTime = playerCar.lapTime;
            }
            playerCar.lapStartTime = Date.now();
            playerCar.lapTime = 0;
        }
        if (playerCar.crashed && !trainingMode && !bestModelMode && autoResetTimer === null) {
            autoResetTimer = setTimeout(() => {
                autoResetTimer = null;
                if (!trainingMode && !bestModelMode) resetPlayerCar();
            }, 1400);
        }
    }
}

function drawCrashBanner() {
    const cx = logicalCanvasWidth / 2;
    const cy = logicalCanvasHeight / 2;
    const w = 220;
    const h = 68;

    ctx.save();
    ctx.fillStyle = 'rgba(12, 14, 24, 0.88)';
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 10);
    } else {
        ctx.rect(cx - w / 2, cy - h / 2, w, h);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f87171';
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Off Track', cx, cy - 10);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Auto-resetting…', cx, cy + 14);
    ctx.restore();
}

function renderManualOrAutopilot() {
    if (showDebugView) {
        playerCar.sensor.draw(ctx);
    }
    playerCar.draw(ctx, { mode: bestModelMode ? 'leader' : 'full' });
    if (playerCar.crashed) {
        drawCrashBanner();
    }
}

function updateNetworkVisualization() {
    if (!networkVisualizer.enabled) return;

    const targetCar = trainingMode
        ? trainingManager.getLeader()
        : (bestModelMode && playerCar.isAutonomous ? playerCar : null);

    if (targetCar && targetCar.brain && targetCar.sensor?.readings?.length) {
        const inputs = targetCar.sensor.readings.map(r => r ? r.normalized : 0);
        inputs.push(targetCar.getNormalizedSpeed());
        const outputs = targetCar.lastOutputs?.length
            ? targetCar.lastOutputs
            : targetCar.brain.feedForward(inputs);

        networkVisualizer.update(targetCar.brain, inputs, outputs);
        if (networkVizHint) {
            networkVizHint.style.display = 'none';
        }
    } else {
        networkVisualizer.clear();
        if (networkVizHint) {
            networkVizHint.style.display = 'flex';
        }
    }
}

function updateUI() {
    const stats = trainingManager.getStats();
    const hasBest = trainingManager.hasBestBrain();
    const bestGen = stats.bestMetadata?.generation;
    const bestGenText = Number.isFinite(bestGen) ? bestGen : '--';
    const bestFitnessText = Number.isFinite(stats.bestFitness) && stats.bestFitness > -Infinity
        ? Math.round(stats.bestFitness).toLocaleString()
        : '--';

    runModelBtn.disabled = trainingMode;
    saveModelBtn.disabled = !hasBest;

    if (trainingMode) {
        speedDisplay.textContent = stats.leaderSpeed > 0 ? Math.round(stats.leaderSpeed) : '--';
        lapTimeDisplay.textContent = '--';
        bestTimeDisplay.textContent = '--';
        generationDisplay.textContent = stats.generation;
        aliveDisplay.textContent = stats.aliveCount;
        populationDisplay.textContent = stats.populationSize;
        bestFitnessDisplay.textContent = bestFitnessText;
    } else if (bestModelMode && playerCar.isAutonomous) {
        speedDisplay.textContent = playerCar.getSpeedKmh();
        lapTimeDisplay.textContent = playerCar.lapTime.toFixed(2);
        bestTimeDisplay.textContent = playerCar.bestLapTime ? `${playerCar.bestLapTime.toFixed(2)}s` : '--';
        generationDisplay.textContent = bestGenText;
        aliveDisplay.textContent = '1';
        populationDisplay.textContent = '1';
        bestFitnessDisplay.textContent = bestFitnessText;
    } else {
        speedDisplay.textContent = playerCar.getSpeedKmh();
        lapTimeDisplay.textContent = playerCar.lapTime.toFixed(2);
        bestTimeDisplay.textContent = playerCar.bestLapTime ? `${playerCar.bestLapTime.toFixed(2)}s` : '--';
        generationDisplay.textContent = '--';
        aliveDisplay.textContent = '--';
        populationDisplay.textContent = '--';
        bestFitnessDisplay.textContent = bestFitnessText;
    }

    drawFitnessChart(stats.fitnessHistory || []);

    const activeCar = trainingMode ? trainingManager.getLeader() : playerCar;
    const totalCheckpoints = track.checkpoints?.length || 1;
    const pct = activeCar
        ? Math.max(0, Math.min(100, Math.round(((activeCar.currentCheckpoint || 0) / totalCheckpoints) * 100)))
        : 0;
    if (lapProgressPct) lapProgressPct.textContent = `${pct}%`;
    if (lapProgressFill) lapProgressFill.style.width = `${pct}%`;
}

function gameLoop() {
    track.draw();

    if (trainingMode) {
        trainingManager.draw(ctx, { showSensors: showDebugView });
    } else {
        updateManualOrAutopilot();
        renderManualOrAutopilot();
    }

    updateNetworkVisualization();
    updateUI();
    requestAnimationFrame(gameLoop);
}

gameLoop();
