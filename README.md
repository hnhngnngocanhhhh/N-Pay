<h1 align="center">
  <img src="apps/web/public/n-pay-logo.svg" alt="N-Pay" width="176">
</h1>

<p align="center">
  <strong>Split expenses throughout a trip</strong><br>
  Photograph receipts, claim your items and track exactly who still owes whom.
</p>

<p align="center">
  <a href="#how-it-works"><strong>How it works</strong></a> &nbsp;·&nbsp;
  <a href="#run-locally">Run locally</a> &nbsp;·&nbsp;
  <a href="docs/cai-dat.md">Setup guide (Vietnamese)</a> &nbsp;·&nbsp;
  <a href="LICENSE">MIT license</a>
</p>

<p align="center">
  <a href="https://nnn-pay.cv">Open N-Pay</a>
</p>

## How it works

1. **Create a trip and share its nine-digit code.** Members can start adding receipts immediately. Each person can set a private VND budget and track the amount left or overspent.
2. **Photograph or upload a receipt.** Vietnamese OCR uses Tesseract.js and a bundled neural text recognition model on the device. Check the item names, line amounts and printed total, select who paid the merchant and who attended, then share the receipt. Manual entry is also available. Members can reopen the saved image.
3. **Each attendee claims their own items.** Split a shared dish equally or enter how many units each person took. The bill posts once everyone has responded and all items and portions have been claimed. Surcharges and discounts are allocated proportionally in whole dong. The home screen links directly to receipts that need your attention.
4. **Repay at your own pace.** N-Pay offsets advances between each pair. For a SePay-connected recipient, create an instalment QR and transfer with its memo. Each verified incoming transfer updates the remaining debt automatically. Cash and transfers to unconnected accounts use recipient confirmation.

Ending a trip closes it to new bills and keeps repayments available.

In **Trip balances**, a verified receiving account can accept SePay repayments. Each incoming bank credit is matched to its repayment memo. Duplicate webhook deliveries count once. Excess or late transfers go to the recipient for review. [SePay setup and testing (Vietnamese)](docs/sepay.md)

Trip creators can rename trips and copy a join link that survives sign-in. Search trips and receipts with or without Vietnamese accents, and filter by status. Before a receipt is finalized, its author or payer can correct the items, attendees, totals and photo. Saving clears previous claims and asks everyone to choose again; concurrent edits are checked against the receipt version, and the previous content is retained in the audit log.

Forgotten passwords can be reset from the sign-in page. Configure Supabase Auth email delivery and allow the frontend's `/reset-password` URL as described in the setup guide.

## Run locally

Install **Node.js 22.12 or later**, npm and Git. To preview the landing page, run these commands from a terminal.

```sh
git clone https://github.com/hnhngnngocanhhhh/N-Pay.git
cd N-Pay
npm ci
npm run dev
```

Open the [local landing page](http://127.0.0.1:5173/welcome). To sign in and track a trip locally, set up the services below.

### Enable accounts and trips

1. **Set up Supabase.** Enable email and password authentication, set the minimum password length to 12, and turn off direct sign-ups. N-Pay verifies the email address with a one-time code before creating the account through the Supabase Admin API.
2. **Choose a sender for registration codes and login notifications.** For Gmail, enable Google 2-Step Verification and create an app password for N-Pay. Set `MAIL_PROVIDER=gmail`, `GMAIL_USER` and `GMAIL_APP_PASSWORD` on the API. For Resend, verify your sending domain and set `RESEND_API_KEY` and `MAIL_FROM`.
3. **Configure the API.** Copy `apps/api/.env.example` to `apps/api/.env`. Fill in the PostgreSQL connection string, Supabase URL and keys, email settings and a random `OTP_SECRET` of at least 32 characters. [API environment template](apps/api/.env.example)
4. **Configure the web app.** Copy `apps/web/.env.example` to `apps/web/.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the same project. The default local API URL is `http://localhost:3001`. Keep the Supabase secret key on the API server. [Web environment template](apps/web/.env.example)

From the repository root, apply the migrations and start the API.

```sh
npm run migrate
npm run api
```

In a second terminal, start or restart the frontend with `npm run dev`. The [API health check](http://localhost:3001/healthz) should return `{"status":"ok"}`. Open [sign-up](http://127.0.0.1:5173/signup), verify your email, then choose **Create trip** on your personal overview. A friend can choose **Join a trip** and enter the code you share.

After filling in the environment files, `npm run doctor` checks required configuration without printing secrets. Run `npm run migrate`, then use `npm run dev:full` to start both the frontend and API in one terminal. Press Ctrl+C to stop both. The existing separate `npm run dev` and `npm run api` commands remain available for frontend hot reload and API watch mode.

### Groq assistant

Set `GROQ_API_KEY` in `apps/api/.env`, run `npm run doctor -- --groq` to check model availability, apply migrations with `npm run migrate` and restart the API. Open **AI assistant** inside a trip or group fund to ask about the ledger. Trips also support spending categories, photo and voice drafts, item matching and editable repayment reminders. Review drafts before submitting. The **Scan photo with Groq** action sends a compressed image to Groq. The regular OCR controls process photos on your device. [Setup, data flow and limits](docs/cai-dat.md#groq-ai)

## Project layout

| Component | Responsibility |
| --- | --- |
| [Web app](apps/web) | React and Vite serve the landing page, trip dashboard, receipt capture, item selection and repayments. The interface supports English and Vietnamese on desktop and mobile. |
| [API](apps/api) | Node.js and Express verify Supabase sessions, check trip membership, finalize item shares and record bilateral repayments. |
| [Database migrations](supabase/migrations) | Versioned PostgreSQL migrations store membership, trip ledgers, protected receipt photos and historical fund records. |

## Testing and deployment

Run these commands from the repository root. The test suites start their own temporary PostgreSQL databases.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the API and fund-rule tests, including receipt allocation, reciprocal advances, partial repayments and earlier fund workflows. |
| `npm run test:browser` | Run multi-user trip flows, real receipt OCR and historical fund screens in desktop and mobile Chrome. Set `CHROME_PATH` to use a specific Chrome executable. |
| `npm run build` | Build the frontend into `apps/web/dist`. |

Vercel serves the frontend and runs the API as a Node.js function. Set `VITE_API_URL=/`, the two public Supabase settings and the API's server-side environment variables on the production project. Set `WEB_ORIGIN` to the public frontend origin. The standalone API can also run on Render. [Vercel configuration](vercel.json) · [Render Blueprint](render.yaml) · [Setup and operations guide (Vietnamese)](docs/cai-dat.md) · [Test coverage notes (Vietnamese)](docs/ban-giao.md)

## License

N-Pay is released under the [MIT License](LICENSE). The bundled Be Vietnam Pro and DM Sans fonts are distributed under the SIL Open Font License. [Be Vietnam Pro license](apps/web/public/fonts/be-vietnam-pro-OFL.txt) · [DM Sans license](apps/web/public/fonts/LICENSE.txt)
