# NeuroSpark — Netlify deployment (frontend) + Render (backend)

## Why Netlify showed `Request failed (404)`

Netlify is serving the static frontend, but the existing `/api/news`, `/api/attempts`, `/api/health` and certificate routes are Express server routes in `server.js`. A static Netlify publish does not run that Express server. The frontend therefore needs a backend host and a Netlify proxy rule.

This project includes `netlify.toml` with an `/api/*` proxy rule. It also changes the SQLite path to use `DB_PATH`, so the database can be placed on a persistent disk.

## Deploy the backend on Render

1. Extract this ZIP.
2. Create a GitHub repository and upload the **contents inside the `neurospark-v2` folder** to the repository root. The repository root should contain `package.json`, `server.js`, `netlify.toml`, and `public/`.
3. In Render, choose **New → Web Service**, connect that GitHub repository, and select Node.
4. Use:
   - Build command: `npm install`
   - Start command: `npm start`
   - Root directory: leave blank if the files are at repository root.
5. Add environment variable `NEWS_API_KEY` using a **newly regenerated NewsAPI key**. Do not use the key pasted into the earlier chat.
6. For persistent candidate attempts/certificate records, add a Render persistent disk:
   - Mount path: `/var/data`
   - Environment variable: `DB_PATH=/var/data/neurospark.sqlite`
   - Note: Render persistent disks are available only on paid web services. Without persistent storage, SQLite records can be lost on restart/redeploy. For a production-scale service, migrate to managed PostgreSQL.
7. Deploy the service. Copy its URL, such as `https://neurospark-api-example.onrender.com`.
8. Test:
   - `https://YOUR-RENDER-SERVICE.onrender.com/api/health`
   - `https://YOUR-RENDER-SERVICE.onrender.com/api/news?category=general`

The health response should contain `"ok": true` and `"newsConfigured": true`. The news response should contain an `articles` array. If `newsConfigured` is false, the `NEWS_API_KEY` environment variable has not been added correctly. A provider authentication/plan error means the backend is reached, but the key or NewsAPI plan needs attention.

## Connect the Netlify frontend to Render

1. Open `netlify.toml` in the repository root.
2. Replace:

   `https://YOUR-NEUROSPARK-API.onrender.com`

   with the actual Render service URL. Keep `/api/:splat` at the end of the target.
3. Commit and push the updated `netlify.toml`.
4. In Netlify, create or update the site using the same GitHub repository.
5. Use these build settings:
   - Base directory: blank
   - Build command: blank / no build command
   - Publish directory: `public`
6. Deploy or trigger a new deploy.

Netlify will now proxy requests such as `/api/news?category=science` to the Render backend without exposing the NewsAPI key to browser JavaScript.

## Final verification on Netlify

After Netlify finishes deploying, visit:

- `https://YOUR-SITE.netlify.app/api/health`
- `https://YOUR-SITE.netlify.app/api/news?category=general`

Both should return JSON. Then reload the NeuroSpark page and press **Refresh news**. The same proxy also carries the assessment, candidate registration, submission, and certificate API calls.

## Do not do these things

- Do not deploy only `neurospark_v2_preview.html`; it is an offline UI preview and has no API backend.
- Do not deploy only `public/` if you need the assessment API.
- Do not put the NewsAPI key in `public/index.html`, `netlify.toml`, or any frontend environment variable.
- Do not reuse the key previously pasted into chat; rotate it.
- Do not assume browser event flags prove that a candidate did not use a second device or AI assistant.

## Sources

- Netlify rewrites and external proxies: https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/
- Render Node/Express deploy: https://render.com/docs/deploy-node-express-app
- Render persistent disks: https://render.com/docs/disks
