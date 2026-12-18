import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export async function startBackdropWatch(dir, runtime, onRepaired, onFailure) {
  const executable = join(dir, 'NativeBackdropWatch.exe');
  const built = await stat(executable).catch(() => null);
  if (!built) throw Error('NativeBackdropWatch.exe is not compiled yet.');
  const child = spawn(executable, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
  const closed = new Promise(resolve => child.once('close', resolve));
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => {
    const match = /^(REPAIRED|REPAIR_FAILED) (\d+) (-?\d+) ([13])$/.exec(line);
    if (match) {
      const payload = { handle: Number(match[2]), actual: Number(match[3]), expected: Number(match[4]) };
      (match[1] === 'REPAIRED' ? onRepaired : onFailure)?.(payload);
    }
  });
  const send = cmd => { if (!child.killed && child.stdin.writable) child.stdin.write(cmd + '\n'); };
  return {
    off: () => send('OFF'),
    check: () => send('CHECK'),
    watch: (handle, expected) => send(`WATCH ${handle} ${expected}`),
    async stop() {
      send('STOP');
      child.stdin.end();
      const timeout = setTimeout(() => child.kill(), 2000);
      try { await closed; } finally { clearTimeout(timeout); lines.close(); }
    }
  };
}
