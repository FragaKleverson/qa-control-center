import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { assertCleanInputs, assertReleaseTree, command, frontendArgs, imageMetadata, pinRecipe, publishError, publishImage, releaseManifest, sanitizeDiagnostic } from './ghcr.mjs';

test('command captura stdout e stderr e mantém os logs quando solicitado', () => {
  const writes = [];
  const originalOut = process.stdout.write;
  const originalErr = process.stderr.write;
  process.stdout.write = chunk => { writes.push(['stdout', chunk]); return true; };
  process.stderr.write = chunk => { writes.push(['stderr', chunk]); return true; };
  try {
    const result = command('docker', ['push', 'image'], {
      show: true,
      runner: (_executable, _args, options) => {
        assert.deepEqual(options.stdio, ['ignore', 'pipe', 'pipe']);
        return { status: 0, stdout: 'digest output', stderr: 'progress output' };
      },
    });
    assert.equal(result, 'digest output\nprogress output');
    assert.deepEqual(writes, [['stdout', 'digest output'], ['stderr', 'progress output']]);
  } finally {
    process.stdout.write = originalOut;
    process.stderr.write = originalErr;
  }
});

test('logs reproduzidos também redigem credenciais', () => {
  const writes = [];
  const originalOut = process.stdout.write;
  const originalErr = process.stderr.write;
  process.stdout.write = chunk => { writes.push(chunk); return true; };
  process.stderr.write = chunk => { writes.push(chunk); return true; };
  try {
    command('docker', ['push'], {
      show: true,
      runner: () => ({ status: 0, stdout: 'token=ghp_example\n', stderr: 'Authorization: Bearer abc\n' }),
    });
  } finally {
    process.stdout.write = originalOut;
    process.stderr.write = originalErr;
  }
  assert.equal(writes.join(''), 'token=[redacted]\nAuthorization: Bearer [redacted]\n');
});

test('sanitiza Basic, URLs com credenciais, flags e formatos adicionais de token', () => {
  const diagnostic = sanitizeDiagnostic([
    'Authorization: Basic dXNlcjpwYXNz',
    'https://user:password@example.invalid/push',
    '--password hunter2 --token ghp_example --secret=secret-value',
    'glpat-example xoxb-example npm_secret pypi-secret sk-example AKIAEXAMPLE',
  ].join('\n'));
  assert.doesNotMatch(diagnostic, /dXNlcjpwYXNz|user:password|hunter2|ghp_example|secret-value|glpat-example|xoxb-example|npm_secret|pypi-secret|sk-example|AKIAEXAMPLE/);
  assert.match(diagnostic, /Authorization: Basic \[redacted\]/);
  assert.match(diagnostic, /https:\/\/\[redacted\]@example\.invalid/);
});

test('command retorna stdout e stderr sanitizados preservando digest válido', () => {
  const digest = 'sha256:' + 'a'.repeat(64);
  const output = command('docker', ['push'], {
    runner: () => ({ status: 0, stdout: `token=ghp_secret digest: ${digest}`, stderr: 'password=secret' }),
  });
  assert.match(output, new RegExp(digest));
  assert.doesNotMatch(output, /ghp_secret|secret/);
});

test('command preserva exit code e expõe stderr sanitizado sem credenciais', () => {
  assert.throws(() => command('docker', ['push', 'image'], {
    runner: () => ({
      status: 1,
      stdout: '',
      stderr: 'denied token=ghp_example Authorization: Bearer abc password=secret',
    }),
  }), error => {
    assert.match(error.message, /docker falhou em push \(exit code 1\)/);
    assert.match(error.message, /denied/);
    assert.doesNotMatch(error.message, /ghp_example|abc|secret/);
    return true;
  });
});

test('diagnósticos longos são limitados e falha de publicação identifica o serviço', () => {
  assert.equal(sanitizeDiagnostic('linha\n'.repeat(500)).length, 2000);
  assert.throws(() => { throw publishError('migrator', new Error('push falhou')); }, /Falha ao publicar migrator: push falhou/);
});

test('falha de uma imagem identifica o serviço e interrompe a sequência de pushes', () => {
  const pushed = [];
  const images = [
    { service: 'frontend', item: { tag: 'frontend', name: 'frontend', bases: [] } },
    { service: 'backend', item: { tag: 'backend', name: 'backend', bases: [] } },
  ];
  assert.throws(() => {
    for (const { service, item } of images) {
      publishImage(service, item, tag => {
        pushed.push(tag);
        throw new Error('denied');
      });
    }
  }, /Falha ao publicar frontend: denied/);
  assert.deepEqual(pushed, ['frontend']);
});

test('push bem-sucedido preserva o digest para frontend, backend e migrator', () => {
  const digest = 'sha256:' + 'b'.repeat(64);
  for (const service of ['frontend', 'backend', 'migrator']) {
    const result = publishImage(service, { tag: service, name: service, bases: ['node'] }, () => `digest: ${digest}`);
    assert.deepEqual(result, { ref: `${service}@${digest}`, bases: ['node'], buildArgs: undefined });
  }
});

test('push rejeita digest ausente ou inválido para cada serviço', () => {
  for (const service of ['frontend', 'backend', 'migrator']) {
    for (const output of ['', 'digest: sha256:abc']) {
      assert.throws(() => publishImage(service, { tag: service, name: service, bases: [] }, () => output),
        new RegExp(`Digest publicado não confirmado para ${service}`));
    }
  }
});

test('command informa falha de inicialização do processo', () => {
  assert.throws(() => command('docker', ['push'], {
    runner: () => ({ status: null, error: new Error('spawn EACCES: token=ghp_secret') }),
  }), error => {
    assert.match(error.message, /exit code not-started/);
    assert.match(error.message, /spawn EACCES/);
    assert.doesNotMatch(error.message, /ghp_secret/);
    return true;
  });
});

// O runner executa estes testes antes de instalar qualquer dependência da aplicação.
const workflow = readFileSync(new URL('../.github/workflows/ghcr-images.yml', import.meta.url), 'utf8')
  .replaceAll('\r\n', '\n');
const policy = workflow.split('  authorize:\n')[1].split('\n  publish:\n')[0].split('        run: |\n')[1];
const revision = 'a'.repeat(40);
const repository = 'FragaKleverson/qa-control-center';
const ref = 'refs/heads/fix/bug-e2e-001-logout-jwt-revocation';
const dispatch = {
  GITHUB_REPOSITORY: repository, IS_FORK: 'false', DEFAULT_BRANCH: 'main',
  GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: ref,
  GITHUB_SHA: revision, GITHUB_WORKFLOW_SHA: revision, APPROVED_FIX: ref + '@' + revision,
};
function authorize(overrides) {
  runInNewContext(policy, { process: { env: { ...dispatch, ...overrides } } });
}

test('executa a política do workflow para a branch padrão e a correção aprovada', () => {
  authorize({ GITHUB_REF: 'refs/heads/main', APPROVED_FIX: '' });
  authorize({});
  assert.match(workflow, /on:\n  workflow_dispatch:\n\npermissions: \{\}/);
  assert.match(workflow, /  publish:\n    needs: authorize\n/);
  assert.match(workflow, /ref: \$\{\{ github\.sha \}\}\n          persist-credentials: false/);
});

test('rejeita correção sem aprovação, aprovação obsoleta e revisão divergente', () => {
  for (const overrides of [
    { APPROVED_FIX: '' }, { APPROVED_FIX: ref.toUpperCase() + '@' + revision },
    { GITHUB_REF: 'refs/heads/fix/outra' }, { GITHUB_WORKFLOW_SHA: 'b'.repeat(40) },
    { GITHUB_SHA: 'b'.repeat(40), GITHUB_WORKFLOW_SHA: 'b'.repeat(40) },
    { GITHUB_SHA: 'abc', GITHUB_WORKFLOW_SHA: 'abc', APPROVED_FIX: ref + '@abc' },
  ]) assert.throws(() => authorize(overrides), /não autorizada/);
});

test('mesmo com aprovação literal, rejeita tags, referências externas e outros prefixos', () => {
  for (const branch of ['refs/tags/fix/test', 'refs/pull/1/head', 'refs/heads/feature/foo',
    'refs/heads/FIX/foo', 'refs/heads/Main', 'refs/heads/fix/', 'refs/remotes/origin/fix/test',
    'fork:fix/test', 'refs/heads/fix/foo;echo']) {
    assert.throws(() => authorize({ GITHUB_REF: branch, APPROVED_FIX: branch + '@' + revision }), /não autorizada/);
  }
});

test('bloqueia forks, outros repositórios e eventos não manuais inclusive na main', () => {
  for (const GITHUB_REF of [ref, 'refs/heads/main']) {
    for (const change of [{ IS_FORK: 'true' }, { IS_FORK: '' }, { GITHUB_REPOSITORY: 'other/repo' },
      ...['pull_request', 'pull_request_target', 'push', 'workflow_run', 'schedule', 'repository_dispatch']
        .map(GITHUB_EVENT_NAME => ({ GITHUB_EVENT_NAME }))])
      assert.throws(() => authorize({ GITHUB_REF, ...change }), /não autorizada/);
  }
});

test('tags, manifesto e labels das três imagens identificam a mesma revisão aprovada', () => {
  const meta = { revision, source: 'https://github.com/' + repository,
    prefix: 'ghcr.io/' + repository.toLowerCase(), run: '123', attempt: '2' };
  const images = {};
  for (const service of ['frontend', 'backend', 'migrate']) {
    const { name, tag, labels } = imageMetadata(meta, service);
    assert.equal(tag, name + ':sha-' + revision + '-123-2');
    assert.equal(labels['org.opencontainers.image.source'], meta.source);
    assert.equal(labels['org.opencontainers.image.revision'], revision);
    assert.equal(labels['qa.delivery.recipe-revision'], revision);
    assert.equal(labels['qa.delivery.service'], service);
    images[service] = { ref: name + '@sha256:' + 'b'.repeat(64) };
  }
  images.frontend.buildArgs = frontendArgs;
  const manifest = releaseManifest(meta, images);
  assert.equal(manifest.appSha, revision);
  assert.equal(manifest.recipeRevision, revision);
});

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
