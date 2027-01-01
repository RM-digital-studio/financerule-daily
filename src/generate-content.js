import fs from 'node:fs';
import { config } from './config.js';
import { CONTENT_BANK } from './content-bank.js';

export function loadHistory() {
  if (!fs.existsSync(config.historyFile)) {
    return { published: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(config.historyFile, 'utf8'));
  } catch {
    return { published: [] };
  }
}

export function saveHistory(history) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(config.historyFile, JSON.stringify(history, null, 2), 'utf8');
}

function slugify(text) {
  return String(text || 'post')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function buildAiPrompt(pastTitles, customTopic) {
  const avoidList = pastTitles.length
    ? `Do NOT repeat or closely duplicate any of these already-used titles:\n- ${pastTitles.join('\n- ')}`
    : 'This is a fresh account; pick a high-retention, viral-worthy topic.';

  const topicDirective = customTopic
    ? `Focus specifically on this requested topic: "${customTopic}".`
    : 'Choose one high-save, high-share topic combining AI tools and personal finance (budgeting, investing research, cutting bills, automating wealth, AI side hustles, debt payoff, or money habits).';

  return `You are the head content strategist for the Instagram account ${config.handle} (${config.brandName}).
Niche: AI Tools & Personal Finance (practical, ethical, actionable wealth frameworks powered by AI).
Target audience: Young professionals, ambitious beginners, and solopreneurs who want smarter money systems.

${topicDirective}
${avoidList}

Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:
{
  "category": "SHORT 2-3 WORD UPPERCASE BADGE (e.g. AI MONEY HACKS)",
  "title": "Punchy hook title under 62 characters with a clear benefit or number",
  "subtitle": "1 concise supporting sentence under 105 characters",
  "slides": [
    {
      "tag": "SHORT UPPERCASE LABEL (e.g. RULE 01 • AUDIT)",
      "heading": "Clear slide headline under 44 characters",
      "body": "2 crisp, actionable sentences under 185 characters total. Plain English, zero fluff.",
      "highlight": "1 concrete takeaway, metric, or copy-paste AI prompt under 125 characters"
    }
  ],
  "ctaHeading": "Short call-to-action heading under 42 characters",
  "ctaBody": "2 short sentences encouraging Save, Follow ${config.handle}, and tapping Link in Bio for ${config.linkCta}",
  "caption": "Engaging 3-4 short paragraph Instagram caption with a question to spark comments and a soft CTA to the link in bio. No financial-advice guarantees.",
  "hashtags": ["#personalfinance", "#aitools", "... 6 to 9 relevant hashtags total including #financeruledaily"]
}

Rules:
- Include exactly 4 or 5 objects in "slides" (so total carousel = 6 or 7 slides including Cover and CTA).
- Never promise guaranteed returns or get-rich-quick claims.
- Make every slide immediately useful so people hit Save and Share.`;
}

function extractJson(rawText) {
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) {
    throw new Error('AI response did not contain valid JSON.');
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function generateWithGemini(pastTitles, customTopic) {
  if (!config.geminiApiKey) {
    throw new Error('GEMINI_API_KEY is missing in .env');
  }
  const modelsToTry = Array.from(
    new Set([config.geminiModel, 'gemini-3.5-flash-lite', 'gemini-3.0-flash', 'gemini-2.5-flash'].filter(Boolean))
  );

  let lastErr = null;
  for (const model of modelsToTry) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildAiPrompt(pastTitles, customTopic) }] }],
        generationConfig: {
          temperature: 0.78,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error(`Gemini (${model}) returned an empty response.`);
      console.log(`[Content] Generated fresh post with Gemini model: ${model}`);
      return extractJson(text);
    }

    const errText = await res.text();
    lastErr = new Error(`Gemini API error on ${model} (${res.status}): ${errText}`);
    if (res.status !== 404) {
      throw lastErr;
    }
  }
  throw lastErr;
}

async function generateWithOpenAI(pastTitles, customTopic) {
  if (!config.openaiApiKey) {
    throw new Error('OPENAI_API_KEY is missing in .env');
  }
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: config.openaiModel,
      temperature: 0.75,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You output strictly valid JSON for high-performing Instagram carousels.' },
        { role: 'user', content: buildAiPrompt(pastTitles, customTopic) },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI API error (${res.status}): ${errText}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI returned an empty response.');
  return extractJson(text);
}

function pickFromContentBank(history, customTopic) {
  const usedIds = new Set(history.published.map((p) => p.id));
  if (customTopic) {
    const q = customTopic.toLowerCase();
    const matched = CONTENT_BANK.find(
      (item) => item.title.toLowerCase().includes(q) || item.slug.includes(q) || item.category.toLowerCase().includes(q)
    );
    if (matched) return matched;
  }
  const nextUnused = CONTENT_BANK.find((item) => !usedIds.has(item.id));
  if (nextUnused) return nextUnused;
  // Cycle cleanly if all built-in items were already published and no AI key is configured
  const index = history.published.length % CONTENT_BANK.length;
  return {
    ...CONTENT_BANK[index],
    id: `${CONTENT_BANK[index].id}-cycle-${history.published.length + 1}`,
  };
}

export async function generatePostContent({ customTopic = '' } = {}) {
  const history = loadHistory();
  const pastTitles = history.published.map((p) => p.title);

  let post;
  let source = config.aiProvider;

  if (config.aiProvider === 'gemini' && config.geminiApiKey) {
    try {
      post = await generateWithGemini(pastTitles, customTopic);
    } catch (err) {
      console.warn(`[Content] Gemini failed (${err.message}); falling back safely to built-in content bank.`);
      source = 'bank-fallback';
      post = pickFromContentBank(history, customTopic);
    }
  } else if (config.aiProvider === 'openai' && config.openaiApiKey) {
    try {
      post = await generateWithOpenAI(pastTitles, customTopic);
    } catch (err) {
      console.warn(`[Content] OpenAI failed (${err.message}); falling back safely to built-in content bank.`);
      source = 'bank-fallback';
      post = pickFromContentBank(history, customTopic);
    }
  } else {
    if (config.aiProvider !== 'bank') {
      console.log(`[Content] AI_PROVIDER="${config.aiProvider}" has no API key yet — falling back to built-in viral content bank.`);
    }
    source = 'bank';
    post = pickFromContentBank(history, customTopic);
  }

  if (!post.slides || !Array.isArray(post.slides) || post.slides.length < 2) {
    throw new Error('Generated post must include at least 2 content slides.');
  }

  const slug = post.slug || slugify(post.title);
  const id = post.id || `${new Date().toISOString().slice(0, 10)}-${slug}`;

  return {
    ...post,
    id,
    slug,
    source,
    fullCaption: `${post.caption}\n\n${(post.hashtags || []).join(' ')}`.trim(),
  };
}
