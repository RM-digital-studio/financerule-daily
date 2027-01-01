import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';

function signCloudinaryParams(params, apiSecret) {
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
}

/**
 * Uploads a local PNG/JPG image to Cloudinary and forces JPEG output,
 * because Instagram Graph API strictly requires JPEG for carousel images.
 */
export async function uploadImageToCloudinary(filePath, folder = 'financerule-daily') {
  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      'Cloudinary credentials missing. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in .env'
    );
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `${path.basename(filePath, path.extname(filePath))}-${timestamp}`;

  const signParams = {
    folder,
    format: 'jpg',
    public_id: publicId,
    timestamp,
  };
  const signature = signCloudinaryParams(signParams, apiSecret);

  const fileBuffer = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('file', new Blob([fileBuffer], { type: 'image/png' }), path.basename(filePath));
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('format', 'jpg');
  form.append('public_id', publicId);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`;
  const res = await fetch(endpoint, { method: 'POST', body: form });
  const data = await res.json();

  if (!res.ok || data.error) {
    throw new Error(`Cloudinary upload failed: ${data?.error?.message || res.statusText}`);
  }
  return data.secure_url;
}

export async function uploadCarouselToCloudinary(pngPaths, slug) {
  const folder = `financerule-daily/${new Date().toISOString().slice(0, 10)}-${slug}`;
  const urls = [];
  for (let i = 0; i < pngPaths.length; i++) {
    console.log(`[Cloudinary] Uploading slide ${i + 1}/${pngPaths.length}...`);
    const url = await uploadImageToCloudinary(pngPaths[i], folder);
    urls.push(url);
  }
  return urls;
}
