# For Leo

A small, responsive farewell page for Leo. The page is static, and a Cloudflare Worker securely forwards guestbook submissions to a GitHub Action that appends them to `messages.json`. The page loads that JSON whenever it opens.

## Publish with GitHub Pages

1. Push this project to a GitHub repository on the `main` branch.
2. In the repository, open **Settings → Pages** and set the source to **GitHub Actions**.
3. The included workflow deploys the page on each push to `main`. Its URL appears in the workflow run and in the Pages settings.

## Enable the shared guestbook

The guestbook is disabled until its secure posting service is configured. Do not put a GitHub token in `index.html` or `guestbook-config.js`.

1. Push the repository to GitHub and enable **Settings → Pages → GitHub Actions**. In **Settings → Actions → General**, allow workflows read and write permissions so the save workflow can commit `messages.json`.
2. Create a fine-grained GitHub token scoped only to this repository with **Contents: read and write** permission. The token must be able to dispatch a repository event and let the workflow update `messages.json`.
3. Create a Cloudflare Turnstile widget for the GitHub Pages hostname (or your custom domain). Use its site key in the next step.
4. Edit `guestbook/wrangler.toml`: replace `OWNER/REPOSITORY` with the GitHub owner/repository and set `ALLOWED_ORIGIN` to the exact site origin, such as `https://OWNER.github.io` (no path).
5. From `guestbook/`, log in and deploy the Worker once:

   ```text
   npx wrangler login
   npx wrangler deploy
   ```

6. Add the secrets to the deployed Worker, then deploy again:

   ```text
   npx wrangler secret put GITHUB_TOKEN
   npx wrangler secret put TURNSTILE_SECRET
   npx wrangler deploy
   ```

   Enter the fine-grained GitHub token and Turnstile secret when prompted. Keep both out of the repository.
7. Edit `guestbook-config.js`: set `endpoint` to the deployed Worker URL plus `/submit`, and set `turnstileSiteKey` to the public Turnstile site key. Commit and push this change.

Visitors must pass Turnstile before posting. Submissions are public and published immediately: the Worker dispatches a GitHub Action, which validates and commits the note to `messages.json`; GitHub Pages then redeploys. The page renders messages as text, not HTML.

## Personalize the page

Edit `index.html` to update the farewell message, party date, or colors. Leo's photo is in `assets/leo-farewell.jpg`. Messages can be edited directly in `messages.json` if needed.
