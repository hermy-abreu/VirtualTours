import { categories, navigation, stages } from './es.js';
import { toursRepository } from './storage.js';
import { duplicateTour, exportTour, panoramaDimensionsAreValid, importTour, newTour, removeSpace } from './tour.js';

import { adjacentVideoPoint, generateVideoPoints, normalizeVideoPoints, videoTimeLabel } from './video-points.js';
import { spatialFormat } from './spatial-format.js';
import { readPublicCatalog } from './public-catalog.js';
import { releaseVideo, validateVideo, videoSource } from './video.js';

const app = document.querySelector('#app');
const status = document.querySelector('#status');
const categoryIcons = {
  casa: '<path d="M2 11 12 3l10 8M5 9v12h14V9M10 21v-7h4v7"/>',
  edificio: '<path d="M3 21h18M5 21V3h14v18M10 21v-4h4v4M9 7h1m4 0h1m-6 4h1m4 0h1"/>',
  lugar: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
};
const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const urls = new Map();
let tours = [];
let draft;
const editorRoutes = ['editar', 'espacios', 'conexiones', 'publicacion'];
let stage = 0;
let selectedSpace;
let selectedLink;
let placing = false;
let viewer;
let disposeSpatial;
let spatialRequest;
let panoramaVideo;
let activeTour;
let history = [];
const initialZoom = 100;
let statusTimer;
let busy = false;
let catalog = [];

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const link = (href, label, style = 'button') => `<a class="${style}" href="#${href}">${label}</a>`;
const button = (action, label, style = 'secondary', value = '') =>
  `<button type="button" class="button ${style}" data-action="${action}" data-value="${escape(value)}">${label}</button>`;

function categoryIcon(category) {
  return `<svg class="category-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"
    fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${categoryIcons[category]}</svg>`;
}

function imageUrl(blob) {
  if (!blob) return '';
  if (!urls.has(blob)) urls.set(blob, URL.createObjectURL(blob));
  return urls.get(blob);
}

function spaceThumbnail(space) {
  if (space.video || space.videoUrl) return '<i class="video-thumbnail" aria-hidden="true">▶</i>';
  return `<img src="${imageUrl(space.image)}" alt="">`;
}

function cover(tour) {
  const url = imageUrl(tour.cover || tour.spaces[0]?.image);
  return url ? `<img src="${url}" alt="" loading="lazy">` : `<span class="placeholder" aria-hidden="true">${categoryIcon(tour.category)}</span>`;
}

function announce(message) {
  clearTimeout(statusTimer);
  status.textContent = message;
  statusTimer = setTimeout(() => { status.textContent = ''; }, 5000);
}

function header(route) {
  return `<header class="topbar">
    <a href="#inicio" class="brand"><img src="./assets/logo.svg" alt="">VirtualTours</a>
    <nav aria-label="Navegación principal">${Object.entries(navigation).map(([id, name]) =>
      `<a href="#${id}" ${route === id ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav>
  </header>`;
}

function home() {
  return `<main class="hero">
    <img class="hero-logo" src="./assets/logo.svg" alt="">
    <h1>VirtualTours</h1>
    <p class="subtitle">Recorridos virtuales 360°</p>
    <p>Explora casas, edificios y los lugares que visites.</p>
    <div class="categories hero-categories">${Object.entries(categories).map(([id, label]) =>
      link(`explorar/${id}`, `${categoryIcon(id)}${label}`, 'category')).join('')}</div>
    <div class="hero-actions">
      ${link('crear', 'Crear recorrido ＋', 'button primary')}
      ${link('explorar', 'Explorar recorridos ⌕', 'button glass')}
    </div>
  </main>`;
}

function card(tour, editing) {
  const route = tour.publicKey ? `publico/${tour.publicKey}` : `ver/${tour.id}`;
  return `<article class="card" data-title="${escape(`${tour.title} ${tour.description}`.toLowerCase())}" data-category="${tour.category}">
    <a href="#${editing ? 'editar/' + tour.id : route}" class="card-image" aria-label="${escape(tour.title)}">${cover(tour)}</a>
    <div class="card-info"><div><a class="card-title" href="#${editing ? 'editar/' + tour.id : route}">
      ${categoryIcon(tour.category)} ${escape(tour.title)}</a>
      <small>${categories[tour.category]} · ${tour.spaces.length} espacios${editing && tour.published ? ' · Publicado localmente' : ''}</small>
    </div>${editing ? `<details class="menu"><summary aria-label="Opciones de ${escape(tour.title)}">⋮</summary><div>
      ${link('espacios/' + tour.id, 'Gestionar espacios 360°', 'menu-link')}
      ${tour.spaces.length ? [
        link('conexiones/' + tour.id, 'Conectar espacios', 'menu-link'),
        link(route, 'Abrir visor 360°', 'menu-link'),
        link('mapa/' + tour.id, 'Mapa del recorrido', 'menu-link'),
        link('publicacion/' + tour.id, 'Publicación', 'menu-link'),
      ].join('') : ''}
      ${button('duplicate', 'Duplicar', 'text-button', tour.id)}
      ${button('export', 'Exportar archivo', 'text-button', tour.id)}
      ${button('remove', 'Eliminar', 'text-button danger', tour.id)}
    </div></details>` : ''}</div>
  </article>`;
}

function listing(editing, category = '') {
  const entries = editing ? tours : [...catalog, ...tours.filter(tour => tour.published)];
  return `<main class="panel listing-panel">
    <div class="heading"><h1>${editing ? 'Mis recorridos' : 'Explorar recorridos'}</h1>
      ${editing ? `<div class="actions">${button('import', 'Importar archivo')}${link('crear', '＋ Crear recorrido', 'button primary')}</div>` : ''}
    </div>
    <p class="muted">${editing ? 'Abre el menú ⋮ de cada recorrido para gestionar espacios, conexiones, visor y mapa. Los archivos se guardan en este navegador.' : 'Explora los recorridos del catálogo y los publicados en este navegador.'}</p>
    <div class="filters">
      <input type="search" id="search" placeholder="Buscar recorridos…" aria-label="Buscar recorridos">
      <select id="filter" aria-label="Filtrar por categoría"><option value="">Todas las categorías</option>
      ${Object.entries(categories).map(([id, label]) => `<option value="${id}" ${id === category ? 'selected' : ''}>${label}</option>`).join('')}</select>
    </div>
    <input type="file" id="import-file" accept=".json,application/json" hidden>
    <div class="grid">${entries.map(tour => card(tour, editing)).join('')}</div>
    <div id="empty" class="empty" hidden>
      ${entries.length ? 'No se encontraron recorridos con esos filtros.' : editing
        ? 'Aún no tienes recorridos. Crea uno para empezar.' : 'Aún no hay recorridos publicados en esta categoría.'}
    </div>
  </main>`;
}

function information() {
  return `<form id="information">
    <label for="title">Título del recorrido</label>
    <input id="title" name="title" required maxlength="120" placeholder="Ej. Mi casa, Oficina, Paseo por Punta Cana" value="${escape(draft.title)}">
    <fieldset><legend>Tipo de recorrido</legend><div class="categories">
      ${Object.entries(categories).map(([id, name]) => `<label class="category">
        <input type="radio" name="category" value="${id}" ${draft.category === id ? 'checked' : ''}>
        ${categoryIcon(id)}${name}</label>`).join('')}
    </div></fieldset>
    <label for="description">Descripción</label>
    <textarea id="description" name="description" maxlength="2000" rows="4" placeholder="Describe tu recorrido…">${escape(draft.description)}</textarea>
    <label for="cover">Imagen de portada</label>
    <input id="cover" name="cover" type="file" accept="image/jpeg,image/png,image/webp">
    <p class="muted">${draft.cover ? 'Hay una portada guardada. Puedes sustituirla.' : 'Si omites la portada, se usará la primera foto 360° o un icono de la categoría.'}</p>
    <div class="form-actions">${link('recorridos', 'Cancelar', 'button secondary')}<button class="button primary">Siguiente →</button></div>
  </form>`;
}

function spaces() {
  return `<div class="heading"><h1>Espacios del recorrido</h1>${button('upload', '＋ Subir vídeo 360°', 'primary')} ${button('upload-image', 'Agregar foto 360°')}</div>
    <input id="spatial-file" type="file" accept=".glb,.ply,.spz,.splat" hidden>
    <input id="panoramas-videos" type="file" accept="video/mp4,.mp4" multiple hidden>
    <input id="panoramas" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>
    <p class="muted">Sube vídeos 360° equirectangulares 2:1 en MP4. Recomendamos H.264 para reproducirlos en más dispositivos. El original se guarda en este navegador. Usa <strong>Adjuntar escena 3D</strong> cuando tengas el resultado de reconstrucción.</p>
    <ol class="space-list">${draft.spaces.map((space, index) => `<li>
      ${spaceThumbnail(space)}
      <div class="space-name"><strong>${escape(space.name)}</strong><small>${escape(space.filename)}${space.videoMetadata ? ` · ${space.videoMetadata.width} × ${space.videoMetadata.height}` : ''}</small></div>
      <div class="actions">
        ${index > 0 ? button('up', '↑ <span class="sr-only">Subir</span>', 'icon', space.id) : ''}
        ${index < draft.spaces.length - 1 ? button('down', '↓ <span class="sr-only">Bajar</span>', 'icon', space.id) : ''}
        ${button('preview', space.video || space.scene3d ? 'Explorar espacio' : 'Ver panorama', 'icon', space.id)}
        ${space.video ? button('source-preview', 'Ver MP4 fuente', 'icon', space.id) : ''}
        ${button('attach-spatial', space.scene3d ? 'Cambiar escena 3D' : 'Adjuntar escena 3D', 'icon', space.id)}
        ${space.video ? button('download-video', 'Descargar MP4', 'icon', space.id) : ''}
        ${button('rename', 'Editar', 'icon', space.id)}
        ${button('remove-space', 'Eliminar', 'icon danger', space.id)}
      </div></li>`).join('')}</ol>
    ${draft.spaces.length ? '' : '<div class="empty">Sube el primer vídeo o agrega una foto panorámica para continuar.</div>'}`;
}

function videoPointOptions(space, includeStart = false) {
  const points = normalizeVideoPoints([...(includeStart ? [0] : []), ...(space.points || [])]);
  return points.map(point => `<option value="${point}">${videoTimeLabel(point)}</option>`).join('');
}

function timeline(space, editing) {
  return `<div class="video-timeline ${editing ? 'editor-video-controls' : ''}">
    ${editing ? button('toggle-video', '▶ Reproducir vídeo') : ''}
    ${button('previous-point', '← Punto anterior', editing ? 'secondary' : 'glass')}
    <input id="video-time" type="range" min="0" max="0" step="0.01" value="0" aria-label="Posición en el vídeo" disabled>
    <output id="video-elapsed" for="video-time">0:00</output>
    ${button('next-point', 'Siguiente punto →', editing ? 'secondary' : 'glass')}
    <select id="video-points" aria-label="Puntos de navegación">
      <option value="">Ir a un punto…</option>${videoPointOptions(space)}
    </select>
    ${editing ? `<div class="actions">
      ${button('generate-points', 'Generar puntos', 'primary')}
      ${button('add-video-point', 'Añadir punto aquí')}
      ${button('remove-video-point', 'Eliminar punto', 'secondary danger')}
    </div>` : ''}
  </div>`;
}

function destinationTimes(space, time = 0) {
  const options = space?.video ? videoPointOptions(space, true) : '<option value="0">Inicio</option>';
  return time ? options.replace(`value="${time}"`, `value="${time}" selected`) : options;
}

function connections() {
  const space = draft.spaces.find(item => item.id === selectedSpace) || draft.spaces[0];
  if (!space) return '<div class="empty">Agrega al menos un espacio para abrir el editor.</div>';
  selectedSpace = space.id;
  const targets = draft.spaces.filter(item => item.id !== space.id);
  const current = space.links.find(item => item.id === selectedLink);
  return `<h1>Conectar espacios</h1>
    <p class="muted">${targets.length ? 'Elige el destino y coloca el punto sobre la puerta o el paso en la panorámica.' : 'Puedes crear puntos dentro de este vídeo. Agrega otro espacio para conectarlos entre sí.'}</p>
    <div id="panorama" class="panorama editor" aria-label="Editor panorámico"></div>
    ${space.video ? timeline(space, true) : ''}
    ${spaceStrip(draft, space.id, 'select-space')}
    ${targets.length ? `<div class="connection-controls">
      <label for="connection">Punto interactivo</label>
      <select id="connection"><option value="">Nuevo punto</option>
      ${space.links.map((point, index) => `<option value="${point.id}" ${point.id === current?.id ? 'selected' : ''}>${index + 1}. ${escape(targets.find(item => item.id === point.target)?.name)}</option>`).join('')}
      </select>
      <label for="target">Destino</label>
      <select id="target">${targets.map(item => `<option value="${item.id}" ${item.id === current?.target ? 'selected' : ''}>${escape(item.name)}</option>`).join('')}</select>
      <label for="target-time">Llegada</label>
      <select id="target-time">${destinationTimes(targets.find(item => item.id === current?.target) || targets[0], current?.targetTime)}</select>
      ${button('place', current ? 'Mover punto' : 'Añadir punto', 'primary')}
      ${current ? button('save-target', 'Guardar destino') + button('delete-link', 'Eliminar punto', 'secondary danger') : ''}
    </div>` : ''}`;
}

function publication() {
  return `<h1>Publicación</h1>
    <div class="publication">${cover(draft)}<div><h3>${escape(draft.title)}</h3>
      <p>${categories[draft.category]} · ${draft.spaces.length} espacios</p>
      <p>${escape(draft.description)}</p></div></div>
    <p class="muted">La publicación local añade el recorrido a Explorar en este navegador. Exporta el archivo para compartirlo con otra persona, que puede abrirlo con Importar archivo.</p>
    <div class="actions">
      ${button('publish', draft.published ? 'Retirar de Explorar' : 'Publicar en este navegador', 'primary')}
      ${button('export', 'Exportar archivo', 'secondary', draft.id)}
      ${draft.spaces.some(space => space.video) ? button('export-public', 'Exportar ficha pública') : ''}
      ${link('ver/' + draft.id, 'Abrir visor', 'button secondary')}
    </div>`;
}

function wizard() {
  const saved = tours.some(tour => tour.id === draft.id);
  return `<main class="panel wizard">
    ${stage === 0 ? `<h1>${saved ? 'Editar recorrido' : 'Crear recorrido'}</h1>` : ''}
    <nav aria-label="Etapas del recorrido"><ol class="steps">${stages.map((name, index) => {
      const label = `<span>${index + 1}</span>${name}`;
      const available = saved && stage !== index && (index < 2 || draft.spaces.length);
      return `<li class="${index === stage ? 'active' : ''}" ${index === stage ? 'aria-current="step"' : ''}>
        ${available ? link(editorRoutes[index] + '/' + draft.id, label, 'step-link') : `<div class="step-link">${label}</div>`}</li>`;
    }).join('')}</ol></nav>
    ${stage ? `<p class="editor-context">${escape(draft.title)}</p>` : ''}
    ${[information, spaces, connections, publication][stage]()}
    ${stage ? `<div class="form-actions">${link(editorRoutes[stage - 1] + '/' + draft.id, '← Anterior', 'button secondary')}
      ${stage === 3 ? link('recorridos', 'Mis recorridos', 'button secondary') : button('next', 'Siguiente →', 'primary')}</div>` : ''}
  </main>`;
}

function spaceStrip(tour, id, action) {
  return `<div class="space-strip" aria-label="Espacios del recorrido">${tour.spaces.map(space =>
    `<button type="button" data-action="${action}" data-value="${space.id}" aria-pressed="${space.id === id}">
      ${spaceThumbnail(space)}<span>${escape(space.name)}</span>
    </button>`).join('')}</div>`;
}

function spatialScreen(tour, space) {
  const source = tour.publicKey ? 'fuente-publica/' + tour.publicKey : 'fuente/' + tour.id;
  return `<main class="viewer-frame" id="viewer-frame">
    <div class="viewer-heading"><div><h1>${escape(tour.title)}</h1><span>${escape(space.name)} · 3D</span></div>
      <div class="actions">
        ${tour.publicKey ? '' : link('espacios/' + tour.id, 'Editar espacios', 'button glass')}
        ${space.scene3d ? button('fullscreen', '⛶ <span class="sr-only">Pantalla completa</span>', 'glass') : ''}
      </div></div>
    ${space.scene3d ? `<div class="spatial-stage" id="spatial-stage">
      <canvas tabindex="0" aria-label="Escena 3D. Arrastra para mirar. Usa las flechas para moverte."></canvas>
      <p class="spatial-status" role="status" data-spatial-status>Cargando escena 3D…</p>
      <div class="spatial-controls" data-spatial-controls hidden>
        <div class="spatial-joystick" data-joystick aria-hidden="true"><span></span></div>
        <div class="spatial-actions">
          <button type="button" class="button glass" data-direction="rise">Subir</button>
          <button type="button" class="button glass" data-direction="fall">Bajar</button>
          <button type="button" class="button glass" data-direction="roll-left" aria-label="Inclinar a la izquierda">↶</button>
          <button type="button" class="button glass" data-direction="roll-right" aria-label="Inclinar a la derecha">↷</button>
          <button type="button" class="button glass" data-spatial-reset>Volver al inicio</button>
        </div>
      </div>
    </div>` : `<div class="spatial-pending">
      <h2>Reconstrucción 3D pendiente</h2>
      <p>Procesa el vídeo fuente externamente y adjunta la escena resultante a este espacio.</p>
    </div>`}
    <div class="viewer-controls">
      ${button('map', '▥ Mapa', 'glass')}
      ${button('show-spaces', '▦ Espacios', 'glass')}
      ${space.video || space.videoUrl ? link(source + '/' + space.id, 'Ver vídeo fuente', 'button glass') : ''}
      ${tour.publicKey && space.scene3d ? button('share', 'Compartir enlace', 'glass') : ''}
    </div>
    <div id="viewer-spaces" hidden>${spaceStrip(tour, space.id, 'open-space')}</div>
  </main>`;
}

function tourViewer(tour, space) {
  return `<main class="viewer-frame" id="viewer-frame">
    <div class="viewer-heading"><div><h1>${escape(tour.title)}</h1><span>${escape(space.name)} · 360°</span></div>
      <div class="actions">${tour.publicKey ? '' : link('espacios/' + tour.id, 'Editar espacios', 'button glass')}
      ${button('fullscreen', '⛶ <span class="sr-only">Pantalla completa</span>', 'glass')}</div></div>
    <div id="panorama" class="panorama" aria-label="Panorámica de ${escape(space.name)}"></div>
    <div class="viewer-controls">
      ${space.video || space.videoUrl ? button('toggle-video', '▶ Reproducir vídeo', 'glass') : ''}
      ${button('map', '▥ Mapa', 'glass')}${button('show-spaces', '▦ Espacios', 'glass')}
      ${button('previous-space', '← <span class="sr-only">Espacio anterior</span>', 'glass')}
      ${button('next-space', '→ <span class="sr-only">Espacio siguiente</span>', 'glass')}
      ${button('zoom-in', '＋ <span class="sr-only">Acercar</span>', 'glass')}
      ${button('zoom-out', '− <span class="sr-only">Alejar</span>', 'glass')}
      ${tour.publicKey ? button('share', 'Compartir enlace', 'glass') : ''}
    </div>
    ${space.video || space.videoUrl ? timeline(space, false) : ''}
    <div id="viewer-spaces" hidden>${spaceStrip(tour, space.id, 'open-space')}</div>
  </main>`;
}

function map(tour, space) {
  const columns = Math.min(4, Math.ceil(Math.sqrt(tour.spaces.length)));
  const positions = new Map(tour.spaces.map((item, index) => [item.id, {
    x: 82 + (index % columns) * 144, y: 66 + Math.floor(index / columns) * 126,
  }]));
  const edges = tour.spaces.flatMap(item => item.links.map(point => {
    const from = positions.get(item.id);
    const to = positions.get(point.target);
    if (!to) return '';
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    return `<span class="edge" style="left:${from.x}px;top:${from.y}px;width:${length}px;transform:rotate(${angle}rad)"></span>`;
  })).join('');
  return `<main class="panel"><div class="heading"><h1>Mapa del recorrido: ${escape(tour.title)}</h1>
    ${button('open-space', 'Volver al visor', 'secondary', space.id)}</div>
    <p class="muted">Selecciona un espacio para abrirlo en el visor.</p>
    <div class="map-layout"><ul>${tour.spaces.map(item => `<li>${button('open-space', escape(item.name), item.id === space.id ? 'primary' : 'secondary', item.id)}</li>`).join('')}</ul>
    <div class="map-scroll"><div class="diagram" style="width:${columns * 144 + 20}px;height:${Math.ceil(tour.spaces.length / columns) * 126 + 15}px">
      ${edges}${tour.spaces.map(item => {
        const { x, y } = positions.get(item.id);
        return `<button type="button" class="node ${item.id === space.id ? 'current' : ''}" style="left:${x}px;top:${y}px"
          data-action="open-space" data-value="${item.id}">${spaceThumbnail(item)}<span>${escape(item.name)}</span></button>`;
      }).join('')}</div></div></div></main>`;
}

function help() {
  return `<main class="panel"><h1>Ayuda y configuración</h1><div class="help-layout">
    <nav aria-label="Secciones de ayuda">${link('ayuda', 'Guía rápida', 'button secondary')}${link('ayuda/controles', 'Controles 360°', 'button secondary')}${link('ayuda/configuracion', 'Configuración', 'button secondary')}</nav>
    <div class="help-content">${{
      controles: '<h2>Controles 360°</h2><p>Arrastra para mirar alrededor con el mouse o con un dedo. Usa la rueda, un gesto de pellizco o los botones de zoom para acercar y alejar. Con el panorama enfocado puedes usar las flechas del teclado.</p><p>Selecciona los puntos azules para pasar a otro espacio. También puedes usar las flechas de navegación, el mapa y la lista de espacios.</p>',
      configuracion: '<h2>Configuración</h2><label for="language">Idioma</label><select id="language"><option>Español</option></select><h3>Instalación</h3><p>En Chrome o Edge, usa Instalar desde el menú del navegador. En iPhone, abre Safari y elige Compartir → Añadir a pantalla de inicio.</p><h3>Almacenamiento local</h3><p>Exporta tus recorridos desde Mis recorridos antes de borrar los datos del navegador o cambiar de dispositivo.</p>',
    }[routeParts()[1]] || '<h2>Guía rápida</h2><ol><li>Crea un recorrido y elige una categoría.</li><li>Exporta el vídeo de Insta360 como MP4 360° equirectangular 2:1.</li><li>Sube los vídeos 360° y asigna un nombre a cada espacio.</li><li>Conecta los espacios mediante puntos interactivos.</li><li>Publica localmente o exporta un archivo para compartir.</li></ol>'}</div>
    </div></main>`;
}

function routeParts() {
  return (location.hash.slice(1) || 'inicio').split('/');
}

function cleanViewer() {
  disposeSpatial?.();
  disposeSpatial = undefined;
  viewer?.destroy();
  viewer = undefined;
  if (panoramaVideo) releaseVideo(panoramaVideo);
  panoramaVideo = undefined;
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
}

function showPanorama(tour, space, editing = false, startTime = 0) {
  if (!space.video && !space.videoUrl) {
    mountPanorama(tour, space, imageUrl(space.image), editing);
    return;
  }

  const video = videoSource(space.videoUrl || imageUrl(space.video), 'auto');
  panoramaVideo = video;
  const container = document.querySelector('#panorama');
  const message = document.createElement('p');
  message.className = 'video-loading';
  message.textContent = 'Cargando vídeo 360°…';
  container.append(message);
  const initialize = () => {
    if (panoramaVideo !== video || viewer) return;
    message.remove();
    video.width = video.videoWidth;
    video.height = video.videoHeight;
    mountPanorama(tour, space, video, editing);
    viewer?.setUpdate(!video.paused);
    video.className = 'panorama-source';
    video.setAttribute('aria-hidden', 'true');
    container.append(video);
  };
  video.addEventListener('loadedmetadata', () => {
    const slider = document.querySelector('#video-time');
    slider.max = video.duration;
    slider.disabled = false;
    if (startTime > 0) video.currentTime = Math.min(startTime, video.duration);
  }, { once: true });
  video.addEventListener('loadeddata', initialize, { once: true });
  for (const event of ['timeupdate', 'seeked']) {
    video.addEventListener(event, () => {
      if (panoramaVideo !== video) return;
      document.querySelector('#video-time').value = video.currentTime;
      document.querySelector('#video-elapsed').value = videoTimeLabel(Math.floor(video.currentTime));
      if (event === 'seeked') viewer?.setUpdate(!video.paused);
    });
  }
  video.addEventListener('error', () => {
    if (panoramaVideo !== video) return;
    message.textContent = 'No se pudo reproducir este vídeo. Prueba una exportación MP4 en H.264.';
    container.append(message);
  });
  for (const event of ['play', 'pause', 'ended']) {
    video.addEventListener(event, () => {
      if (panoramaVideo !== video) return;
      const playing = !video.paused && !video.ended;
      viewer?.setUpdate(playing);
      const toggle = document.querySelector('[data-action="toggle-video"]');
      if (toggle) toggle.textContent = playing ? '⏸ Pausar vídeo' : '▶ Reproducir vídeo';
    });
  }
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) initialize();
}

function mountPanorama(tour, space, source, editing) {
  if (!window.pannellum) {
    document.querySelector('#panorama').textContent = 'No se pudo cargar el visor 360°.';
    return;
  }
  const hotspots = space.links.filter(point => tour.spaces.some(item => item.id === point.target));
  viewer = window.pannellum.viewer('panorama', {
    type: 'equirectangular',
    panorama: source,
    dynamic: Boolean(space.video || space.videoUrl),
    dynamicUpdate: Boolean(space.video || space.videoUrl),
    autoLoad: true,
    showFullscreenCtrl: false,
    showZoomCtrl: editing,
    hfov: initialZoom,
    hotSpots: hotspots.map(point => ({
      pitch: point.pitch,
      yaw: point.yaw,
      type: 'info',
      cssClass: 'tour-hotspot',
      createTooltipFunc(element) {
        const control = document.createElement('button');
        control.type = 'button';
        control.textContent = editing ? '●' : '↑';
        control.setAttribute('aria-label', tour.spaces.find(item => item.id === point.target).name);
        control.title = control.getAttribute('aria-label');
        element.append(control);
      },
      clickHandlerFunc(event) {
        event.stopPropagation();
        if (editing) {
          selectedLink = point.id;
          render();
        } else {
          goToSpace(point.target, true, point.targetTime);
        }
      },
    })),
  });
  if (!editing) {
    const arrival = () => document.querySelector('#panorama')?.classList.add('panorama-arrival');
    if (viewer.isLoaded()) arrival();
    else viewer.on('load', arrival);
  }
  if (editing) {
    let pointerStart;
    let pointerEnd;
    const container = viewer.getContainer();
    container.addEventListener('pointerdown', event => { pointerStart = [event.clientX, event.clientY]; });
    container.addEventListener('pointerup', event => { pointerEnd = [event.clientX, event.clientY]; });
    container.addEventListener('click', event => {
      if (!placing || !viewer?.isLoaded() || !pointerStart || !pointerEnd || event.target.closest('button, .pnlm-controls-container')
          || Math.hypot(pointerEnd[0] - pointerStart[0], pointerEnd[1] - pointerStart[1]) > 6) return;
      const [pitch, yaw] = viewer.mouseEventToCoords(event);
      const target = document.querySelector('#target').value;
      const targetTime = Number(document.querySelector('#target-time').value);
      perform(async () => {
        await changeDraft(updated => {
          const current = updated.spaces.find(item => item.id === space.id);
          const point = current.links.find(item => item.id === selectedLink);
          if (point) Object.assign(point, { pitch, yaw, target, targetTime });
          else current.links.push({ id: crypto.randomUUID(), pitch, yaw, target, targetTime });
        });
        placing = false;
        render();
      });
    });
  }
}

function render() {
  cleanViewer();
  const [screen, id, spaceId, time] = routeParts();
  let content;
  let panorama;
  let spatial;
  let nav = screen;
  if (screen === 'inicio') content = home();
  if (screen === 'recorridos' || screen === 'explorar') content = listing(screen === 'recorridos', id);
  if (screen === 'ayuda') content = help();
  if (editorRoutes.includes(screen) && !draft) {
    content = '<main class="panel"><h1>Recorrido no disponible</h1><p>Selecciona un recorrido guardado en este navegador.</p>'
      + link('recorridos', 'Mis recorridos', 'button secondary') + '</main>';
  }
  if ((screen === 'crear' || editorRoutes.includes(screen)) && draft) {
    nav = 'recorridos';
    content = wizard();
    if (stage === 2 && selectedSpace) panorama = [draft, draft.spaces.find(item => item.id === selectedSpace), true];
  }
  if (['ver', 'mapa', 'publico', 'mapa-publico', 'fuente', 'fuente-publica'].includes(screen)) {
    const publicRoute = ['publico', 'mapa-publico', 'fuente-publica'].includes(screen);
    const tour = publicRoute ? catalog.find(item => item.publicKey === id) : tours.find(item => item.id === id);
    const space = tour?.spaces.find(item => item.id === spaceId) || tour?.spaces[0];
    if (space) {
      activeTour = tour;
      selectedSpace = space.id;
      if (screen.startsWith('mapa')) content = map(tour, space);
      else if (!screen.startsWith('fuente') && (space.scene3d || space.video || space.videoUrl)) {
        content = spatialScreen(tour, space);
        spatial = space.scene3d;
      } else if (space.image || space.video || space.videoUrl) {
        content = tourViewer(tour, space);
        panorama = [tour, space, false, Number(time) || 0];
      } else content = spatialScreen(tour, space);
    } else {
      content = '<main class="panel"><h1>Recorrido no disponible</h1><p>Abre un recorrido del catálogo o importa su archivo en Mis recorridos.</p>' + link('recorridos', 'Mis recorridos') + '</main>';
    }
  }
  const frame = document.querySelector('#viewer-frame');
  const keepFrame = (spatial || panorama && !panorama[2]) && frame
    && (document.fullscreenElement === frame || frame.classList.contains('immersive'));
  if (keepFrame) {
    const template = document.createElement('template');
    template.innerHTML = content;
    frame.replaceChildren(...template.content.firstElementChild.childNodes);
  } else {
    app.innerHTML = header(nav) + (content || home());
  }
  if (panorama) showPanorama(...panorama);
  if (spatial) {
    const root = document.querySelector('#spatial-stage');
    const source = { url: imageUrl(spatial.file), filename: spatial.filename };
    import('./spatial.js').then(({ mountSpatial }) => {
      if (root.isConnected) disposeSpatial = mountSpatial(root, source);
    }).catch(error => {
      root.querySelector('[data-spatial-status]').textContent = 'No se pudo iniciar el visor 3D.';
      console.error(error);
    });
  }
  applyFilters();
}

function applyFilters() {
  const search = document.querySelector('#search');
  if (!search) return;
  const category = document.querySelector('#filter').value;
  const query = search.value.trim().toLowerCase();
  const cards = [...document.querySelectorAll('.card')];
  for (const item of cards) item.hidden = !item.dataset.title.includes(query) || Boolean(category && category !== item.dataset.category);
  document.querySelector('#empty').hidden = cards.some(item => !item.hidden);
}

function onRoute() {
  const [screen, id] = routeParts();
  const key = `${screen}/${id || ''}`;
  if (key !== onRoute.key) {
    if (screen === 'crear') draft = newTour();
    if (editorRoutes.includes(screen)) {
      const tour = tours.find(item => item.id === id);
      draft = tour && structuredClone(tour);
      if (draft && editorRoutes.indexOf(screen) > 1 && !draft.spaces.length) {
        location.replace('#espacios/' + id);
        return;
      }
    }
    if (screen === 'crear' || editorRoutes.includes(screen)) {
      stage = screen === 'crear' ? 0 : editorRoutes.indexOf(screen);
      selectedSpace = undefined;
      selectedLink = undefined;
      placing = false;
    }
    if (!['ver', 'publico', 'mapa', 'mapa-publico'].includes(screen) || activeTour?.id !== id && activeTour?.publicKey !== id) {
      history = [];
    }
    onRoute.key = key;
  }
  render();
}

async function save(tour) {
  await toursRepository.save(tour);
  const index = tours.findIndex(item => item.id === tour.id);
  if (index < 0) tours.unshift(structuredClone(tour));
  else tours[index] = structuredClone(tour);
}

async function changeDraft(update, original = draft) {
  const updated = structuredClone(original);
  update(updated);
  await save(updated);
  if (draft?.id === updated.id) draft = updated;
}

async function validateImage(file, panorama) {
  if (!imageTypes.includes(file.type)) throw new Error(`${file.name}: usa JPEG, PNG o WebP.`);
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`${file.name}: no se pudo leer la imagen.`); });
  try {
    if (panorama && !panoramaDimensionsAreValid(bitmap.width, bitmap.height)) {
      throw new Error(`${file.name}: se requiere un panorama 2:1 de al menos 512 px de ancho.`);
    }
  } finally {
    bitmap.close();
  }
}

function perform(operation) {
  if (busy) return;
  busy = true;
  Promise.resolve().then(operation).catch(error => {
    console.error(error);
    announce(error.name === 'QuotaExceededError' ? 'El navegador se quedó sin espacio. Exporta o elimina recorridos para liberar almacenamiento.' : error.message || 'No se pudo completar la operación.');
  }).finally(() => { busy = false; });
}

function goToSpace(id, record = true, time = 0) {
  if (!activeTour?.spaces.some(item => item.id === id)) return;
  if (record && selectedSpace && selectedSpace !== id) history.push({ id: selectedSpace, time: panoramaVideo?.currentTime || 0 });
  const sourceMode = routeParts()[0].startsWith('fuente');
  const route = activeTour.publicKey
    ? (sourceMode ? 'fuente-publica/' : 'publico/') + activeTour.publicKey
    : (sourceMode ? 'fuente/' : 'ver/') + activeTour.id;
  location.hash = `${route}/${id}${time > 0 ? `/${time.toFixed(2)}` : ''}`;
}

function moveSpace(offset) {
  if (offset < 0 && history.length) {
    const previous = history.pop();
    goToSpace(previous.id, false, previous.time);
    return;
  }
  const index = activeTour.spaces.findIndex(item => item.id === selectedSpace);
  const next = activeTour.spaces[(index + offset + activeTour.spaces.length) % activeTour.spaces.length];
  goToSpace(next.id, offset > 0);
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

app.addEventListener('submit', event => {
  if (event.target.id !== 'information') return;
  event.preventDefault();
  const form = new FormData(event.target);
  perform(async () => {
    const title = form.get('title').trim();
    if (!title) throw new Error('Escribe el título del recorrido.');
    const file = form.get('cover');
    if (file.size) await validateImage(file, false);
    await changeDraft(updated => {
      Object.assign(updated, { title, description: form.get('description').trim(), category: form.get('category') });
      if (file.size) updated.cover = file;
    });
    location.hash = 'espacios/' + draft.id;
  });
});

app.addEventListener('input', event => {
  if (event.target.id === 'video-time' && panoramaVideo) seekVideo(Number(event.target.value));
  else applyFilters();
});
app.addEventListener('change', event => {
  const input = event.target;
  if (input.id === 'spatial-file' && input.files.length && spatialRequest) perform(async () => {
    const { tour, id } = spatialRequest;
    spatialRequest = undefined;
    const file = input.files[0];
    input.value = '';
    if (!spatialFormat(file.name) || !file.size) throw new Error('Selecciona una escena GLB o Gaussian Splat PLY, SPZ o SPLAT.');
    await changeDraft(updated => {
      const space = updated.spaces.find(item => item.id === id);
      space.scene3d = { filename: file.name, file };
    }, tour);
    if (routeParts()[0] === 'espacios' && draft?.id === tour.id) render();
    announce('Escena adjuntada. Abre Explorar espacio para comprobarla.');
  });
  if (input.id === 'video-points' && input.value) seekVideo(Number(input.value));
  if (input.id === 'target') {
    const space = draft.spaces.find(item => item.id === input.value);
    document.querySelector('#target-time').innerHTML = destinationTimes(space);
  }
  if (input.id === 'connection') {
    selectedLink = input.value;
    placing = false;
    render();
  }
  if (['panoramas', 'panoramas-videos'].includes(input.id)) perform(async () => {
    const target = draft;
    const isVideo = input.id === 'panoramas-videos';
    const errors = [];
    const valid = [];
    for (const file of input.files) {
      try {
        let media;
        let videoMetadata;
        if (isVideo) {
          if (!/\.mp4$/i.test(file.name)) throw new Error(`${file.name}: selecciona un vídeo MP4.`);
          media = file.type === 'video/mp4' ? file : new File([file], file.name, { type: 'video/mp4' });
          videoMetadata = await validateVideo(media);
        } else {
          media = file;
          await validateImage(media, true);
        }
        valid.push({ id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ''), filename: file.name,
          [isVideo ? 'video' : 'image']: media, ...(videoMetadata && { videoMetadata }), links: [] });
      } catch (error) {
        errors.push(error.message);
      }
    }
    if (valid.length) {
      await changeDraft(updated => updated.spaces.push(...valid), target);
    }
    if (location.hash === '#espacios/' + target.id) render();
    announce([valid.length ? `${valid.length} espacios agregados.` : '', ...errors].filter(Boolean).join(' '));
  });
  if (input.id === 'import-file' && input.files.length) perform(async () => {
    const tour = importTour(JSON.parse(await input.files[0].text()));
    for (const space of tour.spaces) {
      const media = space.video || space.image;
      const file = new File([media], space.filename || space.name, { type: media.type });
      if (space.video) space.videoMetadata = await validateVideo(file);
      else await validateImage(file, true);
    }
    await save(tour);
    render();
    announce('Recorrido importado.');
  });
});

function seekVideo(time) {
  if (!panoramaVideo || !Number.isFinite(panoramaVideo.duration)) return;
  panoramaVideo.currentTime = Math.min(Math.max(0, time), panoramaVideo.duration);
}

function moveVideoPoint(direction) {
  if (!panoramaVideo) return;
  const space = (stage === 2 && routeParts()[0] === 'conexiones' ? draft : activeTour)
    .spaces.find(item => item.id === selectedSpace);
  const points = space.points?.length ? space.points : generateVideoPoints(panoramaVideo.duration);
  const time = adjacentVideoPoint(points, panoramaVideo.currentTime, direction);
  if (time === undefined) return;
  seekVideo(time);
  const select = document.querySelector('#video-points');
  if (space.points?.length) select.value = String(time);
}

async function saveVideoPoints(update, selected) {
  await changeDraft(updated => {
    const space = updated.spaces.find(item => item.id === selectedSpace);
    space.points = normalizeVideoPoints(update(space.points || []));
  });
  const space = draft.spaces.find(item => item.id === selectedSpace);
  const select = document.querySelector('#video-points');
  if (!select || !space) return;
  select.innerHTML = '<option value="">Ir a un punto…</option>' + videoPointOptions(space);
  if (selected !== undefined) select.value = String(selected);
}

const actions = {
  'previous-point': () => moveVideoPoint(-1),
  'next-point': () => moveVideoPoint(1),
  async 'generate-points'() {
    const points = generateVideoPoints(panoramaVideo?.duration);
    if (!points.length) throw new Error('Espera a que cargue el vídeo.');
    await saveVideoPoints(current => [...current, ...points]);
    announce(`${points.length} posiciones calculadas a intervalos regulares.`);
  },
  async 'add-video-point'() {
    if (!Number.isFinite(panoramaVideo?.duration)) throw new Error('Espera a que cargue el vídeo.');
    const time = Math.round(panoramaVideo.currentTime * 100) / 100;
    await saveVideoPoints(current => [...current, time], time);
    announce('Punto guardado.');
  },
  async 'remove-video-point'() {
    const selected = document.querySelector('#video-points').value;
    if (selected === '') throw new Error('Selecciona un punto para eliminarlo.');
    await saveVideoPoints(current => current.filter(point => point !== Number(selected)));
  },
  import: () => document.querySelector('#import-file').click(),
  upload: () => document.querySelector('#panoramas-videos').click(),
  'attach-spatial'(id) {
    spatialRequest = { tour: draft, id };
    document.querySelector('#spatial-file').click();
  },
  'source-preview'(id) { location.hash = `fuente/${draft.id}/${id}`; },
  'upload-image': () => document.querySelector('#panoramas').click(),
  'download-video'(id) {
    const space = draft.spaces.find(item => item.id === id);
    download(space.video, space.filename || 'video-360.mp4');
  },
  async 'toggle-video'() {
    const video = panoramaVideo;
    if (!video) return;
    if (!video.paused) video.pause();
    else await video.play();
  },
  async duplicate(id) {
    await save(duplicateTour(tours.find(item => item.id === id)));
    render();
    announce('Recorrido duplicado.');
  },
  async remove(id) {
    if (!confirm('¿Eliminar este recorrido y sus espacios de este navegador?')) return;
    await toursRepository.remove(id);
    tours = tours.filter(item => item.id !== id);
    render();
    announce('Recorrido eliminado.');
  },
  async 'export-public'() {
    const bundle = await exportTour(draft, { separateVideos: true });
    const name = draft.title.replace(/[^\p{L}\p{N} -]/gu, '_');
    download(new Blob([JSON.stringify(bundle)], { type: 'application/json' }), `${name}.publicacion.json`);
    announce('Ficha exportada. Guarda los MP4 por separado para publicar.');
  },
  async export(id) {
    const tour = tours.find(item => item.id === id);
    let bundle;
    try {
      bundle = JSON.stringify(await exportTour(tour));
    } catch (error) {
      if (!tour.spaces.some(space => space.video || space.scene3d)) throw error;
      throw new Error('No se pudo exportar el recorrido completo. Conserva por separado los MP4 originales y las escenas 3D.');
    }
    download(new Blob([bundle], { type: 'application/json' }), `${tour.title.replace(/[^\p{L}\p{N} -]/gu, '_')}.virtualtours.json`);
  },
  next() {
    if (!draft.spaces.length) throw new Error('Agrega al menos un espacio 360° para continuar.');
    location.hash = editorRoutes[stage + 1] + '/' + draft.id;
  },
  'select-space'(id) { selectedSpace = id; selectedLink = undefined; placing = false; render(); },
  preview(id) { location.hash = `ver/${draft.id}/${id}`; },
  async rename(id) {
    const space = draft.spaces.find(item => item.id === id);
    const name = prompt('Nombre del espacio', space.name)?.trim();
    if (!name) return;
    await changeDraft(updated => { updated.spaces.find(item => item.id === id).name = name.slice(0, 120); });
    render();
  },
  async 'remove-space'(id) {
    if (!confirm('¿Eliminar este espacio y sus conexiones?')) return;
    await changeDraft(updated => {
      removeSpace(updated, id);
      if (!updated.spaces.length) updated.published = false;
    });
    render();
  },
  async reorder(id, offset) {
    await changeDraft(updated => {
      const index = updated.spaces.findIndex(item => item.id === id);
      const [space] = updated.spaces.splice(index, 1);
      updated.spaces.splice(index + offset, 0, space);
    });
    render();
  },
  up: id => actions.reorder(id, -1),
  down: id => actions.reorder(id, 1),
  place() {
    placing = true;
    document.querySelector('#panorama').classList.add('placing');
    announce('Toca o haz clic donde quieras colocar el punto.');
  },
  async 'save-target'() {
    const target = document.querySelector('#target').value;
    const targetTime = Number(document.querySelector('#target-time').value);
    await changeDraft(updated => {
      const point = updated.spaces.find(item => item.id === selectedSpace).links.find(item => item.id === selectedLink);
      Object.assign(point, { target, targetTime });
    });
    placing = false;
    render();
  },
  async 'delete-link'() {
    await changeDraft(updated => {
      const space = updated.spaces.find(item => item.id === selectedSpace);
      space.links = space.links.filter(item => item.id !== selectedLink);
    });
    selectedLink = undefined;
    placing = false;
    render();
  },
  async publish() {
    await changeDraft(updated => { updated.published = !updated.published; });
    render();
    announce(draft.published ? 'Publicado en Explorar en este navegador.' : 'Retirado de Explorar.');
  },
  map() {
    const route = activeTour.publicKey ? 'mapa-publico/' + activeTour.publicKey : 'mapa/' + activeTour.id;
    location.hash = `${route}/${selectedSpace}`;
  },
  'show-spaces'() {
    const panel = document.querySelector('#viewer-spaces');
    panel.hidden = !panel.hidden;
  },
  'open-space': goToSpace,
  'previous-space': () => moveSpace(-1),
  'next-space': () => moveSpace(1),
  'zoom-in': () => viewer?.setHfov(viewer.getHfov() - 12),
  'zoom-out': () => viewer?.setHfov(viewer.getHfov() + 12),
  async fullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      const frame = document.querySelector('#viewer-frame');
      if (frame.requestFullscreen && document.fullscreenEnabled) await frame.requestFullscreen();
      else {
        frame.classList.toggle('immersive');
        viewer?.resize();
      }
    }
  },
  async share() {
    const url = new URL(location.href);
    if (panoramaVideo) url.hash = `fuente-publica/${activeTour.publicKey}/${selectedSpace}/${panoramaVideo.currentTime.toFixed(2)}`;
    await navigator.clipboard.writeText(url.href);
    announce('Enlace copiado.');
  },
};

app.addEventListener('click', event => {
  const target = event.target.closest('button[data-action]');
  const action = actions[target?.dataset.action];
  if (!action) return;
  if (['import', 'upload', 'upload-image', 'attach-spatial'].includes(target.dataset.action)) action(target.dataset.value);
  else perform(() => action(target.dataset.value));
});

document.addEventListener('fullscreenchange', () => viewer?.resize());

try {
  tours = await toursRepository.list();
} catch (error) {
  announce('El navegador bloqueó el almacenamiento local.');
  console.error(error);
}
try {
  catalog = await readPublicCatalog();
} catch (error) {
  console.error('No se pudo cargar el catálogo.', error);
}
window.addEventListener('hashchange', onRoute);
onRoute();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.error);
