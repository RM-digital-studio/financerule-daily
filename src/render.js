import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { config } from './config.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    // Windows
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    // Linux (GitHub Actions / Ubuntu)
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    // macOS
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    'No headless Chrome/Edge browser found. Set CHROME_PATH in .env or install Google Chrome / Microsoft Edge.'
  );
}

function renderHtmlToPng(htmlContent, outPngPath, width = 1080, height = 1350) {
  const browser = findBrowserExecutable();
  const tmpDir = path.join(config.rootDir, 'tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(path.dirname(outPngPath), { recursive: true });

  const tmpHtml = path.join(tmpDir, `render-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`);
  fs.writeFileSync(tmpHtml, htmlContent, 'utf8');

  const fileUrl = pathToFileURL(tmpHtml).href;
  const userDataDir = path.join(tmpDir, `chrome-profile-${Date.now()}`);

  try {
    execFileSync(
      browser,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--user-data-dir=${userDataDir}`,
        `--window-size=${width},${height}`,
        `--screenshot=${outPngPath}`,
        fileUrl,
      ],
      { stdio: 'pipe', timeout: 30000 }
    );
  } finally {
    try { fs.unlinkSync(tmpHtml); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  if (!fs.existsSync(outPngPath)) {
    throw new Error(`Failed to generate screenshot at ${outPngPath}`);
  }
  return outPngPath;
}

function convertPngToJpg(pngPath, jpgPath) {
  const pyCode = [
    'from PIL import Image',
    'import sys',
    'img = Image.open(sys.argv[1]).convert("RGB")',
    'img.save(sys.argv[2], "JPEG", quality=95, optimize=True)',
  ].join('; ');

  const pythonBins = process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];
  let lastErr = null;
  for (const bin of pythonBins) {
    try {
      execFileSync(bin, ['-c', pyCode, pngPath, jpgPath], { stdio: 'pipe', timeout: 15000 });
      if (fs.existsSync(jpgPath)) return jpgPath;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Failed to convert PNG to JPEG via Python Pillow: ${lastErr?.message || 'python not found'}`);
}

function renderHtmlToImage(htmlContent, outPath, width = 1080, height = 1350) {
  const isJpg = outPath.toLowerCase().endsWith('.jpg') || outPath.toLowerCase().endsWith('.jpeg');
  const pngPath = isJpg ? outPath.replace(/\.jpe?g$/i, '.png') : outPath;
  renderHtmlToPng(htmlContent, pngPath, width, height);
  if (isJpg) {
    convertPngToJpg(pngPath, outPath);
    try { fs.unlinkSync(pngPath); } catch {}
  }
  return outPath;
}

function baseStyles(height = 1350) {
  const isReel = height > 1500;
  const padTop = isReel ? 200 : 76;
  const padBottom = isReel ? 330 : 68;
  return `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 1080px;
      height: ${height}px;
      overflow: hidden;
      font-family: "Segoe UI", "Inter", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
      background: #070B0E;
      color: #F4F7FA;
      -webkit-font-smoothing: antialiased;
    }
    .canvas {
      position: relative;
      width: 1080px;
      height: ${height}px;
      padding: ${padTop}px 82px ${padBottom}px 82px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background:
        radial-gradient(circle at 86% 12%, rgba(16, 185, 129, 0.22) 0%, rgba(16, 185, 129, 0.0) 44%),
        radial-gradient(circle at 12% 88%, rgba(245, 158, 11, 0.13) 0%, rgba(245, 158, 11, 0.0) 42%),
        linear-gradient(155deg, #070B0E 0%, #0C1318 55%, #080E12 100%);
    }
    .grid-overlay {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(rgba(255, 255, 255, 0.028) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255, 255, 255, 0.028) 1px, transparent 1px);
      background-size: 54px 54px;
      pointer-events: none;
    }
    .frame-border {
      position: absolute;
      inset: 28px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 36px;
      pointer-events: none;
    }
    .header {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .brand-pill {
      display: inline-flex;
      align-items: center;
      gap: 14px;
      padding: 12px 22px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.1);
      font-size: 24px;
      font-weight: 600;
      letter-spacing: 0.3px;
      color: #E2E8F0;
    }
    .brand-dot {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #10B981;
      box-shadow: 0 0 18px rgba(16, 185, 129, 0.9);
    }
    .slide-counter {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: 2px;
      color: #94A3B8;
      padding: 12px 22px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.09);
      border: 1px solid rgba(16, 185, 129, 0.25);
    }
    .slide-counter strong {
      color: #34D399;
    }
    .main {
      position: relative;
      z-index: 2;
      display: flex;
      flex-direction: column;
      justify-content: center;
      flex: 1;
      padding: 36px 0;
    }
    .badge {
      display: inline-flex;
      align-self: flex-start;
      align-items: center;
      gap: 10px;
      padding: 12px 24px;
      border-radius: 12px;
      background: rgba(16, 185, 129, 0.14);
      border: 1px solid rgba(16, 185, 129, 0.38);
      color: #34D399;
      font-size: 23px;
      font-weight: 800;
      letter-spacing: 2.2px;
      text-transform: uppercase;
      margin-bottom: 34px;
    }
    .badge-gold {
      background: rgba(245, 158, 11, 0.14);
      border-color: rgba(245, 158, 11, 0.42);
      color: #FBBF24;
    }
    .cover-title {
      font-size: 86px;
      font-weight: 900;
      line-height: 1.08;
      letter-spacing: -2.2px;
      color: #FFFFFF;
      margin-bottom: 38px;
    }
    .cover-title .accent {
      background: linear-gradient(90deg, #34D399 0%, #10B981 55%, #FBBF24 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    .cover-sub {
      font-size: 36px;
      line-height: 1.45;
      color: #CBD5E1;
      max-width: 860px;
      font-weight: 400;
      margin-bottom: 52px;
    }
    .swipe-pill {
      display: inline-flex;
      align-self: flex-start;
      align-items: center;
      gap: 18px;
      padding: 20px 34px;
      border-radius: 18px;
      background: linear-gradient(90deg, #10B981 0%, #059669 100%);
      color: #04130E;
      font-size: 28px;
      font-weight: 800;
      letter-spacing: 0.4px;
      box-shadow: 0 18px 44px rgba(16, 185, 129, 0.28);
    }
    .slide-heading {
      font-size: 66px;
      font-weight: 850;
      line-height: 1.12;
      letter-spacing: -1.4px;
      color: #FFFFFF;
      margin-bottom: 34px;
    }
    .slide-body {
      font-size: 38px;
      line-height: 1.5;
      color: #CBD5E1;
      font-weight: 400;
      margin-bottom: 44px;
    }
    .highlight-card {
      padding: 36px 40px;
      border-radius: 26px;
      background: linear-gradient(145deg, rgba(16, 185, 129, 0.12) 0%, rgba(15, 23, 32, 0.88) 100%);
      border: 1px solid rgba(52, 211, 153, 0.35);
      border-left: 8px solid #10B981;
      box-shadow: 0 24px 50px rgba(0, 0, 0, 0.35);
    }
    .highlight-label {
      font-size: 20px;
      font-weight: 800;
      letter-spacing: 2.2px;
      text-transform: uppercase;
      color: #34D399;
      margin-bottom: 14px;
    }
    .highlight-text {
      font-size: 31px;
      line-height: 1.45;
      color: #F8FAFC;
      font-weight: 600;
    }
    .cta-box {
      padding: 52px;
      border-radius: 34px;
      background: linear-gradient(155deg, rgba(16, 185, 129, 0.16) 0%, rgba(15, 23, 32, 0.94) 65%);
      border: 1px solid rgba(52, 211, 153, 0.4);
      box-shadow: 0 30px 70px rgba(0, 0, 0, 0.45);
    }
    .cta-actions {
      margin-top: 40px;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
    }
    .cta-chip {
      padding: 24px 18px;
      border-radius: 20px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.1);
      text-align: center;
    }
    .cta-chip-title {
      font-size: 26px;
      font-weight: 800;
      color: #34D399;
      margin-bottom: 6px;
    }
    .cta-chip-sub {
      font-size: 21px;
      color: #CBD5E1;
    }
    .footer {
      position: relative;
      z-index: 2;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .progress-track {
      width: 100%;
      height: 8px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.09);
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(90deg, #10B981 0%, #FBBF24 100%);
    }
    .footer-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 24px;
      color: #94A3B8;
      font-weight: 600;
    }
    .footer-cta {
      color: #34D399;
      font-weight: 700;
    }
  `;
}

function wrapSlide({ slideNum, totalSlides, bodyHtml, footerRight, height = 1350 }) {
  const pct = Math.round((slideNum / totalSlides) * 100);
  const numStr = String(slideNum).padStart(2, '0');
  const totStr = String(totalSlides).padStart(2, '0');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>${baseStyles(height)}</style>
</head>
<body>
  <div class="canvas">
    <div class="grid-overlay"></div>
    <div class="frame-border"></div>

    <div class="header">
      <div class="brand-pill">
        <span class="brand-dot"></span>
        <span>${escapeHtml(config.handle)}</span>
      </div>
      <div class="slide-counter"><strong>${numStr}</strong> / ${totStr}</div>
    </div>

    <div class="main">
      ${bodyHtml}
    </div>

    <div class="footer">
      <div class="progress-track">
        <div class="progress-fill" style="width: ${pct}%;"></div>
      </div>
      <div class="footer-row">
        <span>${escapeHtml(config.brandName)} • AI + Personal Finance</span>
        <span class="footer-cta">${escapeHtml(footerRight)}</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function highlightTitleNumbers(title) {
  const escaped = escapeHtml(title);
  return escaped.replace(/(\b\d+%?(?:\/\d+\/\d+)?|\$\d+[kKmM]?|\bAI\b)/g, '<span class="accent">$1</span>');
}

export function renderCarouselSlides(post, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const totalSlides = post.slides.length + 2; // Cover + content slides + CTA
  const pngPaths = [];

  // 1. Cover Slide
  const coverHtml = wrapSlide({
    slideNum: 1,
    totalSlides,
    footerRight: 'SWIPE TO LEARN →',
    bodyHtml: `
      <div class="badge">${escapeHtml(post.category || 'AI + WEALTH')}</div>
      <h1 class="cover-title">${highlightTitleNumbers(post.title)}</h1>
      <p class="cover-sub">${escapeHtml(post.subtitle)}</p>
      <div class="swipe-pill">
        <span>Swipe for the full playbook</span>
        <span>→</span>
      </div>
    `,
  });
  const coverPath = path.join(outDir, 'slide-01-cover.jpg');
  renderHtmlToImage(coverHtml, coverPath, 1080, 1350);
  pngPaths.push(coverPath);

  // 2. Content Slides
  post.slides.forEach((slide, idx) => {
    const slideNum = idx + 2;
    const isPrompt = String(slide.highlight || '').toLowerCase().startsWith('prompt:');
    const html = wrapSlide({
      slideNum,
      totalSlides,
      footerRight: 'SAVE THIS RULE →',
      bodyHtml: `
        <div class="badge">${escapeHtml(slide.tag || `STEP 0${idx + 1}`)}</div>
        <h2 class="slide-heading">${escapeHtml(slide.heading)}</h2>
        <p class="slide-body">${escapeHtml(slide.body)}</p>
        ${
          slide.highlight
            ? `<div class="highlight-card">
                <div class="highlight-label">${isPrompt ? 'COPY-PASTE AI PROMPT' : 'KEY TAKEAWAY'}</div>
                <div class="highlight-text">${escapeHtml(slide.highlight)}</div>
              </div>`
            : ''
        }
      `,
    });
    const fileName = `slide-${String(slideNum).padStart(2, '0')}.jpg`;
    const slidePath = path.join(outDir, fileName);
    renderHtmlToImage(html, slidePath, 1080, 1350);
    pngPaths.push(slidePath);
  });

  // 3. Final CTA Slide
  const ctaHtml = wrapSlide({
    slideNum: totalSlides,
    totalSlides,
    footerRight: config.handle,
    bodyHtml: `
      <div class="cta-box">
        <div class="badge badge-gold">NEXT STEP</div>
        <h2 class="slide-heading">${escapeHtml(post.ctaHeading || 'Build Smarter Money Systems')}</h2>
        <p class="slide-body" style="margin-bottom: 12px;">${escapeHtml(post.ctaBody)}</p>
        <div class="cta-actions">
          <div class="cta-chip">
            <div class="cta-chip-title">SAVE</div>
            <div class="cta-chip-sub">Revisit anytime</div>
          </div>
          <div class="cta-chip">
            <div class="cta-chip-title">FOLLOW</div>
            <div class="cta-chip-sub">Daily AI wealth rules</div>
          </div>
          <div class="cta-chip">
            <div class="cta-chip-title">LINK IN BIO</div>
            <div class="cta-chip-sub">Free AI Toolkit</div>
          </div>
        </div>
      </div>
    `,
  });
  const ctaPath = path.join(outDir, `slide-${String(totalSlides).padStart(2, '0')}-cta.jpg`);
  renderHtmlToImage(ctaHtml, ctaPath, 1080, 1350);
  pngPaths.push(ctaPath);

  return pngPaths;
}

export function renderReelVideo(post, outDir) {
  const framesDir = path.join(outDir, 'reel-frames');
  fs.mkdirSync(framesDir, { recursive: true });
  const totalSlides = post.slides.length + 2;

  // 1. Cover Frame (1080x1920 Reel Safe Zone)
  const coverHtml = wrapSlide({
    slideNum: 1,
    totalSlides,
    height: 1920,
    footerRight: 'WATCH TILL THE END →',
    bodyHtml: `
      <div class="badge">${escapeHtml(post.category || 'AI + WEALTH')}</div>
      <h1 class="cover-title">${highlightTitleNumbers(post.title)}</h1>
      <p class="cover-sub">${escapeHtml(post.subtitle)}</p>
      <div class="swipe-pill">
        <span>Turn sound on</span>
        <span>🔊</span>
      </div>
    `,
  });
  renderHtmlToPng(coverHtml, path.join(framesDir, 'reel-01-cover.png'), 1080, 1920);

  // 2. Content Frames
  post.slides.forEach((slide, idx) => {
    const slideNum = idx + 2;
    const isPrompt = String(slide.highlight || '').toLowerCase().startsWith('prompt:');
    const html = wrapSlide({
      slideNum,
      totalSlides,
      height: 1920,
      footerRight: 'SAVE THIS REEL →',
      bodyHtml: `
        <div class="badge">${escapeHtml(slide.tag || `RULE 0${idx + 1}`)}</div>
        <h2 class="slide-heading">${escapeHtml(slide.heading)}</h2>
        <p class="slide-body">${escapeHtml(slide.body)}</p>
        ${
          slide.highlight
            ? `<div class="highlight-card">
                <div class="highlight-label">${isPrompt ? 'COPY-PASTE AI PROMPT' : 'KEY TAKEAWAY'}</div>
                <div class="highlight-text">${escapeHtml(slide.highlight)}</div>
              </div>`
            : ''
        }
      `,
    });
    renderHtmlToPng(html, path.join(framesDir, `reel-${String(slideNum).padStart(2, '0')}.png`), 1080, 1920);
  });

  // 3. CTA Frame
  const ctaHtml = wrapSlide({
    slideNum: totalSlides,
    totalSlides,
    height: 1920,
    footerRight: config.handle,
    bodyHtml: `
      <div class="cta-box">
        <div class="badge badge-gold">NEXT STEP</div>
        <h2 class="slide-heading">${escapeHtml(post.ctaHeading || 'Build Smarter Money Systems')}</h2>
        <p class="slide-body" style="margin-bottom: 12px;">${escapeHtml(post.ctaBody)}</p>
        <div class="cta-actions">
          <div class="cta-chip">
            <div class="cta-chip-title">SAVE</div>
            <div class="cta-chip-sub">Revisit anytime</div>
          </div>
          <div class="cta-chip">
            <div class="cta-chip-title">FOLLOW</div>
            <div class="cta-chip-sub">3x daily rules</div>
          </div>
          <div class="cta-chip">
            <div class="cta-chip-title">LINK IN BIO</div>
            <div class="cta-chip-sub">Free AI Toolkit</div>
          </div>
        </div>
      </div>
    `,
  });
  renderHtmlToPng(ctaHtml, path.join(framesDir, `reel-${String(totalSlides).padStart(2, '0')}-cta.png`), 1080, 1920);

  const postJsonPath = path.join(outDir, 'post.json');
  fs.writeFileSync(postJsonPath, JSON.stringify(post, null, 2), 'utf8');

  const outMp4 = path.join(outDir, `${post.slug}-reel.mp4`);
  const scriptPath = path.join(config.rootDir, 'scripts', 'build_reel.py');
  const pythonBins = process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];
  let lastErr = null;
  for (const bin of pythonBins) {
    try {
      const stdout = execFileSync(bin, [scriptPath, postJsonPath, framesDir, outMp4], {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 180000,
      });
      if (stdout.trim()) console.log(stdout.trim());
      if (fs.existsSync(outMp4)) return outMp4;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Failed to build Reel MP4: ${lastErr?.stderr || lastErr?.message || 'python/ffmpeg error'}`);
}

export function renderProfileAvatar(outPath = path.join(config.assetsDir, 'profile-avatar.png')) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1080px;
    overflow: hidden;
    background: #070B0E;
    font-family: "Segoe UI", "Inter", Arial, sans-serif;
  }
  .wrap {
    width: 1080px;
    height: 1080px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    position: relative;
    background:
      radial-gradient(circle at 50% 38%, rgba(16, 185, 129, 0.28) 0%, rgba(16, 185, 129, 0) 56%),
      radial-gradient(circle at 78% 80%, rgba(245, 158, 11, 0.16) 0%, rgba(245, 158, 11, 0) 45%),
      linear-gradient(145deg, #06090C 0%, #0D161C 100%);
  }
  .ring {
    width: 820px;
    height: 820px;
    border-radius: 50%;
    border: 10px solid rgba(16, 185, 129, 0.45);
    box-shadow: 0 0 90px rgba(16, 185, 129, 0.22), inset 0 0 60px rgba(16, 185, 129, 0.1);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: rgba(7, 11, 14, 0.72);
  }
  .mark {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 18px;
  }
  .monogram {
    font-size: 270px;
    font-weight: 900;
    letter-spacing: -14px;
    line-height: 1;
    background: linear-gradient(135deg, #FFFFFF 20%, #34D399 70%, #FBBF24 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .sub {
    font-size: 40px;
    font-weight: 800;
    letter-spacing: 12px;
    color: #34D399;
    text-transform: uppercase;
    margin-top: 12px;
  }
  .tag {
    margin-top: 22px;
    padding: 10px 28px;
    border-radius: 999px;
    background: rgba(245, 158, 11, 0.14);
    border: 2px solid rgba(251, 191, 36, 0.45);
    color: #FBBF24;
    font-size: 26px;
    font-weight: 800;
    letter-spacing: 4px;
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="ring">
      <div class="mark">
        <div class="monogram">FR</div>
      </div>
      <div class="sub">FINANCE RULE</div>
      <div class="tag">AI • DAILY</div>
    </div>
  </div>
</body>
</html>`;
  return renderHtmlToPng(html, outPath, 1080, 1080);
}
