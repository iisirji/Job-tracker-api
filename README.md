# job-tracker-api

A REST API for tracking job applications through a status pipeline
(`applied → screening → interview → offer / rejected / withdrawn`), built with
plain Node.js — **zero npm dependencies**. Auth is hand-rolled JWT (HS256 via
`node:crypto`) and passwords are hashed with scrypt, so the whole stack is
visible instead of hidden inside libraries.

## Run it

Requires Node 18+. No install step.

```bash
npm start          # http://localhost:3000  (PORT env to change)
npm test           # node:test suite
```

Set `JWT_SECRET` in production; the default is a dev-only placeholder.

## API

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/health` | – | Health check |
| POST | `/auth/register` | – | `{email, password}` → `{token}` |
| POST | `/auth/login` | – | `{email, password}` → `{token}` |
| POST | `/applications` | Bearer | Create (`company`, `role` required) |
| GET | `/applications?status=interview` | Bearer | List yours, optional filter |
| GET | `/applications/:id` | Bearer | One application |
| PATCH | `/applications/:id` | Bearer | Partial update (e.g. move status) |
| DELETE | `/applications/:id` | Bearer | Delete |
| GET | `/stats` | Bearer | Total + count per status |

```bash
TOKEN=$(curl -s -X POST localhost:3000/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"me@example.com","password":"password123"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')

curl -X POST localhost:3000/applications \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"company":"Acme","role":"SDE Intern","location":"Remote","salary":"50k/month"}'

curl localhost:3000/stats -H "Authorization: Bearer $TOKEN"
```

## Architecture

- `src/app.js` — routing, validation, request handling (`node:http`)
- `src/auth.js` — JWT sign/verify (timing-safe compare), scrypt password hashing
- `src/store.js` — in-memory data layer behind a small function interface
- `tests/app.test.js` — end-to-end tests against a real listening server

Every application is scoped to its owner: another user's token gets `404`, not
your data.

## Honest scope

Learning project, not production software. Storage is in-memory (data resets
on restart), there's no rate limiting, email verification, or refresh tokens.

## What to learn / extend next

- Swap `store.js` for MongoDB or Postgres — routes won't change.
- Add pagination, search, and sorting to the list endpoint.
- Build a small React frontend (kanban board by status) on top of this API.
- Add refresh tokens and per-IP rate limiting on the auth routes.
- Deploy it (Render/Railway) and put it behind HTTPS.
