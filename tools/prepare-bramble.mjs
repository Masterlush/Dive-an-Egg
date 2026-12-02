// Asset pipeline for the Bramble Mother pet.
//
//   node tools/prepare-bramble.mjs
//
// 1. strips the sculpted egg that ships in the source sculpt (the game spawns
//    its own stealable Big Egg in that nest),
// 2. welds / simplifies / quantizes, and
// 3. writes assets/bramble-mother.glb, which build.mjs inlines into the game.
//
// Requires @gltf-transform/cli (see devDependencies).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';

const SRC = 'assets/bramble-mother-src.glb';
const OUT = 'assets/bramble-mother.glb';
const EGG_MATERIALS = new Set(['mat_13', 'mat_14']); // pale shell + yolk

const io = new NodeIO();
const doc = await io.read(SRC);
let dropped = 0;
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const name = prim.getMaterial()?.getName();
    if (EGG_MATERIALS.has(name)) {
      prim.dispose();
      dropped++;
    }
  }
}
console.log(`✔ stripped ${dropped} sculpted-egg primitive(s)`);

const tmp = mkdtempSync(join(tmpdir(), 'bramble-'));
const stripped = join(tmp, 'stripped.glb');
await io.write(stripped, doc);
copyFileSync(stripped, '/tmp/bramble-stripped.glb');

execFileSync('npx', ['gltf-transform', 'optimize', stripped, OUT,
  '--compress', 'quantize', '--simplify', 'true', '--simplify-error', '0.0012'], { stdio: 'inherit' });

const { statSync } = await import('node:fs');
console.log(`✔ wrote ${OUT} (${(statSync(OUT).size / 1024).toFixed(0)} KB)`);
