import {
  createId,
  inferLanguageFromPath,
  normalizeVirtualPath,
  validateWorkspaceTitle,
  type EditorUndoEntry,
  type GitLinkMeta,
  type Workspace,
  type WorkspaceMode,
} from '$lib/types/domain';
import { P1_PRESETS } from '$lib/presets/p1-presets';
import { P4_PRESETS } from '$lib/presets/p4-presets';
import {
  deleteStoredWorkspace,
  getStoredWorkspace,
  listStoredWorkspaces,
  putStoredWorkspace,
} from '$lib/storage/db';

const DRAFT_ID = 'draft-current';
const DRAFT_SYNC_BACKUP_KEY = 'ts-playground:draft-backup:v1';

interface DraftSyncBackup {
  workspace: Workspace;
  activeFile: string;
}

export const ALL_PRESETS: Workspace[] = [...P1_PRESETS, ...P4_PRESETS];

function cloneWorkspace(ws: Workspace): Workspace {
  // Unwrap Svelte 5 $state Proxies before cloning so structuredClone never throws DataCloneError
  return structuredClone($state.snapshot(ws));
}

function readSyncDraftBackup(): DraftSyncBackup | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(DRAFT_SYNC_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DraftSyncBackup>;
    if (!parsed.workspace || !parsed.workspace.files || Object.keys(parsed.workspace.files).length === 0) {
      return null;
    }
    return {
      workspace: parsed.workspace,
      activeFile: typeof parsed.activeFile === 'string' ? parsed.activeFile : parsed.workspace.entryFile,
    };
  } catch {
    return null;
  }
}

function writeSyncDraftBackup(workspace: Workspace, activeFile: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const payload: DraftSyncBackup = { workspace, activeFile };
    window.localStorage.setItem(DRAFT_SYNC_BACKUP_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors; IndexedDB still holds the primary draft
  }
}

class WorkspaceState {
  current = $state<Workspace>(cloneWorkspace(P1_PRESETS[0]!));
  activeFile = $state<string>(P1_PRESETS[0]!.entryFile);
  savedWorkspaces = $state<Workspace[]>([]);
  undoStack = $state<EditorUndoEntry[]>([]);

  private draftTimer: ReturnType<typeof setTimeout> | null = null;

  get activeVirtualFile() {
    return this.current.files[this.activeFile] ?? this.current.files[this.current.entryFile];
  }

  get filePaths(): string[] {
    return Object.keys(this.current.files).sort((a, b) => a.localeCompare(b));
  }

  get plainFilesMap(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [p, f] of Object.entries(this.current.files)) {
      out[p] = f.content;
    }
    return out;
  }

  async init(): Promise<void> {
    const stored = await listStoredWorkspaces();
    this.savedWorkspaces = stored.filter((w) => w.kind !== 'draft');
    const idbDraft = await getStoredWorkspace(DRAFT_ID);
    const syncBackup = readSyncDraftBackup();

    let restored: Workspace | undefined = idbDraft;
    let restoredActiveFile: string | undefined = syncBackup?.activeFile;

    if (syncBackup && (!idbDraft || syncBackup.workspace.updatedAt >= idbDraft.updatedAt)) {
      restored = syncBackup.workspace;
    }

    if (restored && Object.keys(restored.files).length > 0) {
      this.current = cloneWorkspace(restored);
      if (restoredActiveFile && restored.files[restoredActiveFile]) {
        this.activeFile = restoredActiveFile;
      } else {
        this.activeFile = restored.files[restored.entryFile]
          ? restored.entryFile
          : Object.keys(restored.files)[0]!;
      }
    }
  }

  loadWorkspace(ws: Workspace, pushUndoReason?: 'git-load'): void {
    if (pushUndoReason) {
      this.pushUndoSnapshot(pushUndoReason, this.activeFile);
    }
    this.current = cloneWorkspace(ws);
    this.activeFile = ws.files[ws.entryFile] ? ws.entryFile : Object.keys(ws.files)[0]!;
    this.scheduleDraftSave();
  }

  loadPresetById(presetId: string): void {
    const preset = ALL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    this.loadWorkspace(preset);
  }

  setActiveFile(path: string): void {
    if (this.current.files[path]) {
      this.activeFile = path;
      this.scheduleDraftSave();
    }
  }

  updateFileContent(path: string, nextContent: string): void {
    const file = this.current.files[path];
    if (!file || file.content === nextContent) return;
    file.content = nextContent;
    this.current.updatedAt = new Date().toISOString();
    this.scheduleDraftSave();
  }

  applyAiPatch(targetPath: string, proposedCode: string): EditorUndoEntry {
    const normalized = this.current.files[targetPath] ? targetPath : this.activeFile;
    const entry = this.pushUndoSnapshot('ai-patch', normalized);
    this.updateFileContent(normalized, proposedCode);
    this.activeFile = normalized;
    return entry;
  }

  /**
   * Applies one or more AI code proposals atomically under a single Undo snapshot
   * so 1-click Undo restores all modified files at once.
   */
  applyAiPatches(
    patches: Array<{ filePath: string; proposedCode: string }>,
  ): { entry: EditorUndoEntry; appliedPaths: string[] } {
    const firstTarget =
      patches[0] && this.current.files[patches[0].filePath]
        ? patches[0].filePath
        : this.activeFile;
    const entry = this.pushUndoSnapshot('ai-patch', firstTarget);
    const appliedPaths: string[] = [];

    for (const patch of patches) {
      const normalized = this.current.files[patch.filePath] ? patch.filePath : this.activeFile;
      this.updateFileContent(normalized, patch.proposedCode);
      if (!appliedPaths.includes(normalized)) {
        appliedPaths.push(normalized);
      }
      this.activeFile = normalized;
    }

    return { entry, appliedPaths };
  }

  undoLastApply(): EditorUndoEntry | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    for (const [path, content] of Object.entries(entry.previousFiles)) {
      if (this.current.files[path]) {
        this.current.files[path]!.content = content;
      } else {
        this.current.files[path] = {
          path,
          content,
          language: inferLanguageFromPath(path),
        };
      }
    }
    for (const existingPath of Object.keys(this.current.files)) {
      if (!(existingPath in entry.previousFiles)) {
        delete this.current.files[existingPath];
      }
    }
    this.activeFile = this.current.files[entry.targetFile]
      ? entry.targetFile
      : Object.keys(this.current.files)[0]!;
    this.current.updatedAt = new Date().toISOString();
    this.scheduleDraftSave();
    return entry;
  }

  createFile(rawPath: string, initialContent = ''): string {
    const normalized = normalizeVirtualPath(rawPath);
    if (this.current.files[normalized]) {
      throw new Error(`File "${normalized}" already exists.`);
    }
    this.current.files[normalized] = {
      path: normalized,
      content: initialContent,
      language: inferLanguageFromPath(normalized),
    };
    this.activeFile = normalized;
    this.current.updatedAt = new Date().toISOString();
    this.scheduleDraftSave();
    return normalized;
  }

  renameFile(oldPath: string, newRawPath: string): string {
    const newPath = normalizeVirtualPath(newRawPath);
    if (oldPath === newPath) return newPath;
    const file = this.current.files[oldPath];
    if (!file) throw new Error(`File "${oldPath}" not found.`);
    if (this.current.files[newPath]) throw new Error(`File "${newPath}" already exists.`);

    delete this.current.files[oldPath];
    this.current.files[newPath] = {
      ...file,
      path: newPath,
      language: inferLanguageFromPath(newPath),
    };
    if (this.current.entryFile === oldPath) {
      this.current.entryFile = newPath;
    }
    if (this.activeFile === oldPath) {
      this.activeFile = newPath;
    }
    this.current.updatedAt = new Date().toISOString();
    this.scheduleDraftSave();
    return newPath;
  }

  deleteFile(path: string): void {
    const keys = Object.keys(this.current.files);
    if (keys.length <= 1) {
      throw new Error('Workspace must contain at least one file.');
    }
    if (!this.current.files[path]) return;
    delete this.current.files[path];
    const remaining = Object.keys(this.current.files);
    if (this.current.entryFile === path) {
      this.current.entryFile = remaining[0]!;
    }
    if (this.activeFile === path) {
      this.activeFile = this.current.entryFile;
    }
    this.current.updatedAt = new Date().toISOString();
    this.scheduleDraftSave();
  }

  setMode(mode: WorkspaceMode): void {
    this.current.mode = mode;
    this.current.updatedAt = new Date().toISOString();
    this.scheduleDraftSave();
  }

  setGitMeta(meta: GitLinkMeta | null): void {
    this.current.gitMeta = meta ? structuredClone($state.snapshot(meta)) : null;
    if (meta) {
      this.current.kind = 'git';
    }
    this.current.updatedAt = new Date().toISOString();
    this.scheduleDraftSave();
  }

  async saveCurrentAsSnippet(rawTitle: string): Promise<Workspace> {
    const title = validateWorkspaceTitle(rawTitle);
    const now = new Date().toISOString();
    const isExistingLocal =
      this.current.kind === 'local' &&
      this.savedWorkspaces.some((w) => w.id === this.current.id);

    const saved: Workspace = {
      ...cloneWorkspace(this.current),
      id: isExistingLocal ? this.current.id : createId('ws'),
      title,
      kind: 'local',
      createdAt: isExistingLocal ? this.current.createdAt : now,
      updatedAt: now,
    };

    await putStoredWorkspace(saved);
    this.current = cloneWorkspace(saved);
    const all = await listStoredWorkspaces();
    this.savedWorkspaces = all.filter((w) => w.kind !== 'draft');
    this.scheduleDraftSave();
    return saved;
  }

  async removeSavedSnippet(id: string): Promise<void> {
    await deleteStoredWorkspace(id);
    this.savedWorkspaces = this.savedWorkspaces.filter((w) => w.id !== id);
  }

  private pushUndoSnapshot(reason: 'ai-patch' | 'git-load', targetFile: string): EditorUndoEntry {
    const entry: EditorUndoEntry = {
      id: createId('undo'),
      createdAt: new Date().toISOString(),
      reason,
      previousFiles: this.plainFilesMap,
      targetFile,
    };
    this.undoStack = [...this.undoStack.slice(-19), entry];
    return entry;
  }

  flushDraftSave(): void {
    if (this.draftTimer) {
      clearTimeout(this.draftTimer);
      this.draftTimer = null;
    }
    const draft: Workspace = {
      ...cloneWorkspace(this.current),
      id: DRAFT_ID,
      kind: 'draft',
    };
    writeSyncDraftBackup(draft, this.activeFile);
    void putStoredWorkspace(draft);
  }

  private scheduleDraftSave(): void {
    if (this.draftTimer) clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => {
      this.flushDraftSave();
    }, 250);
  }
}

export const workspaceState = new WorkspaceState();
