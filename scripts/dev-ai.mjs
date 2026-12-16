// Starts the AI service with the project's virtual environment Python (Windows, macOS and Linux), so it never runs
// with a system Python that lacks the packages. Used by `npm run dev:ai` / `npm run dev:all`.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'services', 'ai');
const venv = process.platform === 'win32' ? path.join(dir, '.venv', 'Scripts', 'python.exe') : path.join(dir, '.venv', 'bin', 'python');
let python = venv;
if (!existsSync(venv)) {
  python = process.platform === 'win32' ? 'python' : 'python3';
  console.warn(`[ai] No virtual environment at ${path.relative(process.cwd(), venv)}. Using "${python}" from PATH.\n`
    + '[ai] If the AI service fails to start, create it (see README):\n'
    + '[ai]   python -m venv services/ai/.venv  then install services/ai/requirements-dev.txt into it');
}
const child = spawn(python, ['-m', 'uvicorn', 'app.main:app', '--reload', '--host', '127.0.0.1', '--port', process.env.AI_PORT || '8000'], { cwd: dir, stdio: 'inherit' });
child.on('error', (e) => { console.error(`[ai] Could not start Python (${e.message}).`); process.exit(1); });
child.on('exit', (code) => {
  if (code) console.error(`[ai] AI service exited with code ${code}. Resume parsing and skill normalization won't work until it runs.`);
  process.exit(code ?? 0);
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
