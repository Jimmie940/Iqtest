# NeuroSpark v2 — setup and deployment

This is a backend-backed starter for the NeuroSpark brain-training site. It includes candidate intake, server-generated test sessions, a timed assessment, scoring, a printable completion certificate, learning cards, brain games, and a NewsAPI-backed headline feed.

## Run locally

1. Install Node.js 18.17 or later.
2. Open a terminal in this project folder.
3. Install dependencies:

   ```bash
   npm install
   ```

4. Copy `.env.example` to `.env`.
5. Add a **newly regenerated** NewsAPI key to `.env`:

   ```env
   NEWS_API_KEY=your_new_key_here
   PORT=3000
   ```

6. Start the site:

   ```bash
   npm start
   ```

7. Visit `http://localhost:3000`.

The SQLite database is created in `data/neurospark.sqlite` on first run. Keep `data/` private and back it up securely.

## NewsAPI setup

The site calls the NewsAPI `/v2/top-headlines` endpoint through the server. The API key is sent in the `X-Api-Key` header and is never included in browser code. News categories include general, science, technology, business, health, sports and entertainment. Headlines are cached server-side for 20 minutes.

The NewsAPI Developer plan is for local development/testing only, has a 100-request/day allowance and must not be used on a public production website. Its pricing page currently lists paid production plans. Check the current terms and price before launch:
- https://newsapi.org/pricing
- https://newsapi.org/terms
- https://newsapi.org/docs/authentication
- https://newsapi.org/docs/endpoints/top-headlines

Do not commit `.env` or publish API keys in frontend code or a public repository. The key that was pasted into the chat should be treated as compromised and regenerated.

## What is implemented

- Candidate name and email captured before the test.
- Server chooses a random selection from a question bank and shuffles answer order for each attempt.
- Correct answers remain on the server; the browser receives question text and option IDs only.
- A 20-minute deadline is recorded by the server and checked at submission.
- Separate subscores for logical, numerical, verbal, science and general-knowledge questions.
- Completion certificate with a unique certificate ID and a public verification endpoint.
- Print / Save as PDF using the browser's print dialog.
- Browser-side event flags for hidden tab/window focus loss and fullscreen exit.
- Curated learning cards rotate by date.
- Brain-training mini-games.
- News headlines loaded through a server-side NewsAPI proxy.

## Important limitations — do not advertise this as cheat-proof

No normal website can guarantee that a candidate cannot use a second phone, external camera, screen recorder, browser extension, remote desktop, Gemini, ChatGPT or another AI tool. Browsers do not expose a trusted universal API that tells a site whether a screen is being shared or recorded. The current integrity flags are deterrents and review signals, not proof of misconduct.

A higher-assurance exam system needs additional controls such as verified email/identity, authenticated accounts, server-side attempt controls, stronger question banks, item calibration, rate limiting, audit logs, human review and (where lawful and appropriate) a dedicated proctoring provider. Webcam/microphone proctoring would require explicit consent, privacy notices, secure storage, retention limits and legal review. Do not silently record candidates.

The candidate email is collected but is **not email-verified** in this starter. Add an email verification flow before treating the candidate identity as verified. Anyone can otherwise type another person's name or address.

## Important limitations — IQ validity

This assessment combines reasoning questions with science and general knowledge. General knowledge is learned content and should not be presented as an IQ measure. The certificate is a completion certificate showing performance on this specific question set; it is not a standardized IQ score, clinical report, academic qualification or proof of identity.

To advertise a real IQ test, work with qualified psychometricians to build a validated test, norm it against a representative population, establish reliability/validity, apply appropriate accommodations and publish scoring methodology. Do not convert this small practice-test percentage into an IQ number.

## Before public launch

- Use a paid NewsAPI plan appropriate for production.
- Deploy behind HTTPS.
- Use a managed, backed-up database and review its access controls.
- Add verified email and/or identity if certificates must be tied to a real person.
- Add account authentication, email delivery, privacy/retention workflows, abuse monitoring and support contact.
- Have legal/privacy review for the countries where candidates will use the service.
- Commission psychometric validation if you intend to market an IQ test.
- Add a content-management/editorial workflow for genuinely new daily science/GK learning items. The starter learning cards rotate daily but are a curated local library, not automatically researched new content.

## API routes

- `GET /api/health`
- `POST /api/attempts`
- `GET /api/attempts/:id` (resume an active attempt)
- `POST /api/attempts/:id/submit`
- `GET /api/news?category=science`
- `GET /api/certificate/:id`


## Netlify hosting

For Netlify, the frontend is static and the Express API must run separately. Follow [`NETLIFY_DEPLOYMENT.md`](NETLIFY_DEPLOYMENT.md). The included `netlify.toml` proxies `/api/*` requests to your Render backend. Replace its placeholder hostname with your real Render service URL before deploying the Netlify site.
