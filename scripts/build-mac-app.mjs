import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT_DIR, 'build');
const RELEASE_DIR = path.join(ROOT_DIR, 'release');
const ICONSET_DIR = path.join(BUILD_DIR, 'icon.iconset');
const ICNS_PATH = path.join(BUILD_DIR, 'icon.icns');

async function generateMacIcon() {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  if (fs.existsSync(ICNS_PATH)) {
    return ICNS_PATH;
  }

  const { chromium } = require('playwright-core');
  const macChromeCandidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
  ];
  let executablePath;
  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) executablePath = bundled;
  } catch {
    // ignore
  }
  if (!executablePath) {
    executablePath = macChromeCandidates.find((p) => fs.existsSync(p));
  }

  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true
  });

  const masterPng = path.join(BUILD_DIR, 'icon-1024.png');
  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
    await page.setContent(`<!DOCTYPE html>
<html>
<body style="margin:0;background:transparent;width:1024px;height:1024px;display:flex;align-items:center;justify-content:center;">
  <div style="
    width: 824px;
    height: 824px;
    border-radius: 185px;
    background: linear-gradient(145deg, #2563eb 0%, #1e3a8a 55%, #0f172a 100%);
    box-shadow: inset 0 12px 32px rgba(255,255,255,0.22);
    display: flex;
    align-items: center;
    justify-content: center;
  ">
    <svg width="520" height="520" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="6" cy="6" r="2.25" stroke="#ffffff" stroke-width="1.9" fill="#38bdf8"/>
      <circle cx="18" cy="6" r="2.25" stroke="#ffffff" stroke-width="1.9" fill="#60a5fa"/>
      <circle cx="18" cy="18" r="2.25" stroke="#ffffff" stroke-width="1.9" fill="#34d399"/>
      <circle cx="6" cy="18" r="2.25" stroke="#ffffff" stroke-width="1.9" fill="#a78bfa"/>
      <path d="M8.25 6H15.75" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round"/>
      <path d="M6 8.25V15.75" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round"/>
      <path d="M6 10.5C6 13.5 9.5 18 15.75 18" stroke="#e2e8f0" stroke-width="1.9" stroke-linecap="round"/>
    </svg>
  </div>
</body>
</html>`);
    await page.screenshot({ path: masterPng, omitBackground: true });
  } finally {
    await browser.close();
  }

  fs.rmSync(ICONSET_DIR, { recursive: true, force: true });
  fs.mkdirSync(ICONSET_DIR, { recursive: true });

  const sizes = [
    [16, 'icon_16x16.png'],
    [32, 'icon_16x16@2x.png'],
    [32, 'icon_32x32.png'],
    [64, 'icon_32x32@2x.png'],
    [128, 'icon_128x128.png'],
    [256, 'icon_128x128@2x.png'],
    [256, 'icon_256x256.png'],
    [512, 'icon_256x256@2x.png'],
    [512, 'icon_512x512.png'],
    [1024, 'icon_512x512@2x.png']
  ];
  for (const [sz, name] of sizes) {
    execFileSync('sips', ['-z', String(sz), String(sz), masterPng, '--out', path.join(ICONSET_DIR, name)], {
      stdio: 'ignore'
    });
  }
  execFileSync('iconutil', ['-c', 'icns', ICONSET_DIR, '-o', ICNS_PATH], { stdio: 'inherit' });
  fs.rmSync(ICONSET_DIR, { recursive: true, force: true });
  return ICNS_PATH;
}

function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function markIterationLogPackaged() {
  const logPath = path.join(ROOT_DIR, 'ITERATION_LOG.md');
  if (!fs.existsSync(logPath)) return 0;

  const raw = fs.readFileSync(logPath, 'utf8');
  const today = formatLocalDate();
  let updatedCount = 0;

  const next = raw
    .split('\n')
    .map((line) => {
      if (/^###\s+IT-\d+\s+·\s+[^·]+·\s+⏳\s*未打包/.test(line)) {
        updatedCount += 1;
        return line.replace(/(^###\s+IT-\d+\s+·\s+[^·]+·\s+)⏳\s*未打包.*$/, `$1✅ 已打包（${today}）`);
      }
      if (/^\|\s*\*\*IT-\d+\*\*\s*\|/.test(line) && /\|\s*⏳\s*未打包[^|]*\|/.test(line)) {
        updatedCount += 1;
        return line.replace(/\|\s*⏳\s*未打包[^|]*\|/, `| ✅ 已打包（${today}） |`);
      }
      return line;
    })
    .join('\n');

  if (updatedCount > 0) {
    fs.writeFileSync(logPath, next, 'utf8');
  }
  return updatedCount;
}

async function main() {
  console.log('1/4 编译 TypeScript...');
  execFileSync('npm', ['run', 'compile'], { cwd: ROOT_DIR, stdio: 'inherit' });

  console.log('2/4 生成 macOS 应用图标...');
  const iconPath = await generateMacIcon();

  console.log('3/4 准备精简运行时目录...');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-mac-stage-'));

  try {
    const appPkg = {
      name: 'ai-collab-planner',
      productName: 'AI Collab Planner',
      version: pkg.version,
      description: pkg.description,
      main: './out/desktop/main.js'
    };
    fs.writeFileSync(path.join(stageDir, 'package.json'), JSON.stringify(appPkg, null, 2), 'utf8');
    fs.cpSync(path.join(ROOT_DIR, 'out'), path.join(stageDir, 'out'), { recursive: true });
    if (fs.existsSync(path.join(ROOT_DIR, 'media'))) {
      fs.cpSync(path.join(ROOT_DIR, 'media'), path.join(stageDir, 'media'), { recursive: true });
    }

    console.log('4/4 打包独立 macOS .app...');
    const { packager } = require('@electron/packager');
    const electronPkg = require('electron/package.json');
    fs.mkdirSync(RELEASE_DIR, { recursive: true });

    const appPaths = await packager({
      dir: stageDir,
      name: 'AI Collab Planner',
      platform: 'darwin',
      arch: process.arch === 'arm64' ? 'arm64' : 'x64',
      electronVersion: electronPkg.version,
      out: RELEASE_DIR,
      overwrite: true,
      asar: true,
      icon: iconPath,
      appBundleId: 'com.leooo.ai-collab-planner',
      appCategoryType: 'public.app-category.productivity'
    });

    console.log('✅ 打包完成:', appPaths[0]);
    const marked = markIterationLogPackaged();
    if (marked > 0) {
      console.log(`📝 已自动更新 ITERATION_LOG.md：${marked} 条迭代标为 ✅ 已打包`);
    } else {
      console.log('ℹ️ ITERATION_LOG.md 暂无需要更新的「⏳ 未打包」记录');
    }
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('❌ 打包失败:', err);
  process.exit(1);
});
