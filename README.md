<h1 align="center">
  <img src="apps/web/public/n-pay-logo.svg" alt="N-Pay" width="176">
</h1>

<p align="center">
  <strong>A shared fund for friends</strong><br>
  Plan a meal or a trip, split the cost among the people who join, and keep a receipt everyone can check.
</p>

<p align="center">
  <a href="https://n-pay-nine.vercel.app"><strong>View the landing page</strong></a> &nbsp;·&nbsp;
  <a href="#run-locally">Run locally</a> &nbsp;·&nbsp;
  <a href="N-Pay_Dac-ta-nghiep-vu.docx">Product specification (Vietnamese)</a> &nbsp;·&nbsp;
  <a href="LICENSE">MIT license</a>
</p>

[![N-Pay landing page showing five friends contributing to a shared fund](docs/images/landing-cover.png)](docs/images/landing-desktop.png)

<p align="center">
  <a href="docs/images/landing-desktop.png">Full desktop screenshot</a> &nbsp;·&nbsp;
  <a href="docs/images/landing-mobile.png">Mobile screenshot</a>
</p>

## How a group settles a bill

Five friends share a fund. Four go to dinner at Mộc and spend **VND 200,000**. Each diner gets a **VND 50,000** share to approve. The fifth friend sits this one out and keeps their balance.

| Step | What happens in N-Pay |
| --- | --- |
| Join the fund | One friend creates the fund and shares its nine-digit code. Each member has a separate balance and activates it with an initial contribution of VND 300,000. |
| Approve the expense | The organizer selects the four diners. Each sees the bill and approves their share. Changing the amount or the guest list sends the proposal back for approval. |
| Cover a shortfall | Bình has VND 20,000, so the bill waits. He can top up or ask An to lend him the missing VND 30,000. If An agrees, the loan is reserved for this dinner. |
| Settle and repay | Once everyone has approved and their shares are covered, the organizer can reserve the money and initiate payment. The group can open the receipt after settlement. If Bình later adds VND 45,000, the first VND 30,000 repays An and the remaining VND 15,000 goes to his balance. |

### Where the money goes

- **Vietnamese đồng (VND).** The group chooses a bank account to hold its money. Members make transfers through their banking app. An authorized reviewer matches each transfer to a bank statement before N-Pay posts it to the ledger.
- **Solana Devnet.** Members link a Phantom wallet and sign transfers using test SOL. The API checks the sender, recipient, amount, memo and finalized transaction before recording it. PostgreSQL keeps the group's balances and receipts for both types of fund.

## Run locally

Install **Node.js 22.12 or later**, npm and Git. To preview the landing page, run these commands from a terminal.

```sh
git clone https://github.com/hnhngnngocanhhhh/N-Pay.git
cd N-Pay
npm ci
npm run dev
```

Open the [local landing page](http://127.0.0.1:5173/welcome). The public Vercel link above serves the landing page. To sign in and use a fund locally, set up the services below.

### Enable accounts and funds

1. **Set up Supabase.** Enable email and password authentication, set the minimum password length to 12, and turn off direct sign-ups. N-Pay verifies the email address with a one-time code before creating the account through the Supabase Admin API.
2. **Set up Resend.** Verify a sending domain and choose a sender address for verification emails.
3. **Configure the API.** Copy `apps/api/.env.example` to `apps/api/.env`. Fill in the PostgreSQL connection string, Supabase URL and keys, Resend key, sender address and a random `OTP_SECRET` of at least 32 characters. [API environment template](apps/api/.env.example)
4. **Configure the web app.** Copy `apps/web/.env.example` to `apps/web/.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the same project. The default local API URL is `http://localhost:3001`. Keep the Supabase secret key on the API server. [Web environment template](apps/web/.env.example)

From the repository root, apply the migrations and start the API.

```sh
npm run migrate
npm run api
```

In a second terminal, start or restart the frontend with `npm run dev`. The [API health check](http://localhost:3001/healthz) should return `{"status":"ok"}`. Open [sign-up](http://127.0.0.1:5173/signup), verify your email, then choose **Create fund** on your personal overview. A friend can choose **Join a fund** and enter the code you share.

## Project layout

| Component | Responsibility |
| --- | --- |
| [Web app](apps/web) | React and Vite serve the landing page, personal overview, approvals and receipts. The interface supports English and Vietnamese on desktop and mobile. |
| [API](apps/api) | Node.js and Express verify Supabase sessions, enforce fund rules, manage loans and reconcile payments. |
| [Database migrations](supabase/migrations) | Versioned PostgreSQL migrations define the fund ledger, membership codes, payment orders and transaction history. |

## Testing and deployment

Run these commands from the repository root. The test suites start their own temporary PostgreSQL databases.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the API and fund-rule tests, including approvals, shortfalls, repayment and reconciliation. |
| `npm run test:browser` | Exercise 30 screens at desktop and mobile sizes in Chrome. Set `CHROME_PATH` to use a specific Chrome executable. |
| `npm run build` | Build the frontend into `apps/web/dist`. |

The repository includes a Vercel configuration for the frontend and a Render Blueprint for the API. For a full deployment, configure the hosted API and Supabase origins in Vercel, and set `WEB_ORIGIN` on the API to the public frontend origin. The operations guide covers the environment variables, reviewer permissions and deployment checks. [Vercel configuration](vercel.json) · [Render Blueprint](render.yaml) · [Setup and operations guide (Vietnamese)](docs/cai-dat.md) · [Test coverage notes (Vietnamese)](docs/ban-giao.md)

## License

N-Pay is released under the [MIT License](LICENSE). The bundled Be Vietnam Pro and DM Sans fonts are distributed under the SIL Open Font License. [Be Vietnam Pro license](apps/web/public/fonts/be-vietnam-pro-OFL.txt) · [DM Sans license](apps/web/public/fonts/LICENSE.txt)
