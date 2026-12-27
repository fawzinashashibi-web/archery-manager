This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Account creation protection

- Supabase Auth applies its configured request limits to signup endpoints. Keep those limits enabled in the Supabase project.
- Email confirmation is enabled in the local Supabase configuration. Verify that **Confirm email** is also enabled in the hosted project's Authentication settings.
- Cloudflare Turnstile must be configured before enabling account creation in production: set both `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Configure the widget for the application's hostname and set `NEXT_PUBLIC_SITE_URL` to that same origin. Signup validates the token server-side, including the `signup` action and hostname; missing, expired, replayed or unverifiable tokens are rejected. Local development remains usable without the keys; production signup fails closed until both are present.
- Never put the Turnstile secret in a `NEXT_PUBLIC_*` variable or commit it to the repository.

IP addresses are not used as identity, and shared household/network connections must not be treated as evidence that two people are the same person. Email verification and bot/rate-limit protections reduce automated abuse but cannot prove that one human has only one account.

## Learn More

To learn more about Next.js, take a look at the [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.

## Deploy on Vercel

The easiest way to deploy this Next.js app is to use the [Vercel Platform](https://vercel.com/new).
