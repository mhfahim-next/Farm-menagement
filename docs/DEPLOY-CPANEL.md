# cPanel-এ FarmFlows host করার guide

এই guide-এ দেখানো হয়েছে কীভাবে FarmFlows (Next.js 16) একটা cPanel hosting-এ চালাবেন। Database আর login Supabase-এই থাকবে, cPanel শুধু website চালাবে।

> Vercel-এ যা চলছে তাতে কিছু বদলাবে না। এখানের সব কিছু শুধু `npm run build:standalone` চালালে কাজে লাগে।

---

## ১. শুরুর আগে hosting-এ যা যা থাকতে হবে

| দরকার | কেন |
|---|---|
| cPanel-এ **"Setup Node.js App"** | এই app চালাতে Node server লাগে। শুধু PHP থাকলে চলবে না। |
| **Node.js 20.9 বা তার নতুন** (22 হলে সবচেয়ে ভালো) | Next.js 16 এর কম version-এ চলে না। |
| **Linux x64 server** | Build script ছবির library (`sharp`) এই server-এর জন্য তৈরি করে। প্রায় সব cPanel host এরকমই। |
| কমপক্ষে **১ GB RAM** (২ GB থাকলে ভালো) | কম RAM হলে app বারবার restart হবে। |
| **SSL (https)** | Login, payment আর PWA-র জন্য লাগে। cPanel-এর AutoSSL বা Let's Encrypt চালু করুন। |
| Terminal / SSH (না থাকলেও চলবে) | Log দেখা আর problem খোঁজা সহজ হয়। |

Hosting company-কে জিজ্ঞেস করুন: *"Node.js App selector আছে কি? Node 22 দেওয়া যায় কি?"*

---

## ২. নিজের কম্পিউটারে build করুন

Server-এ build করবেন না। Shared hosting-এ build চালানোর মতো RAM সাধারণত থাকে না।

### ২.১ Production-এর environment ঠিক করুন

যে value দিয়ে build হয় সেটা browser-এর code-এর ভেতরে লেখা হয়ে যায় (যেসব variable `NEXT_PUBLIC_` দিয়ে শুরু)। তাই build করার সময়ই আসল production value থাকতে হবে।

- Project folder-এ `.env.production.local` file-এ এই তিনটার **আসল value** দিন:
  ```
  NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
  NEXT_PUBLIC_SITE_URL=https://yourdomain.com
  ```
  আর লাগলে এগুলোও দিন: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `NEXT_PUBLIC_SENTRY_DSN`।
- ⚠️ `vercel env pull` দিয়ে নামানো file-এ secret-এর জায়গায় `"[SENSITIVE]"` লেখা থাকে। এভাবে build করলে `Invalid supabaseUrl` error আসবে। এই value-গুলো Supabase dashboard (Project Settings → API) থেকে হাতে কপি করে বসান।

### ২.২ Build চালান

```bash
npm ci
```

```bash
npm run build:standalone
```

Build-এর শেষে Next.js কখনো একটা security upgrade-এর কথা বলে থেমে যায়। তখন একই command আবার চালান।

শেষ হলে project folder-এ **`farmflows-standalone.zip`** পাবেন (প্রায় ৪৫ MB)। এই zip-এ আছে:
- `server.js`, যেটা app চালায়
- শুধু দরকারি `node_modules`। Server-এ `npm install` চালাতে হবে না।
- `public/` আর `.next/static/` (ছবি, CSS, JS)
- Linux server-এর জন্য `sharp` (ছবি optimize করার library)

`.env` file zip-এ **রাখা হয় না**। Secret-গুলো cPanel-এ আলাদা করে বসাতে হবে (ধাপ ৪)।

> Server ARM হলে `TARGET=linux-arm64 npm run build:standalone` চালান। আর server-এ নিজেই build করলে `TARGET=none` দিন।

---

## ৩. cPanel-এ Node.js App তৈরি করুন

1. cPanel → **Setup Node.js App** → **Create Application**।
2. এভাবে পূরণ করুন:
   | Field | Value |
   |---|---|
   | Node.js version | 22.x (না থাকলে 20.x, তবে কমপক্ষে 20.9) |
   | Application mode | Production |
   | Application root | `farmflows` (home folder-এর ভেতরে নতুন folder) |
   | Application URL | আপনার domain, যেমন `yourdomain.com` |
   | Application startup file | `server.js` |
3. **Create** চাপুন। cPanel একটা নমুনা app তৈরি করবে, ওটা পরে আমাদের file দিয়ে বদলে যাবে।
4. App-টা **Stop** করুন।

---

## ৪. Environment variables বসান

একই page-এর **Environment variables** অংশে **Add Variable** চাপুন আর এগুলো একটা একটা করে যোগ করুন। আপনি যা ব্যবহার করেন শুধু সেগুলো দিলেই হবে।

**অবশ্যই লাগবে:**
```
NODE_ENV=production
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
NEXT_PUBLIC_SITE_URL=https://yourdomain.com
SUPABASE_SERVICE_ROLE_KEY=...
```

**Reminder আর account deletion-এর cron:**
```
CRON_SECRET=একটা-লম্বা-random-লেখা
NEXT_PUBLIC_VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:you@yourdomain.com
RESEND_API_KEY=...
REMINDER_EMAIL_FROM=FarmFlows <reminders@yourdomain.com>
```
`CRON_SECRET` বানাতে এটা চালাতে পারেন:
```bash
openssl rand -hex 32
```

**AI assistant (যেটা ব্যবহার করেন সেটার key):**
```
ANTHROPIC_API_KEY=...
GEMINI_API_KEY=...
AI_API_KEY=...
```

**Online payment:**
```
SSLCOMMERZ_STORE_ID=...
SSLCOMMERZ_STORE_PASSWORD=...
SSLCOMMERZ_LIVE=true
STRIPE_SECRET_KEY=...
STRIPE_WEBHOOK_SECRET=...
```

**Super admin-এ Supabase ব্যবহার (না দিলেও চলবে):** `SUPABASE_USAGE_TOKEN`

**Error monitoring (না দিলেও চলবে):** `NEXT_PUBLIC_SENTRY_DSN`

পুরো তালিকা আর প্রতিটার ব্যাখ্যা আছে [`.env.example`](../.env.example)-এ।

> `NEXT_PUBLIC_…` value বদলালে শুধু এখানে বদলালে হবে না। আবার build করে zip upload করতে হবে (ধাপ ২)।

**Save** চাপুন।

---

## ৫. Zip upload করে extract করুন

1. cPanel → **File Manager** → `farmflows` folder-এ যান।
2. cPanel যে নমুনা file বানিয়েছিল (`app.js`, `server.js`, `package.json`) সেগুলো মুছে দিন। `tmp/` আর `.htaccess` থাকতে দিন।
3. **Upload** দিয়ে `farmflows-standalone.zip` তুলুন।
4. Zip-এর উপর right click → **Extract** → `farmflows` folder-এ।
5. Extract-এর পর ঠিক এরকম দেখাবে:
   ```
   farmflows/
   ├── server.js
   ├── package.json
   ├── node_modules/
   ├── public/
   └── .next/            (hidden folder; File Manager → Settings → "Show Hidden Files")
   ```
6. Zip file-টা মুছে দিন।

⚠️ Node.js App page-এর **"Run NPM Install"** button **চাপবেন না**। দরকারি সব package zip-এর ভেতরেই আছে। চাপলে পুরো project-এর dependency নামাতে যাবে আর fail করবে।

---

## ৬. App চালু করুন

1. **Setup Node.js App** → আপনার app → **Start** (বা **Restart**)।
2. Browser-এ `https://yourdomain.com` খুলুন। প্রথমবার খুলতে কয়েক সেকেন্ড সময় লাগতে পারে।
3. এগুলো একে একে check করুন:
   - [ ] Home page আর `/bn/tools` খুলছে
   - [ ] Login / sign-up হচ্ছে
   - [ ] Dashboard-এ data দেখা যাচ্ছে
   - [ ] ছবি আর CSS ঠিকমতো load হচ্ছে

---

## ৭. Supabase-এ নতুন domain যোগ করুন

Supabase dashboard → **Authentication → URL Configuration**:
- **Site URL:** `https://yourdomain.com`
- **Redirect URLs:** `https://yourdomain.com/**`

এটা না করলে Google login আর email link আগের domain-এ ফিরে যাবে।

Google login ব্যবহার করলে Google Cloud Console-এর OAuth client-এ Supabase-এর callback URL আগের মতোই থাকবে, ওখানে কিছু বদলাতে হবে না।

---

## ৮. Cron jobs (reminder আর account deletion)

`vercel.json`-এ যে cron আছে সেটা শুধু Vercel-এ চলে। cPanel-এ এগুলো হাতে বসাতে হবে।

cPanel → **Cron Jobs** → **Add New Cron Job**:

| কাজ | সময় (server-এর সময় UTC ধরে) | Command |
|---|---|---|
| সকালের reminder (বাংলাদেশে সকাল ৭টা) | `0 1 * * *` | নিচে দেওয়া আছে |
| সন্ধ্যার reminder (বাংলাদেশে রাত ৮টা) | `0 14 * * *` | নিচে দেওয়া আছে |

সকালের command:
```bash
curl -s -m 300 -H "Authorization: Bearer YOUR_CRON_SECRET" "https://yourdomain.com/api/cron/reminders?slot=morning" > /dev/null
```

সন্ধ্যার command:
```bash
curl -s -m 300 -H "Authorization: Bearer YOUR_CRON_SECRET" "https://yourdomain.com/api/cron/reminders?slot=evening" > /dev/null
```

- `YOUR_CRON_SECRET`-এর জায়গায় ধাপ ৪-এর `CRON_SECRET` বসান।
- Server-এর timezone বাংলাদেশ (UTC+6) হলে সময় হবে `0 7 * * *` আর `0 20 * * *`। cPanel-এর Cron Jobs page-এ server-এর সময় দেখায়।
- Account deletion সকালের reminder-এর সাথেই চলে, তাই আলাদা cron লাগবে না। আলাদা চালাতে চাইলে `/api/cron/deletions` আছে।
- কাজ করছে কিনা দেখতে Admin → Reminders page-এ `CRON_SECRET` ✓ দেখাচ্ছে কিনা দেখুন।

---

## ৯. Payment webhook-এর ঠিকানা বদলান

- **Stripe:** Dashboard → Developers → Webhooks-এ endpoint দিন `https://yourdomain.com/api/payments/stripe/webhook`। নতুন signing secret পেলে সেটা `STRIPE_WEBHOOK_SECRET`-এ বসিয়ে app restart করুন।
- **SSLCommerz:** App প্রতিটা payment-এর সাথে নিজেই IPN URL পাঠায় (`/api/payments/sslcommerz/ipn`), তাই আলাদা কিছু বদলাতে হয় না। Merchant panel-এ IPN URL হাতে বসানো থাকলে সেটা `https://yourdomain.com/api/payments/sslcommerz/ipn` করে দিন।

---

## ১০. নতুন version upload করা

কোড বদলানোর পর:
1. নিজের কম্পিউটারে `npm run build:standalone` চালান।
2. cPanel-এ App **Stop** করুন।
3. `farmflows` folder-এর `.next/`, `node_modules/`, `public/`, `server.js` আর `package.json` মুছে দিন। Environment variables cPanel-এ আলাদা রাখা আছে, ওগুলো মুছবে না।
4. নতুন zip upload করে extract করুন।
5. App **Start** করুন।

Database-এ নতুন migration থাকলে সেটা আগের মতোই চালাতে হবে:
```bash
npx supabase db push
```

---

## ১১. সমস্যা হলে

| সমস্যা | যা করবেন |
|---|---|
| **503 / "Incomplete response" / app চালু হয় না** | `farmflows/stderr.log` (বা cPanel-এর Node app log) খুলে দেখুন। সাধারণত Node version পুরোনো হয় অথবা `server.js` ভুল folder-এ থাকে। |
| **`Invalid supabaseUrl`** | Build-এর সময় `NEXT_PUBLIC_SUPABASE_URL` ঠিক ছিল না (ধাপ ২.১)। ঠিক করে আবার build করুন। |
| **পাতা আসে কিন্তু CSS বা ছবি নেই** | `.next/static` আর `public/` ঠিক জায়গায় আছে কিনা দেখুন (ধাপ ৫-এর গঠন)। Hidden file দেখার option চালু করে check করুন। |
| **ছবি খোলে না, log-এ `sharp` error** | Server Linux x64 না। Hosting company-কে জিজ্ঞেস করে সঠিক `TARGET` দিয়ে আবার build করুন (ধাপ ২.২)। |
| **"Cloudlinux NodeJS Selector demands to store node modules…"** | এই message আসে "Run NPM Install" চাপলে। চাপবেন না। App Start/Restart এমনিতেই কাজ করে। |
| **Login-এর পর পুরোনো domain-এ চলে যায়** | ধাপ ৭ আবার দেখুন। |
| **Google login-এর পর `0.0.0.0:3000`-এ চলে যায়** | পুরোনো build। এখনকার কোড relative redirect পাঠায়, তাই নতুন করে build করে upload করুন। |
| **`/login?error=link`** | `stderr.log`-এ `Sign-in failed` লেখা লাইনটা দেখুন। `PKCE code verifier not found` লেখা থাকলে login শুরু হয়েছে এক ঠিকানায়, শেষ হয়েছে আরেক ঠিকানায় (যেমন `www` সহ আর ছাড়া)। Build-এর `NEXT_PUBLIC_SITE_URL` ঠিক সেই ঠিকানা হতে হবে যেটা browser-এ খোলেন, আর `www` ছাড়া ঠিকানাটা `www`-এ redirect করুন (বা উল্টোটা)। |
| **Reminder যাচ্ছে না** | Terminal থেকে cron-এর `curl` command হাতে চালিয়ে দেখুন। `401` আসলে secret ভুল, `503` আসলে `CRON_SECRET` বা `SUPABASE_SERVICE_ROLE_KEY` বসানো হয়নি। |
| **App ধীর বা মাঝে মাঝে বন্ধ হয়ে যায়** | Shared hosting-এর RAM বা CPU-র limit। Plan বাড়ান, অথবা VPS-এ যান (নিচে দেখুন)। |

---

## VPS-এ চালাতে চাইলে

একই zip VPS-এ (DigitalOcean, Hetzner, Contabo) চলে। Extract করে environment variables দিন, তারপর চালান:
```bash
PORT=3000 HOSTNAME=localhost pm2 start server.js --name farmflows
```
সামনে Nginx দিয়ে `https://yourdomain.com` থেকে `http://localhost:3000`-এ proxy করুন (`HOSTNAME`-এ `127.0.0.1` দেবেন না, দিলে ইংরেজি পাতাগুলো খোলে না), আর cron বসান `crontab -e` দিয়ে (ধাপ ৮-এর মতো)। Shared cPanel-এর চেয়ে এটা বেশি নির্ভরযোগ্য।
