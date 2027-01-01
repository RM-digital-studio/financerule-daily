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
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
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

/**
 * Generates bespoke editorial SVG visual charts/diagrams per slide so carousels
 * feel like Wall Street Journal / VisualizeValue research decks — never plain text boxes.
 */
function buildCoverVisualSvg(post) {
  const text = `${post.title} ${post.category}`.toLowerCase();

  if (text.includes('50/30/20') || text.includes('budget')) {
    return `
      <div class="visual-panel">
        <div class="vp-header">
          <span class="mono-label">AUTOMATED PAYDAY ALLOCATION</span>
          <span class="vp-pill">ZERO WILLPOWER</span>
        </div>
        <div class="split-bar">
          <div class="sb-seg sb-needs" style="width:50%"><span>50% NEEDS</span></div>
          <div class="sb-seg sb-wants" style="width:30%"><span>30% WANTS</span></div>
          <div class="sb-seg sb-wealth" style="width:20%"><span>20% WEALTH</span></div>
        </div>
        <div class="vp-metrics">
          <div class="vp-metric"><span class="vp-m-lbl">MANUAL BUDGET</span><span class="vp-m-bad">90% quit in 60 days</span></div>
          <div class="vp-metric"><span class="vp-m-lbl">AI + AUTO-TRANSFER</span><span class="vp-m-good">Runs 365 days/yr</span></div>
        </div>
      </div>`;
  }

  if (text.includes('bill') || text.includes('leak') || text.includes('cut') || text.includes('debt')) {
    return `
      <div class="visual-panel">
        <div class="vp-header">
          <span class="mono-label">BEFORE VS. AFTER AI AUDIT</span>
          <span class="vp-pill">+$27,400 / 10 YRS</span>
        </div>
        <div class="compare-grid">
          <div class="cmp-col cmp-bad">
            <div class="cmp-tag">WITHOUT AI AUDIT</div>
            <div class="cmp-big">$2,400<span>/mo</span></div>
            <div class="cmp-sub">Hidden subscriptions, auto-renew hikes & zero negotiation</div>
          </div>
          <div class="cmp-arrow">→</div>
          <div class="cmp-col cmp-good">
            <div class="cmp-tag">WITH 5 AI PROMPTS</div>
            <div class="cmp-big">$1,920<span>/mo</span></div>
            <div class="cmp-sub">$480/mo redirected into compounding index funds</div>
          </div>
        </div>
      </div>`;
  }

  // Default prestigious compounding curve visual (VisualizeValue / WSJ style)
  return `
    <div class="visual-panel">
      <div class="vp-header">
        <span class="mono-label">SYSTEMS VS. GUESSWORK</span>
        <span class="vp-pill">COMPOUNDING EDGE</span>
      </div>
      <svg viewBox="0 0 840 190" width="100%" height="185" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0B6E4F" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#0B6E4F" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        <line x1="20" y1="162" x2="820" y2="162" stroke="#D5CEC0" stroke-width="1.5"/>
        <line x1="20" y1="112" x2="820" y2="112" stroke="#E5DFD3" stroke-width="1" stroke-dasharray="6 6"/>
        <line x1="20" y1="62" x2="820" y2="62" stroke="#E5DFD3" stroke-width="1" stroke-dasharray="6 6"/>
        <!-- Flat / manual line -->
        <path d="M 30 154 L 810 132" fill="none" stroke="#B91C1C" stroke-width="3" stroke-dasharray="8 8" opacity="0.7"/>
        <text x="615" y="122" fill="#991B1B" font-family="Consolas, monospace" font-size="16" font-weight="700">OLD HABITS (LINEAR)</text>
        <!-- Exponential AI + Wealth system curve -->
        <path d="M 30 154 C 240 150, 460 128, 620 78 C 700 52, 760 28, 810 16 L 810 162 L 30 162 Z" fill="url(#areaGrad)"/>
        <path d="M 30 154 C 240 150, 460 128, 620 78 C 700 52, 760 28, 810 16" fill="none" stroke="#0B6E4F" stroke-width="5" stroke-linecap="round"/>
        <circle cx="810" cy="16" r="8" fill="#0B6E4F"/>
        <text x="350" y="34" fill="#0B6E4F" font-family="Consolas, monospace" font-size="17" font-weight="700">AI + WEALTH SYSTEM (EXPONENTIAL)</text>
      </svg>
    </div>`;
}

function editorialCarouselStyles() {
  return `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 1080px;
      height: 1350px;
      overflow: hidden;
      background: #F4EFE6;
      color: #141414;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .page {
      position: relative;
      width: 1080px;
      height: 1350px;
      padding: 64px 74px 58px 74px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background:
        radial-gradient(circle at 92% 8%, rgba(11, 110, 79, 0.08) 0%, transparent 42%),
        linear-gradient(180deg, #F6F2E9 0%, #EFE9DC 100%);
    }
    .ledger-lines {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(rgba(20, 20, 20, 0.03) 1px, transparent 1px),
        linear-gradient(90deg, rgba(20, 20, 20, 0.03) 1px, transparent 1px);
      background-size: 48px 48px;
      pointer-events: none;
    }
    .masthead {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-bottom: 22px;
      border-bottom: 2px solid #141414;
    }
    .mast-left {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .mast-square {
      width: 42px;
      height: 42px;
      border-radius: 8px;
      background: #141414;
      color: #F4EFE6;
      font-family: Georgia, "Times New Roman", serif;
      font-size: 22px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      letter-spacing: -1px;
    }
    .mast-brand {
      font-family: Consolas, "Courier New", monospace;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 2.2px;
      text-transform: uppercase;
      color: #141414;
    }
    .mast-right {
      font-family: Consolas, "Courier New", monospace;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 1.8px;
      color: #0B6E4F;
    }
    .body {
      position: relative;
      z-index: 2;
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: 28px 0;
    }
    .kicker {
      display: inline-flex;
      align-self: flex-start;
      align-items: center;
      gap: 10px;
      padding: 8px 18px;
      background: #0B6E4F;
      color: #F8F6F0;
      font-family: Consolas, "Courier New", monospace;
      font-size: 19px;
      font-weight: 700;
      letter-spacing: 2.2px;
      text-transform: uppercase;
      border-radius: 4px;
      margin-bottom: 28px;
    }
    .kicker-ink {
      background: #141414;
      color: #F4EFE6;
    }
    .cover-title {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 84px;
      font-weight: 700;
      line-height: 1.04;
      letter-spacing: -1.8px;
      color: #111111;
      margin-bottom: 28px;
    }
    .cover-title .hl {
      color: #0B6E4F;
      font-style: italic;
    }
    .cover-sub {
      font-size: 33px;
      line-height: 1.42;
      color: #3F3B34;
      font-weight: 400;
      margin-bottom: 38px;
      max-width: 890px;
    }
    .visual-panel {
      background: #FFFDF9;
      border: 2px solid #141414;
      border-radius: 14px;
      padding: 28px 30px;
      box-shadow: 8px 8px 0px #141414;
    }
    .vp-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 20px;
    }
    .mono-label {
      font-family: Consolas, "Courier New", monospace;
      font-size: 17px;
      font-weight: 700;
      letter-spacing: 1.8px;
      color: #57524A;
      text-transform: uppercase;
    }
    .vp-pill {
      font-family: Consolas, "Courier New", monospace;
      font-size: 16px;
      font-weight: 700;
      padding: 5px 12px;
      border-radius: 4px;
      background: rgba(11, 110, 79, 0.12);
      color: #0B6E4F;
    }
    .compare-grid {
      display: grid;
      grid-template-columns: 1fr 44px 1fr;
      align-items: center;
      gap: 14px;
    }
    .cmp-col {
      padding: 20px 22px;
      border-radius: 10px;
    }
    .cmp-bad {
      background: #FDF2F2;
      border: 1.5px solid #FECACA;
    }
    .cmp-good {
      background: #ECFDF5;
      border: 1.5px solid #6EE7B7;
    }
    .cmp-tag {
      font-family: Consolas, monospace;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: 1.2px;
      margin-bottom: 8px;
    }
    .cmp-bad .cmp-tag { color: #B91C1C; }
    .cmp-good .cmp-tag { color: #0B6E4F; }
    .cmp-big {
      font-family: Georgia, serif;
      font-size: 52px;
      font-weight: 700;
      line-height: 1;
      margin-bottom: 8px;
      color: #141414;
    }
    .cmp-big span { font-size: 24px; color: #57524A; }
    .cmp-sub { font-size: 19px; line-height: 1.35; color: #4A463E; }
    .cmp-arrow { font-size: 36px; font-weight: 900; text-align: center; color: #141414; }
    .split-bar {
      display: flex;
      height: 62px;
      border-radius: 8px;
      overflow: hidden;
      border: 2px solid #141414;
      margin-bottom: 18px;
    }
    .sb-seg {
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: Consolas, monospace;
      font-size: 18px;
      font-weight: 700;
      color: #FFFDF9;
    }
    .sb-needs { background: #1E293B; }
    .sb-wants { background: #64748B; }
    .sb-wealth { background: #0B6E4F; }
    .vp-metrics {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }
    .vp-metric {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 12px 16px;
      background: #F6F2E9;
      border-radius: 8px;
    }
    .vp-m-lbl { font-family: Consolas, monospace; font-size: 14px; font-weight: 700; color: #6B665C; }
    .vp-m-bad { font-size: 21px; font-weight: 700; color: #B91C1C; }
    .vp-m-good { font-size: 21px; font-weight: 700; color: #0B6E4F; }

    /* Content Slides */
    .step-row {
      display: flex;
      align-items: baseline;
      gap: 24px;
      margin-bottom: 22px;
    }
    .step-num {
      font-family: Georgia, serif;
      font-size: 112px;
      font-weight: 700;
      line-height: 0.9;
      color: #0B6E4F;
      opacity: 0.92;
    }
    .step-meta {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .slide-heading {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 64px;
      font-weight: 700;
      line-height: 1.08;
      letter-spacing: -1.2px;
      color: #111111;
      margin-bottom: 26px;
    }
    .slide-body {
      font-size: 36px;
      line-height: 1.48;
      color: #2B2925;
      font-weight: 400;
      margin-bottom: 38px;
    }
    .terminal-card {
      background: #14171A;
      color: #F4F7FA;
      border-radius: 14px;
      overflow: hidden;
      border: 2px solid #141414;
      box-shadow: 8px 8px 0px #0B6E4F;
    }
    .term-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 22px;
      background: #1F2429;
      border-bottom: 1px solid rgba(255,255,255,0.08);
    }
    .term-dots { display: flex; gap: 8px; }
    .term-dots span { width: 12px; height: 12px; border-radius: 50%; background: #475569; }
    .term-dots span:first-child { background: #EF4444; }
    .term-dots span:nth-child(2) { background: #F59E0B; }
    .term-dots span:nth-child(3) { background: #10B981; }
    .term-title {
      font-family: Consolas, monospace;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 1.6px;
      color: #34D399;
      text-transform: uppercase;
    }
    .term-body {
      padding: 28px 32px;
      font-family: Consolas, "Courier New", monospace;
      font-size: 27px;
      line-height: 1.5;
      color: #E2E8F0;
    }
    .takeaway-card {
      background: #FFFDF9;
      border: 2px solid #141414;
      border-left: 10px solid #0B6E4F;
      border-radius: 12px;
      padding: 30px 34px;
      box-shadow: 8px 8px 0px #141414;
    }
    .takeaway-lbl {
      font-family: Consolas, monospace;
      font-size: 17px;
      font-weight: 700;
      letter-spacing: 2px;
      color: #0B6E4F;
      text-transform: uppercase;
      margin-bottom: 10px;
    }
    .takeaway-txt {
      font-size: 31px;
      line-height: 1.42;
      font-weight: 700;
      color: #141414;
    }
    .cta-panel {
      background: #141414;
      color: #F6F2E9;
      border-radius: 18px;
      padding: 50px;
      box-shadow: 12px 12px 0px #0B6E4F;
    }
    .cta-panel .slide-heading { color: #F6F2E9; margin-bottom: 22px; }
    .cta-panel .slide-body { color: #D6CFC2; margin-bottom: 34px; font-size: 33px; }
    .cta-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
    }
    .cta-box {
      padding: 22px 16px;
      border-radius: 10px;
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.14);
      text-align: center;
    }
    .cta-box-t { font-family: Consolas, monospace; font-size: 22px; font-weight: 700; color: #34D399; margin-bottom: 6px; }
    .cta-box-s { font-size: 19px; color: #E2E8F0; }

    .footer {
      position: relative;
      z-index: 2;
      padding-top: 20px;
      border-top: 2px solid #141414;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: Consolas, monospace;
      font-size: 20px;
      font-weight: 700;
      color: #3F3B34;
    }
    .footer-right {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: #0B6E4F;
      letter-spacing: 1px;
    }
  `;
}

function wrapEditorialSlide({ slideNum, totalSlides, bodyHtml, footerRight }) {
  const numStr = String(slideNum).padStart(2, '0');
  const totStr = String(totalSlides).padStart(2, '0');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>${editorialCarouselStyles()}</style>
</head>
<body>
  <div class="page">
    <div class="ledger-lines"></div>
    <div class="masthead">
      <div class="mast-left">
        <div class="mast-square">FR</div>
        <div class="mast-brand">${escapeHtml(config.brandName)}</div>
      </div>
      <div class="mast-right">PAGE ${numStr} / ${totStr}</div>
    </div>
    <div class="body">${bodyHtml}</div>
    <div class="footer">
      <span>${escapeHtml(config.handle)}</span>
      <span class="footer-right">${escapeHtml(footerRight)}</span>
    </div>
  </div>
</body>
</html>`;
}

function highlightEditorialTitle(title) {
  const escaped = escapeHtml(title);
  return escaped.replace(/(\b\d+%?(?:\/\d+\/\d+)?|\$\d+[kKmM]?|\bAI\b)/g, '<span class="hl">$1</span>');
}

export function renderCarouselSlides(post, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const totalSlides = post.slides.length + 2;
  const jpgPaths = [];

  // 1. Editorial Cover Slide with Visual Chart / Split Contrast
  const coverHtml = wrapEditorialSlide({
    slideNum: 1,
    totalSlides,
    footerRight: 'SWIPE PLAYBOOK →',
    bodyHtml: `
      <div class="kicker">${escapeHtml(post.category || 'AI + WEALTH RESEARCH')}</div>
      <h1 class="cover-title">${highlightEditorialTitle(post.title)}</h1>
      <p class="cover-sub">${escapeHtml(post.subtitle)}</p>
      ${buildCoverVisualSvg(post)}
    `,
  });
  const coverPath = path.join(outDir, 'slide-01-cover.jpg');
  renderHtmlToImage(coverHtml, coverPath, 1080, 1350);
  jpgPaths.push(coverPath);

  // 2. Editorial Content Slides (with Dark Terminal UI for AI prompts & Crisp Ledger Callouts for rules)
  post.slides.forEach((slide, idx) => {
    const slideNum = idx + 2;
    const stepStr = String(idx + 1).padStart(2, '0');
    const isPrompt = String(slide.highlight || '').toLowerCase().includes('prompt:');

    const highlightHtml = slide.highlight
      ? isPrompt
        ? `<div class="terminal-card">
            <div class="term-bar">
              <div class="term-dots"><span></span><span></span><span></span></div>
              <div class="term-title">&gt;_ COPY-PASTE AI PROMPT</div>
            </div>
            <div class="term-body">${escapeHtml(slide.highlight.replace(/^Prompt:\s*/i, ''))}</div>
          </div>`
        : `<div class="takeaway-card">
            <div class="takeaway-lbl">THE FINANCE RULE</div>
            <div class="takeaway-txt">${escapeHtml(slide.highlight)}</div>
          </div>`
      : '';

    const html = wrapEditorialSlide({
      slideNum,
      totalSlides,
      footerRight: 'SAVE THIS RULE →',
      bodyHtml: `
        <div class="step-row">
          <div class="step-num">${stepStr}</div>
          <div class="step-meta">
            <div class="kicker kicker-ink" style="margin-bottom:0;">${escapeHtml(slide.tag || `STEP ${stepStr}`)}</div>
          </div>
        </div>
        <h2 class="slide-heading">${escapeHtml(slide.heading)}</h2>
        <p class="slide-body">${escapeHtml(slide.body)}</p>
        ${highlightHtml}
      `,
    });

    const slidePath = path.join(outDir, `slide-${String(slideNum).padStart(2, '0')}.jpg`);
    renderHtmlToImage(html, slidePath, 1080, 1350);
    jpgPaths.push(slidePath);
  });

  // 3. Editorial High-Contrast Ink CTA Slide
  const ctaHtml = wrapEditorialSlide({
    slideNum: totalSlides,
    totalSlides,
    footerRight: 'FOLLOW FOR DAILY SYSTEMS',
    bodyHtml: `
      <div class="cta-panel">
        <div class="kicker" style="margin-bottom:24px;">FREE RESOURCE</div>
        <h2 class="slide-heading">${escapeHtml(post.ctaHeading || 'Build Smarter Money Systems')}</h2>
        <p class="slide-body">${escapeHtml(post.ctaBody)}</p>
        <div class="cta-grid">
          <div class="cta-box">
            <div class="cta-box-t">SAVE</div>
            <div class="cta-box-s">Keep this playbook</div>
          </div>
          <div class="cta-box">
            <div class="cta-box-t">FOLLOW</div>
            <div class="cta-box-s">3x daily AI rules</div>
          </div>
          <div class="cta-box">
            <div class="cta-box-t">LINK IN BIO</div>
            <div class="cta-box-s">AI Finance Toolkit</div>
          </div>
        </div>
      </div>
    `,
  });
  const ctaPath = path.join(outDir, `slide-${String(totalSlides).padStart(2, '0')}-cta.jpg`);
  renderHtmlToImage(ctaHtml, ctaPath, 1080, 1350);
  jpgPaths.push(ctaPath);

  return jpgPaths;
}

/**
 * Renders high-impact 1080x1920 cinematic Editorial Dark-Ink Reel frames specifically designed
 * for dynamic Ken Burns motion + LIVE WORD-BY-WORD KINETIC CAPTIONS in the lower-center zone.
 */
function reelFrameHtml({ badge, bigStat, headline, visualHtml, stepNum, totalSteps }) {
  const pct = Math.round((stepNum / totalSteps) * 100);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1920px;
    overflow: hidden;
    background: #0B0D10;
    color: #F6F2E9;
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Arial, sans-serif;
  }
  .scene {
    position: relative;
    width: 1080px;
    height: 1920px;
    padding: 155px 76px 140px 76px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background:
      radial-gradient(ellipse at 50% 18%, rgba(16, 185, 129, 0.22) 0%, transparent 52%),
      radial-gradient(ellipse at 85% 78%, rgba(217, 119, 6, 0.14) 0%, transparent 45%),
      linear-gradient(175deg, #090B0E 0%, #11151B 52%, #090C10 100%);
  }
  .grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(246, 242, 233, 0.032) 1px, transparent 1px),
      linear-gradient(90deg, rgba(246, 242, 233, 0.032) 1px, transparent 1px);
    background-size: 60px 60px;
    pointer-events: none;
  }
  .top-bar {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .brand-chip {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 10px 22px;
    border-radius: 999px;
    background: rgba(246, 242, 233, 0.07);
    border: 1px solid rgba(246, 242, 233, 0.16);
    font-family: Consolas, monospace;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: 1px;
    color: #F6F2E9;
  }
  .dot { width: 12px; height: 12px; border-radius: 50%; background: #10B981; box-shadow: 0 0 14px #10B981; }
  .step-tag {
    font-family: Consolas, monospace;
    font-size: 21px;
    font-weight: 700;
    letter-spacing: 2px;
    color: #FBBF24;
  }
  .upper-stage {
    position: relative;
    z-index: 2;
    margin-top: 38px;
    background: #F5F1E8;
    color: #141414;
    border-radius: 26px;
    padding: 46px 48px;
    border: 3px solid #10B981;
    box-shadow: 0 32px 80px rgba(0, 0, 0, 0.65);
  }
  .card-badge {
    display: inline-block;
    padding: 8px 18px;
    border-radius: 6px;
    background: #0B6E4F;
    color: #FFFDF9;
    font-family: Consolas, monospace;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: 2px;
    text-transform: uppercase;
    margin-bottom: 22px;
  }
  .big-stat {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 92px;
    font-weight: 700;
    line-height: 1.0;
    color: #0B6E4F;
    letter-spacing: -2px;
    margin-bottom: 14px;
  }
  .card-headline {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 56px;
    font-weight: 700;
    line-height: 1.12;
    letter-spacing: -1px;
    color: #111111;
    margin-bottom: 20px;
  }
  .card-visual {
    margin-top: 14px;
    padding: 20px 24px;
    border-radius: 12px;
    background: #14171A;
    color: #E2E8F0;
    font-family: Consolas, monospace;
    font-size: 24px;
    line-height: 1.42;
    border-left: 6px solid #10B981;
  }
  .caption-zone-spacer {
    flex: 1;
    /* Reserved clean dark stage (y ~ 1050 to 1560) where LIVE word-by-word kinetic captions pop! */
  }
  .progress-wrap {
    position: relative;
    z-index: 2;
    margin-bottom: 160px;
  }
  .progress-track {
    width: 100%;
    height: 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    overflow: hidden;
  }
  .progress-fill {
    height: 100%;
    background: linear-gradient(90deg, #10B981, #FBBF24);
    width: ${pct}%;
  }
</style>
</head>
<body>
  <div class="scene">
    <div class="grid"></div>
    <div class="top-bar">
      <div class="brand-chip"><span class="dot"></span><span>${escapeHtml(config.handle)}</span></div>
      <div class="step-tag">${String(stepNum).padStart(2, '0')} / ${String(totalSteps).padStart(2, '0')}</div>
    </div>

    <div class="upper-stage">
      <div class="card-badge">${escapeHtml(badge)}</div>
      ${bigStat ? `<div class="big-stat">${escapeHtml(bigStat)}</div>` : ''}
      <div class="card-headline">${escapeHtml(headline)}</div>
      ${visualHtml ? `<div class="card-visual">${escapeHtml(visualHtml)}</div>` : ''}
    </div>

    <div class="caption-zone-spacer"></div>

    <div class="progress-wrap">
      <div class="progress-track"><div class="progress-fill"></div></div>
    </div>
  </div>
</body>
</html>`;
}

export function renderReelVideo(post, outDir) {
  const framesDir = path.join(outDir, 'reel-frames');
  fs.mkdirSync(framesDir, { recursive: true });
  const totalSteps = post.slides.length + 2;

  // Extract a punchy stat from the title if present (e.g. "20%", "50/30/20", "$100K", "72")
  const statMatch = post.title.match(/(\$\d+[kKmM]?|\d+%|\d+\/\d+\/\d+|Rule of \d+)/i);
  const coverStat = statMatch ? statMatch[1] : '';

  // 1. Cover visual beat
  renderHtmlToPng(
    reelFrameHtml({
      badge: post.category || 'AI + WEALTH',
      bigStat: coverStat,
      headline: post.title,
      visualHtml: post.subtitle,
      stepNum: 1,
      totalSteps,
    }),
    path.join(framesDir, 'reel-01-cover.png'),
    1080,
    1920
  );

  // 2. Content visual beats (upper editorial paper card; lower-center reserved for live kinetic captions)
  post.slides.forEach((slide, idx) => {
    const stepNum = idx + 2;
    renderHtmlToPng(
      reelFrameHtml({
        badge: slide.tag || `RULE 0${idx + 1}`,
        bigStat: `#0${idx + 1}`,
        headline: slide.heading,
        visualHtml: slide.highlight || '',
        stepNum,
        totalSteps,
      }),
      path.join(framesDir, `reel-${String(stepNum).padStart(2, '0')}.png`),
      1080,
      1920
    );
  });

  // 3. CTA visual beat
  renderHtmlToPng(
    reelFrameHtml({
      badge: 'NEXT STEP',
      bigStat: 'SAVE THIS',
      headline: post.ctaHeading || 'Build Smarter Money Systems',
      visualHtml: `Follow ${config.handle} • Free AI Finance Toolkit in bio`,
      stepNum: totalSteps,
      totalSteps,
    }),
    path.join(framesDir, `reel-${String(totalSteps).padStart(2, '0')}-cta.png`),
    1080,
    1920
  );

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
        timeout: 240000,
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
    background: #F4EFE6;
    font-family: Georgia, "Times New Roman", serif;
  }
  .wrap {
    width: 1080px;
    height: 1080px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at 50% 45%, #FAF7F0 0%, #EBE3D3 100%);
  }
  .emblem {
    width: 820px;
    height: 820px;
    border-radius: 50%;
    background: #141414;
    border: 14px solid #0B6E4F;
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.28);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .monogram {
    font-size: 290px;
    font-weight: 700;
    letter-spacing: -16px;
    line-height: 0.95;
    color: #F6F2E9;
  }
  .monogram span { color: #10B981; font-style: italic; }
  .rule {
    width: 340px;
    height: 4px;
    background: #10B981;
    margin: 26px 0 20px 0;
  }
  .sub {
    font-family: Consolas, monospace;
    font-size: 34px;
    font-weight: 700;
    letter-spacing: 10px;
    color: #D6CFC2;
    text-transform: uppercase;
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="emblem">
      <div class="monogram">F<span>R</span></div>
      <div class="rule"></div>
      <div class="sub">FINANCE RULE</div>
    </div>
  </div>
</body>
</html>`;
  return renderHtmlToPng(html, outPath, 1080, 1080);
}
