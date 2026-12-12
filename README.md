# Budget Manager

A personal budget app that fills itself in:

- **Chexy** payments (rent, car, insurance) are read from Gmail: upcoming charges show up three days early, and become real spending when Chexy charges the card. The Chexy fee is included.
- **Bills** paid by pre-authorized debit (Rogers, Bell) are read from their "your bill is ready" emails.
- **Store receipt emails** (Esso app, SkipTheDishes, Roots online orders) are recorded automatically; a Roots return removes the order. Add any other store's sender address in Settings and Gemini reads its receipts.
- **Apple Pay** taps are sent by an iPhone Shortcut, which then shows how much is left in that category.
- **Receipts**: take a photo, and a mixed receipt (groceries + household…) is split by category, with tax shared out.
- **Monthly card charges** with no email (e.g. a phone bill on autopay) are added automatically on their day each month.
- **Manual entry** for everything else, including back-dated entries and refunds.
- **Learns**: change a purchase's category once and future purchases from that merchant follow.
- **Trips**: a temporary category that collects all spending while it's on (fixed bills stay put).
- **Alerts**: an email when a category reaches 75% (configurable) and when it goes over.

Everything runs on free services: the web app on GitHub Pages, the backend on Google Apps Script in your own Google account, the data in a Google Sheet you own, and receipts read by the Gemini API free tier.

**No personal data is stored in this repository.** Budgets, rules and transactions live in your Google Sheet; the API token and Gemini key live in Apps Script's settings.

## How it fits together

```
Gmail (Chexy, bills, receipts) ──► Apps Script, every 15 min ──┐
iPhone Shortcut (Apple Pay tap) ──► Apps Script web app ─────┤──► Google Sheet
Web app on GitHub Pages ──► Apps Script web app ─────────────┘
                              └──► Gemini (receipts, new merchants)
```

## Project layout

| Path | What |
|---|---|
| `shared/` | Types shared by backend and web app |
| `backend/src/parsers/` | Email readers (Chexy, bills, store receipts) |
| `backend/src/logic/` | Categorizing, budgets, duplicates, receipt split (pure, tested) |
| `backend/src/gas/` | Apps Script parts: Sheet storage, Gmail sync, API, Gemini |
| `backend/src/main.ts` | Entry points: `setup`, `syncEmail`, `daily` (recurring charges, due bills), `doPost` |
| `web/` | The web app (TypeScript + Vite, no framework) |
| `tests/` | Unit tests with made-up sample emails |

## Setup

See [docs/SETUP.md](docs/SETUP.md) for the one-time setup, and [docs/SHORTCUT.md](docs/SHORTCUT.md) for the Apple Pay automation.

## Development

```bash
npm install
npm test            # unit tests
npm run typecheck
npm run dev:web     # web app on localhost
npm run deploy:backend   # build and upload the backend with clasp
```

The web app deploys to GitHub Pages automatically on every push to `main`.
