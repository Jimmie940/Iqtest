require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const crypto = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SERPAPI_API_KEY = process.env.SERPAPI_API_KEY || "";

const DB_PATH = process.env.DB_PATH || path.join(__dirname, "data", "neurospark.sqlite");
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS attempts (
    id TEXT PRIMARY KEY,
    candidate_name TEXT NOT NULL,
    candidate_email TEXT NOT NULL,
    questions_json TEXT NOT NULL,
    answer_key_json TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    flags_json TEXT NOT NULL DEFAULT '[]',
    result_json TEXT,
    certificate_id TEXT UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TEXT
  );
`);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"]
    }
  }
}));
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

const startLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false });
const submitLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false });

const BANK = {
  "Logical reasoning": [
    { q: "All tulips are flowers. Some flowers fade quickly. Which statement must be true?", o: ["All tulips fade quickly", "Every tulip is a flower", "No flowers are tulips", "All flowers are tulips"], a: 1, e: "The first premise directly states that all tulips are flowers. It does not say that all tulips fade quickly." },
    { q: "If the library is open, the lights are on. The lights are off. What follows?", o: ["The library is open", "The library is not open", "The library is full", "Nothing can be inferred"], a: 1, e: "This is the contrapositive: if open implies lights on, lights off means it is not open." },
    { q: "Maya is taller than Ravi. Ravi is taller than Lee. Who is shortest?", o: ["Maya", "Ravi", "Lee", "Cannot be known"], a: 2, e: "The order is Maya > Ravi > Lee." },
    { q: "A is left of B. C is right of B. Which is the correct order from left to right?", o: ["C, B, A", "A, B, C", "B, A, C", "A, C, B"], a: 1, e: "A is left of B, and C is right of B, so A–B–C." },
    { q: "A statement is true only when both P and Q are true. P is false. What is the result?", o: ["True", "False", "Unknown", "Both"], a: 1, e: "A conjunction requires both conditions to be true." },
    { q: "Four people stand in a line. Sam is before Jo. Jo is before Kim. Which must be true?", o: ["Kim is before Sam", "Sam is before Kim", "Jo is last", "Sam is last"], a: 1, e: "If Sam precedes Jo and Jo precedes Kim, Sam must precede Kim." },
    { q: "Every metal object in a box is magnetic. A coin in the box is not magnetic. What can be concluded?", o: ["The coin is metal", "The coin is not metal", "The box is empty", "All coins are magnetic"], a: 1, e: "The stated rule means a non-magnetic object in the box cannot be metal." },
    { q: "If today is not Monday, the museum is open. The museum is closed. What follows?", o: ["Today is Monday", "Today is Tuesday", "The museum is open", "It is a holiday"], a: 0, e: "The conditional's contrapositive is: museum closed implies today is Monday." }
  ],
  "Numerical reasoning": [
    { q: "What number comes next: 4, 9, 14, 19, ...?", o: ["22", "23", "24", "25"], a: 2, e: "The sequence increases by 5 each time." },
    { q: "A price of ₹800 is reduced by 25%. What is the new price?", o: ["₹500", "₹550", "₹600", "₹650"], a: 2, e: "25% of 800 is 200; 800 − 200 = 600." },
    { q: "What is 18 × 7?", o: ["116", "126", "136", "146"], a: 1, e: "18 × 7 = 126." },
    { q: "The average of 6, 8 and 10 is…", o: ["7", "8", "9", "10"], a: 1, e: "(6 + 8 + 10) ÷ 3 = 8." },
    { q: "A car travels 150 km in 3 hours at a constant speed. What is its speed?", o: ["30 km/h", "40 km/h", "50 km/h", "60 km/h"], a: 2, e: "Speed = distance ÷ time = 150 ÷ 3 = 50 km/h." },
    { q: "What is 3/4 of 64?", o: ["16", "32", "48", "56"], a: 2, e: "64 ÷ 4 = 16; 16 × 3 = 48." },
    { q: "Find the missing number: 2, 6, 18, 54, ...", o: ["108", "144", "162", "216"], a: 2, e: "Each term is multiplied by 3." },
    { q: "A rectangle is 9 cm long and 5 cm wide. What is its area?", o: ["14 cm²", "28 cm²", "40 cm²", "45 cm²"], a: 3, e: "Area = length × width = 9 × 5 = 45 cm²." }
  ],
  "Verbal reasoning": [
    { q: "Choose the closest meaning of “reluctant”.", o: ["Unwilling", "Excited", "Certain", "Careless"], a: 0, e: "Reluctant means hesitant or unwilling." },
    { q: "Book is to reading as fork is to…", o: ["Drawing", "Eating", "Writing", "Sleeping"], a: 1, e: "A book is used for reading; a fork is used for eating." },
    { q: "Which word does not belong?", o: ["Whisper", "Shout", "Speak", "Listen"], a: 3, e: "Whisper, shout and speak are ways of producing speech; listen is receiving it." },
    { q: "Choose the word opposite in meaning to “scarce”.", o: ["Rare", "Limited", "Abundant", "Small"], a: 2, e: "Scarce means limited or hard to find; abundant means plentiful." },
    { q: "Seed is to tree as egg is to…", o: ["Nest", "Bird", "Feather", "Sky"], a: 1, e: "A seed can develop into a tree; an egg can develop into a bird." },
    { q: "Which pair has the same relationship as doctor : hospital?", o: ["Teacher : school", "Painter : colour", "Chef : food", "Driver : road"], a: 0, e: "A doctor commonly works in a hospital; a teacher commonly works in a school." },
    { q: "Choose the correctly spelled word.", o: ["Occassion", "Ocassion", "Occasion", "Occaision"], a: 2, e: "The correct spelling is occasion." },
    { q: "If “ancient” means very old, what is the opposite?", o: ["Historic", "Modern", "Former", "Antique"], a: 1, e: "Modern is the opposite of ancient." }
  ],
  "Science": [
    { q: "Which molecule carries most genetic information in living organisms?", o: ["DNA", "Glucose", "Water", "Oxygen"], a: 0, e: "DNA stores hereditary information in most living organisms." },
    { q: "Which planet has the greatest mass in our Solar System?", o: ["Earth", "Saturn", "Jupiter", "Neptune"], a: 2, e: "Jupiter is the most massive planet in the Solar System." },
    { q: "What is the SI unit of electric current?", o: ["Volt", "Ampere", "Ohm", "Watt"], a: 1, e: "Electric current is measured in amperes (A)." },
    { q: "Which gas do plants absorb from the atmosphere during photosynthesis?", o: ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"], a: 2, e: "Plants use carbon dioxide and water to make sugars using light energy." },
    { q: "What is the approximate speed of light in a vacuum?", o: ["3 × 10⁶ m/s", "3 × 10⁸ m/s", "3 × 10¹⁰ m/s", "300 m/s"], a: 1, e: "The speed of light in a vacuum is about 299,792,458 metres per second." },
    { q: "Which part of a human cell contains most of its genetic material?", o: ["Nucleus", "Ribosome", "Cell membrane", "Cytoplasm"], a: 0, e: "In eukaryotic cells, most DNA is housed in the nucleus." },
    { q: "At sea level, pure water boils at approximately…", o: ["0°C", "50°C", "100°C", "150°C"], a: 2, e: "Pure water boils at about 100°C at standard atmospheric pressure." },
    { q: "Which force keeps planets in orbit around the Sun?", o: ["Friction", "Magnetism", "Gravity", "Static electricity"], a: 2, e: "Gravity provides the centripetal acceleration needed for planetary orbits." }
  ],
  "General knowledge": [
    { q: "What is the capital of Australia?", o: ["Sydney", "Melbourne", "Canberra", "Perth"], a: 2, e: "Canberra is Australia's capital city." },
    { q: "Which is the largest ocean on Earth?", o: ["Atlantic", "Indian", "Arctic", "Pacific"], a: 3, e: "The Pacific Ocean is the largest ocean basin on Earth." },
    { q: "The headquarters of the United Nations is in which city?", o: ["Geneva", "New York City", "Paris", "Vienna"], a: 1, e: "The UN's main headquarters is in New York City." },
    { q: "Which Indian body conducts elections to the Lok Sabha?", o: ["NITI Aayog", "Election Commission of India", "Supreme Court", "Finance Commission"], a: 1, e: "The Election Commission of India administers elections to Parliament and state legislatures." },
    { q: "What is the currency of Japan?", o: ["Won", "Yuan", "Yen", "Ringgit"], a: 2, e: "Japan's currency is the yen." },
    { q: "Which continent contains the Sahara Desert?", o: ["Asia", "Africa", "Australia", "South America"], a: 1, e: "The Sahara is in North Africa." },
    { q: "Which organisation publishes the Human Development Report?", o: ["UNDP", "WHO", "UNICEF", "WTO"], a: 0, e: "The United Nations Development Programme publishes the Human Development Report." },
    { q: "How many players from one team are on the field in a standard football (soccer) match?", o: ["9", "10", "11", "12"], a: 2, e: "A standard team fields 11 players, including the goalkeeper." }
  ]
};

function randomId() { return crypto.randomUUID(); }
function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function createQuestionSet() {
  const publicQuestions = [];
  const answerKey = {};
  for (const [area, bank] of Object.entries(BANK)) {
    for (const item of shuffle(bank).slice(0, 4)) {
      const qid = randomId();
      const choices = shuffle(item.o.map((label, i) => ({ id: randomId(), label, correct: i === item.a })));
      const correctOption = choices.find(c => c.correct).id;
      answerKey[qid] = { correctOption, explanation: item.e, area };
      publicQuestions.push({
        id: qid,
        area,
        prompt: item.q,
        options: choices.map(({ id, label }) => ({ id, label }))
      });
    }
  }
  return { publicQuestions: shuffle(publicQuestions), answerKey };
}

function cleanCandidate(body) {
  const name = String(body.name || "").trim().replace(/\s+/g, " ");
  const email = String(body.email || "").trim().toLowerCase();
  if (name.length < 2 || name.length > 80) throw new Error("Enter a name between 2 and 80 characters.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error("Enter a valid email address.");
  return { name, email };
}

app.get("/api/health", (req, res) => res.json({ ok: true, newsConfigured: Boolean(SERPAPI_API_KEY), newsProvider: "SerpApi Google News" }));

app.post("/api/attempts", startLimiter, (req, res) => {
  try {
    if (!req.body.honorCodeAccepted) return res.status(400).json({ error: "Please accept the assessment rules." });
    const { name, email } = cleanCandidate(req.body);
    const { publicQuestions, answerKey } = createQuestionSet();
    const id = randomId();
    const startedAt = Date.now();
    const expiresAt = startedAt + 20 * 60 * 1000;
    db.prepare(`
      INSERT INTO attempts (id, candidate_name, candidate_email, questions_json, answer_key_json, started_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, name, email, JSON.stringify(publicQuestions), JSON.stringify(answerKey), startedAt, expiresAt);
    res.status(201).json({ attemptId: id, candidateName: name, questions: publicQuestions, startedAt, expiresAt });
  } catch (err) {
    res.status(400).json({ error: err.message || "Could not start assessment." });
  }
});

app.get("/api/attempts/:id", (req, res) => {
  const attempt = db.prepare("SELECT * FROM attempts WHERE id = ?").get(req.params.id);
  if (!attempt || attempt.status !== "active") return res.status(404).json({ error: "Assessment session not found or already submitted." });
  if (Date.now() > attempt.expires_at) return res.status(410).json({ error: "This assessment has expired. Start a new attempt." });
  res.json({
    attemptId: attempt.id,
    candidateName: attempt.candidate_name,
    questions: JSON.parse(attempt.questions_json),
    startedAt: attempt.started_at,
    expiresAt: attempt.expires_at
  });
});

app.post("/api/attempts/:id/submit", submitLimiter, (req, res) => {
  const attempt = db.prepare("SELECT * FROM attempts WHERE id = ?").get(req.params.id);
  if (!attempt) return res.status(404).json({ error: "Assessment not found." });
  if (attempt.status !== "active") return res.status(409).json({ error: "This assessment has already been submitted." });

  const now = Date.now();
  const rawFlags = Array.isArray(req.body.flags) ? req.body.flags.slice(0, 30) : [];
  const flags = rawFlags.map(v => String(v).slice(0, 100));
  if (now - attempt.started_at < 3 * 60 * 1000) flags.push("completed_in_under_3_minutes");
  const questions = JSON.parse(attempt.questions_json);
  const key = JSON.parse(attempt.answer_key_json);
  const answers = (req.body.answers && typeof req.body.answers === "object") ? req.body.answers : {};
  const byArea = {};
  let correct = 0;

  for (const q of questions) {
    const expected = key[q.id];
    const chosen = answers[q.id];
    const isCorrect = Boolean(expected && chosen === expected.correctOption);
    if (isCorrect) correct++;
    if (!byArea[q.area]) byArea[q.area] = { correct: 0, total: 0 };
    byArea[q.area].total++;
    if (isCorrect) byArea[q.area].correct++;
  }

  const reasoningAreas = ["Logical reasoning", "Numerical reasoning", "Verbal reasoning"];
  const knowledgeAreas = ["Science", "General knowledge"];
  const sumAreas = areas => areas.reduce((sum, area) => sum + (byArea[area]?.correct || 0), 0);
  const result = {
    totalCorrect: correct,
    totalQuestions: questions.length,
    percent: Math.round((correct / questions.length) * 100),
    reasoningCorrect: sumAreas(reasoningAreas),
    reasoningTotal: 12,
    knowledgeCorrect: sumAreas(knowledgeAreas),
    knowledgeTotal: 8,
    byArea,
    flags,
    explanations: questions.map(q => ({
      prompt: q.prompt,
      area: q.area,
      correctAnswer: q.options.find(o => o.id === key[q.id].correctOption)?.label,
      explanation: key[q.id].explanation,
      wasCorrect: answers[q.id] === key[q.id].correctOption
    }))
  };
  const certificateId = "NS-" + crypto.randomBytes(5).toString("hex").toUpperCase();
  db.prepare(`
    UPDATE attempts SET status = 'completed', flags_json = ?, result_json = ?,
    certificate_id = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?
  `).run(JSON.stringify(flags), JSON.stringify(result), certificateId, attempt.id);

  res.json({
    candidateName: attempt.candidate_name,
    candidateEmail: attempt.candidate_email,
    certificateId,
    completedAt: new Date(now).toISOString(),
    ...result
  });
});

const newsCache = new Map();
const allowedCategories = new Set([
  "general",
  "science",
  "technology",
  "business",
  "health",
  "sports",
  "entertainment"
]);
const categoryQueries = {
  general: "India",
  science: "India science",
  technology: "India technology",
  business: "India business",
  health: "India health",
  sports: "India sports",
  entertainment: "India entertainment"
};

app.get("/api/news", async (req, res) => {
  if (!SERPAPI_API_KEY) {
    return res.status(503).json({
      error: "SerpApi key is not configured on the Render server."
    });
  }

  const requestedCategory = String(req.query.category || "general").toLowerCase();
  const category = allowedCategories.has(requestedCategory)
    ? requestedCategory
    : "general";

  const cached = newsCache.get(category);
  if (cached && Date.now() - cached.savedAt < 5 * 60 * 1000) {
    return res.json(cached.data);
  }

  try {
    const url = new URL("https://serpapi.com/search.json");
    url.searchParams.set("engine", "google_news");
    url.searchParams.set("q", categoryQueries[category]);
    url.searchParams.set("gl", "in");
    url.searchParams.set("hl", "en");
    url.searchParams.set("api_key", SERPAPI_API_KEY);

    const response = await fetch(url, {
      method: "GET",
      headers: { "Accept": "application/json" }
    });
    const data = await response.json();

    // Never log the request URL because it contains the private API key.
    console.log("SerpApi Google News diagnostic:", {
      httpStatus: response.status,
      searchStatus: data.search_metadata?.status || null,
      resultCount: Array.isArray(data.news_results) ? data.news_results.length : 0,
      category,
      providerError: data.error || null
    });

    if (!response.ok || data.search_metadata?.status !== "Success") {
      return res.status(502).json({
        error: data.error || "SerpApi could not return Google News results.",
        providerStatus: response.status
      });
    }

    const articles = (Array.isArray(data.news_results) ? data.news_results : [])
      .map(article => {
        const highlighted = article.highlight || {};
        return {
          title: article.title || highlighted.title || "Untitled story",
          description: article.snippet || highlighted.snippet || "",
          source: article.source?.name || highlighted.source?.name || "News source",
          url: article.link || highlighted.link || null,
          image: article.thumbnail || highlighted.thumbnail || article.thumbnail_small || null,
          publishedAt: article.iso_date || article.date || highlighted.iso_date || highlighted.date || null
        };
      })
      .filter(article => article.url && /^https?:\/\//i.test(article.url));

    const clean = {
      updatedAt: new Date().toISOString(),
      totalResults: articles.length,
      articles
    };

    newsCache.set(category, {
      savedAt: Date.now(),
      data: clean
    });

    return res.json(clean);
  } catch (err) {
    console.error("SerpApi Google News request failed:", err.message);
    return res.status(502).json({
      error: "Unable to fetch news from SerpApi. Check the Render logs."
    });
  }
});

app.get("/api/certificate/:id", (req, res) => {
  const row = db.prepare(`
    SELECT candidate_name, certificate_id, completed_at, result_json
    FROM attempts WHERE certificate_id = ?
  `).get(req.params.id);
  if (!row) return res.status(404).json({ valid: false });
  const result = JSON.parse(row.result_json);
  res.json({
    valid: true,
    candidateName: row.candidate_name,
    certificateId: row.certificate_id,
    completedAt: row.completed_at,
    score: `${result.totalCorrect}/${result.totalQuestions}`,
    note: "Completion record only; not a standardized IQ measurement."
  });
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, "0.0.0.0", () => {
  console.log(`NeuroSpark running at http://localhost:${PORT}`);
  if (!SERPAPI_API_KEY) console.log("SerpApi is not configured. Add SERPAPI_API_KEY to the server environment.");
});
