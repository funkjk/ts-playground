import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeGitFileChanges } from '$lib/git/diff-changes';
import { githubGitAdapter } from '$lib/git/providers/github';
import { GitAdapterError } from '$lib/git/types';

describe('GitHub REST API adapter & change diffing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes added, modified, and deleted changes accurately', () => {
    const changes = computeGitFileChanges(
      { 'a.ts': '1', 'b.ts': '2', 'c.ts': '3' },
      { 'a.ts': '1', 'b.ts': '22', 'd.ts': '4' },
    );
    expect(changes).toEqual([
      { path: 'b.ts', status: 'modified', before: '2', after: '22' },
      { path: 'c.ts', status: 'deleted', before: '3', after: '' },
      { path: 'd.ts', status: 'added', before: '', after: '4' },
    ]);
  });

  it('detects remote HEAD conflict without overwriting local changes', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ object: { sha: 'remote-newer-sha' } }), { status: 200 }),
    );

    await expect(
      githubGitAdapter.commitAndPush(
        {
          provider: 'github',
          baseUrl: 'https://api.github.com',
          owner: 'octo',
          repo: 'demo',
          branch: 'main',
          token: 'ghp_testtoken1234567890',
        },
        {
          baseCommitSha: 'old-base-sha',
          message: 'feat: update',
          changes: [{ path: 'main.ts', status: 'modified', before: 'a', after: 'b' }],
        },
      ),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  it('creates an atomic single commit across multiple files via Git Data API', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ object: { sha: 'head-sha-1' } }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ tree: { sha: 'tree-sha-1' } }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ sha: 'blob-sha-a' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sha: 'blob-sha-b' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sha: 'new-tree-sha' }), { status: 201 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sha: 'new-commit-sha',
            html_url: 'https://github.com/octo/demo/commit/new-commit-sha',
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ref: 'refs/heads/main' }), { status: 200 }));

    const result = await githubGitAdapter.commitAndPush(
      {
        provider: 'github',
        baseUrl: 'https://api.github.com',
        owner: 'octo',
        repo: 'demo',
        branch: 'main',
        token: 'ghp_testtoken1234567890',
      },
      {
        baseCommitSha: 'head-sha-1',
        message: 'feat: multi-file commit',
        changes: [
          { path: 'a.ts', status: 'modified', before: '1', after: '2' },
          { path: 'b.ts', status: 'added', before: '', after: '3' },
        ],
      },
    );

    expect(result.commitSha).toBe('new-commit-sha');
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });

  it('rejects missing token cleanly with GitAdapterError', async () => {
    await expect(
      githubGitAdapter.commitAndPush(
        {
          provider: 'github',
          baseUrl: 'https://api.github.com',
          owner: 'octo',
          repo: 'demo',
          branch: 'main',
          token: '',
        },
        { baseCommitSha: null, message: 'msg', changes: [] },
      ),
    ).rejects.toBeInstanceOf(GitAdapterError);
  });
});
