import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { panoramaDimensionsAreValid } from '../src/tour.js';

const [input, output, fpsValue = '2', yawValue = '0'] = process.argv.slice(2);
const fps = Number(fpsValue);
const yaw = Number(yawValue);
if (!input || !output || !Number.isFinite(fps) || fps <= 0 || fps > 10
    || !Number.isFinite(yaw) || Math.abs(yaw) > 180) {
  throw new Error('Uso: npm run reconstruccion:preparar -- ./fuente.mp4 ./trabajo [fps: 0–10] [yaw: -180–180]');
}
const source = resolve(input);
const workspace = resolve(output);
const size = 1600;
const hfov = 100;
const { streams } = JSON.parse(execFileSync('ffprobe', [
  '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
  '-of', 'json', '-i', source,
], { encoding: 'utf8' }));
if (!panoramaDimensionsAreValid(streams?.[0]?.width, streams?.[0]?.height)) {
  throw new Error('Usa un vídeo 360° equirectangular 2:1.');
}

await mkdir(workspace);
const images = join(workspace, 'images');
await mkdir(images);
const filter = `fps=${fps},v360=input=equirect:output=flat:yaw=${yaw}:h_fov=${hfov}:v_fov=${hfov}:w=${size}:h=${size}`;
const operation = spawnSync('ffmpeg', [
  '-nostdin', '-v', 'error', '-n', '-i', source, '-vf', filter, '-an', '-start_number', '0',
  join(images, '%06d.png'),
], { stdio: 'inherit' });
if (operation.error) throw operation.error;
if (operation.status !== 0) throw new Error('FFmpeg no pudo preparar las imágenes.');
const frames = (await readdir(images)).sort();
if (!frames.length) throw new Error('El vídeo no produjo imágenes a esa frecuencia.');
const focal = size / (2 * Math.tan(hfov * Math.PI / 360));
await writeFile(join(workspace, 'capture.json'), JSON.stringify({
  source: basename(source), projection: 'pinhole', cameraModel: 'PINHOLE',
  cameraParams: [focal, focal, size / 2, size / 2], width: size, height: size,
  framesPerSecond: fps, yawDegrees: yaw, images: frames.map(name => 'images/' + name),
}, null, 2) + '\n', { flag: 'wx' });
console.log(`${frames.length} imágenes preparadas. Intrínsecos PINHOLE: ${focal},${focal},${size / 2},${size / 2}`);
