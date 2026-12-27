import * as THREE from 'three';
import { MODE_CONFIGS, getLegendGradientCSS } from './colorScales.js';
import { CameraController } from './controls.js';
import { TaiwanTerrain } from './terrain.js';

const state = {
  mode: 'rainfall',
  frameIndex: 0,
  isPlaying: false,
  speed: 1,
  playTimer: 0,
  weatherData: null,
  terrain: null,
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

function renderCurrentFrame() {
  if (!state.weatherData || !state.terrain) return;
  const modeData = state.weatherData.modes[state.mode];
  const frame = modeData.frames[state.frameIndex];
  if (!frame) return;
  state.terrain.updateSurfaceColor(state.mode, state.weatherData.stations, frame.values);
  updateTimelineUI();
}

function setMode(mode) {
  state.mode = mode;
  dom.modeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  const frames = state.weatherData?.modes[mode]?.frames || [];
  if (mode === 'aqi' || mode === 'uv') {
    const obsLast = frames.findLastIndex((f) => f.type === 'observation');
    state.frameIndex = obsLast >= 0 ? obsLast : 0;
  } else {
    state.frameIndex = 0;
  }

  updateLegend(mode);
  renderCurrentFrame();
}

function togglePlay() {
  state.isPlaying = !state.isPlaying;
  dom.playIcon.textContent = state.isPlaying ? '⏸' : '▶';
}

async function init() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x060d1a, 0.018);

  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  const renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.85);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.75);
  dirLight.position.set(-6, 10, 5);
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.25);
  rimLight.position.set(6, 4, -6);
  scene.add(rimLight);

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

    const county = state.terrain.findCountyAt(lon, lat) || '台灣本島/離島';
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
    renderCurrentFrame();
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
      state.playTimer += dt * state.speed;
      if (state.playTimer >= 0.75) {
        state.playTimer = 0;
        const total = state.weatherData.modes[state.mode].frames.length;
        state.frameIndex = (state.frameIndex + 1) % total;
        renderCurrentFrame();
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
