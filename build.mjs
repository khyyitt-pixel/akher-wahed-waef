// build.mjs — cache-bust every module URL so a deploy is picked up immediately.
import fs from 'fs';
const V = Date.now().toString(36);
const root = ['client.js', 'render3d.js', 'sim3d.mjs', 'map3d.mjs', 'audio.js', 'recite.js', 'GLTFLoader.js', 'SkeletonUtils.js', 'BufferGeometryUtils.js'];

// the worker bundles its own copies, without query strings
fs.copyFileSync('sim3d.mjs', 'worker/sim3d.mjs');
fs.copyFileSync('map3d.mjs', 'worker/map3d.mjs');
let arena = fs.readFileSync('worker/arena.js', 'utf8');
arena = arena.replace(/from '\.\.\/sim3d\.mjs(\?v=[a-z0-9]+)?'/g, "from './sim3d.mjs'")
             .replace(/from '\.\.\/map3d\.mjs(\?v=[a-z0-9]+)?'/g, "from './map3d.mjs'");
fs.writeFileSync('worker/arena.js', arena);

for (const f of root) {
  let s = fs.readFileSync(f, 'utf8');
  s = s.replace(/from '(\.\/[^']+?)(\?v=[a-z0-9]+)?'/g, (_m, p) => `from '${p}?v=${V}'`);
  fs.writeFileSync(f, s);
}

let html = fs.readFileSync('index.html', 'utf8');
html = html.replace(/(src="client\.js)(\?v=[a-z0-9]+)?"/g, `$1?v=${V}"`);
html = html.replace(/(href="style\.css)(\?v=[a-z0-9]+)?"/g, `$1?v=${V}"`);
html = html.replace(/(<div id="buildStamp">)[^<]*(<)/, `$1${V}$2`);
fs.writeFileSync('index.html', html);

let sw = fs.readFileSync('sw.js', 'utf8');
sw = sw.replace(/const CACHE = '[^']+';/, `const CACHE = 'a5er3d-${V}';`);
fs.writeFileSync('sw.js', sw);
console.log('build', V);
