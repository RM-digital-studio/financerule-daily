import { config } from './config.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function graphUrl(endpointPath) {
  return `https://graph.facebook.com/${config.instagram.graphVersion}/${endpointPath}`;
}

async function graphPost(endpointPath, params) {
  const body = new URLSearchParams({
    ...params,
    access_token: config.instagram.accessToken,
  });
  const res = await fetch(graphUrl(endpointPath), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json();
  if (!res.ok || data.error) {
    const msg = data?.error?.message || res.statusText;
    const code = data?.error?.code ? ` (code ${data.error.code})` : '';
    throw new Error(`Instagram Graph API POST ${endpointPath} failed${code}: ${msg}`);
  }
  return data;
}

async function graphGet(endpointPath, query = {}) {
  const qs = new URLSearchParams({
    ...query,
    access_token: config.instagram.accessToken,
  });
  const res = await fetch(`${graphUrl(endpointPath)}?${qs.toString()}`);
  const data = await res.json();
  if (!res.ok || data.error) {
    const msg = data?.error?.message || res.statusText;
    throw new Error(`Instagram Graph API GET ${endpointPath} failed: ${msg}`);
  }
  return data;
}

async function waitForContainer(creationId, maxAttempts = 20) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const status = await graphGet(creationId, { fields: 'status_code,status' });
    if (status.status_code === 'FINISHED') return;
    if (status.status_code === 'ERROR' || status.status_code === 'EXPIRED') {
      throw new Error(`Container ${creationId} failed with status ${status.status_code}: ${status.status || ''}`);
    }
    await sleep(2500);
  }
  throw new Error(`Timed out waiting for container ${creationId} to finish processing.`);
}

export async function verifyInstagramCredentials() {
  const { userId, accessToken } = config.instagram;
  if (!userId || !accessToken) {
    throw new Error('Missing IG_USER_ID or IG_ACCESS_TOKEN in .env');
  }
  return graphGet(userId, { fields: 'id,username,followers_count,media_count' });
}

export async function publishCarouselViaMakeWebhook(imageUrls, caption, postMeta = {}) {
  const webhookUrl = config.makeWebhookUrl;
  if (!webhookUrl) {
    throw new Error('Missing MAKE_WEBHOOK_URL in .env');
  }
  if (!Array.isArray(imageUrls) || imageUrls.length < 2 || imageUrls.length > 10) {
    throw new Error('Instagram carousels require between 2 and 10 public JPEG image URLs.');
  }

  console.log(`[Make.com] Sending ${imageUrls.length}-slide carousel to Make.com webhook...`);
  const payload = {
    post_type: 'carousel',
    handle: config.handle,
    title: postMeta.title || '',
    slug: postMeta.slug || '',
    caption,
    video_url: '',
    image_urls: imageUrls,
    attachments: imageUrls.map((url) => ({
      media_type: 'IMAGE',
      url,
    })),
  };

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Make.com webhook returned HTTP ${res.status}: ${text}`);
  }

  return {
    mediaId: `make-carousel-${Date.now()}`,
    permalink: '',
    makeResponse: text,
  };
}

export async function publishReelViaMakeWebhook(videoUrl, caption, postMeta = {}) {
  const webhookUrl = config.makeWebhookUrl;
  if (!webhookUrl) {
    throw new Error('Missing MAKE_WEBHOOK_URL in .env');
  }
  console.log(`[Make.com] Sending Reel video (${videoUrl}) to Make.com webhook...`);
  const payload = {
    post_type: 'reel',
    handle: config.handle,
    title: postMeta.title || '',
    slug: postMeta.slug || '',
    caption,
    video_url: videoUrl,
    image_urls: [],
    attachments: [],
  };

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Make.com webhook returned HTTP ${res.status}: ${text}`);
  }

  return {
    mediaId: `make-reel-${Date.now()}`,
    permalink: '',
    makeResponse: text,
  };
}

export async function publishCarouselToInstagram(imageUrls, caption) {
  const { userId, accessToken } = config.instagram;
  if (!userId || !accessToken) {
    throw new Error('Missing IG_USER_ID or IG_ACCESS_TOKEN in .env. Follow SETUP_AND_MONETIZATION.md first.');
  }
  if (!Array.isArray(imageUrls) || imageUrls.length < 2 || imageUrls.length > 10) {
    throw new Error('Instagram carousels require between 2 and 10 public JPEG image URLs.');
  }

  // Step 1: Create child media containers
  const childIds = [];
  for (let i = 0; i < imageUrls.length; i++) {
    console.log(`[Instagram] Creating carousel item ${i + 1}/${imageUrls.length}...`);
    const child = await graphPost(`${userId}/media`, {
      image_url: imageUrls[i],
      is_carousel_item: 'true',
    });
    await waitForContainer(child.id);
    childIds.push(child.id);
  }

  // Step 2: Create parent CAROUSEL container
  console.log('[Instagram] Creating parent carousel container...');
  const parent = await graphPost(`${userId}/media`, {
    media_type: 'CAROUSEL',
    children: childIds.join(','),
    caption,
  });
  await waitForContainer(parent.id);

  // Step 3: Publish carousel
  console.log('[Instagram] Publishing carousel live...');
  const published = await graphPost(`${userId}/media_publish`, {
    creation_id: parent.id,
  });

  // Fetch permalink if available
  let permalink = '';
  try {
    const info = await graphGet(published.id, { fields: 'id,permalink,timestamp' });
    permalink = info.permalink || '';
  } catch {}

  return {
    mediaId: published.id,
    permalink,
  };
}
