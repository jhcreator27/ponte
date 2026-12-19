// Chiamate minime all'API di GitHub con il token dell'automazione (GITHUB_TOKEN).
const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN;

export async function gh(path, opts = {}) {
  const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method: opts.method || 'GET',
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!r.ok) throw new Error(`GitHub ${r.status} su ${path}: ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}

// tutte le issue (non le pull request) che corrispondono alla ricerca
export async function issues(query) {
  const all = [];
  for (let page = 1; ; page++) {
    const batch = await gh(`/issues?per_page=100&page=${page}&${query}`);
    all.push(...batch.filter(i => !i.pull_request));
    if (batch.length < 100) return all;
  }
}
