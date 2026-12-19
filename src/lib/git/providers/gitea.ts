import {
  GitAdapterError,
  type GitCommitResult,
  type GitConnectionParams,
  type GitLoadedBranch,
  type GitProviderAdapter,
} from '../types';
import type { GitFileChange } from '$lib/types/domain';

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export const giteaGitAdapter: GitProviderAdapter = {
  id: 'gitea',
  label: 'Gitea / Forgejo / Codeberg (REST API)',
  defaultBaseUrl: 'https://codeberg.org/api/v1',

  async loadBranch(params: GitConnectionParams, signal?: AbortSignal): Promise<GitLoadedBranch> {
    const base = (params.baseUrl || this.defaultBaseUrl).replace(/\/+$/, '');
    const headers: Record<string, string> = params.token
      ? { Authorization: `token ${params.token}` }
      : {};

    const branchRes = await fetch(
      `${base}/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/branches/${encodeURIComponent(params.branch)}`,
      { headers, signal },
    );
    if (!branchRes.ok) {
      throw new GitAdapterError(
        branchRes.status === 401 || branchRes.status === 403 ? 'unauthorized' : 'not_found',
        `Gitea/Forgejo branch lookup failed (HTTP ${branchRes.status}).`,
      );
    }
    const branchData = (await branchRes.json()) as { commit: { id: string } };
    const treeRes = await fetch(
      `${base}/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/git/trees/${branchData.commit.id}?recursive=1`,
      { headers, signal },
    );
    const treeData = (await treeRes.json()) as { tree: Array<{ path: string; type: string }> };

    const files: Record<string, string> = {};
    const skippedPaths: string[] = [];
    for (const item of treeData.tree.slice(0, 60)) {
      if (item.type !== 'blob') continue;
      const rawRes = await fetch(
        `${base}/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/raw/${encodeURIComponent(item.path)}?ref=${encodeURIComponent(params.branch)}`,
        { headers, signal },
      );
      if (rawRes.ok) {
        files[item.path] = await rawRes.text();
      } else {
        skippedPaths.push(item.path);
      }
    }

    return { commitSha: branchData.commit.id, files, skippedPaths };
  },

  async commitAndPush(
    params: GitConnectionParams,
    input: { baseCommitSha: string | null; message: string; changes: GitFileChange[] },
    signal?: AbortSignal,
  ): Promise<GitCommitResult> {
    if (!params.token.trim()) {
      throw new GitAdapterError('missing_token', 'Access token is required.');
    }
    const base = (params.baseUrl || this.defaultBaseUrl).replace(/\/+$/, '');
    const res = await fetch(
      `${base}/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/contents`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `token ${params.token}`,
        },
        body: JSON.stringify({
          branch: params.branch,
          message: input.message.trim(),
          files: input.changes.map((c) => ({
            operation: c.status === 'added' ? 'create' : c.status === 'deleted' ? 'delete' : 'update',
            path: c.path,
            ...(c.status !== 'deleted' ? { content: encodeUtf8Base64(c.after) } : {}),
          })),
        }),
        signal,
      },
    );

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new GitAdapterError(
        res.status === 401 || res.status === 403 ? 'unauthorized' : 'unknown',
        `Gitea/Forgejo commit failed (HTTP ${res.status}): ${body.slice(0, 200)}`,
      );
    }
    const data = (await res.json()) as { commit?: { sha?: string; html_url?: string } };
    return {
      commitSha: data.commit?.sha ?? 'committed',
      commitUrl: data.commit?.html_url,
    };
  },
};
