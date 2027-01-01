# FarmFlows — Cattle, Dairy & Layer Farm Management (SaaS)

A multi-tenant farm management web app built with **Next.js 16 (App Router)** and **Supabase**.

| Overview (Bangla, dark) | Avatar menu, language & theme | Super admin: farms |
| --- | --- | --- |
| ![Overview in Bangla, dark mode](docs/screenshots/overview-bn-dark.png) | ![Menu](docs/screenshots/menu.png) | ![Admin farms](docs/screenshots/admin-farms.png) |

| Health & reminders | Breeding & heat |
| --- | --- |
| ![Health](docs/screenshots/health.png) | ![Breeding](docs/screenshots/breeding.png) |

## Features

- **Accounts & farms**: email sign-up/login, farm onboarding, one owner per farm, and a team roles model (owner / manager / worker / vet).
- **Cattle register**: tag, name, breed, category, age, status, purchase info, search and filter. Record each animal's **mother** (dropdown of the farm's females, shown with their type, or "Unknown") and **father** (free text); the animal page shows a *Family* card with parents and calves.
- **Weight history** (each animal's page): add weights from a scale, a measuring tape (heart girth × body length → kg by Schaeffer's formula, worked out as you type and again on the server) or an estimate. Shows current weight, change since last, daily gain (kg/day), total gain and a line chart; the cattle list shows each animal's current weight. Weights are in the CSV reports (*Weight records*) and the AI assistant can record them ("007 weighs 350 kg", or girth and length from a tape).
- **Farm kinds**: a farm picks what it keeps (sign-up and Settings): dairy cows, cattle fattening, goats & sheep, layers, broiler & Sonali. The menu, forms, finance sections and overview follow that choice (`src/lib/modules.ts`).
- **Goats & sheep** (`/dashboard/goats`): same animal register as cattle (`cattle.species` is set from the animal type: doe, buck, khashi, kids, ewe, ram, lambs), own breeds (Black Bengal, Jamunapari, Garole…), PPR / goat pox / ET presets, breeding with 150-day (goat) and 147-day (sheep) gestation (admin-editable) and no dry-off, a mother must be the same species, and their own plan limit (`plans.max_goats`).
- **Fattening & Qurbani** (`/dashboard/fattening`): mark animals as fattening (when buying or later). Per animal: days on feed, weight gain per day, projected weight on the sale day (Eid-ul-Adha date set by a super admin, or the farm's own date), cost so far (purchase + medicine/vet + the farm's daily cost estimate), break-even price per kg, expected profit, and the real profit once sold.
- **Broiler & Sonali batches** (`/dashboard/broilers`): `flocks.kind` = broiler / sonali; chick price, daily deaths and feed, sample weights (`flock_daily_logs.avg_weight_g`), FCR, EPEF, cost per kg (chicks + feed from stock at average cost + medicine), bird sales by kg and head count (`sales.product = 'birds'`, can't sell more than are alive), profit per batch.
- **Money sections**: transactions, sales and stock can be booked to dairy, fattening, goat, layer, broiler or general; cost per litre / per egg only use their own sections, and shared costs are split across all of them (`farm_monthly_summary`). Migration `20261113000000_livestock_more.sql`.
- **Breed dropdowns**: cattle and flock breed are admin-managed dropdowns (Local, Holstein Friesian, Jersey, Sahiwal, … / ISA Brown, Lohmann, Hy-Line, …). Older free-text breeds keep showing.
- **Plans & limits** (Free / Pro / Business, shown live on the home page from the `plans` table). Limits are enforced by database triggers, so stale pages and the future mobile app cannot bypass them: Free allows 25 cattle. Users get a warning at 80 %, and at the limit the add form is replaced with an upgrade prompt.
  - *Payments* (`/dashboard/plan` → *Upgrade* / *Renew* → `/dashboard/plan/pay`): pick 1 / 3 / 12 months (admin-set discounts) and a method. **bKash, Nagad, Rocket, Upay, bank transfer**: the farmer sends money to the number shown (each wallet in its own colours) and enters the **TrxID**; a super admin accepts or declines it in *Admin → Payments*. **SSLCommerz** and **Stripe**: online checkout, confirmed automatically (return page + IPN / webhook, always re-checked with the provider). Prices are in **taka for Bangladesh and US dollars elsewhere** (from the visitor's country; `?cur=usd` switches by hand). A paid plan has an end date; renewing early adds to it. When it passes nothing changes on its own: the farm shows in *Admin → Payments → Plans ending* and the admin moves it to Free, extends it or keeps it. Receipts (`FF-000123`) can be printed or saved as PDF. Plans without a price (Business, "contact us") still use an upgrade request in *Admin → Requests*.
  - *Pro / Business*: more cattle, flocks and team seats, **CSV reports** (`/dashboard/reports`, blocked with 403 on Free). *Business*: **multiple farms** with a farm switcher, and a priority support inbox.
- **Doctors (veterinarians)**: sign up at `/doctor/signup`, fill in a profile (specialty, licence, area), and a super admin verifies them. Farm owners invite doctors by email; a doctor accepts at `/invites` and sees all their farms in `/doctor`. Vets can read everything except finances and write only health and breeding records. Vets do not use team seats.
- **Archive / delete an animal**: *Archive* hides an animal from lists and pickers but keeps every record; it stops counting toward the plan limit and can be restored (restoring is blocked while the farm is at its limit). *Delete* permanently removes the animal with its milk, health and breeding records (owners and managers only, with a confirmation; calves just lose their mother link).
- **Edit health and breeding records**: every row has an *Edit* link. Editing a health record recalculates its next due date; the type of a breeding event is fixed. Vets can edit health and breeding records too.
- **Milk**: a milking sheet that records every cow for one session at once (morning/evening), with fat %, daily totals, and per-cow history.
- **Health** (`/dashboard/health`): vaccines, pest/parasite control (tick & fly spray, pour-on), deworming and treatments.
  - Record for **one animal or the whole herd at once**, with quick-pick presets (FMD, HS, BQ, Anthrax, LSD, Rabies, Brucellosis, deworming, tick spray) that fill in the usual repeat interval.
  - Every product gets a **next due date**. The *Due & overdue* board lists what is late or due in 30 days, and **Done today** repeats it and schedules the next one.
  - Dose, batch number, who gave it, cost, and **milk withdrawal period** warnings.
- **Breeding** (`/dashboard/breeding`): heat tracking, artificial insemination, pregnancy checks, calving, dry-off.
  - Every event can carry an optional **time of day** (with a "Now" button); it is shown under the date, can be edited, and is included in the CSV export.
  - Heat is recorded with the signs seen; the **next heat is predicted** (21-day cycle) and flagged ±3 days around it.
  - AI records bull/semen, technician and cost; expected calving is set at **283 days**; a **pregnancy check is due ~45 days** after AI, and **return-to-heat** is watched at day 21.
  - Each cow shows as **Open / Inseminated / Pregnant**, with dry-off date (60 days before calving) and cows **not yet served 60+ days after calving** flagged.
  - Recording a calving can **register the calf** in the herd (linked to its mother) and promotes a heifer to cow.
- **Reminders** (`/dashboard/notifications`, the 🔔 bell in the top bar shows how many): vaccines and deworming (animals and flocks, 3 days ahead and overdue), heat / return to heat, pregnancy check, dry-off, births, not bred since calving, low stock, buyer dues, today's milk / eggs not entered (after 6 pm, only on farms that entered them this week), broiler / Sonali sample weighing (every 7 days) and sale age (broiler 32+, Sonali 60+ days), the Qurbani / sale-day countdown (60, 45, 30, 21 days, then daily from 14) and fattening animals not weighed for 30 days, and the paid plan ending (owners). Nothing is stored: reminders are worked out from the records each time (`src/lib/reminders.ts`, pure and unit-tested; data in `src/lib/reminders-data.ts`), so recording the vaccine clears it. *Done* hides one for that person (`reminder_dismissals`). Roles: owners and managers get everything (plan only owners), workers daily entries, vaccines and weighing, vets health and breeding. Each person can turn kinds off, choose the 7 am phone summary and the 8 pm missing-entry notice, and an email summary (off / every morning / Saturdays) (`notification_prefs`). The Overview page still shows the *Needs attention* list.
- **Phone notifications (Web Push) and email**: *Turn on for this phone* on the Reminders page subscribes the browser (Android Chrome, desktop browsers, iPhone after *Add to Home Screen*, iOS 16.4+). A scheduled job (`/api/cron/reminders`, see *Deploy → Reminders*) sends one notification per person at 7:00 and 20:00 Bangladesh time and the email summary in the morning, at most once per person / slot / channel per day (`reminder_sends`). Tapping a notification opens the page it is about. Super admin → *Reminders* shows subscribers, what was sent per day and which keys are set.
- **Bangla & English**: every page, form, message, date and number (Bangla digits and month names) is translated. Switch language from the top bar; the choice is remembered, and first-time visitors get Bangla if their browser prefers it.
- **Feedback**: toast pop-ups confirm every add / update / delete (and show errors on row actions), buttons show a spinner while saving, and the sidebar links and pages show a loader while data loads.
- **Mobile friendly**: the sidebar becomes a slide-in menu, tables keep one row per record and scroll sideways on phones (first column pinned), forms use 16px fields (no iOS zoom) and bigger tap targets, and nothing scrolls sideways from 320px up. Checked on every page in English and Bangla.
- **Installable app (PWA)**: add FarmFlows to the home screen of an Android or iPhone and it opens full-screen with its own icon and shortcuts (Milk, Cattle, Health). An *Install* banner appears when the browser supports it (on iPhone it explains Share → Add to Home Screen). A service worker caches build assets and icons, and keeps a copy of just one page, *Quick entry* (see below), which it deletes on sign-out; other pages are never cached and show a bilingual "no connection" page (with a link to Quick entry) when offline. It works over HTTPS (any deployment, e.g. Vercel).
- **Animal tags with QR codes** (`/dashboard/cattle/tags`, button on the Cattle page): a sheet of labels with each animal's QR code, big tag number, name, type and farm, in three sizes (4, 3 or 2 per row), filtered by status (active by default). The QR holds the animal's page address (`/dashboard/cattle/<id>`, so scanning needs a signed-in member). Press *Print / Save as PDF*: in the browser's print window pick a printer, or *Save as PDF* as the destination. Print styles (`@media print`) hide the menu, top bar and buttons and always print in light colours. QR codes are made on the server (`qrcode` package, `src/lib/qr.ts`).
- **Animal PDF report** (`/dashboard/cattle/<id>/report`, button on the animal's page): animal details, weight history and daily gain, milk by month (females), health records, breeding records (females), and a money section with the purchase, every vaccine/treatment and breeding/AI cost, and any sale of the animal (buyer, amount, paid so far), with total cost, income and net. Vets see everything except money. Saved as PDF through the browser's print window (so Bangla text is rendered correctly); the page title becomes the file name. Costs shared by the whole farm (feed, labour) are not split per animal.
- **Date and session pickers on entry sheets** (flock daily log, milk sheet, attendance): the date (and milk session) is a real field of the form and changing it reloads that day's numbers at once (`src/components/auto-load.tsx`), so what is on screen is what gets saved. **Deleting records**: owners and managers can delete a health record or a breeding event from the animal's page or its edit page (with a confirmation; a calf added from a calving stays). Vets still cannot delete.
- **Quick entry, works offline** (`/dashboard/quick`, ⚡ in the menu and a home-screen shortcut): milk for every cow, a flock's daily log, feed/medicine use and attendance (managers) on one page. The service worker keeps a fresh copy of this page (refreshed in the background at most every 5 minutes while using the dashboard), so it opens with no signal. Without internet, *Save* stores the entry on the phone (IndexedDB "outbox") instead; when the phone is back online the entries are sent one by one through the **same server actions** as the normal forms, so every rule still applies. A bar at the top shows "offline", how many entries are waiting, and any the server refused (with the reason; they can be discarded). Safety: each entry remembers its farm and is refused if a different farm is selected when it is sent; milk, flock logs and attendance overwrite by date, and stock use carries a phone-made id (`inventory_moves.client_id`, unique per farm) so a repeat send is ignored. Entries belong to the user who made them. Code: `src/lib/offline/outbox.ts`, `src/components/offline/*`, `public/sw.js`.
- **Import from Excel / CSV** (`/dashboard/import`, owners and managers): animals, milk records, daily egg/flock logs and income/expenses. Download a template (headings in the current language), upload `.xlsx` (first sheet, read in the browser with `fflate`) or `.csv` (comma, semicolon or tab), and the columns are matched automatically from English or Bangla headings (changeable). *Check rows* lists every problem by spreadsheet row number (missing values, unknown tag or flock, tag already on the farm, repeats in the file, dates/numbers not understood, an income heading used as an expense…); then import all rows or only the ready ones. Understands `05/10/2026` (day first), `2026-10-05`, Excel date cells, Bangla digits, `2,400` and `6,5`, and words such as সকাল / বিকাল / খরচ / আয়. Up to 2,000 rows per file, saved in one statement (all or nothing; plan limits still apply). Milk and flock rows replace an existing day; income/expense rows are always added. Code: `src/lib/import.ts` (shared rules), `src/lib/import-file.ts`, `src/app/dashboard/import/actions.ts`.
- **Stock: feed & medicine** (`/dashboard/inventory`): items (feed, medicine, vaccine, supplement…) counted in kg, bags, litres, doses…; record **purchases** (quantity × rate, supplier), **use** (by dairy / layer / flock) and **stock counts**. Shows what is in stock, average cost, use in the last 30 days, how many days it will last, and a **low-stock alert** (also on the dashboard). Purchases with a price go into Finance as expenses automatically. The flock **daily log** can take its feed (kg) straight from a stock item; bags convert using the bag weight.
- **Buyers** (`/dashboard/buyers`): everyone the farm sells to, with what each still has to pay, a call button and *Got paid*.
- **Sales** (`/dashboard/sales`): buyers (milk collectors, shops, traders) with usual milk/egg rates; record **sales** of milk (with fat/SNF), eggs (piece, hali, dozen, tray), animals (the animal is marked sold), manure or other, either cash or on credit with how much was paid now; record **payments** (cash, bKash, Nagad, Rocket, bank). Each buyer has a **statement** with running balance and a **Send on WhatsApp** button. Sales go into Finance as income automatically; dues to collect show on the dashboard.
- **Cost & profit** (`/dashboard/profit`): **cost, income and profit per litre of milk and per egg** for any month (plus per hali), average selling price, feed share of cost, feed per egg, and a 6-month trend. Shared ("general") costs and income are split between milk and eggs in proportion to each part's own costs. Monthly totals come from the `farm_monthly_summary` database function.
- **Profit per animal** (`/dashboard/profit/animals`, button on *Cost & profit*, and a card on each animal's page with its rank): for the last 12 months, this year or all time, each cow / goat / fattening animal's **income** (its milk × the average milk price from milk sales in the period, else the buyers' average milk rate; plus the money from selling it) against its **cost** (purchase price if bought in the period, its own medicine / vet / breeding costs, and a share of its section's spending — feed, labour, stock bought… — and of farm-wide costs, split by days on the farm). Best first, with profit per day and the number of animals losing money. It is an estimate (a calf and a milking cow get the same daily share). Owners and managers can turn it off in *Settings* (`farms.show_animal_profit`); vets never see it. Data: `animal_profit_data()` (migration `20261115000000_animal_profit.sql`), rules: `src/lib/animal-profit.ts` (unit-tested).
- **Least-cost feed ration** (`/tools/least-cost-ration`, also in the dashboard and the app): tick the feeds the farm has (straw, Napier, silage, bran, maize, oil cake, ready feed…), type the prices and, optionally, the most there is per day; the tool picks the cheapest daily ration (linear programming, `leastCostRation()` in `src/lib/tools.ts`) that meets the animal's energy (TDN) and protein needs (simplified NRC: maintenance from kg^0.75, milk by fat %, daily gain, late pregnancy) inside what it can eat, with at least 35–60 % roughage and no feed above its safe share. When the feeds can't meet a need it shows what is short and what to add. The concentrate part is given as a mix to make in bulk. Feed values come from BLRI / ICAR tables; starting prices are admin-editable in *Admin → Tools numbers* and each farmer's own prices are remembered on the device.
- **Cash memo and monthly bill** (sales list and buyer page → *Memo*, buyer page → *Monthly bill*; `/dashboard/sales/memo/<id>`, `/dashboard/buyers/<id>/bill?month=YYYY-MM`): a printable memo per sale (memo number, item, paid now, due on it, buyer's total due) and a bill per buyer per month (due at the start, every sale and payment with the running balance, totals per product, due now), with *Print / Save as PDF* and *Send on WhatsApp*. The app has the same bill (share as PDF or WhatsApp) and a memo in each sale's menu. Rules: `src/lib/bill.ts` (unit-tested, copied to the app).
- **Disease guide** (`/diseases`, public and indexed; `/dashboard/diseases`; the app's *More → Animal disease guide*, works offline): 26 common cattle, goat and poultry diseases in Bangladesh (FMD, LSD, HS, BQ, anthrax, mastitis, milk fever, PPR, goat pox, Newcastle, Gumboro, bird flu…) with signs, what to do now, prevention and vaccine notes, and warnings when a disease is urgent, can infect people or must be reported. A symptom checker lists the diseases that fit the ticked signs. No medicine doses; every page says to call a vet. Content: `src/lib/diseases.ts` (copied to the app).
- **Find a vet** (`/dashboard/doctors`, the app's *More → Find a vet*): verified doctors who chose to be listed, the farm's district first (guessed from the farm's location), searchable by name, area or specialty. Owners and managers invite one in a tap (the usual vet invitation; the doctor's email is never shown). Doctors set their district and area and choose to be listed (on by default) and to show their phone (off by default) in their profile. Database: `find_doctors()` and `invite_listed_doctor()` (migration `20261121000000_doctor_directory.sql`).
- **What's new / coming soon** (`/changelog`): a public page, in Bangla and English, with the roadmap (*Up next*, *Planned*, *Exploring*) and a dated timeline of every release (*New*, *Better*, *Fixed*). It lives in `src/lib/changelog.ts`: to publish a release add an object at the top of `RELEASES`; to change the plan edit `UPCOMING`. Linked from the footer and the dashboard menu, and listed in the sitemap.
- **Signed-in header**: on public pages (home, blog, community, contact, terms…) a signed-in person no longer sees *Log in*, *Start free* or *For doctors* (header, hero, plan cards, footer). They get their avatar (profile photo, or Google photo) with a menu: **Dashboard** (or the doctor console), **Profile**, **Admin panel** (super admins) and **Log out**, plus a *Go to dashboard* button on the home page.
- **Farmers' community** (`/community`): questions and answers in Bangla or English. Anyone can read; signed-in members (farmers and vets) ask, answer, add up to 4 photos (resized to WebP in the browser), mark posts **Helpful**, and the asker picks the **best answer**. Answers from verified vets carry a badge and are shown first after the best answer. Topics, search, sorting (latest / unanswered / most helpful) and paging. Members can report posts; 3 reports hide a post until a super admin decides in *Admin → Community*, where they can also publish, hide, block members and switch on **pre-moderation** (new posts wait for approval). Rate limits: 5 questions and 20 answers per member per hour. SEO: `QAPage` structured data, answered questions in the sitemap, unanswered ones `noindex`. Posts are plain text (no links), and all writes go through `community_*` database functions. Twenty starter questions with answers (from the blog articles) are posted under the first super admin's account by `20261108000000_community_starter_qa.sql`, so the community isn't empty at launch.
- **Blog** (`/blog`): public articles in Bangla and English. Seventeen practical starter articles ship with the app: cattle tag numbers, vaccination schedule, heat signs & AI timing, weighing cattle with a tape, layer egg drop, safe 90-day fattening, milk cost per litre, mastitis prevention, Napier grass, newborn calf care, summer heat stress, maize silage, layer biosecurity, raising pullets, milk fever, buying a dairy cow, and dung to compost/vermicompost/biogas. Super admins write, edit, publish / unpublish and delete articles in *Admin → Blog* (Markdown with headings, lists, tables, links and images; drafts are only visible to admins; every change is in the audit log). Writes go through `admin_*` database functions, so only super admins can change posts.
  - **Image library** (*Admin → Blog → Image library*, storage bucket `blog-images`): photos are resized in the browser to 1600 px WebP, saved under an SEO file name you choose (e.g. `cow-fmd-vaccination.webp`), with alt text and caption in both languages. Renaming an image moves the file and updates every article that embeds it. In the article form, pick a **cover image** (used on cards, at the top of the article, and as the Open Graph / Twitter image) or insert an image into the Bangla or English text (`![alt](url "caption")`; only library images are allowed).
  - **Categories & tags** (*Admin → Blog → Categories & tags*): bilingual names, each with its own page (`/blog/category/<slug>`, `/blog/tag/<slug>`) and breadcrumb data. New tags can also be typed directly in the article form.
  - Readers get search (`/blog?q=`), category filters, reading time, tags and "Read next" related articles. Articles without a cover get a generated share image at `/blog/<slug>/og`.
- **AI assistant** (chat button on every dashboard page for owners, managers and workers): farmers type or speak (Bangla or English) what happened, e.g. "today 001 gave 6 litres" or "gave FMD to 002", and the AI prepares the record (milk, vaccine/treatment, breeding event, new animal, flock log, income/expense). **Nothing is saved until the farmer presses Confirm**, and then the same server action as the normal form runs, so every rule (plan limits, permissions, duplicate tags) still applies.
  - **Switchable AI service** (*Admin → AI assistant*): **Claude** (default `claude-haiku-5-5`, the cheapest), **Gemini** (default `gemini-3.8-flash`, has a free tier, good for testing) or any **custom OpenAI-compatible** service (Groq, OpenRouter, Ollama). Pick the service and model there (blank model = default) and press *Test connection*. API keys are never stored in the database: set `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` or `AI_API_KEY` as server environment variables; the admin page only shows whether a key exists.
  - **Monthly prompt limits** per farm per calendar month (Asia/Dhaka), enforced in the database: **Free 5, Pro 50, Business 150**, editable per plan in *Admin → Plans* (empty = unlimited, 0 = off). A prompt that fails because of the AI service is refunded; confirming a record costs nothing.
- **Doctor entries need the owner's approval**: when a vet adds or edits a health or breeding record (or presses "Done today"), nothing is saved yet. The entry goes to *Approvals*, where the farm owner or a manager sees exactly what was entered and who sent it, and approves it (it is then saved through the normal action, with the doctor's name on the record) or rejects it with a reason. The vet sees the status, can withdraw a waiting entry, and a banner and a count in the menu tell the owner when something is waiting. Enforced in the database: vets have no write access to health or breeding tables, only to submit entries.
- **Dark & light mode**: toggle in the top bar, remembered per device, no flash on load.
- **Left sidebar** (a slide-in menu on phones) holds the navigation; the **top bar** has language and theme toggles beside the profile picture; the avatar opens *Dashboard / Profile / Admin panel (super admins) / Log out*.
- **Profile** (`/dashboard/profile`): upload a profile photo (cropped to a square, stored in Supabase Storage), edit name and phone, change password.
- **Super admin panel** (`/admin`, see below).
- **Layer flocks**: batches with breed, shed and age. Daily logs cover eggs, broken eggs, deaths, culls, feed and water.
  KPIs: live birds, **hen-day production %**, mortality %, feed per dozen eggs, grams of feed per bird.
- **Suppliers** (`/dashboard/suppliers`): everyone the farm buys from, sorted by what they sell (worked out from the purchases), with what is owed, what has to be paid within 7 days, and each one's account.
- **Expenses** (`/dashboard/expenses`): every kind of expense from one page. Feed and medicine go to the stock, treatment and AI to the animal's records, wages to the worker's account; the last 30 days are listed below to correct or delete.
- **Finance** (`/dashboard/finance`): one ledger for all money. Manual income/expenses plus costs recorded elsewhere appear automatically (cow medicine, breeding/AI cost, layer flock health cost, staff salary payments), tagged by source; tap one to edit it at its source. Switch *Whole farm / Cow farm / Layer farm* (farms with both) with correct totals and profit, plus a by-category breakdown. The overview and CSV export include the same rows (database view `finance_ledger`).
- **Staff & salary** (`/dashboard/staff`, owners and managers only): workers need no login. Monthly salary, attendance that is automatic — everyone counts as present and you only mark absences, leave or half days, advances, bonuses and salary payments; absences are deducted per day and the balance is shown. Payments flow into finance as *Labour*.
- **Layer flock health** (`/dashboard/flock-health`): vaccines (Newcastle, Gumboro, …), deworming, lice/mite spray and medicine per flock, with admin-editable quick picks, due/overdue board, egg-withdrawal dates and costs.
- **Dedicated add pages & clickable rows**: add cattle, milk, health, breeding, flocks, daily logs, flock health, staff and transactions on their own pages; every table row opens its record.
- **Grouped sidebar**: Cow farm / Layer farm / Money / Farm.
- **Velora UI** (`src/components/velora`, registry `@velora` in `components.json`): aurora hero, rotating words, blur-fade entrances, spotlight feature cards, shimmer buttons, marquee, scroll-progress bar, velora loaders on every page load and in the AI assistant, and a footer with a hover-lit FarmFlows wordmark above an animated farm landscape (barn, windmill, cows, hens, crop rows). All animations respect "reduce motion".
- **Contact, Terms, Privacy** (`/contact`, `/terms`, `/privacy`): super admins edit the contact email, phone, WhatsApp, address, office hours and both legal pages (Bangla + English, Markdown) in *Admin → Pages & contact*. Contact-form messages arrive in *Admin → Messages* (honeypot + flood guard against spam). The legal text is a starter draft — have it checked by a lawyer.
- **Customer reviews**: farm users write a 1–5 star review from *Write a review* in the dashboard; it appears on the home page (velora testimonials marquee) only after a super admin approves it in *Admin → Reviews*. Editing a review sends it back for approval.
- **Home globe**: a velora globe centred on Bangladesh with routes from Dhaka, beside live platform numbers (farms, animals & birds, records) once there are 10+ farms.
- **Breeding rules** (Admin → Announcement & settings): gestation (calving) days, heat cycle, pregnancy check, dry-off and waiting period are editable and used everywhere.
- **Overview dashboard**: today's milk and eggs, herd and flock size, this month's P&L, and 7-day charts.

## Android app

A native Android app (Expo / React Native, Material 3) lives in [`mobile/`](mobile/README.md). It uses the same Supabase project, accounts and security rules as the website.

It does almost everything the website does, works without internet, and also has the AI assistant (typed or **spoken** through the phone's speech-to-text; the website route `/api/app/assistant` runs the same assistant and confirm step), the community, the blog and What's new. The full list is in `mobile/README.md`.

See `mobile/README.md` for setup, checks and building the APK / Play Store bundle with EAS.

**Google Play:** everything needed to publish (listing texts in Bangla and English, Data safety and content-rating answers, icon, feature graphic, screenshots, step-by-step checklist) is in [`mobile/store/`](mobile/store/README.md). The account-deletion page Google asks for is `/delete-account`.

## Super admin

A super admin controls the whole system from `/admin` (only they can open it; everyone else gets a 404):

| Page | What you can do |
| --- | --- |
| Overview | Users, farms, active cattle/flocks, 30-day milk and eggs, farms per plan |
| Users | Search; **suspend / restore** (signs them out immediately), **make / remove super admin**, delete |
| Farms | Search; change **plan**, **suspend / restore** a farm (its members are locked out), delete a farm and all its data; open a farm's summary |
| Plans | Edit plan prices (taka and US$) and limits |
| Payments | Accept / decline TrxIDs (menu badge), decide on plans that ended, list all payments; settings: **turn every method on/off** (and a master switch), account numbers, steps in English + Bangla, currencies, months & discounts, key status for Stripe / SSLCommerz |
| Requests | Approve / reject upgrade and support requests |
| Blog | Write, edit, publish and delete public blog articles (Bangla + English) |
| Dropdowns | Every dropdown in the app (see below) |
| Tools numbers | The rules of thumb behind the free farm tools (see below) |
| Account deletions | Requests to delete an account (website or app): name, email, phone (call / WhatsApp), the reason and note, the farms (with animals and flocks) that would go, days left. **Keep the account** cancels the request; **Delete now** deletes at once. Accounts are deleted 30 days after the request by the morning cron run (`/api/cron/reminders`, also `/api/cron/deletions`; needs `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET`), unless the person signs in again (a trigger on `auth.users` cancels it). A farm someone else joined meanwhile is not deleted and is flagged. After deletion only the reason, farm types and dates stay |
| Supabase usage | Database and file size against the plan's limits, the biggest tables and folders, growth over 30 days; with `SUPABASE_USAGE_TOKEN` also data transfer and active users of the billing cycle. Migration: `20270106000000_supabase_usage.sql` |
| Audit log | Every admin action: who, what, when |
| Announcement | A banner shown at the top of every user's dashboard (English + Bangla), the **breeding rules** (pregnancy check due N days after AI, default 45) and **how many days of records the Android app keeps on the phone for use without internet** (`offline_days`, 30–1095, default 365) |

### Tools numbers

The nine farm tools (`/tools`, the dashboard's Tools menu and the app) calculate with built-in defaults kept in `src/lib/tools.ts` (copied into the app): the tape formula divisor (10,838), ration shares, the home-made mixes, poultry feed tables by week, gestation and heat-cycle days per species, the carcass share, the size of local units (maund, seer, hand, decimal, katha, bigha), the tablet rounding step, silage density, and the starting values of the fodder and milk-price tools.

In *Admin → Tools numbers* a super admin can change any of them. A box left empty uses the default, and **only the values that differ from the defaults are stored** (table `tool_settings`, one row per group); with no row the tools use their defaults. Every value is checked against an allowed range (a mix has to add up to 100 %), and a stored value that no longer fits is ignored, so the tools never break. *Back to defaults* (per group or for every tool) deletes the stored values. The website reads the table through a cache that is cleared on every save; the app reads it when online and keeps the last copy for offline use. The tape divisor is also used when a tape weight is saved to an animal (website, app and AI assistant). Every change is in the audit log.

### Dropdowns

All 17 dropdowns are stored in the database (`dropdown_options`), so web and mobile share them. In *Admin → Dropdowns* a super admin can rename options in English and Bangla, reorder them and hide them:

- **Fully editable** (add new options too): animal type, income & expense categories, vaccine/treatment quick picks, heat signs, currencies.
- **Fixed** (rename and reorder only, because the app's logic relies on the values): animal/flock status, milking session, health record type, breeding event, pregnancy result, transaction type and module.

Options are never deleted: a hidden option disappears from forms, but older records keep showing its name.

**Animal type sets the sex.** By default the types are Cow (গাভী) and Heifer (বকনা), which are female, and Bull (ষাঁড়), which is male. There is no separate sex field. Each type has a *sex* and a *milking animal* setting; milking types appear on the milking sheet.

**Create your first super admin** (a normal user must sign up first), in the Supabase SQL editor:

```sql
select public.grant_super_admin('you@example.com');
```

After that, make more admins from *Admin → Users*. Safety rules enforced in the database, not just the UI:

- Users can never promote themselves or change their own plan / suspension — those columns are not writable by normal users.
- Every `admin_*` function re-checks `is_super_admin()`; an admin cannot suspend, delete or demote their own account.
- A user who owns farms can't be deleted until the farms are removed; every admin action is written to the audit log.

## Architecture

```
Next.js (web)  ─┐
                ├──►  Supabase  (Postgres + RLS, Auth, Storage)
Mobile app     ─┘     (later: same database, same rules)
```

- **Security lives in the database.** Every table has a `farm_id`, and Postgres
  **Row Level Security** only lets users touch rows of farms they are a
  member of. A future mobile app (React Native / Expo or Flutter) can use
  the Supabase client directly and gets the same protection, with no extra backend.
- Composite foreign keys (`(cattle_id, farm_id)`, `(flock_id, farm_id)`) make it
  impossible to attach a record to another farm's animal.
- `create_farm()` RPC creates a farm and its owner membership atomically.
- `flock_stats` view (security-invoker) computes live bird counts.
- All tables use UUIDs plus `created_at` / `updated_at` (and `deleted_at` where relevant),
  ready for offline sync in the mobile app.

```
supabase/migrations/   SQL schema, RLS policies, functions, admin_* functions, storage bucket
src/proxy.ts           refreshes the Supabase session, protects /dashboard, language in the address
src/lib/supabase/      browser / server / proxy clients
src/lib/auth.ts        requireUser() / requireFarm() data access layer
src/app/(site)/[lang]/ public pages (home, blog, tools, community, login & signup…), one root layout;
                       English at /x (the proxy rewrites it to /en/x), Bangla at /bn/x
src/app/(app)/         signed-in app, second root layout (language from the cookie):
  onboarding/          create the first farm
  dashboard/           overview, cattle, milk, health, breeding, flocks, finance, settings, profile
  admin/               super admin panel
  doctor/              vet console
src/lib/i18n/          English + Bangla dictionaries (typed: a missing Bangla key fails the build)
                       Only the keys client code uses go to the browser (client-keys.ts, made by
                       `npm run i18n:client-keys`; a unit test fails while it is out of date)
```

## Getting started

### 1. Install

```bash
npm install
cp .env.example .env.local
```

### 2a. Use a hosted Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. Run the migration: either paste `supabase/migrations/*.sql` into the SQL editor, or
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
3. Put the project URL and publishable (anon) key into `.env.local`.
4. In **Authentication → URL Configuration**, set the Site URL and add
   `https://your-domain/auth/confirm` to the redirect URLs.

### 2b. Or run Supabase locally (requires Docker)

```bash
npm run db:start      # prints the API URL and publishable key for .env.local
```

Profile photos use Supabase Storage, which `db:start` includes. If you start Supabase with
services excluded (`-x`), keep `storage-api` running.

### 3. Run

```bash
npm run dev           # http://localhost:3000
```

Sign up, create your farm, then add cattle and flocks.

### Useful scripts

| Script | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` / `typecheck` | ESLint / TypeScript |
| `npm test` | Unit tests for the farm maths (broiler FCR, fattening, prices, gestation, imports, Stripe signatures) — Node's built-in test runner, no extra packages |
| `npm run db:start` / `db:stop` | Local Supabase |
| `npm run db:reset` | Recreate the local database from migrations |
| `npm run db:types` | Generate TypeScript types from the database |

### Tests and CI

Every pull request and push to `main` runs **GitHub Actions** (`.github/workflows/ci.yml`):
- **app**: `npm ci`, lint, typecheck, `npm test`, a production build (placeholder Supabase settings), and `npm audit` for high/critical issues in production dependencies.
- **database**: starts Supabase from scratch (`supabase start`), so every migration must apply cleanly, then runs `tests/sql/checks.sql`: every table has row-level security, payment and admin functions can't be called by the wrong people, and business rules hold (animal type sets species, a goat's mother must be a goat, no selling more birds than are alive, broiler logs stay out of cost per egg, farmers can't approve payments).

Locally: `npm test`, and `docker exec -i supabase_db_farm-management psql -U postgres -v ON_ERROR_STOP=1 < tests/sql/checks.sql` (rolls back, changes nothing).

## Deploy

- **Web:** Vercel (set the three `NEXT_PUBLIC_*` env vars). `NEXT_PUBLIC_SITE_URL` must be the real address (e.g. `https://farmflows.app`): the sitemap, robots.txt, share image links and email links use it.
- **Database:** Supabase cloud (`npx supabase db push`).

### Payments (Stripe, SSLCommerz)

bKash / Nagad / Rocket / Upay / bank need no keys: turn them on in *Admin → Payments → Settings* and add your number. The online gateways need server-side keys (Vercel → *Settings → Environment Variables*; never in the database or the browser), and the method stays hidden from farmers until they are set:

| Variable | Where to get it |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → `service_role` (lets the server mark a verified online payment paid) |
| `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD` | SSLCommerz merchant panel (sandbox: register at developer.sslcommerz.com) |
| `SSLCOMMERZ_LIVE` | `true` for real payments; anything else uses the sandbox |
| `STRIPE_SECRET_KEY` | Stripe Dashboard → Developers → API keys (`sk_test_…` first, then `sk_live_…`) |
| `STRIPE_WEBHOOK_SECRET` | Stripe → Developers → Webhooks → add `https://<your-domain>/api/payments/stripe/webhook` with `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` → *Signing secret* (`whsec_…`) |

SSLCommerz sends its IPN to `https://<your-domain>/api/payments/sslcommerz/ipn` (set it in the merchant panel too). Stripe needs a business in a country Stripe supports; check stripe.com/global. Everything a payment does is in migration `20261112000000_payments.sql` (tables `payment_methods`, `billing_periods`, `payments`; only a super admin or the server with the service-role key can mark a payment paid).

### Reminders (phone notifications and email)

The bell and the Reminders page work with nothing to set up. Phone notifications and email need a scheduled job and keys (Vercel → *Settings → Environment Variables*), then a redeploy:

| Variable | What |
| --- | --- |
| `CRON_SECRET` | Any long random string. Vercel Cron sends it to `/api/cron/reminders`; other callers get 401 |
| `SUPABASE_SERVICE_ROLE_KEY` | Already set for payments; the job reads every subscriber's farms with it |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Phone notifications. Make a pair once with `npx web-push generate-vapid-keys` (never change them, or every phone has to turn notifications on again) |
| `VAPID_SUBJECT` | `mailto:you@farmflows.app` (or the site address), so push services can contact you |
| `RESEND_API_KEY` | Email summary. Free at resend.com: add and verify the `farmflows.app` domain (DNS records), then create a key |
| `REMINDER_EMAIL_FROM` | Optional, default `FarmFlows <reminders@farmflows.app>` (must be on the verified domain) |

`vercel.json` runs the job at 01:00 and 14:00 UTC (7 am and 8 pm in Bangladesh; Vercel may start it a little late on the free plan). On another host, call `GET /api/cron/reminders?slot=morning` (and `?slot=evening`) with the header `Authorization: Bearer <CRON_SECRET>`, e.g. from cron-job.org. Migration: `20261114000000_reminders.sql`.

### Error monitoring (Sentry)

Off until you set it up. Create a free project at sentry.io (platform **Next.js**) and add to Vercel → Environment Variables:

| Variable | What |
| --- | --- |
| `NEXT_PUBLIC_SENTRY_DSN` | The project's DSN (browser and server errors) |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Optional, build time: uploads source maps so reports show your real code lines |

Then redeploy. To check it works, open *Admin → Settings → Error monitoring*: it says *On*, and the two buttons send a test error from the server and from your browser ("FarmFlows Sentry test" appears in Sentry → Issues within a minute). Browser errors, server errors (pages, server actions, API routes) and a 10% sample of performance traces are sent; no IP addresses, cookies or request bodies. Without a DSN nothing extra is downloaded. Farmers see a friendly "Something went wrong — try again" page (`src/app/error.tsx`, `global-error.tsx`) with an error code that matches the report.

### SEO

`/sitemap.xml` (home, blog, every published article, blog categories and tags with 2+ articles, sign-up pages — refreshed hourly), `/robots.txt` (private areas `/dashboard`, `/admin`, `/doctor`, `/api` … are disallowed and also marked `noindex`), a share image (`/opengraph-image`), Open Graph / Twitter tags, canonical URLs, and schema.org JSON-LD (Organization + SoftwareApplication on the home page, BlogPosting with image, section and keywords plus BreadcrumbList on articles). Every public page has an English address (`/blog`) and a Bangla one (`/bn/blog`), each its own canonical, with `hreflang` en / bn / x-default (English) in the page and the sitemap (both addresses listed). The language of a public page comes only from its address, never a cookie; nobody is redirected by browser language, but an English page shows a small "বাংলায় দেখুন" bar to browsers that prefer Bangla. Old addresses move permanently (301): `?lang=bn` → `/bn/…`, `?lang=en` and `/en/…` → the plain address. The signed-in app keeps one address and the saved language; signing in on a Bangla page saves Bangla. Code: `src/lib/i18n/paths.ts` (`localePath`), `src/components/local-link.tsx` (links keep the language), `src/lib/revalidate-site.ts`, and the home page has an FAQ with FAQPage data. Set `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` / `NEXT_PUBLIC_BING_SITE_VERIFICATION` (only the `content` code; a pasted full `<meta …>` tag is also accepted) to verify the site in Google Search Console / Bing Webmaster Tools, then submit `https://<your-domain>/sitemap.xml`.

### Analytics, IP and location

**Vercel Web Analytics** (`@vercel/analytics`, cookieless page views) is included in the root layout and only rendered on Vercel (`VERCEL` env var). Turn it on in the Vercel project: *Analytics → Enable*. **Vercel Speed Insights** (`@vercel/speed-insights`, real-user Core Web Vitals) is loaded the same way: *Speed Insights → Enable*.

Super admin → **Analytics** has five tabs and a 7 / 30 / 90-day range, and every card compares with the period before (↑ / ↓ %):
- **Overview**: the numbers below, with change against the previous period; daily charts (CSV download).
- **Growth & users**: totals, the **sign-up funnel** (visitors → signed up → created a farm → added an animal/flock → recorded something), **activation** (new users active on 3+ days in their first 7), **retention** (day 1 / 7 / 30), a 6-month trend, and **farms that went quiet** (no records for 7+ days, with owner email and phone; CSV for all).
- **Feature use**: how many farms recorded each kind of data (milk, eggs, health, breeding, weights, stock, sales, money, attendance, vet entries, AI), plus pages opened (quick entry, QR tags, PDF report, import, profit, community) and AI prompt/token use by plan.
- **Traffic & campaigns**: sign-ups by first-visit source (Facebook, Google, direct…), **UTM campaigns** (add `?utm_source=facebook&utm_medium=post&utm_campaign=day3` to any link you share), first page of people who signed up, most read blog articles, language, new vs returning visitors, user cities.
- **Business & support**: farms by plan with an estimated monthly income, upgrade and support request counts and average time to resolve, farms using 80%+ of their plan limit (likely to upgrade), community numbers, and everything waiting for you.
The admin menu shows a red count pill beside **Requests** (open) and **Messages** (new). Everything is computed by `admin_analytics*` database functions (super admin only; migration `20261111000000_admin_analytics_plus.sql`). Visitor and funnel numbers are approximate (anonymous browser id, Do Not Track is honoured), and activity-based numbers (activation, retention, pages opened) come from signed-in page views. Original analytics: page views, visitors, sign-ups, active users, logins, new farms, daily charts, top pages, referrers, countries, devices, a globe of where users are, and the last 20 sign-ins with IP and approximate location. The users list shows each user's last IP and city. Everything is first-party (tables `page_views`, `login_events`, `user_presence`; readable only by super admins). Location comes from the hosting edge's headers, so it works automatically on **Vercel** (`x-vercel-ip-*`) or **Cloudflare** (turn on *Add visitor location headers*); when running locally there is no location. Anonymous visits are counted without IP addresses; mention IP collection in your privacy policy.

### Branded account emails (instead of "Supabase Auth")

By default Supabase sends sign-up emails from its own address with its own text, and only a few per hour. To send them as **FarmFlows** from your domain:

1. **Get an SMTP sender**, e.g. [Resend](https://resend.com) (free 3,000 emails/month), Brevo or Amazon SES. Add and verify your domain there (DNS records) and create an SMTP password / API key.
2. Supabase Dashboard → **Project Settings → Authentication → SMTP Settings** → *Enable custom SMTP*:
   sender email `noreply@your-domain`, sender name `FarmFlows`, host/port/user/password from step 1 (Resend: `smtp.resend.com`, port `465`, user `resend`, password = API key).
3. **Authentication → Email Templates**: paste the files from `supabase/templates/` (`confirmation.html` → *Confirm signup*, `recovery.html` → *Reset password*, `magic_link.html`, `email_change.html`, `invite.html`) and the subjects from `supabase/config.toml`. They are bilingual (Bangla + English), use the FarmFlows logo and link to `/auth/confirm` on your site.
4. **Authentication → URL Configuration**: *Site URL* = your domain, and add `https://<your-domain>/auth/confirm` to *Redirect URLs*.
5. Optionally raise **Rate limits → emails per hour** (custom SMTP allows more).

Locally, `npx supabase start` already uses these templates (see Inbucket at http://localhost:54324).

### Sign in with Google

The login and sign-up pages have a **Continue with Google** button (new accounts get their name and photo from Google; doctors still use the doctor sign-up form). To turn it on:

1. **Google Cloud Console** → APIs & Services → *OAuth consent screen*: app name "FarmFlows", support email, authorised domain `farmflows.app`, then publish the app.
2. *Credentials* → *Create credentials* → *OAuth client ID* → type **Web application**:
   - Authorised JavaScript origins: `https://www.farmflows.app`
   - Authorised redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback` (shown in Supabase under Authentication → Providers → Google)
3. **Supabase** → Authentication → Providers → **Google**: enable, paste the Client ID and Client secret, save.
4. Supabase → Authentication → URL Configuration: keep `https://www.farmflows.app/auth/confirm` (or `https://www.farmflows.app/**`) in the redirect URLs.

Locally, set `enabled = true` under `[auth.external.google]` in `supabase/config.toml` and export `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` / `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` (redirect URI `http://127.0.0.1:54321/auth/v1/callback`).

### Speed

- **Region:** the server functions run in Mumbai (`"regions": ["bom1"]` in `vercel.json`), the same region as the Supabase database and close to farmers in Bangladesh. Keep the two together: every database call crosses the distance between them.
- **Few round trips:** a dashboard page needs about three waits on the database before it can start sending:
  1. The session check runs at the same time as the farm and profile reads. `requireFarm` / `getProfile` start with the user id from the session cookie, which `getUser()` then confirms; nothing renders unless they match.
  2. The dashboard layout and overview read everything in one parallel batch: plan usage, approvals, AI quota, dues, stock, herd, flocks, money and reminders.
  3. The reminders bell streams in afterwards.

  The animal page reads breeding rules, fattening numbers and profit together with the animal's records. `/admin` works the same way.
- **Light pages:**
  - There is no animation library. Reveal-on-scroll and the reading-progress bar are CSS scroll-driven animations with no JavaScript. Browsers without them just show the content.
  - Dropdown options and plans are cached across visitors and refreshed the moment a super admin edits them.
  - The AI chat and the globe load only after the page.
  - Fonts are self-hosted, and logos and icons are cached by the browser.

## Roadmap

- More languages (the dictionaries make this a one-file addition)
- Team invitations (email invite → `farm_members`)
- Subscription billing (Stripe / SSLCommerz / bKash) and plan limits
- Feed & medicine inventory, egg/milk sales to customers with invoices
- Reports & CSV/PDF export; SMS / WhatsApp / push reminders for vaccines, heats and calvings
- Mobile app (Capacitor wrapper of this PWA, or native) reusing the same offline outbox design and server actions
