import React, { useState } from "react";
import "./styles.css";

export default function App() {
  const [query, setQuery] = useState("");

  function handleSearch(e) {
    e.preventDefault();
    alert(`Searching for: ${query}`);
  }

  return (
    <div className="app">
      <h1>RepoRadar</h1>
      <form onSubmit={handleSearch} className="searchForm">
        <input
          type="text"
          placeholder="Search GitHub repositories..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit">Search</button>
      </form>
    </div>
  );
}
