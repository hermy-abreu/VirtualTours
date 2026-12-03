import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, join } from 'node:path';
import { importTour } from '../src/tour.js';
import { resolveCatalogVideo } from '../src/public-catalog.js';

const [key, file, videos] = process.argv.slice(2);
if (!key || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key) || !file) {
  throw new Error('Uso: npm run catalogo -- clave ruta/al/recorrido.json [carpeta-con-mp4]');
}
const tour = JSON.parse(await readFile(file, 'utf8'));
const validated = importTour(tour, { preserveSpaceIds: true, resolveVideo: space => {
  if (!videos || typeof space.videoFile !== 'string' || basename(space.videoFile) !== space.videoFile
      || !/\.mp4$/i.test(space.videoFile) || space.videoFile.includes('\\')) {
    throw new Error('La ficha necesita nombres MP4 y una carpeta con los originales.');
  }
  return space.videoFile;
} });
if (!validated.spaces.length) throw new Error('El recorrido público necesita al menos un espacio.');

const entries = JSON.parse(await readFile('catalog.json', 'utf8'));
const names = new Set();
const inputs = new Map();
for (const space of validated.spaces) {
  if (!space.videoUrl) continue;
  if (names.has(space.videoUrl)) throw new Error('Usa un nombre de archivo distinto para cada vídeo de la ficha.');
  names.add(space.videoUrl);
  const path = join(videos, space.videoUrl);
  if (!(await stat(path)).isFile()) throw new Error(`No se encontró el MP4 ${space.videoUrl}.`);
  inputs.set(space.id, path);
}

const spaces = [];
for (const space of validated.spaces) {
  const original = tour.spaces.find(item => item.id === space.id);
  if (!space.video && !space.videoUrl) {
    spaces.push(original);
    continue;
  }
  const hash = createHash('sha256');
  const input = inputs.get(space.id);
  const bytes = input ? null : Buffer.from(await space.video.arrayBuffer());
  if (input) {
    for await (const chunk of createReadStream(input)) hash.update(chunk);
  } else hash.update(bytes);
  await mkdir('media', { recursive: true });
  const path = `media/${hash.digest('hex')}.mp4`;
  if (input) await copyFile(input, path);
  else await writeFile(path, bytes);
  const { video, videoFile, ...metadata } = original;
  spaces.push({ ...metadata, videoUrl: path });
}

const publicTour = { ...tour, spaces, version: 3, published: true };
importTour(publicTour, { preserveSpaceIds: true, resolveVideo: resolveCatalogVideo });
const index = entries.findIndex(entry => entry.key === key);
const entry = { key, tour: publicTour };
if (index < 0) entries.push(entry);
else entries[index] = entry;
await writeFile('catalog.json.tmp', JSON.stringify(entries, null, 2) + '\n');
await rename('catalog.json.tmp', 'catalog.json');
console.log(`Ruta pública después del despliegue: #publico/${key}`);
