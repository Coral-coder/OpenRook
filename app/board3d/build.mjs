// Bundles src/ (and three.js) into ../assets/board3d/board3d.html: one self-contained page the
// app loads into a WebView (no network, no file loading).
import { build } from 'esbuild';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

// The character models (models/*.glb) are embedded as base64 so the page needs no files.
const models = {};
for (const f of readdirSync('models').filter((f) => f.endsWith('.glb'))) {
  models[f.replace('.glb', '')] = readFileSync('models/' + f).toString('base64');
}
writeFileSync('src/models_data.gen.js', 'export default ' + JSON.stringify(models) + ';\n');

// The chessmen are the printable pieces themselves (3d-prints/stl/piece_*.stl): each binary STL
// is welded into an indexed mesh and packed as 0.01 mm integers, so the app always shows exactly
// what the printer makes.
const pieces = {};
for (const name of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']) {
  const buf = readFileSync(`../../3d-prints/stl/piece_${name}.stl`);
  const n = buf.readUInt32LE(80);
  const verts = new Map(), pos = [], idx = [];
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      const o = 84 + t * 50 + 12 + k * 12;
      const q = [0, 4, 8].map((d) => Math.round(buf.readFloatLE(o + d) * 100));
      const key = q.join(',');
      let i = verts.get(key);
      if (i === undefined) {
        i = pos.length / 3;
        verts.set(key, i);
        pos.push(...q);
      }
      idx.push(i);
    }
  }
  if (pos.length / 3 > 65535) throw new Error(`piece_${name}.stl has too many vertices`);
  pieces[name] = {
    p: Buffer.from(new Int16Array(pos).buffer).toString('base64'),
    i: Buffer.from(new Uint16Array(idx).buffer).toString('base64'),
  };
}
writeFileSync('src/pieces_data.gen.js', 'export default ' + JSON.stringify(pieces) + ';\n');

const out = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020', 'safari15'],
  write: false,
  legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = `<!doctype html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>OpenRook board</title>
<!-- Built from app/board3d (npm run build). three.js is MIT licensed: https://threejs.org -->
<style>html,body{margin:0;height:100%;overflow:hidden;background:#15110e;touch-action:none;-webkit-user-select:none;user-select:none}canvas{display:block}</style>
</head><body><script>${js}</script></body></html>
`;
mkdirSync('../assets/board3d', { recursive: true });
writeFileSync('../assets/board3d/board3d.html', html);
console.log(`board3d.html: ${(html.length / 1024).toFixed(0)} KB`);
