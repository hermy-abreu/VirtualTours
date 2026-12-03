import { panoramaDimensionsAreValid } from './tour.js';

export function videoSource(url, preload) {
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = preload;
  video.src = url;
  return video;
}

export function releaseVideo(video) {
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.remove();
}

export async function validateVideo(file) {
  const url = URL.createObjectURL(file);
  const video = videoSource(url, 'metadata');
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${file.name}: no se pudo leer el vídeo a tiempo.`)), 15000);
      video.addEventListener('loadedmetadata', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      video.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`${file.name}: no se pudo leer el MP4. Prueba una exportación en H.264.`));
      }, { once: true });
    });
    if (!panoramaDimensionsAreValid(video.videoWidth, video.videoHeight)) {
      throw new Error(`${file.name}: se requiere un vídeo 360° equirectangular 2:1 de al menos 512 px de ancho.`);
    }
    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error(`${file.name}: no se pudo determinar la duración del vídeo.`);
    }
    return { width: video.videoWidth, height: video.videoHeight, duration: video.duration };
  } finally {
    releaseVideo(video);
    URL.revokeObjectURL(url);
  }
}


export async function validateProcessedVideo(original, processed) {
  const [source, result] = await Promise.all([validateVideo(original), validateVideo(processed)]);
  if (source.width !== result.width || source.height !== result.height || Math.abs(source.duration - result.duration) > 0.15) {
    throw new Error('La copia procesada debe conservar las dimensiones y duración del original.');
  }
}
