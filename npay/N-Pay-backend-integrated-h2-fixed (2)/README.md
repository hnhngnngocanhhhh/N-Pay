# N-Pay Backend Integrated

This project uses the Spring Boot backend as the web server and serves the N-Pay UI from `backend/src/main/resources/static/index.html`.


## Run
From the project root:

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```
Then open http://localhost:8080.

## Backend APIs
- `GET /api/health` - backend status
- `GET /api/funds` - backend member balances
- `POST /api/funds/deposit` - deposit amount into a member balance (JSON `{ "member": "Ngọc Anh", "amount": 10000 }`)
- `POST /api/funds/reset` - resets backend fund balances to zero
- `GET /api/wallets` - linked wallet list
- `PUT /api/wallets/{member}` - link wallet (JSON `{ "address": "..." }`)
- `DELETE /api/wallets/{member}` - unlink wallet
- `GET /api/solana/verify?signature=...` - checks a Solana Devnet transaction signature


## Important demo notes
- Fund deposit is now a real HTTP request to Spring Boot. DevTools Network > Fetch/XHR should show `POST /api/funds/deposit` with status 200 for successful deposits, or 400 for validation errors.
- Funds are held in server memory for this demo and reset when the backend restarts; this is not a database-backed production ledger.
- Other activity/loan UI workflows are still stored client-side in localStorage. They are not yet API-backed.
- Solana wallet linking and transaction confirmation use Devnet-oriented code; transaction verification currently checks confirmation status, not a full independent audit of token mint, recipient and amount.
- Maven compilation could not be completed in the build environment because the Maven wrapper could not download Maven from Maven Central. JavaScript syntax validation succeeded.
