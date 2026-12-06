import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ANDROID_DIR = path.join(ROOT, 'android');

function run(cmd, args) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

if (!fs.existsSync(ANDROID_DIR)) {
  console.log('Generating Capacitor Android project...');
  run('npx', ['cap', 'add', 'android']);
}

console.log('Syncing www/ into Capacitor Android project...');
run('npx', ['cap', 'sync', 'android']);

const iconSrcDir = path.join(ROOT, 'build', 'android');
const androidResDir = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res');
if (fs.existsSync(iconSrcDir) && fs.existsSync(androidResDir)) {
  for (const mipmap of fs.readdirSync(iconSrcDir)) {
    const srcMip = path.join(iconSrcDir, mipmap);
    const dstMip = path.join(androidResDir, mipmap);
    if (!fs.statSync(srcMip).isDirectory() || !fs.existsSync(dstMip)) continue;
    for (const file of ['ic_launcher.png', 'ic_launcher_round.png']) {
      const srcFile = path.join(srcMip, file);
      const dstFile = path.join(dstMip, file);
      if (fs.existsSync(srcFile)) {
        fs.copyFileSync(srcFile, dstFile);
      }
    }
  }
  console.log('Applied custom game icons to Android mipmap resources.');
}
