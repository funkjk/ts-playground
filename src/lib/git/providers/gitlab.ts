import {
  GitAdapterError,
  type GitCommitResult,
  type GitConnectionParams,
  type GitLoadedBranch,
  type GitProviderAdapter,
} from '../types';
import type { GitFileChange } from '$lib/types/domain';

export const gitlabGitAdapter: GitProviderAdapter = {
  id: 'gitlab',
  label: 'GitLab (REST API v4)',
  defaultBaseUrl: 'https://gitlab.com/api/v4',

  async loadBranch(params: GitConnectionParams, signal?: AbortSignal): Promise<GitLoadedBranch> {
    const base = (params.baseUrl || this.defaultBaseUrl).replace(/\/+$/, '');
    const projectId = encodeURIComponent(`${params.owner}/${params.repo}`);
    const headers: Record<string, string> = params.token
      ? { 'PRIVATE-TOKEN': params.token }
      : {};

    const branchRes = await fetch(
      `${base}/projects/${projectId}/repository/branches/${encodeURIComponent(params.branch)}`,
      { headers, signal },
    );
    if (!branchRes.ok) {
      throw new GitAdapterError(
        branchRes.status === 401 || branchRes.status === 403 ? 'unauthorized' : 'not_found',
        `GitLab branch lookup failed (HTTP ${branchRes.status}).`,
      );
    }
    const branchData = (await branchRes.json()) as { commit: { id: string } };
    const treeRes = await fetch(
      `${base}/projects/${projectId}/repository/tree?recursive=true&per_page=60&ref=${encodeURIComponent(params.branch)}`,
      { headers, signal },
    );
    const tree = (await treeRes.json()) as Array<{ path: string; type: string }>;
    const files: Record<string, string> = {};
    const skippedPaths: string[] = [];

    for (const item of tree) {
      if (item.type !== 'blob') continue;
      const rawRes = await fetch(
        `${base}/projects/${projectId}/repository/files/${encodeURIComponent(item.path)}/raw?ref=${encodeURIComponent(params.branch)}`,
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
      throw new GitAdapterError('missing_token', 'GitLab access token is required.');
    }
    const base = (params.baseUrl || this.defaultBaseUrl).replace(/\/+$/, '');
    const projectId = encodeURIComponent(`${params.owner}/${params.repo}`);

    const actions = input.changes.map((c) => ({
      action: c.status === 'added' ? 'create' : c.status === 'deleted' ? 'delete' : 'update',
      file_path: c.path,
      ...(c.status !== 'deleted' ? { content: c.after } : {}),
    }));

    const res = await fetch(`${base}/projects/${projectId}/repository/commits`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'PRIVATE-TOKEN': params.token,
      },
      body: JSON.stringify({
        branch: params.branch,
        commit_message: input.message.trim(),
        actions,
      }),
      signal,
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new GitAdapterError(
        res.status === 401 || res.status === 403 ? 'unauthorized' : 'unknown',
        `GitLab commit failed (HTTP ${res.status}): ${body.slice(0, 200)}`,
      );
    }

    const data = (await res.json()) as { id: string; web_url?: string };
    return { commitSha: data.id, commitUrl: data.web_url };
  },
};
