import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { generatePostContent, loadHistory, saveHistory } from './generate-content.js';
import { findBrowserExecutable, renderCarouselSlides, renderProfileAvatar } from './render.js';
import { uploadCarouselImages } from './host.js';
import {
  publishCarouselToInstagram,
  publishCarouselViaMakeWebhook,
  verifyInstagramCredentials,
} from './instagram.js';

function parseArgs(argv) {
  const args = {
    mode: 'preview',
    topic: '',
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--logo') args.mode = 'logo';
    else if (token === '--preview') args.mode = 'preview';
    else if (token === '--publish') args.mode = 'publish';
    else if (token === '--check') args.mode = 'check';
    else if (token === '--topic' && argv[i + 1]) {
      args.topic = argv[++i];
    }
  }
  return args;
}

async function runCheck() {
  console.log(`\n=== ${config.brandName} (${config.handle}) Health Check ===\n`);

  try {
    const browser = findBrowserExecutable();
    console.log(`[OK] Headless renderer found: ${browser}`);
  } catch (err) {
    console.log(`[MISSING] ${err.message}`);
  }

  console.log(`[INFO] Content provider: ${config.aiProvider}`);
  if (config.aiProvider === 'gemini') {
    console.log(config.geminiApiKey ? '[OK] GEMINI_API_KEY configured' : '[WARN] GEMINI_API_KEY not set (will fallback to content bank)');
  } else if (config.aiProvider === 'openai') {
    console.log(config.openaiApiKey ? '[OK] OPENAI_API_KEY configured' : '[WARN] OPENAI_API_KEY not set (will fallback to content bank)');
  } else {
    console.log('[OK] Using built-in viral content bank (zero API cost)');
  }

  const hasCloud = Boolean(config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret);
  if (hasCloud) {
    console.log('[OK] Cloudinary image hosting configured');
  } else if (config.githubMediaRepo) {
    console.log(`[OK] GitHub Raw image hosting configured (${config.githubMediaRepo})`);
  } else {
    console.log('[PENDING] Set GITHUB_MEDIA_REPO or Cloudinary credentials in .env (needed for --publish)');
  }

  if (config.makeWebhookUrl) {
    console.log('[OK] Make.com webhook configured (MAKE_WEBHOOK_URL) — will publish via Make.com');
  } else if (config.instagram.userId && config.instagram.accessToken) {
    try {
      const ig = await verifyInstagramCredentials();
      console.log(`[OK] Instagram connected: @${ig.username} (ID: ${ig.id}, Posts: ${ig.media_count ?? 0})`);
    } catch (err) {
      console.log(`[ERROR] Instagram check failed: ${err.message}`);
    }
  } else {
    console.log('[PENDING] Neither MAKE_WEBHOOK_URL nor IG_USER_ID/IG_ACCESS_TOKEN set in .env (needed for --publish)');
  }
  console.log('');
}

async function runLogo() {
  const outPath = renderProfileAvatar();
  console.log(`[OK] Profile avatar rendered: ${outPath}`);
}

async function runPipeline({ livePublish, customTopic }) {
  console.log(`\n=== ${config.brandName} (${config.handle}) — ${livePublish ? 'LIVE PUBLISH' : 'PREVIEW MODE'} ===\n`);

  const post = await generatePostContent({ customTopic });
  const datePrefix = new Date().toISOString().slice(0, 10);
  const outDir = path.join(config.outputDir, `${datePrefix}-${post.slug}`);

  console.log(`[Content] Source: ${post.source}`);
  console.log(`[Content] Title:  ${post.title}`);
  console.log(`[Render]  Generating ${post.slides.length + 2} carousel slides (1080x1350)...`);

  const pngPaths = renderCarouselSlides(post, outDir);

  fs.writeFileSync(path.join(outDir, 'caption.txt'), post.fullCaption, 'utf8');
  fs.writeFileSync(path.join(outDir, 'post.json'), JSON.stringify(post, null, 2), 'utf8');

  console.log(`[Render]  Saved ${pngPaths.length} slides + caption.txt to:\n          ${outDir}`);

  if (!livePublish) {
    console.log('\n[Preview] Done! Inspect the PNGs in the output folder above.');
    console.log('[Preview] When your .env has Cloudinary + Instagram API keys, run: npm run publish\n');
    return;
  }

  const imageUrls = await uploadCarouselImages(pngPaths, post.slug);
  const result = config.makeWebhookUrl
    ? await publishCarouselViaMakeWebhook(imageUrls, post.fullCaption, post)
    : await publishCarouselToInstagram(imageUrls, post.fullCaption);

  const history = loadHistory();
  history.published.push({
    id: post.id,
    slug: post.slug,
    title: post.title,
    source: post.source,
    mediaId: result.mediaId,
    permalink: result.permalink,
    publishedAt: new Date().toISOString(),
  });
  saveHistory(history);

  console.log(`\n[SUCCESS] Published live to ${config.handle}!`);
  console.log(`          Media ID:  ${result.mediaId}`);
  if (result.permalink) {
    console.log(`          Permalink: ${result.permalink}`);
  }
  console.log('');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.mode === 'check') {
    await runCheck();
  } else if (args.mode === 'logo') {
    await runLogo();
  } else if (args.mode === 'publish') {
    await runPipeline({ livePublish: true, customTopic: args.topic });
  } else {
    await runPipeline({ livePublish: false, customTopic: args.topic });
  }
}

main().catch((err) => {
  console.error(`\n[FATAL] ${err.message}\n`);
  process.exit(1);
});
