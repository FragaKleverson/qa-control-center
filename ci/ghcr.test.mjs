import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { assertCleanInputs, assertReleaseTree, frontendArgs, pinRecipe, releaseManifest } from './ghcr.mjs';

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
  const images = {
    backend: { ref: 'backend' },
    migrate: { ref: 'migrator' },
    frontend: { ref: 'frontend', buildArgs: frontendArgs },
  };
  const meta = { revision: 'a'.repeat(40), source: 'https://github.com/org/repo', run: '1', attempt: '2' };
  const manifest = releaseManifest(meta, images);
  assert.equal(manifest.schemaVersion, 2);
  assert.deepEqual(manifest.images.frontend.buildArgs, { VITE_API_BASE_URL: 'http://127.0.0.1:13001' });
  for (const buildArgs of [undefined, {}, { VITE_API_BASE_URL: 'http://localhost:3001' }, { ...frontendArgs, extra: 'x' }])
    assert.throws(() => releaseManifest(meta, { ...images, frontend: { ref: 'frontend', buildArgs } }));
  assert.throws(() => releaseManifest(meta, { backend: images.backend, migrate: images.migrate }));
  assert.equal(manifest.appSha, meta.revision);
  assert.equal(manifest.recipeRevision, meta.revision);
  assert.equal(manifest.platform, 'linux/amd64');
  assert.equal(manifest.workflow, '.github/workflows/ghcr-images.yml');
  assert.deepEqual(manifest.images, images);
});

test('receita frontend fixa Node e Nginx e exige o argumento antes do build', () => {
  const recipe = readFileSync(new URL('../infra/e2e-frontend.Dockerfile', import.meta.url), 'utf8');
  const node = 'node@sha256:' + 'a'.repeat(64);
  const nginx = 'nginx@sha256:' + 'b'.repeat(64);
  const refs = { 'node:22.23.5-alpine': [node], 'nginx:1.27-alpine': ['docker.io/library/' + nginx] };
  const { pinned, pinnedBases } = pinRecipe('frontend', recipe, base => refs[base]);
  assert.deepEqual(pinnedBases, [node, nginx].map(ref => 'docker.io/library/' + ref));
  assert.match(pinned, /ARG VITE_API_BASE_URL\s+RUN test -n "\$VITE_API_BASE_URL" && npm run build/);
  assert.throws(() => pinRecipe('frontend', recipe, () => [node]), /Digest/);
  assert.throws(() => pinRecipe('frontend', recipe, () => ['node@sha256:abc']), /Digest/);
  assert.throws(() => pinRecipe('frontend', recipe.replace('nginx:1.27-alpine', 'other:1'), base => refs[base]), /prevista/);
});

test('receitas anteriores continuam usando apenas a base Node por digest', () => {
  for (const [service, file] of [['backend', 'backend/Dockerfile'], ['migrate', 'infra/e2e-migrator.Dockerfile']]) {
    const recipe = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    const ref = 'node@sha256:' + 'c'.repeat(64);
    const { pinnedBases } = pinRecipe(service, recipe, () => [ref]);
    assert.deepEqual(pinnedBases, ['docker.io/library/' + ref]);
  }
});
