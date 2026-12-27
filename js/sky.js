import * as THREE from 'three';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const TAIWAN_LAT = 23.7;
const TAIWAN_LON = 121.0;

// Real bright stars catalog: [RA (hours), Dec (degrees), magnitude, colorHex]
const BRIGHT_STARS = [
  [6.752, -16.716, -1.46, 0xcad8ff], // Sirius
  [6.399, -52.696, -0.74, 0xfff4e8], // Canopus
  [14.660, -60.834, -0.27, 0xfff0d4], // Alpha Centauri
  [14.261, 19.182, -0.05, 0xffd2a1],  // Arcturus
  [18.615, 38.784, 0.03, 0xdbe8ff],   // Vega
  [5.278, 45.998, 0.08, 0xfff2cc],    // Capella
  [5.242, -8.202, 0.13, 0xcbdcff],    // Rigel
  [7.655, 5.225, 0.34, 0xfff6e5],     // Procyon
  [5.919, 7.407, 0.42, 0xffb570],     // Betelgeuse
  [1.628, -57.237, 0.46, 0xcbdcff],   // Achernar
  [14.064, -60.373, 0.61, 0xcbdcff],  // Hadar
  [19.846, 8.868, 0.76, 0xf2f6ff],    // Altair
  [12.443, -63.099, 0.77, 0xcbdcff],  // Acrux
  [4.599, 16.509, 0.86, 0xffbe7a],    // Aldebaran
  [16.490, -26.432, 0.96, 0xffa663],  // Antares
  [13.420, -11.161, 0.97, 0xcbdcff],  // Spica
  [7.755, 28.026, 1.14, 0xffdca8],    // Pollux
  [22.961, -29.622, 1.16, 0xe8f0ff],  // Fomalhaut
  [20.690, 45.280, 1.25, 0xeaf1ff],   // Deneb
  [12.795, -59.689, 1.25, 0xcbdcff],  // Mimosa
  [10.139, 11.967, 1.35, 0xd4e2ff],   // Regulus
  [6.977, -28.972, 1.50, 0xcbdcff],   // Adhara
  [7.577, 31.888, 1.58, 0xeaf1ff],    // Castor
  [17.560, -37.104, 1.62, 0xcbdcff],  // Shaula
  [5.419, 6.350, 1.64, 0xcbdcff],     // Bellatrix
  [5.438, 28.608, 1.65, 0xd8e6ff],    // Elnath
  [9.220, -69.717, 1.69, 0xfff5e0],   // Miaplacidus
  [5.603, -1.202, 1.69, 0xcbdcff],    // Alnilam
  [22.137, -46.961, 1.74, 0xcbdcff],  // Alnair
  [5.679, -1.943, 1.77, 0xcbdcff],    // Alnitak
  [12.900, 55.960, 1.77, 0xeaf1ff],   // Alioth
  [3.405, 49.861, 1.79, 0xfff2cc],    // Mirfak
  [11.062, 61.751, 1.79, 0xffd599],   // Dubhe
  [2.530, 89.264, 1.98, 0xfff4d8],    // Polaris
];

function toJulianDate(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

export function getSunPosition(date, lat = TAIWAN_LAT, lon = TAIWAN_LON) {
  const jd = toJulianDate(date);
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * DEG2RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG2RAD;
  const epsilon = (23.439 - 0.0000004 * n) * DEG2RAD;

  const sinDec = Math.sin(epsilon) * Math.sin(lambda);
  const dec = Math.asin(sinDec);
  const ra = Math.atan2(Math.cos(epsilon) * Math.sin(lambda), Math.cos(lambda));

  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const lst = ((gmst * 15 + lon) * DEG2RAD);
  const ha = lst - ra;

  const latR = lat * DEG2RAD;
  const sinAlt = Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));

  const cosAz = (Math.sin(dec) - Math.sin(latR) * sinAlt) / (Math.cos(latR) * Math.cos(alt) + 1e-9);
  let az = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  if (Math.sin(ha) > 0) az = 2 * Math.PI - az;

  return { altitude: alt, azimuth: az };
}

export function getMoonPosition(date, lat = TAIWAN_LAT, lon = TAIWAN_LON) {
  const jd = toJulianDate(date);
  const d = jd - 2451543.5;

  const N = (125.1228 - 0.0529538083 * d) * DEG2RAD;
  const i = 5.1454 * DEG2RAD;
  const w = (318.0634 + 0.1643573223 * d) * DEG2RAD;
  const a = 60.2666;
  const e = 0.0549;
  const M = (115.3654 + 13.0649929509 * d) * DEG2RAD;

  const E = M + e * Math.sin(M) * (1.0 + e * Math.cos(M));
  const xv = a * (Math.cos(E) - e);
  const yv = a * (Math.sqrt(1.0 - e * e) * Math.sin(E));
  const v = Math.atan2(yv, xv);
  const r = Math.sqrt(xv * xv + yv * yv);

  const xh = r * (Math.cos(N) * Math.cos(v + w) - Math.sin(N) * Math.sin(v + w) * Math.cos(i));
  const yh = r * (Math.sin(N) * Math.cos(v + w) + Math.cos(N) * Math.sin(v + w) * Math.cos(i));
  const zh = r * (Math.sin(v + w) * Math.sin(i));

  const ecl = 23.4393 * DEG2RAD;
  const xe = xh;
  const ye = yh * Math.cos(ecl) - zh * Math.sin(ecl);
  const ze = yh * Math.sin(ecl) + zh * Math.cos(ecl);

  const ra = Math.atan2(ye, xe);
  const dec = Math.atan2(ze, Math.sqrt(xe * xe + ye * ye));

  const gmst = (18.697374558 + 24.06570982441908 * (jd - 2451545.0)) % 24;
  const lst = ((gmst * 15 + lon) * DEG2RAD);
  const ha = lst - ra;

  const latR = lat * DEG2RAD;
  const sinAlt = Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));

  const cosAz = (Math.sin(dec) - Math.sin(latR) * sinAlt) / (Math.cos(latR) * Math.cos(alt) + 1e-9);
  let az = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  if (Math.sin(ha) > 0) az = 2 * Math.PI - az;

  // Approximate lunar phase (0 = new moon, 0.5 = full moon, 1 = new moon)
  const synodicMonth = 29.53058867;
  const knownNewMoonJD = 2451550.1;
  const phase = (((jd - knownNewMoonJD) / synodicMonth) % 1 + 1) % 1;
  const illumination = 0.5 * (1 - Math.cos(2 * Math.PI * phase));

  return { altitude: alt, azimuth: az, illumination };
}

function altAzToVector3(alt, az, radius) {
  // Three.js world: -Z is North, +X is East, +Y is Up
  const cosAlt = Math.cos(alt);
  const y = Math.sin(alt) * radius;
  const x = Math.sin(az) * cosAlt * radius;
  const z = -Math.cos(az) * cosAlt * radius;
  return new THREE.Vector3(x, y, z);
}

function raDecToVector3(raHours, decDeg, radius) {
  const ra = raHours * 15 * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  return new THREE.Vector3(
    Math.cos(dec) * Math.cos(ra) * radius,
    Math.sin(dec) * radius,
    -Math.cos(dec) * Math.sin(ra) * radius
  );
}

export class SkyEnvironment {
  constructor(scene) {
    this.scene = scene;
    this.skyRadius = 240;

    this._buildSkyDome();
    this._buildSunAndMoon();
    this._buildStars();
    this._buildOcean();
    this._buildLights();
  }

  _buildSkyDome() {
    const geom = new THREE.SphereGeometry(this.skyRadius, 48, 32);
    this.skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uZenithColor: { value: new THREE.Color(0x164e9e) },
      uHorizonColor: { value: new THREE.Color(0x7dd3fc) },
      uTwilightColor: { value: new THREE.Color(0xf97316) },
      uTwilightStrength: { value: 0.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uTwilightColor;
        uniform float uTwilightStrength;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.52));

          // Sun horizon twilight glow
          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          float horizonBand = exp(-abs(dir.y) * 5.5);
          col = mix(col, uTwilightColor, uTwilightStrength * pow(sunDot, 2.2) * horizonBand);

          // Subtle solar aureole when sun is visible
          float sunVisible = smoothstep(-0.05, 0.1, uSunDir.y);
          col += vec3(1.0, 0.92, 0.75) * pow(sunDot, 36.0) * 0.45 * sunVisible;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(geom, mat);
    this.skyMesh.renderOrder = -10;
    this.scene.add(this.skyMesh);
  }

  _buildSunAndMoon() {
    // Sun disc + additive glow halo
    const sunGeom = new THREE.SphereGeometry(7.0, 24, 24);
    const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, fog: false });
    this.sunMesh = new THREE.Mesh(sunGeom, sunMat);

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 128;
    glowCanvas.height = 128;
    const gctx = glowCanvas.getContext('2d');
    const grad = gctx.createRadialGradient(64, 64, 6, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 250, 220, 1.0)');
    grad.addColorStop(0.25, 'rgba(255, 220, 140, 0.75)');
    grad.addColorStop(0.6, 'rgba(255, 160, 80, 0.22)');
    grad.addColorStop(1, 'rgba(255, 120, 40, 0.0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 128, 128);
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.sunGlow = new THREE.Sprite(glowMat);
    this.sunGlow.scale.set(42, 42, 1);
    this.sunMesh.add(this.sunGlow);
    this.scene.add(this.sunMesh);

    // Moon disc
    const moonGeom = new THREE.SphereGeometry(4.5, 24, 24);
    const moonMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, fog: false });
    this.moonMesh = new THREE.Mesh(moonGeom, moonMat);
    this.scene.add(this.moonMesh);
  }

  _buildStars() {
    const positions = [];
    const colors = [];
    const r = 220;

    // 1. Real bright stars
    for (const [raH, decD, _mag, hex] of BRIGHT_STARS) {
      const p = raDecToVector3(raH, decD, r);
      positions.push(p.x, p.y, p.z);
      const c = new THREE.Color(hex);
      colors.push(c.r, c.g, c.b);
    }

    // 2. Deterministic background starfield on the celestial sphere
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 850; i++) {
      const raH = rand() * 24;
      const decD = Math.asin(2 * rand() - 1) * RAD2DEG;
      const p = raDecToVector3(raH, decD, r);
      positions.push(p.x, p.y, p.z);
      const b = 0.55 + rand() * 0.45;
      colors.push(b * 0.9, b * 0.95, b);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    this.starMaterial = new THREE.PointsMaterial({
      size: 1.45,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      fog: false,
    });

    this.starField = new THREE.Points(geom, this.starMaterial);
    // Group to orient celestial sphere to Taiwan's latitude (23.7°N) and sidereal rotation
    this.celestialPivot = new THREE.Group();
    this.celestialPivot.rotation.order = 'XZY';
    // Tilt North Celestial Pole to 23.7° above North (-Z) horizon
    this.celestialPivot.rotation.x = -(90 - TAIWAN_LAT) * DEG2RAD;
    this.celestialPivot.add(this.starField);
    this.scene.add(this.celestialPivot);
  }

  _buildOcean() {
    const geom = new THREE.CircleGeometry(240, 72);
    geom.rotateX(-Math.PI / 2);

    this.oceanMaterial = new THREE.MeshStandardMaterial({
      color: 0x0b3b68,
      roughness: 0.35,
      metalness: 0.25,
    });

    this.oceanMesh = new THREE.Mesh(geom, this.oceanMaterial);
    this.oceanMesh.position.y = 0.002;
    this.oceanMesh.receiveShadow = true;
    this.scene.add(this.oceanMesh);
  }

  _buildLights() {
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.55);
    this.scene.add(this.hemiLight);

    // Sunlight (casts real-time shadows across Taiwan terrain)
    this.sunLight = new THREE.DirectionalLight(0xfff7ed, 1.3);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 120;
    this.sunLight.shadow.camera.left = -8;
    this.sunLight.shadow.camera.right = 8;
    this.sunLight.shadow.camera.top = 8;
    this.sunLight.shadow.camera.bottom = -8;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);

    // Moonlight for night illumination
    this.moonLight = new THREE.DirectionalLight(0x93c5fd, 0.25);
    this.scene.add(this.moonLight);
  }

  update(timeInput) {
    const date = timeInput instanceof Date ? timeInput : timeInput ? new Date(timeInput) : new Date();
    const sun = getSunPosition(date);
    const moon = getMoonPosition(date);

    const sunDir = altAzToVector3(sun.altitude, sun.azimuth, 1).normalize();
    const moonDir = altAzToVector3(moon.altitude, moon.azimuth, 1).normalize();

    this.skyUniforms.uSunDir.value.copy(sunDir);

    // Position sun & moon meshes
    this.sunMesh.position.copy(sunDir).multiplyScalar(210);
    this.sunMesh.visible = sun.altitude > -0.06;

    this.moonMesh.position.copy(moonDir).multiplyScalar(205);
    this.moonMesh.visible = moon.altitude > -0.05;
    const moonBright = 0.45 + 0.55 * moon.illumination;
    this.moonMesh.material.color.setRGB(moonBright * 0.9, moonBright * 0.95, moonBright);

    // Rotate starfield by real Local Sidereal Time
    const jd = toJulianDate(date);
    const n = jd - 2451545.0;
    const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
    const lstHours = (gmst + TAIWAN_LON / 15) % 24;
    this.starField.rotation.y = -lstHours * 15 * DEG2RAD;

    const sunAltDeg = sun.altitude * RAD2DEG;

    // Sky, ocean, star visibility, and shadow light intensities by solar altitude
    const dayFactor = THREE.MathUtils.smoothstep(sunAltDeg, -6, 14);
    const twilightFactor = Math.exp(-Math.pow((sunAltDeg - 1.0) / 6.5, 2));

    this.starMaterial.opacity = THREE.MathUtils.clamp(1.0 - THREE.MathUtils.smoothstep(sunAltDeg, -9, 2), 0, 0.92);

    // Sky colors: night -> twilight -> clear day
    const nightZenith = new THREE.Color(0x020612);
    const dayZenith = new THREE.Color(0x164e9e);
    const nightHorizon = new THREE.Color(0x0a162d);
    const dayHorizon = new THREE.Color(0x7dd3fc);

    this.skyUniforms.uZenithColor.value.copy(nightZenith).lerp(dayZenith, dayFactor);
    this.skyUniforms.uHorizonColor.value.copy(nightHorizon).lerp(dayHorizon, dayFactor);
    this.skyUniforms.uTwilightStrength.value = twilightFactor * 0.85;

    // Ocean color changes with time of day
    const nightOcean = new THREE.Color(0x040d1c);
    const twilightOcean = new THREE.Color(0x1e2948);
    const dayOcean = new THREE.Color(0x0b4878);
    const oceanCol = nightOcean.clone().lerp(dayOcean, dayFactor).lerp(twilightOcean, twilightFactor * 0.45);
    this.oceanMaterial.color.copy(oceanCol);

    // Fog color matches horizon
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.skyUniforms.uHorizonColor.value);
    }

    // Sunlight & shadow position
    this.sunLight.position.copy(sunDir).multiplyScalar(45);
    const sunColorDay = new THREE.Color(0xfffbeb);
    const sunColorLow = new THREE.Color(0xff9e5e);
    this.sunLight.color.copy(sunColorLow).lerp(sunColorDay, THREE.MathUtils.smoothstep(sunAltDeg, 0, 22));
    this.sunLight.intensity = THREE.MathUtils.smoothstep(sunAltDeg, -2, 10) * 1.45;
    this.sunLight.castShadow = sunAltDeg > 0.5;

    // Moonlight & ambient hemisphere light
    this.moonLight.position.copy(moonDir).multiplyScalar(40);
    this.moonLight.intensity =
      (1.0 - dayFactor) * THREE.MathUtils.smoothstep(moon.altitude * RAD2DEG, -2, 10) * (0.15 + 0.3 * moon.illumination);

    this.hemiLight.intensity = 0.24 + dayFactor * 0.55;
  }
}
