import { readFile, writeFile, mkdir, rm, readdir, copyFile, stat } from 'node:fs/promises';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { sha256File } from '../theme/ota-updater.mjs';

const exec = promisify(execFile);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const themeDir = join(root, 'theme');
const distDir = join(root, 'dist');
const repo = 'mabyes1/antigravity-glass-studio';

const hostSrc = await readFile(join(themeDir, 'theme-host.mjs'), 'utf8');
const mVer = /const THEME_VERSION = '([^']+)'/.exec(hostSrc);
if (!mVer) throw Error('Could not find THEME_VERSION in theme/theme-host.mjs');
const version = mVer[1].replace(/^v/, '');
const notes = process.argv.slice(2).join(' ').trim() || `Antigravity Glass Studio v${version}`;

const assetName = `antigravity-glass-theme-v${version}.zip`;
const stageDir = join(distDir, `_stage-v${version}`);
const zipPath = join(distDir, assetName);

await rm(distDir, { recursive: true, force: true }).catch(() => {});
await mkdir(stageDir, { recursive: true });

async function copyRuntimeFiles(src, dst) {
  const entries = await readdir(src, { withFileTypes: true });
  for (const e of entries) {
    if (e.name === '.runtime' || e.name === '.git') continue;
    const sp = join(src, e.name);
    const dp = join(dst, e.name);
    if (e.isDirectory()) {
      await mkdir(dp, { recursive: true });
      await copyRuntimeFiles(sp, dp);
    } else if (e.isFile()) {
      const low = e.name.toLowerCase();
      // Exclude native executables/DLLs/C# sources so OTA updates never hit locked binary handles
      if (low.endsWith('.exe') || low.endsWith('.dll') || low.endsWith('.cs')) continue;
      await copyFile(sp, dp);
    }
  }
}

await copyRuntimeFiles(themeDir, stageDir);

// Zip with forward-slash relative paths using .NET ZipFile (built into Windows PowerShell)
await exec('powershell.exe', [
  '-NoProfile', '-NonInteractive', '-Command',
  `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${stageDir.replace(/'/g, "''")}', '${zipPath.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`
], { windowsHide: true, timeout: 60000 });

await rm(stageDir, { recursive: true, force: true });

const [sha256, info] = await Promise.all([sha256File(zipPath), stat(zipPath)]);
const manifest = {
  version,
  channel: 'github-releases',
  repo,
  publishedAt: new Date().toISOString(),
  notes,
  assetName,
  assetUrl: `https://github.com/${repo}/releases/download/v${version}/${assetName}`,
  sha256,
  sizeBytes: info.size,
  requiresManualReinstall: false
};

await writeFile(join(distDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log('Packaged OTA release:', relative(root, zipPath));
console.log(JSON.stringify(manifest, null, 2));
