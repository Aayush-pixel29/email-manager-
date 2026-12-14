import type { GithubRepoItem, StoredResume } from '../types/mail';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'your', 'about',
  'into', 'using', 'role', 'email', 'draft', 'cold', 'write', 'send', 'mail',
  'founder', 'recruiter', 'company', 'startup', 'mumbai', 'india', 'please',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function scoreOverlap(queryTokens: string[], docText: string, boost = 1): number {
  if (queryTokens.length === 0 || !docText) return 0;
  const docLower = docText.toLowerCase();
  const docSet = new Set(tokenize(docText));
  let score = 0;
  for (const qt of queryTokens) {
    if (docSet.has(qt)) {
      score += 2;
    } else if (docLower.includes(qt)) {
      score += 1;
    }
  }
  return score * boost;
}

function splitIntoChunks(text: string, maxLen = 420): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 20);
  const chunks: string[] = [];
  for (const p of paragraphs) {
    if (p.length <= maxLen) {
      chunks.push(p);
    } else {
      for (let i = 0; i < p.length; i += maxLen) {
        chunks.push(p.slice(i, i + maxLen));
      }
    }
  }
  return chunks;
}

export interface RagRetrievalResult {
  bestResume?: StoredResume;
  resumeSnippets: string[];
  relevantRepos: GithubRepoItem[];
}

/**
 * Lightweight client-side RAG over up to 15+ uploaded resumes and GitHub repos.
 * Retrieves the highest-scoring resume + top matching chunks + top relevant GitHub projects
 * so outreach drafts stay hyper-relevant without wasting LLM token quota.
 */
export function retrieveRagContext(
  query: string,
  resumes: StoredResume[],
  repos: GithubRepoItem[]
): RagRetrievalResult {
  const queryTokens = tokenize(query);

  // 1. Score each resume to select the best match for attachment & facts
  let bestResume: StoredResume | undefined = resumes[0];
  let bestResumeScore = -1;
  const scoredChunks: Array<{ resumeName: string; text: string; score: number }> = [];

  for (const r of resumes) {
    const fullDoc = [
      r.name,
      r.targetRole || '',
      (r.skills || []).join(' '),
      r.extractedSummary,
      r.extractedText || '',
    ].join('\n');

    const rScore =
      scoreOverlap(queryTokens, `${r.name} ${r.targetRole || ''} ${(r.skills || []).join(' ')}`, 2) +
      scoreOverlap(queryTokens, fullDoc, 1) +
      (r.atsReport?.score ? r.atsReport.score / 100 : 0);

    if (rScore > bestResumeScore) {
      bestResumeScore = rScore;
      bestResume = r;
    }

    const chunks = splitIntoChunks(r.extractedText || r.extractedSummary);
    for (const chunk of chunks) {
      const cScore = scoreOverlap(queryTokens, `${r.name} ${chunk}`, 1);
      scoredChunks.push({ resumeName: r.name, text: chunk, score: cScore });
    }
  }

  scoredChunks.sort((a, b) => b.score - a.score);
  const resumeSnippets = scoredChunks
    .slice(0, 5)
    .map((c) => `[${c.resumeName}] ${c.text}`);

  // 2. Score GitHub repos by relevance to query + recency/stars
  const scoredRepos = repos.map((repo) => {
    const repoText = `${repo.name} ${repo.description} ${repo.language} ${repo.topics.join(' ')}`;
    const overlap = scoreOverlap(queryTokens, repoText, 2);
    const qualityBoost = Math.min(3, repo.stars * 0.5) + (repo.description ? 1 : 0) + (repo.homepage ? 0.5 : 0);
    return { repo, score: overlap + qualityBoost };
  });

  scoredRepos.sort((a, b) => b.score - a.score);
  const relevantRepos = scoredRepos.slice(0, 5).map((item) => item.repo);

  return {
    bestResume,
    resumeSnippets,
    relevantRepos,
  };
}
