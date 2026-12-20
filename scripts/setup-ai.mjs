// Optional AI setup. Default setup and CI never download a model.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const envPath = resolve(root, 'apps/api/.env');
const docker = process.argv.includes('--docker');
const checkOnly = process.argv.includes('--check');

async function main() {
  if (
    process.argv.slice(2).some((arg) => !['--docker', '--check'].includes(arg))
  ) {
    throw new Error('Usage: npm run ai:setup -- [--docker] [--check]');
  }
  const source = readFileSync(
    existsSync(envPath) ? envPath : `${envPath}.example`,
    'utf8',
  );
  const config = { ...parseEnv(source), ...process.env };
  const port = Number(process.env.OLLAMA_PORT || 11434);
  if (docker && (!Number.isInteger(port) || port < 1 || port > 65535))
    throw new Error('OLLAMA_PORT must be between 1 and 65535');
  const baseUrl = docker
    ? `http://localhost:${port}`
    : config.OLLAMA_BASE_URL || 'http://localhost:11434';
  const model = config.OLLAMA_MODEL || 'qwen3.5:4b';
  const timeout = Number(config.OLLAMA_TIMEOUT_MS || 60000);
  if (!/^https?:$/.test(new URL(baseUrl).protocol))
    throw new Error('OLLAMA_BASE_URL must use HTTP or HTTPS');
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:/-]*$/.test(model))
    throw new Error('Invalid Ollama model name');
  if (!Number.isInteger(timeout) || timeout <= 0 || timeout > 600000)
    throw new Error('OLLAMA_TIMEOUT_MS must be between 1 and 600000');

  if (docker && !checkOnly) {
    execFileSync(
      'docker',
      ['compose', '--profile', 'ai', 'up', '-d', '--wait', 'ollama'],
      {
        cwd: root,
        stdio: 'inherit',
        env: { ...process.env, OLLAMA_PORT: String(port) },
      },
    );
  }
  const request = async (path, body) => {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw new Error(`Ollama returned HTTP ${response.status} for ${path}`);
    return response.json();
  };
  const tags = await request('/api/tags');
  if (
    !tags.models.some((entry) => entry.name === model || entry.model === model)
  ) {
    if (checkOnly)
      throw new Error(
        `Model ${model} is missing; run npm run ai:setup to download it`,
      );
    console.log(`Downloading ${model} (this can be several GB)…`);
    execFileSync(
      docker ? 'docker' : 'ollama',
      docker
        ? ['compose', 'exec', '-T', 'ollama', 'ollama', 'pull', model]
        : ['pull', model],
      {
        cwd: root,
        stdio: 'inherit',
        env: docker ? process.env : { ...process.env, OLLAMA_HOST: baseUrl },
      },
    );
  }
  const info = await request('/api/show', { model });
  if (!info.capabilities?.includes('completion'))
    throw new Error(
      `${model} is not a generation model; choose a completion-capable model such as qwen3.5:4b`,
    );
  console.log(`Ollama is ready at ${baseUrl} with ${model}.`);
  if (checkOnly) return;

  const values = {
    AI_PROVIDER: 'ollama',
    OLLAMA_BASE_URL: baseUrl,
    OLLAMA_MODEL: model,
    OLLAMA_TIMEOUT_MS: String(timeout),
  };
  let updated = source;
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${JSON.stringify(value)}`;
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    updated = pattern.test(updated)
      ? updated.replace(pattern, () => line)
      : `${updated.trimEnd()}\n${line}\n`;
  }
  writeFileSync(envPath, updated);
  console.log(
    'Updated only AI settings in apps/api/.env. Restart npm run dev.',
  );
}

main().catch((error) => {
  console.error(
    `AI setup failed: ${error.message}. Start Ollama first, or use --docker.`,
  );
  process.exitCode = 1;
});
