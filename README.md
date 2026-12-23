# CHROME Pole & Aerial website

The site is plain HTML built from one content file, hosted on GitHub Pages. The studio
owner edits it at `/admin`, and each save becomes a commit on `main` that publishes itself.

| Where | What |
| --- | --- |
| `content/content.json` | Every word, link and photo choice on the site. `/admin` edits this file. |
| `static/` | Photos, the font and the favicon. New uploads go in `static/images/uploads/`. |
| `src/` | Page templates, styles and the content rules. |
| `src/curriculum.js` | Works out the curriculum week from the dates in **Settings > Curriculum calendar**. |
| `src/themes.js` | The color themes, holiday dates and custom theme colors from **Settings > Theme**. |
| `admin/` | The editor. |
| `worker/` | The save service: checks Google sign-in, then commits to GitHub. |
| `build.mjs` | Builds the site into `dist/`. Also holds redirects from old Squarespace addresses. |

## Work on it locally

You need Node 22 or newer. There's nothing to install.

```bash
npm run dev
```

Open http://localhost:4321, or http://localhost:4321/admin/ for the editor. Local saves
change your files, not GitHub. Run `npm test` before pushing code changes.

## Set up the site

1. Push this repository's code to `main`.
2. On GitHub, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Open the **Actions** tab and run **Publish website**. The site appears at
   https://mickey-farmer.github.io/chromepoleandaerial/, hidden from search engines until
   it's on the real domain.

## Set up the editor

### 1. Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project.
2. Open **Google Auth Platform**, choose **Get started**, and pick **External** as the audience.
   Publish the app so it isn't limited to test users. It only asks for a name and email, so
   Google doesn't need to review it.
3. Under **Clients**, create a client of type **Web application**. Add these
   **Authorized JavaScript origins**:
   - `https://chromepoleandaerial.com`
   - `https://www.chromepoleandaerial.com`
   - `https://mickey-farmer.github.io`
4. Copy the client ID into `googleClientId` in `admin/config.js` and `GOOGLE_CLIENT_ID` in
   `worker/wrangler.toml`. It isn't secret.

### 2. GitHub token

Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) with
access to **only this repository** and one permission: **Contents, Read and write**. Note when
it expires. Saving stops working then, and the editor will say so.

If you protect `main`, let your account push to it directly, or saves will fail.

### 3. Save service

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account.

```bash
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put ALLOWED_EMAILS
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put SESSION_SECRET
```

- `ALLOWED_EMAILS`: the Google accounts that may edit, separated by commas.
- `GITHUB_TOKEN`: the token from step 2.
- `SESSION_SECRET`: long random text. `openssl rand -hex 32` makes one.

Put the address `wrangler deploy` prints into `api` in `admin/config.js`, then push.

To add or remove an editor later, set `ALLOWED_EMAILS` again. It takes effect right away.
Code changes in `worker/` or `src/validate.js` need another `npx wrangler deploy`.

## Move the domain

Do this once everyone is happy with the github.io version. **Email runs on this domain
through Google, so leave the MX and TXT records alone.**

1. In **Settings > Pages**, enter `chromepoleandaerial.com` as the custom domain.
2. Where the domain's DNS is managed (Squarespace today), replace only the four Squarespace
   `A` records with GitHub's: `185.199.108.153`, `185.199.109.153`, `185.199.110.153` and
   `185.199.111.153`. Point the `www` `CNAME` at `mickey-farmer.github.io`.
3. Run **Publish website** again so links use the new address.
4. When GitHub offers it, turn on **Enforce HTTPS**. The certificate can take up to a day.
5. Cancel only the Squarespace *website* plan, after the new site is live. If the domain is
   registered with Squarespace, keep that registration or transfer it first.
6. Remove `https://mickey-farmer.github.io` from `ALLOWED_ORIGINS` in `worker/wrangler.toml`
   and deploy the save service again.
