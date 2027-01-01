import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { config } from './config.js';
import { uploadCarouselToCloudinary } from './cloudinary.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForPublicUrl(url, maxAttempts = 14) {
  for (let i = 1; i <= maxAttempts; i++) {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (res.ok) return;
    } catch {}
    await sleep(2500);
  }
  throw new Error(`Timed out waiting for hosted media URL to become publicly reachable: ${url}`);
}

/**
 * Deletes published-media folders older than `keepDays` days so the GitHub repo
 * stays compact forever even at 3 posts/day. Instagram already stores its own copy
 * immediately after publishing.
 */
function pruneOldMediaFolders(mediaRoot, keepDays = 3) {
  if (!fs.existsSync(mediaRoot)) return false;
  const cutoffMs = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  let prunedAny = false;

  for (const entry of fs.readdirSync(mediaRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const match = entry.name.match(/^(\d{4}-\d{2}-\d{2})-/);
    if (!match) continue;
    const folderTime = Date.parse(`${match[1]}T00:00:00Z`);
    if (!Number.isNaN(folderTime) && folderTime < cutoffMs) {
      fs.rmSync(path.join(mediaRoot, entry.name), { recursive: true, force: true });
      prunedAny = true;
    }
  }
  return prunedAny;
}

async function hostFilesViaGitHubRaw(localPaths, slug) {
  const repo = config.githubMediaRepo;
  const branch = config.githubMediaBranch || 'main';
  if (!repo) {
    throw new Error('GITHUB_MEDIA_REPO is not set and Cloudinary credentials are missing.');
  }

  const mediaRoot = path.join(config.rootDir, 'published-media');
  pruneOldMediaFolders(mediaRoot, 3);

  const folderName = `${new Date().toISOString().slice(0, 10)}-${slug}-${Date.now().toString(36)}`;
  const relDir = path.posix.join('published-media', folderName);
  const absDir = path.join(mediaRoot, folderName);
  fs.mkdirSync(absDir, { recursive: true });

  const urls = [];
  for (const srcPath of localPaths) {
    const fileName = path.basename(srcPath);
    const destPath = path.join(absDir, fileName);
    fs.copyFileSync(srcPath, destPath);
    urls.push(`https://raw.githubusercontent.com/${repo}/${branch}/${relDir}/${fileName}`);
  }

  console.log(`[GitHub Host] Pushing ${localPaths.length} media file(s) to ${repo} (${relDir})...`);
  execFileSync('git', ['config', 'user.name', 'FinanceRule Bot'], { cwd: config.rootDir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.email', 'bot@financerule.daily'], { cwd: config.rootDir, stdio: 'pipe' });
  execFileSync('git', ['add', '-A', 'published-media'], { cwd: config.rootDir, stdio: 'pipe' });
  execFileSync('git', ['commit', '-m', `media: add assets for ${slug}`], { cwd: config.rootDir, stdio: 'pipe' });
  execFileSync('git', ['push', 'origin', `HEAD:${branch}`], { cwd: config.rootDir, stdio: 'pipe' });

  console.log('[GitHub Host] Verifying public HTTPS media URL(s) before triggering Instagram...');
  for (const url of urls) {
    await waitForPublicUrl(url);
  }
  return urls;
}

export async function uploadCarouselImages(imagePaths, slug) {
  const hasCloudinary = Boolean(
    config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret
  );
  if (hasCloudinary) {
    return uploadCarouselToCloudinary(imagePaths, slug);
  }
  return hostFilesViaGitHubRaw(imagePaths, slug);
}

export async function uploadReelVideo(videoPath, slug) {
  const urls = await hostFilesViaGitHubRaw([videoPath], `${slug}-reel`);
  return urls[0];
}
