const DEAD_ZONE = 0.14;
const LOOK_SPEED = 75;
const REVERSE_INTERVAL = 50;
const MAX_REVERSE_STEP = 0.08;

export const videoJoysticks = `<div class="video-joysticks">
  <div><button type="button" class="video-stick" data-video-stick="travel" aria-label="Desplazamiento: mantén Flecha arriba para avanzar o Flecha abajo para retroceder"><span aria-hidden="true">↕</span></button><span aria-hidden="true">Avanzar / retroceder</span></div>
  <div><button type="button" class="video-stick" data-video-stick="look" aria-label="Mirar: mantén las flechas para orientar la vista"><span aria-hidden="true">✥</span></button><span aria-hidden="true">Mirar</span></div>
</div>`;

function soften(value) {
  const magnitude = Math.max(0, Math.abs(value) - DEAD_ZONE) / (1 - DEAD_ZONE);
  return Math.sign(value) * magnitude;
}

export function mountVideoJoysticks(root, video, getViewer, reportError) {
  const controller = new AbortController();
  const { signal } = controller;
  const axes = { travel: [0, 0], look: [0, 0] };
  const resetters = [];
  let frame = 0;
  let lastTime;
  let lastSeek = 0;
  let direction = 0;
  let muteForward = video.muted;

  function listen(target, event, handler) {
    target.addEventListener(event, handler, { signal });
  }

  function setTravel(y) {
    const next = -Math.sign(soften(y));
    if (direction === next) return;
    direction = next;
    if (next === 1) {
      video.muted = muteForward;
      video.play().catch(error => {
        if (direction !== 1 || signal.aborted) return;
        if (error.name !== 'NotAllowedError' || video.muted) throw error;
        muteForward = video.muted = true;
        return video.play();
      }).catch(() => {
        if (direction === 1 && !signal.aborted) reportError('No se pudo avanzar. Comprueba que el vídeo pueda reproducirse en este navegador.');
      });
    } else {
      if (next === -1) video.muted = true;
      video.pause();
      lastSeek = performance.now();
    }
  }

  function tick(now) {
    const elapsed = Math.min((now - (lastTime ?? now)) / 1000, 0.05);
    lastTime = now;
    const [x, y] = axes.look.map(soften);
    const viewer = getViewer();
    if (viewer?.isLoaded() && (x || y)) {
      const pitch = Math.max(-90, Math.min(90, viewer.getPitch() - y * LOOK_SPEED * elapsed));
      viewer.lookAt(pitch, viewer.getYaw() + x * LOOK_SPEED * elapsed, undefined, false);
    }
    if (direction === -1 && !video.seeking && video.currentTime > 0 && now - lastSeek >= REVERSE_INTERVAL) {
      const seconds = Math.min((now - lastSeek) / 1000, MAX_REVERSE_STEP)
        * Math.abs(soften(axes.travel[1]));
      lastSeek = now;
      video.currentTime = Math.max(0, video.currentTime - seconds);
    }
    if ((direction === -1 && video.currentTime > 0) || x || y) frame = requestAnimationFrame(tick);
    else { frame = 0; lastTime = undefined; }
  }

  for (const stick of root.querySelectorAll('[data-video-stick]')) {
    const mode = stick.dataset.videoStick;
    const thumb = stick.firstElementChild;
    const keys = new Set();
    let pointer;
    function update(x, y) {
      const length = Math.max(1, Math.hypot(x, y));
      axes[mode] = [x / length, y / length];
      thumb.style.transform = `translate(${axes[mode][0] * 24}px, ${axes[mode][1] * 24}px)`;
      if (mode === 'travel') setTravel(axes.travel[1]);
      if (!frame) frame = requestAnimationFrame(tick);
    }
    function stop() {
      pointer = undefined;
      keys.clear();
      update(0, 0);
    }
    function move(event) {
      const rect = stick.getBoundingClientRect();
      const radius = rect.width * 0.35;
      update(mode === 'travel' ? 0 : (event.clientX - rect.left - rect.width / 2) / radius,
        (event.clientY - rect.top - rect.height / 2) / radius);
    }
    function updateKeys() {
      const held = key => Number(keys.has(key));
      update(mode === 'look' ? held('ArrowRight') - held('ArrowLeft') : 0, held('ArrowDown') - held('ArrowUp'));
    }

    listen(stick, 'pointerdown', event => {
      if (event.button !== 0 || pointer !== undefined) return;
      pointer = event.pointerId;
      keys.clear();
      stick.setPointerCapture(pointer);
      move(event);
    });
    listen(stick, 'pointermove', event => { if (pointer === event.pointerId) move(event); });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      listen(stick, event, input => { if (pointer === input.pointerId) stop(); });
    }
    listen(stick, 'keydown', event => {
      if (!(mode === 'travel' ? ['ArrowUp', 'ArrowDown'] : ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']).includes(event.key)) return;
      event.preventDefault();
      if (pointer !== undefined) return;
      keys.add(event.key);
      updateKeys();
    });
    listen(stick, 'keyup', event => {
      if (!keys.delete(event.key)) return;
      event.preventDefault();
      updateKeys();
    });
    listen(stick, 'blur', () => { if (pointer === undefined) stop(); });
    resetters.push(stop);
  }

  function stopAll() {
    for (const stop of resetters) stop();
    video.pause();
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = undefined;
  }
  listen(window, 'blur', stopAll);
  listen(document, 'visibilitychange', () => { if (document.hidden) stopAll(); });
  listen(video, 'seeked', () => {
    const viewer = getViewer();
    if (viewer?.isLoaded()) viewer.setUpdate(!video.paused);
  });

  return () => {
    controller.abort();
    stopAll();
  };
}
