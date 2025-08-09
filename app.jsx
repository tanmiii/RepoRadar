import React, { useState } from "react";

const BACKEND = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function App() {
  const [query, setQuery] = useState("");
  const [repos, setRepos] = useState([]);
  const [loading, setLoading] = useState(false);

  async function handleSearch(e) {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`${BACKEND}/search?query=${encodeURIComponent(query)}&per_page=10`);
      if (!res.ok) throw new Error("Backend error");
      const data = await res.json();
      setRepos(data.items || []);
    } catch (err) {
      console.error(err);
      alert("Error fetching results. Check backend.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <header><h1>RepoRadar</h1></header>
      <main>
        <form onSubmit={handleSearch} className="searchForm">
          <input
            type="text"
            placeholder="Search GitHub projects..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="submit">Search</button>
        </form>

        {loading && <p>Loading…</p>}

        <div className="results">
          {repos.map(repo => (
            <div className="card" key={repo.id}>
              <h3><a href={repo.html_url} target="_blank">{repo.full_name}</a></h3>
              <p>{repo.ai_summary || repo.description || "No description available."}</p>
              <p>⭐ {repo.stars} | 🍴 {repo.forks} | 🐛 {repo.issues} | Score: {repo.score}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
