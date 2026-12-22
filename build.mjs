// build.mjs — cache-bust every module URL so a deploy is picked up immediately.
import fs from 'fs';
const V = Date.now().toString(36);
const root = ['client.js', 'render3d.js', 'gov.mjs', 'map3d.mjs', 'audio.js', 'recite.js', 'GLTFLoader.js', 'SkeletonUtils.js', 'BufferGeometryUtils.js'];

for (const f of root) {
  let s = fs.readFileSync(f, 'utf8');
  s = s.replace(/from '(\.\/[^']+?)(\?v=[a-z0-9]+)?'/g, (_m, p) => `from '${p}?v=${V}'`);
  fs.writeFileSync(f, s);
}

let html = fs.readFileSync('index.html', 'utf8');
html = html.replace(/(src="client\.js)(\?v=[a-z0-9]+)?"/g, `$1?v=${V}"`);
html = html.replace(/(href="style\.css)(\?v=[a-z0-9]+)?"/g, `$1?v=${V}"`);
fs.writeFileSync('index.html', html);

let sw = fs.readFileSync('sw.js', 'utf8');
sw = sw.replace(/const CACHE = '[^']+';/, `const CACHE = 'masr-${V}';`);
sw = sw.replace(/const FILES = \[[^\]]*\];/, `const FILES = [
  './', './index.html', './style.css', './client.js', './render3d.js', './gov.mjs',
  './map3d.mjs', './audio.js', './recite.js', './three.module.min.js',
  './GLTFLoader.js', './SkeletonUtils.js', './BufferGeometryUtils.js', './models/soldier.glb',
  './icon-192.png', './icon-512.png', './manifest.webmanifest'
];`);
fs.writeFileSync('sw.js', sw);
console.log('build', V);
