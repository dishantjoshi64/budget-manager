# One-time setup

About 20 minutes. You need a computer with [Node.js](https://nodejs.org) 20 or newer, and the Google account that **receives your Chexy emails**.

## 1. Get the code

```bash
git clone https://github.com/dishantjoshi64/budget-manager.git
cd budget-manager
npm install
```

## 2. Create the backend in your Google account

1. Turn on the Apps Script API for your account: open <https://script.google.com/home/usersettings> and switch **Google Apps Script API** on.
2. Log clasp in with the Google account that gets the Chexy emails:
   ```bash
   npx clasp login
   ```
3. Create the Apps Script project, with its files in `backend/dist`:
   ```bash
   npx clasp create --type standalone --title "Budget Manager" --rootDir backend/dist
   ```
   This writes `.clasp.json` (ignored by git; it only holds your script id).
4. Build and upload the code:
   ```bash
   npm run deploy:backend
   ```

## 3. Run setup

1. Open the project: `npx clasp open-script` (or find "Budget Manager" at <https://script.google.com>).
2. In the function menu at the top, pick **setup** and click **Run**.
3. Google asks for permissions (Gmail, Sheets, sending email to yourself, running on a schedule). Because this is your own unpublished script, Google shows "Google hasn't verified this app": click **Advanced → Go to Budget Manager (unsafe)** → **Allow**. Nobody but you runs this code.
4. The log at the bottom shows:
   - the link to your new **Budget Manager Data** Google Sheet
   - your **API token**. Copy it; the app and the Shortcut need it.

`setup` also schedules the Gmail check every 15 minutes and a daily job at 6 am (adds monthly card charges and marks bills paid on their date). Emails from before setup are ignored.

## 4. Publish the backend as a web app

1. In the Apps Script editor: **Deploy → New deployment**.
2. Click the gear next to "Select type" → **Web app**.
3. Execute as: **Me**. Who has access: **Anyone**.
   (The app's data is still protected: every request must carry your API token.)
4. Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).

After later code changes, run `npm run deploy:backend`, then **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy**, so the URL stays the same.

## 5. Add the Gemini key (for receipts)

1. Create a free key at <https://aistudio.google.com> → **Get API key**.
2. In the Apps Script editor: **Project Settings (gear) → Script Properties → Add script property**:
   - Property `GEMINI_API_KEY`, value: your key.

Without a key everything else still works; receipts and automatic guesses for unknown merchants are off.

## 6. Turn on GitHub Pages

1. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. The workflow publishes the app on each push to `main`. Your app is at
   `https://dishantjoshi64.github.io/budget-manager/`.

## 7. Connect the app

1. Open the app in **Safari** on your iPhone.
2. **Settings** tab: paste the web app URL and the API token, then **Save and connect**.
3. Share button → **Add to Home Screen**.
4. Optional: **Settings → Import setup** to load your budgets and rules in one go.

## 8. Apple Pay

Follow [SHORTCUT.md](SHORTCUT.md).

## After an update that adds a new tab

If a new version adds a table (for example **Recurring**), run **setup** again once after `npm run deploy:backend`. It only adds what's missing; your data and token are kept.

## If something goes wrong

- **Emails not showing up**: in the Apps Script editor, run **syncEmail** and read the log. The **Emails** tab of the Sheet lists every email it looked at and what it did with it.
- **"Not authorized"** in the app: the token is wrong. Run **rotateToken** to make a new one and update the app and Shortcut.
- **Need to fix data**: edit the Google Sheet directly. Keep the header row as it is.
