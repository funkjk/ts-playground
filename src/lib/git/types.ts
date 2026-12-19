import type { GitFileChange, GitProviderId } from '$lib/types/domain';

export interface GitConnectionParams {
  provider: GitProviderId;
  baseUrl: string;
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

export interface GitLoadedBranch {
  commitSha: string;
  files: Record<string, string>;
  skippedPaths: string[];
}

export interface GitCommitResult {
  commitSha: string;
  commitUrl?: string;
}

export type GitErrorCode =
  | 'missing_token'
  | 'unauthorized'
  | 'not_found'
  | 'conflict'
  | 'network'
  | 'unknown';

export class GitAdapterError extends Error {
  readonly code: GitErrorCode;
  readonly hint?: string;

  constructor(code: GitErrorCode, message: string, hint?: string) {
    super(message);
    this.name = 'GitAdapterError';
    this.code = code;
    this.hint = hint;
  }
}

export interface GitProviderAdapter {
  readonly id: GitProviderId;
  readonly label: string;
  readonly defaultBaseUrl: string;

  loadBranch(params: GitConnectionParams, signal?: AbortSignal): Promise<GitLoadedBranch>;
  commitAndPush(
    params: GitConnectionParams,
    input: {
      baseCommitSha: string | null;
      message: string;
      changes: GitFileChange[];
    },
    signal?: AbortSignal,
  ): Promise<GitCommitResult>;
}
