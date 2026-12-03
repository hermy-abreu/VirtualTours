import * as THREE from 'three';
import { spatialFormat } from './spatial-format.js';

const bindings = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyE: 'rise', KeyQ: 'fall', KeyZ: 'roll-left', KeyC: 'roll-right',
};

export function mountSpatial(root, source) {
  const signalController = new AbortController();
  const { signal } = signalController;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#071b31');
  const camera = new THREE.PerspectiveCamera(65, 1, 0.001, 1000);
  camera.rotation.order = 'YXZ';
  const status = root.querySelector('[data-spatial-status]');
  const joystick = root.querySelector('[data-joystick]');
  const thumb = joystick.firstElementChild;
  const controls = root.querySelector('[data-spatial-controls]');
  const canvas = root.querySelector('canvas');
  const active = new Map();
  const axis = new THREE.Vector2();
  const motion = new THREE.Vector3();
  const start = new THREE.Vector3();
  let renderer;
  let spark;
  let model;
  let mesh;
  let resize;
  let movePointer;
  let lookPointer;
  let ready = false;
  let frame = 0;
  let lastTime = 0;
  let speed = 1;
  let yaw = 0;
  let pitch = 0;
  let roll = 0;

  function on(target, event, listener) {
    target.addEventListener(event, listener, { signal });
  }

  function resetMotion() {
    active.clear();
    movePointer = lookPointer = undefined;
    axis.set(0, 0);
    thumb.style.transform = '';
    lastTime = 0;
  }

  function updateJoystick(event) {
    const rect = joystick.getBoundingClientRect();
    const radius = rect.width * 0.36;
    axis.set((event.clientX - rect.left - rect.width / 2) / radius,
      (event.clientY - rect.top - rect.height / 2) / radius).clampLength(0, 1);
    thumb.style.transform = `translate(${axis.x * radius}px, ${axis.y * radius}px)`;
  }

  function resetView() {
    camera.position.copy(start);
    yaw = pitch = roll = 0;
  }

  function update(now) {
    const seconds = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
    lastTime = now;
    const held = name => [...active.values()].includes(name) ? 1 : 0;
    motion.set(axis.x + held('right') - held('left'), held('rise') - held('fall'),
      axis.y + held('back') - held('forward')).clampLength(0, 1);
    camera.position.addScaledVector(motion, speed * seconds);
    roll += (held('roll-left') - held('roll-right')) * seconds;
    camera.rotation.set(pitch, yaw, roll, 'YXZ');
    renderer.render(scene, camera);
    frame = requestAnimationFrame(update);
  }

  function updateSize() {
    const { clientHeight, clientWidth } = canvas;
    if (!clientWidth || !clientHeight) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 3840 / clientWidth, 2160 / clientHeight);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
  }

  on(joystick, 'pointerdown', event => {
    if (!ready || movePointer !== undefined || event.button !== 0) return;
    movePointer = event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    updateJoystick(event);
  });
  on(joystick, 'pointermove', event => {
    if (movePointer === event.pointerId) updateJoystick(event);
  });
  on(joystick, 'lostpointercapture', event => {
    if (movePointer !== event.pointerId) return;
    movePointer = undefined;
    axis.set(0, 0);
    thumb.style.transform = '';
  });
  on(canvas, 'pointerdown', event => {
    if (!ready || lookPointer || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    lookPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  on(canvas, 'pointermove', event => {
    if (lookPointer?.id !== event.pointerId) return;
    yaw -= (event.clientX - lookPointer.x) * 0.005;
    pitch = THREE.MathUtils.clamp(pitch - (event.clientY - lookPointer.y) * 0.005, -1.55, 1.55);
    lookPointer.x = event.clientX;
    lookPointer.y = event.clientY;
  });
  on(canvas, 'lostpointercapture', () => { lookPointer = undefined; });
  on(root, 'keydown', event => {
    const action = bindings[event.code];
    if (!ready || !action) return;
    event.preventDefault();
    active.set(event.code, action);
  });
  on(window, 'keyup', event => active.delete(event.code));
  on(window, 'blur', resetMotion);
  on(document, 'visibilitychange', resetMotion);
  on(root, 'focusout', event => { if (!root.contains(event.relatedTarget)) resetMotion(); });
  for (const button of controls.querySelectorAll('[data-direction]')) {
    on(button, 'pointerdown', event => {
      if (!ready || event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      active.set(event.pointerId, button.dataset.direction);
    });
    on(button, 'lostpointercapture', event => active.delete(event.pointerId));
    on(button, 'keydown', event => {
      if (ready && ['Space', 'Enter'].includes(event.code)) active.set(event.code, button.dataset.direction);
    });
  }
  on(root.querySelector('[data-spatial-reset]'), 'click', resetView);

  function disposeMesh(object) {
    object.traverse(child => {
      child.geometry?.dispose();
      for (const material of [child.material].flat().filter(Boolean)) {
        for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
        material.dispose();
      }
    });
  }

  async function load() {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    resize = new ResizeObserver(updateSize);
    resize.observe(canvas);
    const format = spatialFormat(source.filename);
    let bounds;
    if (format === 'glb') {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      mesh = (await new GLTFLoader().loadAsync(source.url)).scene;
      if (signal.aborted) { disposeMesh(mesh); return; }
      scene.add(mesh, new THREE.HemisphereLight(0xffffff, 0x6e7782, 2.3));
      bounds = new THREE.Box3().setFromObject(mesh);
    } else {
      const { SparkRenderer, SplatMesh } = await import('../vendor/spark.module.min.js');
      if (signal.aborted) return;
      spark = new SparkRenderer({ renderer });
      model = new SplatMesh({ url: source.url, fileName: source.filename, raycastable: false });
      await model.initialized;
      if (signal.aborted) return;
      scene.add(spark, model);
      bounds = model.getBoundingBox(true);
    }
    if (bounds.isEmpty()) throw new Error('La escena está vacía.');
    const size = bounds.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(span) || span <= 0) throw new Error('La escena tiene dimensiones inválidas.');
    bounds.getCenter(start);
    start.y = bounds.min.y + size.y * 0.35;
    start.z += size.z * 0.18;
    speed = span * 0.12;
    camera.near = span / 10000;
    camera.far = span * 100;
    resetView();
    updateSize();
    status.hidden = true;
    controls.hidden = false;
    ready = true;
    frame = requestAnimationFrame(update);
  }

  load().catch(error => {
    if (!signal.aborted) status.textContent = `No se pudo abrir la escena 3D. ${error.message || ''}`;
  });

  return () => {
    signalController.abort();
    cancelAnimationFrame(frame);
    resize?.disconnect();
    if (mesh) disposeMesh(mesh);
    model?.dispose();
    spark?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
  };
}
