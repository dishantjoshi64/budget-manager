# Apple Pay → Budget (iPhone Shortcut)

Each time you tap a Wallet card in a store, this automation sends the purchase to your budget
and shows a notification like *"Groceries: $54.20 added. $145.80 left (71% used)."*

You need the web app URL and API token from [SETUP.md](SETUP.md).

## Create the automation

1. Open the **Shortcuts** app → **Automation** tab → **+** (New Automation).
2. Choose **Transaction**.
3. Under **Cards**, select all your Wallet cards (TD, RBC, Amex, PC Financial, MBNA).
   Leave the categories and merchants as "Any".
4. Choose **Run Immediately** (and turn off **Notify When Run**), then **Next**.
5. Tap **New Blank Automation** and add these actions:

   **a. Get Contents of URL**
   - URL: your web app URL (ends in `/exec`)
   - Tap the arrow to show more: **Method: POST**, **Request Body: JSON**
   - Add fields:
     | Key | Type | Value |
     |---|---|---|
     | `token` | Text | your API token |
     | `action` | Text | `shortcut` |
     | `payload` | Dictionary | (see below) |
   - Inside `payload`, add:
     | Key | Type | Value |
     |---|---|---|
     | `merchant` | Text | the **Merchant** variable (from Shortcut Input) |
     | `amount` | Text | the **Amount** variable |
     | `card` | Text | the **Card or Pass** variable |

   To insert a variable: tap the value field, then pick **Shortcut Input** above the keyboard and
   choose the matching property (Merchant, Amount, Card or Pass).

   **b. Get Dictionary Value**
   - Get **Value** for key `data` in **Contents of URL**.

   **c. Get Dictionary Value**
   - Get **Value** for key `message` in the previous **Dictionary Value**.

   **d. Show Notification**
   - Text: the last **Dictionary Value**.

6. Tap **Done**.

## Test it

Make a small Apple Pay purchase. Within a few seconds you should get the notification, and the
purchase appears in the app's **Spending** tab marked "Apple Pay". If its category is wrong,
change it there once; the next purchase at that store will be filed correctly.

## Good to know

- The automation fires for **in-store taps**. Online Apple Pay purchases may not trigger it;
  add those by hand or from a receipt.
- If the same purchase also arrives from another source, the app recognizes it and won't count it twice.
- If you get "Not authorized", the token in the Shortcut doesn't match. See SETUP.md.
- Capital One can't be added to Wallet, so its purchases need manual entry or a receipt.
