import * as THREE from 'three';
import { MODE_CONFIGS, getLegendGradientCSS } from './colorScales.js';
import { CameraController } from './controls.js';
import { SkyEnvironment } from './sky.js';
import { TaiwanTerrain } from './terrain.js';

const state = {
  mode: 'rainfall',
  frameIndex: 0,
  frameProgress: 0,
  lastTerrainProgress: -1,
  isPlaying: false,
  speed: 1,
  weatherData: null,
  terrain: null,
  sky: null,
  showBoundaries: true,
};

const dom = {
  canvas: document.getElementById('scene-canvas'),
  updatedAt: document.getElementById('data-updated-at'),
  modeButtons: document.querySelectorAll('.mode-btn'),
  toggleBoundaries: document.getElementById('toggle-boundaries'),
  inspector: document.getElementById('inspector'),
  inspectorRegion: document.getElementById('inspector-region'),
  inspectorCoords: document.getElementById('inspector-coords'),
  inspectorValue: document.getElementById('inspector-value'),
  inspectorUnit: document.getElementById('inspector-unit'),
  legendTitle: document.getElementById('legend-title'),
  legendBar: document.getElementById('legend-bar'),
  legendLabels: document.getElementById('legend-labels'),
  timelinePanel: document.getElementById('timeline-panel'),
  timelineCurrentTime: document.getElementById('timeline-current-time'),
  timelineSlider: document.getElementById('timeline-slider'),
  timelineTicks: document.getElementById('timeline-ticks'),
  playPauseBtn: document.getElementById('play-pause-btn'),
  playIcon: document.getElementById('play-icon'),
  speedButtons: document.querySelectorAll('.speed-btn'),
};

function formatTimeTW(isoStr) {
  const d = new Date(isoStr);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${m}/${day} ${hh}:${mm}`;
}

function updateLegend(mode) {
  const cfg = MODE_CONFIGS[mode];
  dom.legendTitle.textContent = cfg.title;
  dom.legendBar.style.background = getLegendGradientCSS(mode);
  dom.legendLabels.innerHTML = cfg.labels.map((l) => `<span>${l}</span>`).join('');
}

function updateTimelineUI() {
  if (!state.weatherData) return;
  const modeData = state.weatherData.modes[state.mode];
  const frames = modeData.frames;
  dom.timelineSlider.min = '0';
  dom.timelineSlider.max = String(Math.max(0, frames.length - 1));
  dom.timelineSlider.value = String(state.frameIndex);

  const frame = frames[state.frameIndex];
  if (!frame) return;

  dom.timelineCurrentTime.textContent = formatTimeTW(frame.time);

  const tickIndices = [
    0,
    Math.floor((frames.length - 1) * 0.25),
    Math.floor((frames.length - 1) * 0.5),
    Math.floor((frames.length - 1) * 0.75),
    frames.length - 1,
  ];
  dom.timelineTicks.innerHTML = tickIndices
    .map((idx) => `<span>${formatTimeTW(frames[idx].time)}</span>`)
    .join('');
}

function getInterpolatedState() {
  const frames = state.weatherData.modes[state.mode].frames;
  const maxIdx = Math.max(0, frames.length - 1);
  const p = Math.max(0, Math.min(maxIdx, state.frameProgress));
  const i0 = Math.floor(p);
  const i1 = Math.min(maxIdx, i0 + 1);
  const frac = p - i0;

  const t0 = new Date(frames[i0].time).getTime();
  const t1 = new Date(frames[i1].time).getTime();
  const currentDate = new Date(t0 + frac * (t1 - t0));

  const v0 = frames[i0].values;
  const v1 = frames[i1].values;
  const values = frac === 0 ? v0 : v0.map((val, idx) => val + frac * (v1[idx] - val));

  return { currentDate, values, nearestIndex: Math.round(p) };
}

function renderCurrentFrame(forceTerrain = true) {
  if (!state.weatherData || !state.terrain) return;
  const { currentDate, values, nearestIndex } = getInterpolatedState();
  state.frameIndex = nearestIndex;

  if (state.sky) {
    state.sky.update(currentDate);
  }

  if (forceTerrain || Math.abs(state.frameProgress - state.lastTerrainProgress) >= 0.15) {
    state.lastTerrainProgress = state.frameProgress;
    state.terrain.updateSurfaceColor(state.mode, state.weatherData.stations, values);
  }

  dom.timelineSlider.value = String(nearestIndex);
  dom.timelineCurrentTime.textContent = formatTimeTW(currentDate.toISOString());
}

function setMode(mode) {
  state.mode = mode;
  dom.modeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  const isRealtimeOnly = mode === 'aqi' || mode === 'uv';
  const frames = state.weatherData?.modes[mode]?.frames || [];
  if (isRealtimeOnly) {
    state.isPlaying = false;
    dom.playIcon.textContent = '▶';
    const obsLast = frames.findLastIndex((f) => f.type === 'observation');
    state.frameIndex = obsLast >= 0 ? obsLast : 0;
  } else {
    state.frameIndex = 0;
  }
  state.frameProgress = state.frameIndex;
  dom.timelinePanel.style.display = isRealtimeOnly ? 'none' : '';

  updateLegend(mode);
  updateTimelineUI();
  renderCurrentFrame(true);
}

function togglePlay() {
  state.isPlaying = !state.isPlaying;
  dom.playIcon.textContent = state.isPlaying ? '⏸' : '▶';
}

async function init() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x060d1a, 0.0045);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 600);
  const renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  state.sky = new SkyEnvironment(scene);

  const controller = new CameraController(camera, dom.canvas);

  const [demRes, geoRes, weatherRes] = await Promise.all([
    fetch('./data/taiwan-dem.json'),
    fetch('./data/taiwan-counties.geojson'),
    fetch('./data/weather-data.json'),
  ]);

  const [dem, geojson, weatherData] = await Promise.all([
    demRes.json(),
    geoRes.json(),
    weatherRes.json(),
  ]);

  state.weatherData = weatherData;
  const sourceLabel =
    weatherData.source === 'demo-baseline'
      ? '示範資料（可於 GitHub Actions 啟用即時 API）'
      : `即時資料 (${weatherData.source})`;
  dom.updatedAt.textContent = `更新時間：${formatTimeTW(weatherData.updatedAt)} · ${sourceLabel}`;

  state.terrain = new TaiwanTerrain(dem, geojson);
  scene.add(state.terrain.group);

  setMode('rainfall');

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  const inspectAtClientXY = (clientX, clientY) => {
    if (!state.terrain || !state.weatherData) return;
    pointer.x = (clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(state.terrain.terrainMesh);
    if (hits.length === 0) {
      dom.inspector.classList.add('hidden');
      return;
    }

    const pt = hits[0].point;
    const { lon, lat } = state.terrain.worldToLonLat(pt.x, pt.z);
    const elev = state.terrain.sampleElevation(lon, lat);
    if (elev <= 0.5) {
      dom.inspector.classList.add('hidden');
      return;
    }

    const county = state.terrain.findCountyAt(lon, lat);
    if (!county) {
      dom.inspector.classList.add('hidden');
      return;
    }
    const modeData = state.weatherData.modes[state.mode];
    const frame = modeData.frames[state.frameIndex];
    const val = state.terrain.interpolateValue(lon, lat, state.weatherData.stations, frame.values);
    const cfg = MODE_CONFIGS[state.mode];

    dom.inspectorRegion.textContent = county;
    dom.inspectorCoords.textContent = `${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E`;
    dom.inspectorValue.textContent = state.mode === 'aqi' ? Math.round(val) : val.toFixed(1);
    dom.inspectorUnit.textContent = cfg.unit;
    dom.inspector.classList.remove('hidden');
  };

  dom.canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !controller.isDragging) {
      inspectAtClientXY(e.clientX, e.clientY);
    }
  });

  dom.canvas.addEventListener('pointerdown', (e) => {
    inspectAtClientXY(e.clientX, e.clientY);
  });

  dom.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  dom.toggleBoundaries.addEventListener('click', () => {
    state.showBoundaries = !state.showBoundaries;
    state.terrain.setBoundariesVisible(state.showBoundaries);
    dom.toggleBoundaries.classList.toggle('active', state.showBoundaries);
    dom.toggleBoundaries.setAttribute('aria-pressed', String(state.showBoundaries));
  });

  dom.playPauseBtn.addEventListener('click', togglePlay);

  dom.timelineSlider.addEventListener('input', (e) => {
    state.frameIndex = Number(e.target.value);
    state.frameProgress = state.frameIndex;
    renderCurrentFrame(true);
  });

  dom.speedButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.speed = Number(btn.dataset.speed);
      dom.speedButtons.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  let lastTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    controller.update(dt);

    if (state.isPlaying && state.weatherData) {
      const total = state.weatherData.modes[state.mode].frames.length;
      if (total > 1) {
        state.frameProgress += dt * state.speed * 1.15;
        if (state.frameProgress >= total - 1) {
          state.frameProgress = 0;
        }
        renderCurrentFrame(false);
      }
    }

    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);
}

init().catch((err) => {
  console.error(err);
  dom.updatedAt.textContent = '載入失敗，請檢查主控台錯誤訊息';
});
