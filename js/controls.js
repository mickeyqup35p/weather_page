import * as THREE from 'three';

export class CameraController {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;

    this.camera.rotation.order = 'YXZ';
    this.yaw = 0;
    this.pitch = -0.82; // Looking down at Taiwan

    this.camera.position.set(0, 8.8, 8.2);
    this._applyRotation();

    this.keys = new Set();
    this.isDragging = false;
    this.activePointers = new Map();
    this.prevPinchDist = null;
    this.prevPinchMid = null;
    this.lastPointer = { x: 0, y: 0 };

    this._bindEvents();
  }

  _applyRotation() {
    this.pitch = THREE.MathUtils.clamp(this.pitch, -Math.PI * 0.48, 0.25);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  _moveRelative(forwardAmt, rightAmt) {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);

    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

    this.camera.position.addScaledVector(forward, forwardAmt);
    this.camera.position.addScaledVector(right, rightAmt);

    // Keep camera above ground and within Taiwan bounds
    this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 0.35, 22.0);
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -12.0, 12.0);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -14.0, 15.0);
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const code = e.code;
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        this.keys.add(code);
        if (code.startsWith('Arrow')) e.preventDefault();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.activePointers.clear();
      this.isDragging = false;
      this.prevPinchDist = null;
      this.prevPinchMid = null;
    });

    // Mouse & Touch pointer events:
    // - 1-finger drag / mouse drag: rotate around camera's own position (視角當旋轉中心)
    // - 2-finger pinch / wheel: move forward/backward/left/right along view
    this.domElement.addEventListener('pointerdown', (e) => {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size === 1) {
        this.isDragging = true;
        this.lastPointer = { x: e.clientX, y: e.clientY };
        this.prevPinchDist = null;
        this.prevPinchMid = null;
      } else if (this.activePointers.size === 2) {
        this.isDragging = false;
        const pts = Array.from(this.activePointers.values());
        this.prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.prevPinchMid = {
          x: (pts[0].x + pts[1].x) * 0.5,
          y: (pts[0].y + pts[1].y) * 0.5,
        };
      }
    });

    this.domElement.addEventListener('pointermove', (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 1 && this.isDragging) {
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        this.lastPointer = { x: e.clientX, y: e.clientY };

        // Dragging left (dx < 0) turns view right (yaw decreases);
        // Dragging down (dy > 0) tilts view up (pitch increases).
        const sensitivity = 0.0032;
        this.yaw += dx * sensitivity;
        this.pitch += dy * sensitivity;
        this._applyRotation();
      } else if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = {
          x: (pts[0].x + pts[1].x) * 0.5,
          y: (pts[0].y + pts[1].y) * 0.5,
        };

        if (this.prevPinchDist !== null) {
          const dDist = dist - this.prevPinchDist;
          this._moveRelative(dDist * 0.075, 0);
        }
        if (this.prevPinchMid !== null) {
          const dx = mid.x - this.prevPinchMid.x;
          const dy = mid.y - this.prevPinchMid.y;
          this._moveRelative(dy * 0.025, -dx * 0.025);
        }

        this.prevPinchDist = dist;
        this.prevPinchMid = mid;
      }
    });

    const endPointer = (e) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.prevPinchDist = null;
        this.prevPinchMid = null;
      }
      if (this.activePointers.size === 1) {
        const remaining = Array.from(this.activePointers.values())[0];
        this.isDragging = true;
        this.lastPointer = { x: remaining.x, y: remaining.y };
      } else if (this.activePointers.size === 0) {
        this.isDragging = false;
      }
    };

    this.domElement.addEventListener('pointerup', endPointer);
    this.domElement.addEventListener('pointercancel', endPointer);

    // Mouse wheel: move forward/backward along view direction
    this.domElement.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const zoomStep = -e.deltaY * 0.006;
        this._moveRelative(zoomStep, 0);
      },
      { passive: false }
    );
  }

  update(dt) {
    // WASD: move forward / backward / left / right relative to view
    const moveSpeed = 5.5 * dt;
    let fwd = 0;
    let right = 0;

    if (this.keys.has('KeyW')) fwd += moveSpeed;
    if (this.keys.has('KeyS')) fwd -= moveSpeed;
    if (this.keys.has('KeyD')) right += moveSpeed;
    if (this.keys.has('KeyA')) right -= moveSpeed;

    if (fwd !== 0 || right !== 0) {
      this._moveRelative(fwd, right);
    }

    // Arrow keys: rotate around camera's own position (視角當旋轉中心)
    const rotSpeed = 1.35 * dt;
    let rotated = false;
    if (this.keys.has('ArrowLeft')) {
      this.yaw += rotSpeed;
      rotated = true;
    }
    if (this.keys.has('ArrowRight')) {
      this.yaw -= rotSpeed;
      rotated = true;
    }
    if (this.keys.has('ArrowUp')) {
      this.pitch += rotSpeed;
      rotated = true;
    }
    if (this.keys.has('ArrowDown')) {
      this.pitch -= rotSpeed;
      rotated = true;
    }

    if (rotated) {
      this._applyRotation();
    }
  }
}
