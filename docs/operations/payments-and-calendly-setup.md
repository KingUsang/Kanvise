# Payments and Calendly setup

Do these before enabling paid lessons on an environment. None is done by the code.

## Database

Apply the migrations `20270103090000` to `20270103090600` through the normal staging-then-main path. They have never been applied or parse-checked against a real database.

## Paystack

1. Settings, Preferences: turn on **Pass fees to customers**. It is account-wide and also affects the old course checkout.
2. Enable international payments.
3. Webhook URL: `https://<web host>/api/webhooks/paystack` (events `charge.success`, `charge.failed`).
4. With a test key, make a test-mode payment and confirm that `requested_amount` matches the order and that the tutor's subaccount receives the full price. This is unverified.

## API environment

| Variable | Purpose |
|---|---|
| `LESSON_LINK_SECRET` | signs payment and booking tokens (32+ random characters) |
| `FX_RATES_URL` | exchange-rate source, default `https://open.er-api.com/v6/latest/USD` |
| `API_PUBLIC_URL` | public API origin, used for the Calendly redirect and webhook URLs |
| `FRONTEND_URL` | web origin, where the Calendly callback returns |
| `CALENDLY_CLIENT_ID`, `CALENDLY_CLIENT_SECRET` | from the Calendly OAuth app |
| `CALENDLY_TOKEN_KEY` | base64 of 32 random bytes (`openssl rand -base64 32`) |

Without the Calendly variables the Calendly card is hidden and everything else works.

## Calendly OAuth app

Checked against developer.calendly.com on 2026-12-07.

1. Sign in at developer.calendly.com and create an OAuth app: **Sandbox** for staging, a second **Production** app for production.
2. Redirect URI (one per app): `<API_PUBLIC_URL>/calendly/callback`.
3. Scopes: `users:read`, `event_types:read`, `scheduled_events:read`, `scheduling_links:write`, `webhooks:write`.
4. Copy the client id and secret into the variables above at once; they cannot be viewed again.
5. The API and the booking webhooks work on Calendly's free plan according to its FAQ. Not yet tried with a real account.
