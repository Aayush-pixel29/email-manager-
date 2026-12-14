import type { GithubRepoItem } from '../types/mail';

export function extractGithubUsername(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/github\.com\/([a-zA-Z0-9-]+)(?:\/|$)/i);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9-]+$/.test(trimmed)) return trimmed;
  return '';
}

export async function fetchGithubRepos(usernameOrUrl: string): Promise<GithubRepoItem[]> {
  const username = extractGithubUsername(usernameOrUrl);
  if (!username) {
    throw new Error('Enter a valid GitHub username or profile URL (e.g. github.com/username).');
  }

  const res = await fetch(
    `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=30`,
    {
      headers: {
        Accept: 'application/vnd.github+json',
      },
    }
  );

  if (res.status === 404) {
    throw new Error(`GitHub user "${username}" not found.`);
  }
  if (!res.ok) {
    throw new Error(`GitHub API error (${res.status}). Try again shortly.`);
  }

  const data = (await res.json()) as any[];
  if (!Array.isArray(data)) return [];

  return data
    .filter((repo) => repo && !repo.fork)
    .slice(0, 25)
    .map((repo) => ({
      id: Number(repo.id),
      name: String(repo.name || ''),
      fullName: String(repo.full_name || ''),
      description: String(repo.description || '').slice(0, 240),
      language: String(repo.language || 'Code'),
      stars: Number(repo.stargazers_count || 0),
      url: String(repo.html_url || ''),
      homepage: String(repo.homepage || '').trim(),
      topics: Array.isArray(repo.topics) ? repo.topics.map(String).slice(0, 6) : [],
      updatedAt: String(repo.updated_at || ''),
    }));
}
