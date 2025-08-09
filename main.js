
import os
import base64
import time
from datetime import datetime, timezone
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import requests

# Optional OpenAI
try:
    import openai
except Exception:
    openai = None

load_dotenv()

GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
ENABLE_OPENAI = os.getenv("ENABLE_OPENAI", "false").lower() == "true"

if OPENAI_API_KEY and openai:
    openai.api_key = OPENAI_API_KEY

app = FastAPI()

# CORS — for hackathon/dev we allow everything; restrict in production
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

GITHUB_API_HEADERS = {
    "Accept": "application/vnd.github.v3+json"
}
if GITHUB_TOKEN:
    GITHUB_API_HEADERS["Authorization"] = f"token {GITHUB_TOKEN}"

def fetch_readme(owner, repo):
    url = f"https://api.github.com/repos/{owner}/{repo}/readme"
    r = requests.get(url, headers=GITHUB_API_HEADERS)
    if r.status_code != 200:
        return ""
    data = r.json()
    content = data.get("content", "")
    try:
        decoded = base64.b64decode(content).decode('utf-8', errors='replace')
    except Exception:
        decoded = ""
    # Limit readme length to avoid heavy processing/cost
    return decoded[:2000]

def days_since_update(updated_at_str):
    try:
        updated = datetime.fromisoformat(updated_at_str.replace("Z", "+00:00"))
        delta = datetime.now(timezone.utc) - updated
        return delta.days
    except Exception:
        return 9999

def calculate_score(stars, forks, issues, last_updated_days, readme_length):
    score = 0.0
    score += min(stars / 1000.0, 3.0)    # up to 3 pts for stars
    score += min(forks / 500.0, 2.0)     # up to 2 pts for forks
    # recency
    if last_updated_days < 30:
        score += 2.0
    elif last_updated_days < 180:
        score += 1.0
    # readme completeness
    if readme_length > 1000:
        score += 1.0
    # issues: fewer open issues is better
    if issues == 0:
        score += 2.0
    elif issues < 10:
        score += 1.0
    return round(min(score, 10.0), 1)

def generate_ai_summary(readme_text, repo_meta):
    if not ENABLE_OPENAI or not OPENAI_API_KEY or openai is None:
        return None
    prompt = (
        "You are a concise summarizer for GitHub projects. Given repository metadata and README, "
        "produce a 4-line summary: 1) One-line project purpose, 2) Setup hint, 3) Key features, "
        "4) Target users. Keep it short and beginner-friendly.\n\n"
        f"Metadata: name={repo_meta.get('full_name')}, description={repo_meta.get('description')}\n\n"
        f"README:\n{readme_text[:1500]}\n\nSummary:"
    )
    try:
        # Adjust model name if needed for your OpenAI account
        resp = openai.ChatCompletion.create(
            model="gpt-4o-mini",
            messages=[{"role":"user", "content": prompt}],
            max_tokens=200,
            temperature=0.2
        )
        content = resp["choices"][0]["message"]["content"].strip()
        return content
    except Exception as e:
        print("OpenAI error:", e)
        return None

@app.get("/health")
def health():
    return {"ok": True, "time": time.time()}

@app.get("/search")
def search_repos(query: str, per_page: int = 10):
    # Query GitHub search endpoint
    q = query
    url = "https://api.github.com/search/repositories"
    params = {"q": q, "sort": "stars", "order": "desc", "per_page": per_page}
    r = requests.get(url, headers=GITHUB_API_HEADERS, params=params)
    if r.status_code != 200:
        raise HTTPException(status_code=502, detail="GitHub API error")
    items = r.json().get("items", [])

    results = []
    for repo in items:
        owner, name = repo["owner"]["login"], repo["name"]
        readme_text = fetch_readme(owner, name)
        last_updated_days = days_since_update(repo.get("updated_at", ""))
        readme_len = len(readme_text)
        score = calculate_score(
            stars=repo.get("stargazers_count", 0),
            forks=repo.get("forks_count", 0),
            issues=repo.get("open_issues_count", 0),
            last_updated_days=last_updated_days,
            readme_length=readme_len
        )
        ai_summary = generate_ai_summary(readme_text, repo) if ENABLE_OPENAI else None

        results.append({
            "id": repo.get("id"),
            "name": repo.get("name"),
            "full_name": repo.get("full_name"),
            "description": repo.get("description"),
            "html_url": repo.get("html_url"),
            "stars": repo.get("stargazers_count"),
            "forks": repo.get("forks_count"),
            "issues": repo.get("open_issues_count"),
            "updated_at": repo.get("updated_at"),
            "readme_snippet": readme_text[:500],
            "readme_length": readme_len,
            "score": score,
            "ai_summary": ai_summary,
            "tag": ("Underrated Gem" if (repo.get("stargazers_count",0) < 1000 and score > 7.0) else "")
        })
    # Sort by score desc
    results.sort(key=lambda x: x["score"], reverse=True)
    return {"query": query, "count": len(results), "items": results}
