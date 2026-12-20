import {
  createId,
  detectWorkspaceFramework,
  inferLanguageFromPath,
  type GitCommitDraft,
  type GitFileChange,
  type GitProviderId,
  type SecretStorageMode,
  type VirtualFile,
  type Workspace,
} from '$lib/types/domain';
import {
  GitAdapterError,
  type GitCommitResult,
  type GitProviderAdapter,
} from '$lib/git/types';
import { computeGitFileChanges } from '$lib/git/diff-changes';
import { githubGitAdapter } from '$lib/git/providers/github';
import { gitlabGitAdapter } from '$lib/git/providers/gitlab';
import { giteaGitAdapter } from '$lib/git/providers/gitea';
import { deleteSecret, loadSecret, saveSecret } from '$lib/storage/secrets';
import { scanAndMaskWorkspaceSecrets } from '$lib/analysis/wasm-bridge';
import { uiState } from './ui.svelte';
import { workspaceState } from './workspace.svelte';

export const GIT_ADAPTERS: Record<GitProviderId, GitProviderAdapter> = {
  github: githubGitAdapter,
  gitlab: gitlabGitAdapter,
  gitea: giteaGitAdapter,
};

class GitState {
  provider = $state<GitProviderId>(uiState.prefs.git.provider);
  baseUrl = $state<string>(uiState.prefs.git.baseUrl);
  owner = $state<string>(uiState.prefs.git.owner);
  repo = $state<string>(uiState.prefs.git.repo);
  branch = $state<string>(uiState.prefs.git.branch || 'main');
  tokenStorageMode = $state<SecretStorageMode>(uiState.prefs.git.tokenStorageMode);
  token = $state<string>(loadSecret(`git:${uiState.prefs.git.provider}`));

  commitMessage = $state<string>('');
  acknowledgedSecrets = $state<boolean>(false);
  isLoading = $state<boolean>(false);
  isPushing = $state<boolean>(false);
  lastError = $state<{ message: string; hint?: string } | null>(null);
  lastCommit = $state<GitCommitResult | null>(null);

  get activeAdapter(): GitProviderAdapter {
    return GIT_ADAPTERS[this.provider];
  }

  get changes(): GitFileChange[] {
    const baseSnapshot = workspaceState.current.gitMeta?.baseFilesSnapshot ?? {};
    return computeGitFileChanges(baseSnapshot, workspaceState.plainFilesMap);
  }

  get changeStatusByPath(): Record<string, 'added' | 'modified' | 'deleted'> {
    const out: Record<string, 'added' | 'modified' | 'deleted'> = {};
    for (const c of this.changes) {
      out[c.path] = c.status;
    }
    return out;
  }

  selectProvider(next: GitProviderId): void {
    this.provider = next;
    this.baseUrl = GIT_ADAPTERS[next].defaultBaseUrl;
    this.token = loadSecret(`git:${next}`);
    this.persistConfig();
  }

  saveSettings(patch?: Partial<{
    baseUrl: string;
    owner: string;
    repo: string;
    branch: string;
    token: string;
    tokenStorageMode: SecretStorageMode;
  }>): void {
    if (patch?.baseUrl !== undefined) this.baseUrl = patch.baseUrl;
    if (patch?.owner !== undefined) this.owner = patch.owner;
    if (patch?.repo !== undefined) this.repo = patch.repo;
    if (patch?.branch !== undefined) this.branch = patch.branch;
    if (patch?.tokenStorageMode !== undefined) this.tokenStorageMode = patch.tokenStorageMode;
    if (patch?.token !== undefined) this.token = patch.token;

    saveSecret(`git:${this.provider}`, this.token, this.tokenStorageMode);
    this.persistConfig();
  }

  clearToken(): void {
    this.token = '';
    deleteSecret(`git:${this.provider}`);
  }

  async loadFromBranch(): Promise<{ loadedCount: number; skippedCount: number }> {
    this.lastError = null;
    this.isLoading = true;
    try {
      const loaded = await this.activeAdapter.loadBranch({
        provider: this.provider,
        baseUrl: this.baseUrl,
        owner: this.owner,
        repo: this.repo,
        branch: this.branch,
        token: this.token,
      });

      const paths = Object.keys(loaded.files);
      if (paths.length === 0) {
        throw new GitAdapterError('not_found', 'No editable text files were found on this branch.');
      }

      const files: Record<string, VirtualFile> = {};
      for (const [p, content] of Object.entries(loaded.files)) {
        files[p] = { path: p, content, language: inferLanguageFromPath(p) };
      }

      const entryFile =
        paths.find((p) => /^(src\/)?(main|index|app)\.(ts|tsx|js|jsx)$/i.test(p)) ?? paths[0]!;
      const hasPseudoRoutes = paths.some((p) => /^routes\/.*(\+page\.|\+server\.)/i.test(p));
      const executionMode = hasPseudoRoutes ? 'pseudo-fullstack' : 'entry';
      const detectedFramework = detectWorkspaceFramework(files);
      const mode = executionMode === 'pseudo-fullstack' ? 'pseudo-fullstack' : detectedFramework;

      const now = new Date().toISOString();
      const ws: Workspace = {
        id: createId('git-ws'),
        title: `${this.owner}/${this.repo} (${this.branch})`,
        kind: 'git',
        mode,
        executionMode,
        entryFile,
        files,
        gitMeta: {
          provider: this.provider,
          baseUrl: this.baseUrl,
          owner: this.owner,
          repo: this.repo,
          branch: this.branch,
          baseCommitSha: loaded.commitSha,
          baseFilesSnapshot: structuredClone(loaded.files),
        },
        createdAt: now,
        updatedAt: now,
      };

      workspaceState.loadWorkspace(ws, 'git-load');
      this.acknowledgedSecrets = false;
      this.persistConfig();
      return { loadedCount: paths.length, skippedCount: loaded.skippedPaths.length };
    } catch (err) {
      if (err instanceof GitAdapterError) {
        this.lastError = { message: err.message, hint: err.hint };
      } else {
        this.lastError = { message: err instanceof Error ? err.message : String(err) };
      }
      throw err;
    } finally {
      this.isLoading = false;
    }
  }

  async prepareCommitDraft(): Promise<GitCommitDraft> {
    const scan = await scanAndMaskWorkspaceSecrets(workspaceState.plainFilesMap);
    return {
      message: this.commitMessage,
      changes: this.changes,
      secretFindings: scan.findings,
      acknowledgedSecrets: this.acknowledgedSecrets,
    };
  }

  async maskAllSecretsInWorkspace(): Promise<number> {
    const scan = await scanAndMaskWorkspaceSecrets(workspaceState.plainFilesMap);
    if (scan.findings.length === 0) return 0;
    for (const [path, maskedContent] of Object.entries(scan.maskedFiles)) {
      workspaceState.updateFileContent(path, maskedContent);
    }
    return scan.findings.length;
  }

  async commitAndPush(): Promise<GitCommitResult> {
    this.lastError = null;
    this.isPushing = true;
    try {
      const draft = await this.prepareCommitDraft();
      if (!draft.message.trim()) {
        throw new GitAdapterError('unknown', 'Commit message cannot be empty.');
      }
      if (draft.changes.length === 0) {
        throw new GitAdapterError('unknown', 'No file changes to commit.');
      }
      if (draft.secretFindings.length > 0 && !draft.acknowledgedSecrets) {
        throw new GitAdapterError(
          'unknown',
          'Potential secrets detected. Mask secrets or acknowledge them before pushing.',
        );
      }

      const result = await this.activeAdapter.commitAndPush(
        {
          provider: this.provider,
          baseUrl: this.baseUrl,
          owner: this.owner,
          repo: this.repo,
          branch: this.branch,
          token: this.token,
        },
        {
          baseCommitSha: workspaceState.current.gitMeta?.baseCommitSha ?? null,
          message: draft.message,
          changes: draft.changes,
        },
      );

      workspaceState.setGitMeta({
        provider: this.provider,
        baseUrl: this.baseUrl,
        owner: this.owner,
        repo: this.repo,
        branch: this.branch,
        baseCommitSha: result.commitSha,
        baseFilesSnapshot: workspaceState.plainFilesMap,
      });

      this.lastCommit = result;
      this.commitMessage = '';
      this.acknowledgedSecrets = false;
      this.persistConfig();
      return result;
    } catch (err) {
      if (err instanceof GitAdapterError) {
        this.lastError = { message: err.message, hint: err.hint };
      } else {
        this.lastError = { message: err instanceof Error ? err.message : String(err) };
      }
      throw err;
    } finally {
      this.isPushing = false;
    }
  }

  private persistConfig(): void {
    uiState.prefs.git = {
      provider: this.provider,
      baseUrl: this.baseUrl,
      owner: this.owner,
      repo: this.repo,
      branch: this.branch,
      tokenStorageMode: this.tokenStorageMode,
    };
    uiState.persist();
  }
}

export const gitState = new GitState();
