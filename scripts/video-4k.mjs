import { execFileSync, spawnSync } from 'node:child_process';
import { extname } from 'node:path';
import { panoramaDimensionsAreValid } from '../src/tour.js';

const [source, output] = process.argv.slice(2);
if (!source || !output || extname(output).toLowerCase() !== '.mp4') {
  throw new Error('Uso: npm run video:4k -- ./original.mp4 ./salida-4k.mp4');
}
const probe = JSON.parse(execFileSync('ffprobe', [
  '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
  '-of', 'json', '-i', source,
], { encoding: 'utf8' }));
const { width, height } = probe.streams[0] ?? {};
if (!panoramaDimensionsAreValid(width, height) || width < 4096 || height < 2048) {
  throw new Error('Para exportar a 4096 × 2048, usa un panorama 2:1 de esa resolución o mayor.');
}

const result = spawnSync('ffmpeg', [
  '-nostdin', '-n', '-i', source, '-map', '0:v:0', '-map', '0:a:0?',
  '-vf', 'scale=4096:2048:flags=lanczos,setsar=1', '-c:v', 'libx264', '-preset', 'slow',
  '-crf', '16', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
  '-movflags', '+faststart', output,
], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
