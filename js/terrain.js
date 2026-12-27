import * as THREE from 'three';
import { sampleModeColor } from './colorScales.js';

const WORLD_HEIGHT = 12.0;
// True 1:1 geographic scale: 3.5 deg lat (~388.9 km) = 12.0 units -> 1 unit = 32,400 m
const ELEVATION_SCALE = 0.000031;

export class TaiwanTerrain {
  constructor(dem, geojson) {
    this.dem = dem;
    this.geojson = geojson;

    const { minLon, maxLon, minLat, maxLat } = dem.bounds;
    const midLatRad = (((minLat + maxLat) * 0.5) * Math.PI) / 180;
    const lonSpan = (maxLon - minLon) * Math.cos(midLatRad);
    const latSpan = maxLat - minLat;

    this.worldHeight = WORLD_HEIGHT;
    this.worldWidth = WORLD_HEIGHT * (lonSpan / latSpan);

    this.group = new THREE.Group();
    this.terrainMesh = null;
    this.boundaryGroup = new THREE.Group();

    this.texWidth = 256;
    this.texHeight = Math.round(256 * (this.worldHeight / this.worldWidth));
    this.texCanvas = document.createElement('canvas');
    this.texCanvas.width = this.texWidth;
    this.texCanvas.height = this.texHeight;
    this.texCtx = this.texCanvas.getContext('2d');
    this.texImageData = this.texCtx.createImageData(this.texWidth, this.texHeight);

    this.texture = new THREE.CanvasTexture(this.texCanvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;

    this._precomputePixelGrid();
    this._buildTerrainMesh();
    this._buildBoundaries();
  }

  lonLatToWorld(lon, lat) {
    const { minLon, maxLon, minLat, maxLat } = this.dem.bounds;
    const u = (lon - minLon) / (maxLon - minLon);
    const v = (maxLat - lat) / (maxLat - minLat); // 0 at north, 1 at south
    const x = (u - 0.5) * this.worldWidth;
    const z = (v - 0.5) * this.worldHeight;
    return { x, z, u, v };
  }

  worldToLonLat(x, z) {
    const { minLon, maxLon, minLat, maxLat } = this.dem.bounds;
    const u = x / this.worldWidth + 0.5;
    const v = z / this.worldHeight + 0.5;
    const lon = minLon + u * (maxLon - minLon);
    const lat = maxLat - v * (maxLat - minLat);
    return { lon, lat, u, v };
  }

  sampleElevation(lon, lat) {
    const { minLon, maxLon, minLat, maxLat } = this.dem.bounds;
    const { cols, rows, elevations } = this.dem;
    const fx = ((lon - minLon) / (maxLon - minLon)) * (cols - 1);
    const fy = ((maxLat - lat) / (maxLat - minLat)) * (rows - 1);

    const x0 = Math.max(0, Math.min(cols - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(rows - 2, Math.floor(fy)));
    const tx = Math.max(0, Math.min(1, fx - x0));
    const ty = Math.max(0, Math.min(1, fy - y0));

    const e00 = elevations[y0 * cols + x0];
    const e10 = elevations[y0 * cols + x0 + 1];
    const e01 = elevations[(y0 + 1) * cols + x0];
    const e11 = elevations[(y0 + 1) * cols + x0 + 1];

    return (
      e00 * (1 - tx) * (1 - ty) +
      e10 * tx * (1 - ty) +
      e01 * (1 - tx) * ty +
      e11 * tx * ty
    );
  }

  _precomputePixelGrid() {
    const { minLon, maxLon, minLat, maxLat } = this.dem.bounds;
    const count = this.texWidth * this.texHeight;
    this.pixelMeta = new Array(count);

    for (let py = 0; py < this.texHeight; py++) {
      const v = py / (this.texHeight - 1);
      const lat = maxLat - v * (maxLat - minLat);
      for (let px = 0; px < this.texWidth; px++) {
        const u = px / (this.texWidth - 1);
        const lon = minLon + u * (maxLon - minLon);
        const elev = this.sampleElevation(lon, lat);

        // Compute subtle natural hillshade from DEM gradient
        const eRight = this.sampleElevation(lon + 0.015, lat);
        const eDown = this.sampleElevation(lon, lat - 0.015);
        const dx = (eRight - elev) * 0.005;
        const dz = (eDown - elev) * 0.005;
        const shade = Math.max(0.84, Math.min(1.08, 0.97 - dx * 0.2 + dz * 0.16));

        this.pixelMeta[py * this.texWidth + px] = {
          lon,
          lat,
          isLand: elev > 0.5,
          shade,
        };
      }
    }
  }

  _buildTerrainMesh() {
    const { cols, rows, elevations } = this.dem;
    const geometry = new THREE.PlaneGeometry(this.worldWidth, this.worldHeight, cols - 1, rows - 1);
    geometry.rotateX(-Math.PI / 2);

    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const elev = elevations[i] || 0;
      // Land rises above ocean (y=0.002); ocean vertices drop below so infinite ocean shows seamlessly
      const y = elev > 0.5 ? elev * ELEVATION_SCALE + 0.008 : -0.04;
      pos.setY(i, y);
    }
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      map: this.texture,
      roughness: 0.78,
      metalness: 0.06,
    });

    this.terrainMesh = new THREE.Mesh(geometry, material);
    this.terrainMesh.castShadow = true;
    this.terrainMesh.receiveShadow = true;
    this.group.add(this.terrainMesh);
  }

  _buildBoundaries() {
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.42,
    });

    const addRing = (ring) => {
      if (ring.length < 2) return;
      const pts = [];
      for (const [lon, lat] of ring) {
        if (
          lon < this.dem.bounds.minLon ||
          lon > this.dem.bounds.maxLon ||
          lat < this.dem.bounds.minLat ||
          lat > this.dem.bounds.maxLat
        ) {
          continue;
        }
        const { x, z } = this.lonLatToWorld(lon, lat);
        const elev = this.sampleElevation(lon, lat);
        const y = (elev > 0.5 ? elev * ELEVATION_SCALE + 0.015 : 0) + 0.022;
        pts.push(new THREE.Vector3(x, y, z));
      }
      if (pts.length >= 2) {
        const geom = new THREE.BufferGeometry().setFromPoints(pts);
        this.boundaryGroup.add(new THREE.Line(geom, lineMat));
      }
    };

    for (const feat of this.geojson.features) {
      const g = feat.geometry;
      if (!g) continue;
      if (g.type === 'Polygon') {
        for (const ring of g.coordinates) addRing(ring);
      } else if (g.type === 'MultiPolygon') {
        for (const poly of g.coordinates) {
          for (const ring of poly) addRing(ring);
        }
      }
    }

    this.group.add(this.boundaryGroup);
  }

  setBoundariesVisible(visible) {
    this.boundaryGroup.visible = visible;
  }

  interpolateValue(lon, lat, stations, values) {
    let weightedSum = 0;
    let weightTotal = 0;
    for (let i = 0; i < stations.length; i++) {
      const s = stations[i];
      const dx = (lon - s.lon) * 0.91;
      const dy = lat - s.lat;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1e-6) return values[i];
      const w = 1.0 / Math.pow(d2, 1.35);
      weightedSum += values[i] * w;
      weightTotal += w;
    }
    return weightTotal > 0 ? weightedSum / weightTotal : 0;
  }

  updateSurfaceColor(mode, stations, values) {
    const data = this.texImageData.data;
    const count = this.pixelMeta.length;

    for (let i = 0; i < count; i++) {
      const meta = this.pixelMeta[i];
      const idx = i * 4;
      if (!meta.isLand) {
        // Deep ocean color
        data[idx] = 10;
        data[idx + 1] = 24;
        data[idx + 2] = 48;
        data[idx + 3] = 255;
        continue;
      }

      const val = this.interpolateValue(meta.lon, meta.lat, stations, values);
      const [r, g, b] = sampleModeColor(mode, val);
      const shade = meta.shade;

      data[idx] = Math.min(255, Math.round(r * shade));
      data[idx + 1] = Math.min(255, Math.round(g * shade));
      data[idx + 2] = Math.min(255, Math.round(b * shade));
      data[idx + 3] = 255;
    }

    this.texCtx.putImageData(this.texImageData, 0, 0);
    this.texture.needsUpdate = true;
  }

  findCountyAt(lon, lat) {
    const pointInRing = (x, y, ring) => {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], yi = ring[i][1];
        const xj = ring[j][0], yj = ring[j][1];
        const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    };

    for (const feat of this.geojson.features) {
      const g = feat.geometry;
      if (!g) continue;
      const name = feat.properties?.COUNTYNAME || feat.properties?.name || null;
      if (!name) continue;
      if (g.type === 'Polygon') {
        if (pointInRing(lon, lat, g.coordinates[0])) return name;
      } else if (g.type === 'MultiPolygon') {
        for (const poly of g.coordinates) {
          if (pointInRing(lon, lat, poly[0])) return name;
        }
      }
    }

    // Coastal tolerance (~3.5 km) for simplified GeoJSON coastline edges
    let bestName = null;
    let bestDist2 = 0.035 * 0.035;
    const checkRing = (ring, name) => {
      for (const [rx, ry] of ring) {
        const d2 = (rx - lon) * (rx - lon) + (ry - lat) * (ry - lat);
        if (d2 < bestDist2) {
          bestDist2 = d2;
          bestName = name;
        }
      }
    };
    for (const feat of this.geojson.features) {
      const g = feat.geometry;
      if (!g) continue;
      const name = feat.properties?.COUNTYNAME || feat.properties?.name || null;
      if (!name) continue;
      if (g.type === 'Polygon') {
        checkRing(g.coordinates[0], name);
      } else if (g.type === 'MultiPolygon') {
        for (const poly of g.coordinates) checkRing(poly[0], name);
      }
    }
    return bestName;
  }
}
