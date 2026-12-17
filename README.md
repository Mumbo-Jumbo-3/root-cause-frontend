# Root Cause — frontend

The Next.js chat interface for [Root Cause](https://github.com/Mumbo-Jumbo-3/root-cause-backend). Visitors can explore featured guides, nutrients, shared conversations, the creator leaderboard and the agent setup guide. Sign in with Privy to chat, manage credits and agent access, or claim verified creator earnings.

## Local development

Start the backend on port 2024 and configure the same Privy application on both services.

```bash
bun install --frozen-lockfile
cp .env.example .env.local
# Fill in NEXT_PUBLIC_PRIVY_APP_ID
bun run dev
```

Open [localhost:3000](http://localhost:3000). Returning users should sign in with the verified email from their original account. To claim earnings on an existing account, use **Link X account** from the account menu.

## Service configuration

- Set `LANGGRAPH_API_URL` to the backend origin reachable from the Next.js server. Browser API requests use same-origin `/api` routes. The proxy forwards [Privy access tokens](https://docs.privy.io/authentication/user-authentication/access-tokens) as bearer credentials. The backend verifies them and looks up linked identities directly with Privy.
- Set `NEXT_PUBLIC_BACKEND_URL` to the public backend origin used in MCP, OAuth, REST and skill links. Set `NEXT_PUBLIC_SITE_URL` to this site's public origin. Use HTTPS in production and match both origins to the backend configuration for consent and checkout redirects. Rebuild after changing public variables.
- In Privy, enable email, Google, Apple, X/Twitter, wallet login and identity tokens. Allow the frontend origins and configure the provider callbacks. Enable Solana embedded wallets. [Automatic wallet creation](https://docs.privy.io/basics/react/advanced/automatic-wallet-creation) uses `users-without-wallets`. The frontend only needs the public app ID. Keep all service secrets on the backend.
- Retire the old Clerk webhook and credentials at cutover. The web app no longer accepts user-sync webhooks. Stripe delivers signed fulfillment events to the backend. The browser refreshes the balance after checkout and has no authority to grant credit.

## Verification

```bash
bunx playwright install chromium
bun run test:e2e
bunx tsc --noEmit
bun run build
```

Stop any local Next development server for this checkout before running browser tests. Playwright starts a loopback Next server on port 3576 and an HTTP backend fixture on 3577. Only the test development process aliases the Privy browser SDK. Production builds use the real SDK. Tests exercise the browser and Next proxies without provider credentials, model calls, live payments or transfers.
