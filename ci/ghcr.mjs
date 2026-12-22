import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const workflow = '.github/workflows/ghcr-images.yml';
const platform = 'linux/amd64';
const shaPattern = /^[a-f0-9]{40}$/;
const digestPattern = /^sha256:[a-f0-9]{64}$/;
export const frontendArgs = Object.freeze({ VITE_API_BASE_URL: 'http://127.0.0.1:13001' });
const variants = {
  frontend: {
    recipe: 'infra/e2e-frontend.Dockerfile',
    paths: ['package.json', 'package-lock.json', 'index.html', 'vite.config.js', 'nginx.conf', 'src', 'public'],
    buildArgs: frontendArgs,
    check: ['sh', '-ec', 'nginx -t && test -s /usr/share/nginx/html/index.html && grep -Fq "$1" /usr/share/nginx/html/assets/*.js', 'check', frontendArgs.VITE_API_BASE_URL],
  },
  backend: {
    recipe: 'backend/Dockerfile',
    paths: ['package.json', 'package-lock.json', 'src', 'templates', 'prisma.config.ts', 'prisma'],
    check: "require.resolve('pg'); require('node:fs').accessSync('src/server.js')",
  },
  migrate: {
    recipe: 'infra/e2e-migrator.Dockerfile',
    paths: ['package.json', 'package-lock.json', 'prisma.config.ts', 'prisma'],
    check: "require.resolve('pg'); require('node:fs').accessSync('node_modules/.bin/prisma')",
  },
};

function credentialPath(name, allowExamples = false) {
  const filename = name.split('/').at(-1);
  if (/^\.env(?:$|\.)|\.env$/i.test(filename))
    return !(allowExamples && /^\.env(?:\.[\w-]+)*\.example$/i.test(filename));
  return /^(?:\.npmrc|credentials.*\.json|secrets.*\.json|id_(?:rsa|ed25519|ecdsa))$|\.(?:pem|key|pfx|p12|dump|bak)$/i.test(filename);
}

export function assertCleanInputs(entries) {
  for (const { mode, name } of entries) {
    if (!/^100(?:644|755)$/.test(mode) ||
      credentialPath(name) || /(?:^|\/)(?:\.git[^/]*|\.local|\.agents|\.claude|\.codex|\.metrics|\.aws|\.docker|\.idea|\.vscode|node_modules|coverage|test-results|playwright-report|\.auth|backups?|archives?|artifacts?|evidence|AGENTS\.md|.*\.(?:tmp|swp|zip|tar|tgz|tar\.gz|sql\.gz)|.*~)(?:\/|$)/i.test(name))
      throw new Error('Contexto contém arquivo sensível ou tipo incompatível.');
  }
}

function redactSensitive(value) {
  return String(value ?? '')
    .replace(/\b(?:gh[pousr]|github_pat|glpat|xox[baprs]-|npm_|pypi-|sk-|AKIA)[A-Za-z0-9_\-]+\b/gi, '[redacted]')
    .replace(/(authorization\s*:\s*(?:basic|bearer)\s+)\S+/gi, '$1[redacted]')
    .replace(/([a-z][a-z\d+.-]*:\/\/)([^\s/@]+(?::[^\s/@]*)?@)/gi, '$1[redacted]@')
    .replace(/((?:--?|\/)(?:password|passwd|token|secret)(?:[=\s]+))\S+/gi, '$1[redacted]')
    .replace(/(authorization\s*:\s*bearer\s+)\S+/gi, '$1[redacted]')
    .replace(/(password|passwd|token|secret)\s*([=:])\s*\S+/gi, '$1$2[redacted]')
}

export function sanitizeDiagnostic(value) {
  return redactSensitive(value)
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 2000) || 'sem diagnóstico do processo';
}

export function command(executable, args, options = {}) {
  const { runner = spawnSync, ...spawnOptions } = options;
  const result = runner(executable, args, {
    encoding: spawnOptions.binary ? null : 'utf8',
    input: spawnOptions.input,
    env: spawnOptions.env,
    stdio: [spawnOptions.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  });
  const stdout = spawnOptions.binary ? result.stdout : result.stdout ?? '';
  const stderr = spawnOptions.binary ? '' : result.stderr ?? '';
  const safeStdout = spawnOptions.binary ? stdout : redactSensitive(stdout);
  const safeStderr = spawnOptions.binary ? stderr : redactSensitive(stderr);
  if (spawnOptions.show) {
    if (safeStdout) process.stdout.write(safeStdout);
    if (safeStderr) process.stderr.write(safeStderr);
  }
  if (result.error || result.status !== 0) {
    const exitCode = result.status ?? 'not-started';
    const diagnostic = sanitizeDiagnostic(safeStderr || result.error?.message);
    throw new Error(`${executable} falhou em ${args[0]} (exit code ${exitCode}): ${diagnostic}`);
  }
  return spawnOptions.binary ? stdout : [safeStdout, safeStderr].filter(Boolean).join('\n').trim();
}

export function publishError(service, error) {
  return new Error(`Falha ao publicar ${service}: ${sanitizeDiagnostic(error?.message)}`);
}

export function publishImage(service, item, push) {
  let output;
  try {
    output = push(item.tag);
  } catch (error) {
    throw publishError(service, error);
  }
  const digest = output.match(/digest:\s+(sha256:[a-f0-9]{64})/)?.[1];
  if (!digestPattern.test(digest)) throw new Error(`Digest publicado não confirmado para ${service}.`);
  return { ref: item.name + '@' + digest, bases: item.bases, buildArgs: item.buildArgs };
}

const git = (args, options) => command('git', args, options);
const docker = (args, options) => command('docker', args, options);

export function assertReleaseTree(paths) {
  if (paths.some((name) => credentialPath(name, true)))
    throw new Error('Publicação bloqueada: o SHA contém arquivo de ambiente real (como .env.test) ou caminho reservado a credenciais.');
}

function releaseContext() {
  const { GITHUB_SHA: revision, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: run,
    GITHUB_RUN_ATTEMPT: attempt, RUNNER_TEMP: temp } = process.env;
  if (!shaPattern.test(revision) || !/^[\w.-]+\/[\w.-]+$/.test(repo) ||
      !/^\d+$/.test(run) || !/^\d+$/.test(attempt) || !temp ||
      git(['rev-parse', 'HEAD']) !== revision) throw new Error('Identidade do checkout CI inválida.');
  assertReleaseTree(git(['ls-tree', '-r', '--name-only', revision]).split('\n'));
  const source = 'https://github.com/' + repo;
  return { revision, source, run, attempt, directory: path.join(temp, 'qa-ghcr'),
    prefix: 'ghcr.io/' + repo.toLowerCase() };
}

export function releaseManifest(meta, images) {
  if (Object.keys(images).length !== Object.keys(variants).length ||
      !Object.keys(variants).every(key => images[key]?.ref) ||
      images.frontend.buildArgs?.VITE_API_BASE_URL !== frontendArgs.VITE_API_BASE_URL ||
      Object.keys(images.frontend.buildArgs).length !== 1)
    throw new Error('Inventário ou argumentos de build divergentes.');
  return { schemaVersion: 2, appSha: meta.revision, recipeRevision: meta.revision,
    source: meta.source, platform, workflow, runId: meta.run, runAttempt: meta.attempt, images };
}

export function pinRecipe(service, recipe, inspectBase) {
  const expected = service === 'frontend' ? ['node', 'nginx'] : ['node'];
  const bases = new Map();
  const pinned = recipe.replace(/^FROM ([\w./:-]+)(?=\s|$)/gm, (_, base) => {
    const name = base.split(':')[0];
    if (!expected.includes(name)) throw new Error('Base não prevista.');
    if (!bases.has(base)) {
      const prefix = 'docker.io/library/' + name + '@';
      const reference = inspectBase(base).find((ref) => {
        const [repo, digest, ...extra] = ref.split('@');
        return !extra.length && digestPattern.test(digest) &&
          [name, 'library/' + name, 'docker.io/' + name, 'docker.io/library/' + name].includes(repo);
      });
      if (!reference) throw new Error('Digest da base indisponível.');
      bases.set(base, prefix + reference.split('@')[1]);
    }
    return 'FROM ' + bases.get(base);
  });
  const pinnedBases = [...new Set(bases.values())];
  if (pinnedBases.length !== expected.length ||
      expected.some((name, i) => !pinnedBases[i].startsWith('docker.io/library/' + name + '@')) ||
      pinned.split('\n').some(line => /^\s*FROM\s/i.test(line) &&
        !/^FROM docker\.io\/library\/(?:node|nginx)@sha256:[a-f0-9]{64}(?: AS \w+)?\s*$/.test(line)))
    throw new Error('Bases divergentes da receita.');
  return { pinned, pinnedBases };
}

export function imageMetadata(meta, service) {
  const variant = variants[service];
  const name = meta.prefix + '-' + (service === 'migrate' ? 'migrator' : service);
  const tag = name + ':sha-' + meta.revision + '-' + meta.run + '-' + meta.attempt;
  const labels = {
    'org.opencontainers.image.source': meta.source,
    'org.opencontainers.image.revision': meta.revision,
    'org.opencontainers.image.title': 'QA Control Center ' + service,
    'qa.delivery.recipe-revision': meta.revision,
    'qa.delivery.service': service,
    ...(variant.buildArgs && { 'qa.delivery.api-url': variant.buildArgs.VITE_API_BASE_URL }),
  };
  return { name, tag, labels };
}

function build(meta) {
  mkdirSync(meta.directory, { recursive: true });
  const bases = new Map();
  const images = {};
  for (const [service, variant] of Object.entries(variants)) {
    const context = path.join(meta.directory, service);
    mkdirSync(context);
    const root = service === 'frontend' ? 'frontend' : 'backend';
    const inputs = variant.paths.map((name) => root + '/' + name);
    const tree = git(['ls-tree', '-rz', meta.revision, '--', ...inputs]);
    assertCleanInputs(tree.split('\0').filter(Boolean).map((entry) => {
      const [header, name] = entry.split('\t');
      return { mode: header.split(' ')[0], name };
    }));
    command('tar', ['-xf', '-', '-C', context, '--strip-components=1'], {
      input: git(['archive', meta.revision, ...inputs], { binary: true }),
    });
    const recipe = git(['show', meta.revision + ':' + variant.recipe]);
    const { pinned, pinnedBases } = pinRecipe(service, recipe, (base) => {
      if (!bases.has(base)) {
        docker(['pull', '--platform', platform, base], { show: true });
        const [image] = JSON.parse(docker(['image', 'inspect', base]));
        bases.set(base, image.RepoDigests);
      }
      return bases.get(base);
    });
    writeFileSync(path.join(context, 'Dockerfile'), pinned + '\n');
    const { name, tag, labels } = imageMetadata(meta, service);
    docker(['build', '--platform', platform, '--tag', tag,
      ...Object.entries(labels).flatMap(([key, value]) => ['--label', key + '=' + value]),
      ...Object.entries(variant.buildArgs ?? {}).flatMap(([key, value]) => ['--build-arg', key + '=' + value]),
      ...(service === 'backend' ? ['--target', 'production'] : []), context], { show: true });
    const [built] = JSON.parse(docker(['image', 'inspect', tag]));
    if (built.Os + '/' + built.Architecture !== platform ||
        Object.entries(labels).some(([key, value]) => built.Config.Labels?.[key] !== value) ||
        Object.keys(built.Config.Env ?? {}).some((key) => /DB_PASSWORD|TOKEN|JWT_SECRET/.test(built.Config.Env[key])))
      throw new Error('Validação de metadados da imagem falhou.');
    const [entrypoint, ...args] = service === 'frontend' ? variant.check : ['node', '-e', variant.check];
    docker(['run', '--rm', '--network', 'none', '--entrypoint', entrypoint, tag, ...args], { show: true });
    images[service] = { tag, name, id: built.Id, bases: pinnedBases, buildArgs: variant.buildArgs };
  }
  writeFileSync(path.join(meta.directory, 'validated.json'), JSON.stringify(images));
}

function publish(meta) {
  const { GHCR_TOKEN: token, GITHUB_ACTOR: actor } = process.env;
  if (!token || !actor) throw new Error('Credencial de publicação ausente.');
  const { GHCR_TOKEN: _, ...env } = process.env;
  delete process.env.GHCR_TOKEN;
  const dockerConfig = path.join(meta.directory, 'docker-auth');
  mkdirSync(dockerConfig, { mode: 0o700 });
  const authEnv = { ...env, DOCKER_CONFIG: dockerConfig };
  const data = JSON.parse(readFileSync(path.join(meta.directory, 'validated.json'), 'utf8'));
  const images = {};
  docker(['login', 'ghcr.io', '--username', actor, '--password-stdin'], { env: authEnv, input: token + '\n' });
  try {
    for (const [service, item] of Object.entries(data)) {
      if (docker(['image', 'inspect', '--format', '{{.Id}}', item.tag]) !== item.id)
        throw new Error('Imagem diverge do artefato validado.');
      images[service] = publishImage(service, item, tag => docker(['push', tag], { env: authEnv }));
    }
    writeFileSync(path.join(meta.directory, 'manifest.json'),
      JSON.stringify(releaseManifest(meta, images), null, 2) + '\n');
  } finally {
    docker(['logout', 'ghcr.io'], { env: authEnv });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const action = { build, publish }[process.argv[2]];
    if (!action) throw new Error('Operação de release inválida.');
    action(releaseContext());
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
