from pathlib import Path
import re, shutil, subprocess

src = Path("/mnt/data/Pasted text(4).txt").read_text(encoding="utf-8")

start = src.index('const newsCache = new Map();')
end_marker = '\napp.get("/api/certificate/:id"'
end = src.index(end_marker, start)

replacement = r'''const newsCache = new Map();
const allowedCategories = new Set([
  "general",
  "science",
  "technology",
  "business",
  "health",
  "sports",
  "entertainment"
]);

app.get("/api/news", async (req, res) => {
  if (!NEWS_API_KEY) {
    return res.status(503).json({
      error: "NewsAPI key is not configured on the Render server."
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
    const url = new URL("https://newsapi.org/v2/top-headlines");
    url.searchParams.set("country", "in");
    url.searchParams.set("category", category);
    url.searchParams.set("pageSize", "20");

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "X-Api-Key": NEWS_API_KEY,
        "Accept": "application/json"
      }
    });

    const data = await response.json();

    // Diagnostic details are safe to log; the API key is never logged.
    console.log("NewsAPI diagnostic:", {
      httpStatus: response.status,
      providerStatus: data.status,
      totalResults: data.totalResults,
      category,
      errorCode: data.code || null,
      errorMessage: data.message || null
    });

    if (!response.ok || data.status !== "ok") {
      return res.status(502).json({
        error: data.message || "NewsAPI returned an error.",
        providerStatus: response.status,
        providerCode: data.code || null
      });
    }

    const articles = (Array.isArray(data.articles) ? data.articles : [])
      .map(article => ({
        title: article.title || "Untitled story",
        description: article.description || "",
        source: article.source?.name || "News source",
        url: article.url || null,
        image: article.urlToImage || null,
        publishedAt: article.publishedAt || null
      }))
      .filter(article => article.url && /^https?:\/\//i.test(article.url));

    const clean = {
      updatedAt: new Date().toISOString(),
      totalResults: Number(data.totalResults || 0),
      articles
    };

    newsCache.set(category, {
      savedAt: Date.now(),
      data: clean
    });

    return res.json(clean);
  } catch (err) {
    console.error("NewsAPI request failed:", err.message);
    return res.status(502).json({
      error: "Unable to fetch news. Check the Render logs."
    });
  }
});
'''
src = src[:start] + replacement + src[end:]

# Bind explicitly to all interfaces on Render.
src = src.replace(
    'app.listen(PORT, () => {',
    'app.listen(PORT, "0.0.0.0", () => {'
)

out = Path("/mnt/data/server.js")
out.write_text(src, encoding="utf-8")

node = shutil.which("node")
if node:
    check = subprocess.run([node, "--check", str(out)], capture_output=True, text=True)
    print("Node syntax check:", "PASSED" if check.returncode == 0 else "FAILED")
    if check.stderr:
        print(check.stderr)
else:
    print("Node syntax checker unavailable; file generated from original complete server.js.")

print(f"Complete server.js created: {out}")
print(f"Lines: {len(src.splitlines())}")
