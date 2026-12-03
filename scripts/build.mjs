import { access, cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/vendor', { recursive: true });
for (const path of ['index.html', 'manifest.webmanifest', 'catalog.json', 'assets', 'src']) {
  await cp(path, join('dist', path), { recursive: true });
}
for (const path of ['pannellum.js', 'pannellum.css']) {
  await cp(join('node_modules/pannellum/build', path), join('dist/vendor', path));
}
await cp('node_modules/pannellum/COPYING', 'dist/vendor/LICENSE.txt');

for (const path of ['three.module.min.js', 'three.core.min.js']) {
  await mkdir('dist/vendor/three', { recursive: true });
  await cp(join('node_modules/three/build', path), join('dist/vendor/three', path));
}
for (const path of ['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'postprocessing/Pass.js']) {
  await mkdir(join('dist/vendor/three/addons', path.split('/')[0]), { recursive: true });
  await cp(join('node_modules/three/examples/jsm', path), join('dist/vendor/three/addons', path));
}
await cp('node_modules/three/LICENSE', 'dist/vendor/three/LICENSE');
await cp('node_modules/@sparkjsdev/spark/LICENSE', 'dist/vendor/SPARK-LICENSE');
await cp('node_modules/@sparkjsdev/spark/dist/spark.module.min.js', 'dist/vendor/spark.module.min.js');

const files = (await readdir('dist', { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name).slice(5))
  .sort();
// Stream published MP4s from hosting rather than filling offline caches with them.
if (await access('media').then(() => true, () => false)) {
  await cp('media', 'dist/media', { recursive: true });
}
const digest = createHash('sha256');
for (const path of files) digest.update(await readFile(join('dist', path)));
const worker = await readFile('sw.js', 'utf8');
digest.update(worker);
await writeFile('dist/sw.js', worker
  .replace('__CACHE_VERSION__', digest.digest('hex').slice(0, 16))
  .replace('__PRECACHE__', JSON.stringify(files.map(path => './' + path))));
