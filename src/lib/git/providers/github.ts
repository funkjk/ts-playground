import {
  GitAdapterError,
  type GitCommitResult,
  type GitConnectionParams,
  type GitLoadedBranch,
  type GitProviderAdapter,
} from '../types';
import type { GitFileChange } from '$lib/types/domain';

const TEXT_EXT_REGEX =
  /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|vue|svelte|css|scss|html|htm|json|md|txt|yml|yaml|toml|svg)$/i;
const MAX_TEXT_FILE_BYTES = 200_000;
const MAX_LOAD_FILES = 60;

function decodeBase64Utf8(base64: string): string {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

async function githubFetch<T>(
  url: string,
  token: string,
  init?: RequestInit,
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch (err) {
    throw new GitAdapterError(
      'network',
      `Network error contacting GitHub API: ${err instanceof Error ? err.message : String(err)}`,
      'Check your internet connection and repository settings.',
    );
  }

  if (res.status === 401 || res.status === 403) {
    throw new GitAdapterError(
      'unauthorized',
      `GitHub API authorization failed (HTTP ${res.status}).`,
      'Verify your Fine-grained PAT has "Contents: Read and write" permission for this repository.',
    );
  }
  if (res.status === 404) {
    throw new GitAdapterError(
      'not_found',
      'Repository or branch not found (HTTP 404).',
      'Verify owner, repository name, branch name, and token access.',
    );
  }
  if (res.status === 409 || res.status === 422) {
    const body = await res.text().catch(() => '');
    throw new GitAdapterError(
      'conflict',
      `GitHub rejected update (HTTP ${res.status}): ${body.slice(0, 200)}`,
      'Reload the branch to inspect remote changes before pushing.',
    );
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new GitAdapterError('unknown', `GitHub API error (HTTP ${res.status}): ${body.slice(0, 200)}`);
  }

  return (await res.json()) as T;
}

export const githubGitAdapter: GitProviderAdapter = {
  id: 'github',
  label: 'GitHub (REST API)',
  defaultBaseUrl: 'https://api.github.com',

  async loadBranch(params: GitConnectionParams, signal?: AbortSignal): Promise<GitLoadedBranch> {
    const base = (params.baseUrl || this.defaultBaseUrl).replace(/\/+$/, '');
    const owner = encodeURIComponent(params.owner.trim());
    const repo = encodeURIComponent(params.repo.trim());
    const branch = encodeURIComponent(params.branch.trim());

    const refData = await githubFetch<{ object: { sha: string } }>(
      `${base}/repos/${owner}/${repo}/git/ref/heads/${branch}`,
      params.token,
      { signal },
    );
    const commitSha = refData.object.sha;

    const commitData = await githubFetch<{ tree: { sha: string } }>(
      `${base}/repos/${owner}/${repo}/git/commits/${commitSha}`,
      params.token,
      { signal },
    );

    const treeData = await githubFetch<{
      tree: Array<{ path: string; type: string; sha: string; size?: number }>;
    }>(
      `${base}/repos/${owner}/${repo}/git/trees/${commitData.tree.sha}?recursive=1`,
      params.token,
      { signal },
    );

    const files: Record<string, string> = {};
    const skippedPaths: string[] = [];

    const blobs = treeData.tree.filter((item) => item.type === 'blob');
    for (const item of blobs) {
      if (
        Object.keys(files).length >= MAX_LOAD_FILES ||
        (item.size ?? 0) > MAX_TEXT_FILE_BYTES ||
        (!TEXT_EXT_REGEX.test(item.path) && item.path !== 'AGENTS.md' && item.path !== 'SKILL.md')
      ) {
        skippedPaths.push(item.path);
        continue;
      }

      const blobData = await githubFetch<{ content: string; encoding: string }>(
        `${base}/repos/${owner}/${repo}/git/blobs/${item.sha}`,
        params.token,
        { signal },
      );

      if (blobData.encoding === 'base64') {
        files[item.path] = decodeBase64Utf8(blobData.content);
      } else {
        files[item.path] = blobData.content;
      }
    }

    return { commitSha, files, skippedPaths };
  },

  async commitAndPush(
    params: GitConnectionParams,
    input: {
      baseCommitSha: string | null;
      message: string;
      changes: GitFileChange[];
    },
    signal?: AbortSignal,
  ): Promise<GitCommitResult> {
    if (!params.token.trim()) {
      throw new GitAdapterError(
        'missing_token',
        'A Personal Access Token is required to commit & push.',
        'Create a GitHub Fine-grained PAT scoped to this repo with Contents: Read and write.',
      );
    }

    const base = (params.baseUrl || this.defaultBaseUrl).replace(/\/+$/, '');
    const owner = encodeURIComponent(params.owner.trim());
    const repo = encodeURIComponent(params.repo.trim());
    const branch = encodeURIComponent(params.branch.trim());

    // 1. Check current remote HEAD to prevent silent overwrites
    const refData = await githubFetch<{ object: { sha: string } }>(
      `${base}/repos/${owner}/${repo}/git/ref/heads/${branch}`,
      params.token,
      { signal },
    );
    const remoteHeadSha = refData.object.sha;

    if (input.baseCommitSha && input.baseCommitSha !== remoteHeadSha) {
      throw new GitAdapterError(
        'conflict',
        `Remote branch "${params.branch}" has newer commits (${remoteHeadSha.slice(0, 7)} != ${input.baseCommitSha.slice(0, 7)}).`,
        'Your local browser edits are untouched. Reload or inspect remote changes before retrying.',
      );
    }

    const headCommit = await githubFetch<{ tree: { sha: string } }>(
      `${base}/repos/${owner}/${repo}/git/commits/${remoteHeadSha}`,
      params.token,
      { signal },
    );

    // 2. Create blobs for added / modified files
    const treeEntries: Array<{
      path: string;
      mode: '100644';
      type: 'blob';
      sha: string | null;
    }> = [];

    for (const change of input.changes) {
      if (change.status === 'deleted') {
        treeEntries.push({ path: change.path, mode: '100644', type: 'blob', sha: null });
      } else {
        const blob = await githubFetch<{ sha: string }>(
          `${base}/repos/${owner}/${repo}/git/blobs`,
          params.token,
          {
            method: 'POST',
            body: JSON.stringify({ content: change.after, encoding: 'utf-8' }),
            signal,
          },
        );
        treeEntries.push({ path: change.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
    }

    // 3. Create new tree
    const newTree = await githubFetch<{ sha: string }>(
      `${base}/repos/${owner}/${repo}/git/trees`,
      params.token,
      {
        method: 'POST',
        body: JSON.stringify({
          base_tree: headCommit.tree.sha,
          tree: treeEntries,
        }),
        signal,
      },
    );

    // 4. Create commit
    const newCommit = await githubFetch<{ sha: string; html_url?: string }>(
      `${base}/repos/${owner}/${repo}/git/commits`,
      params.token,
      {
        method: 'POST',
        body: JSON.stringify({
          message: input.message.trim(),
          tree: newTree.sha,
          parents: [remoteHeadSha],
        }),
        signal,
      },
    );

    // 5. Fast-forward branch ref
    await githubFetch(
      `${base}/repos/${owner}/${repo}/git/refs/heads/${branch}`,
      params.token,
      {
        method: 'PATCH',
        body: JSON.stringify({ sha: newCommit.sha, force: false }),
        signal,
      },
    );

    return {
      commitSha: newCommit.sha,
      commitUrl:
        newCommit.html_url ??
        `https://github.com/${params.owner}/${params.repo}/commit/${newCommit.sha}`,
    };
  },
};
