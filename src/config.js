import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(ROOT_DIR, '.env'));

export const config = {
  rootDir: ROOT_DIR,
  outputDir: path.join(ROOT_DIR, 'output'),
  assetsDir: path.join(ROOT_DIR, 'assets'),
  dataDir: path.join(ROOT_DIR, 'data'),
  historyFile: path.join(ROOT_DIR, 'data', 'history.json'),

  handle: process.env.INSTAGRAM_HANDLE || '@financerule.daily',
  brandName: process.env.BRAND_NAME || 'FinanceRule Daily',
  linkCta: process.env.LINK_CTA || 'Free AI Finance Toolkit in bio',

  aiProvider: (process.env.AI_PROVIDER || 'bank').toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },

  githubMediaRepo: process.env.GITHUB_MEDIA_REPO || process.env.GITHUB_REPOSITORY || '',
  githubMediaBranch: process.env.GITHUB_MEDIA_BRANCH || 'main',

  makeWebhookUrl: process.env.MAKE_WEBHOOK_URL || '',

  instagram: {
    userId: process.env.IG_USER_ID || '',
    accessToken: process.env.IG_ACCESS_TOKEN || '',
    graphVersion: process.env.IG_GRAPH_VERSION || 'v21.0',
  },
};
