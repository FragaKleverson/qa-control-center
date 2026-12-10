import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertCleanInputs, assertReleaseTree, releaseManifest } from './ghcr.mjs';

test('bloqueia publicação com .env.test versionado', () => {
  assert.throws(() => assertReleaseTree(['.env.test']), /bloqueada/);
  assert.throws(() => assertReleaseTree(['backend/.env.production']), /bloqueada/);
  assert.throws(() => assertReleaseTree(['release/id_ed25519']), /bloqueada/);
  assert.doesNotThrow(() => assertReleaseTree(['.env.test.example', 'backend/.env.production.example', 'backend/src/server.js']));
});

test('contexto recusa credenciais e links simbólicos', () => {
  assert.throws(() => assertCleanInputs([{ mode: '100644', name: 'backend/src/.env.local' }]));
  assert.throws(() => assertCleanInputs([{ mode: '120000', name: 'backend/src/link' }]));
  for (const name of ['src/AGENTS.md', 'src/test-results/run.json', 'src/.local/state', 'src/report.tmp', 'src/credentials.json'])
    assert.throws(() => assertCleanInputs([{ mode: '100644', name }]), /sensível/);
  assert.doesNotThrow(() => assertCleanInputs([{ mode: '100644', name: 'backend/src/server.js' }]));
});

test('manifesto registra revisão, plataforma, workflow e referências recebidas', () => {
  const images = { backend: { ref: 'fixture' } };
  const meta = { revision: 'a'.repeat(40), source: 'https://github.com/org/repo', run: '1', attempt: '2' };
  const manifest = releaseManifest(meta, images);
  assert.equal(manifest.appSha, meta.revision);
  assert.equal(manifest.recipeRevision, meta.revision);
  assert.equal(manifest.platform, 'linux/amd64');
  assert.equal(manifest.workflow, '.github/workflows/ghcr-images.yml');
  assert.deepEqual(manifest.images, images);
});
