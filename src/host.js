import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { config } from './config.js';
import { uploadCarouselToCloudinary } from './cloudinary.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForPublicUrl(url, maxAttempts = 12) {
  for (let i = 1; i <= maxAttempts; i++) {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (res.ok) return;
    } catch {}
    await sleep(2500);
  }
  throw new Error(`Timed out waiting for hosted image URL to become publicly reachable: ${url}`);
}

async function hostViaGitHubRaw(jpgPaths, slug) {
  const repo = config.githubMediaRepo;
  const branch = config.githubMediaBranch || 'main';
  if (!repo) {
    throw new Error('GITHUB_MEDIA_REPO is not set and Cloudinary credentials are missing.');
  }

  const folderName = `${new Date().toISOString().slice(0, 10)}-${slug}-${Date.now().toString(36)}`;
  const relDir = path.posix.join('published-media', folderName);
  const absDir = path.join(config.rootDir, 'published-media', folderName);
  fs.mkdirSync(absDir, { recursive: true });

  const urls = [];
  for (const srcPath of jpgPaths) {
    const fileName = path.basename(srcPath);
    const destPath = path.join(absDir, fileName);
    fs.copyFileSync(srcPath, destPath);
    urls.push(`https://raw.githubusercontent.com/${repo}/${branch}/${relDir}/${fileName}`);
  }

  console.log(`[GitHub Host] Pushing ${jpgPaths.length} JPEG slides to ${repo} (${relDir})...`);
  execFileSync('git', ['config', 'user.name', 'FinanceRule Bot'], { cwd: config.rootDir, stdio: 'pipe' });
  execFileSync('git', ['config', 'user.email', 'bot@financerule.daily'], { cwd: config.rootDir, stdio: 'pipe' });
  execFileSync('git', ['add', path.join('published-media', folderName)], { cwd: config.rootDir, stdio: 'pipe' });
  execFileSync('git', ['commit', '-m', `media: add slides for ${slug}`], { cwd: config.rootDir, stdio: 'pipe' });
  execFileSync('git', ['push', 'origin', `HEAD:${branch}`], { cwd: config.rootDir, stdio: 'pipe' });

  console.log('[GitHub Host] Verifying public HTTPS image URLs before triggering Instagram...');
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
  return hostViaGitHubRaw(imagePaths, slug);
}
