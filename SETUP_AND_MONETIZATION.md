# @financerule.daily — Automation & Monetization Playbook

This project automatically generates, designs (`1080x1350` carousels), and publishes daily **AI Tools & Personal Finance** posts to **`@financerule.daily`** via the official Instagram Graph API — with **zero third-party npm packages** and **$0 monthly hosting cost**.

---

## 1. Profile Setup (Do This First on Your Phone)

- **Username:** `@financerule.daily`
- **Name field (searchable SEO):** `FinanceRule | AI & Smart Money`
- **Profile Picture:** Upload `assets/profile-avatar.png` (already generated for you).
- **Bio (copy-paste):**
  ```text
  AI tools + timeless rules to grow your wealth 📈
  Daily playbooks for budgeting, investing & AI income
  Free AI Finance Toolkit 👇
  ```
- **Account Type:** Switch to **Business Account** (*Settings → Account type and tools → Switch to professional account → Business*) and link it to a Facebook Page (you can name the Facebook Page `FinanceRule Daily`).

---

## 2. Connect Free APIs (~10 Minutes, One-Time Setup)

Copy `.env.example` to `.env` and fill in the 3 free services below:

### A. Cloudinary (Free Image Hosting for Instagram API)
Instagram's Graph API requires public HTTPS JPEG URLs to publish carousels.
1. Create a free account at [cloudinary.com](https://cloudinary.com).
2. From the **Dashboard**, copy:
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`

### B. Gemini API (Free AI Content Generator — Unlimited Fresh Daily Posts)
1. Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and create a free API key.
2. In `.env`, set:
   ```env
   AI_PROVIDER=gemini
   GEMINI_API_KEY=your_key_here
   ```
   *(If you leave `AI_PROVIDER=bank`, it uses the built-in viral posts in `src/content-bank.js` without needing any AI key.)*

### C. Instagram Graph API (`IG_USER_ID` & `IG_ACCESS_TOKEN`)
1. Go to [developers.facebook.com](https://developers.facebook.com) and click **My Apps → Create App**.
2. Choose **Other → Business**, name it `FinanceRule AutoPoster`, and create it.
3. Add the **Instagram Graph API** product to your app.
4. Open the **Graph API Explorer** (`developers.facebook.com/tools/explorer`):
   - Select your app on the right.
   - Click **Generate Access Token** and grant these permissions:
     - `instagram_basic`
     - `instagram_content_publish`
     - `pages_show_list`
     - `pages_read_engagement`
   - Select the Facebook Page linked to `@financerule.daily`.
5. Run this query in Graph API Explorer to find your `IG_USER_ID`:
   ```text
   me/accounts?fields=name,instagram_business_account{id,username}
   ```
   Copy the `instagram_business_account.id` → this is your `IG_USER_ID`.
6. **Convert to a Long-Lived Token (60 days — or never-expiring System User Token):**
   - For a **never-expiring token** (recommended for hands-free automation):
     Go to **Meta Business Suite → Business Settings → Users → System Users → Add** (Admin role) → Assign your App & Facebook Page → **Generate New Token** with the 4 permissions above. That token does **not** expire!
   - Paste it into `.env` as `IG_ACCESS_TOKEN`.

---

## 3. Test Commands

Run these from the project folder:

```powershell
# 1. Verify credentials & browser renderer
npm run check

# 2. Generate & preview today's carousel locally (does NOT post live)
npm run preview

# 3. Generate a preview on a specific custom topic
node src/run.js --preview --topic "5 AI tools to automate budgeting"

# 4. Publish live to @financerule.daily
npm run publish
```

---

## 4. Turn On 100% Hands-Free Daily Auto-Posting

### Option 1 (Recommended — Free Cloud, Runs Even When Your PC Is Off)
1. Push this project folder to a **private GitHub repository**.
2. In your GitHub repo, go to **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `AI_PROVIDER` (`gemini`)
   - `GEMINI_API_KEY`
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`
   - `IG_USER_ID`
   - `IG_ACCESS_TOKEN`
3. That's it! `.github/workflows/daily-post.yml` will automatically generate, render, and publish a brand-new carousel every day at **14:00 UTC**, and commit `data/history.json` so topics never repeat. You can also trigger a post anytime manually under the **Actions** tab.

### Option 2 (Local Windows PC — Task Scheduler)
Open PowerShell and schedule a daily run at 16:00 local time:
```powershell
$action = New-ScheduledTaskAction -Execute "node.exe" -Argument "src/run.js --publish" -WorkingDirectory "C:\Users\kingr\.gemini\antigravity\scratch\financerule-daily"
$trigger = New-ScheduledTaskTrigger -Daily -At 4:00PM
Register-ScheduledTask -TaskName "FinanceRuleDailyPost" -Action $action -Trigger $trigger
```

---

## 5. Monetization Blueprint for `@financerule.daily`

To convert views into real income even with a small audience (1,000–5,000 followers), set up a clean **Link-in-Bio** page (free on **Beacons.ai**, **Stan Store**, or **Linktree**) with this exact 3-layer revenue stack:

### Layer 1: Recurring AI & Finance Affiliate Links (Fastest Income)
Promote tools you genuinely mention in carousels (most pay **20%–40% recurring commission** or **$25–$100 per signup**):
- **AI & Productivity:** Notion, Make.com, Perplexity, ElevenLabs, Jasper.
- **Personal Finance Apps:** Monarch Money, Copilot, YNAB, Wise, High-Yield Savings / Brokerage referral bonuses (via Impact.com / PartnerStack).

### Layer 2: Your Own Digital Product ($9–$19 — 95% Profit Margin)
Launch a simple, high-value starter product on **Gumroad** or **Lemon Squeezy** (free until you make a sale):
- **Product idea:** *"The AI Personal Finance OS — 50 Copy-Paste Money Prompts + Automated 50/30/20 Notion Budget"*
- Offer a free 5-prompt mini PDF as a lead magnet (collects emails automatically!), then upsell the full $19 toolkit.

### Layer 3: Brand Sponsorships (Once You Hit 10k+ Followers or Consistent Viral Reach)
Fintech apps and AI startups pay **$300–$1,500+ per carousel/reel** in the personal finance + AI niche because advertiser CPMs are among the highest on Instagram.

---

### Growth Tips for Week 1–4
- Post **1 carousel per day** consistently (consistency trains the algorithm).
- Spend 5 minutes/day replying to comments on your posts — Instagram boosts posts with active comment threads.
- Keep disclosures clean (*"Educational content, not financial advice"*) so Meta never restricts reach.
