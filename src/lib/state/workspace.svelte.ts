import {
  createId,
  detectWorkspaceFramework,
  inferLanguageFromPath,
  normalizeStoredWorkspace,
  normalizeVirtualPath,
  validateWorkspaceTitle,
  type DetectedFramework,
  type EditorUndoEntry,
  type GitLinkMeta,
  type Workspace,
  type WorkspaceExecutionMode,
  type WorkspaceMode,
} from '$lib/types/domain';
import { P1_PRESETS } from '$lib/presets/p1-presets';
import { P4_PRESETS } from '$lib/presets/p4-presets';
import {
  deleteStoredWorkspace,
  listStoredWorkspaces,
  putStoredWorkspace,
} from '$lib/storage/db';

const LEGACY_DRAFT_ID = 'draft-current';
const WORKSPACE_SYNC_BACKUP_KEY = 'ts-playground:workspace-backup:v2';
const LEGACY_DRAFT_BACKUP_KEY = 'ts-playground:draft-backup:v1';

interface WorkspaceSyncBackup {
  activeWorkspaceId: string;
  activeFile: string;
  workspace: Workspace;
}

export const ALL_PRESETS: Workspace[] = [...P1_PRESETS, ...P4_PRESETS];

function cloneWorkspace(ws: Workspace): Workspace {
  // Unwrap Svelte 5 $state Proxies before cloning so structuredClone never throws DataCloneError
  return structuredClone($state.snapshot(ws));
}

function makeWorkspaceFromTemplate(template: Workspace, customTitle?: string): Workspace {
  const now = new Date().toISOString();
  const base = cloneWorkspace(template);
  return normalizeStoredWorkspace({
    ...base,
    id: createId('ws'),
    title: customTitle ? validateWorkspaceTitle(customTitle) : base.title,
    kind: 'local',
    gitMeta: null,
    createdAt: now,
    updatedAt: now,
  });
}

function readSyncBackup(): WorkspaceSyncBackup | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw =
      window.localStorage.getItem(WORKSPACE_SYNC_BACKUP_KEY) ??
      window.localStorage.getItem(LEGACY_DRAFT_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceSyncBackup>;
    if (!parsed.workspace?.files || Object.keys(parsed.workspace.files).length === 0) {
      return null;
    }
    const normalized = normalizeStoredWorkspace(parsed.workspace);
    return {
      activeWorkspaceId:
        typeof parsed.activeWorkspaceId === 'string' && parsed.activeWorkspaceId !== LEGACY_DRAFT_ID
          ? parsed.activeWorkspaceId
          : normalized.id,
      activeFile:
        typeof parsed.activeFile === 'string' ? parsed.activeFile : normalized.entryFile,
      workspace: normalized,
    };
  } catch {
    return null;
  }
}

function writeSyncBackup(workspace: Workspace, activeFile: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const payload: WorkspaceSyncBackup = {
      activeWorkspaceId: workspace.id,
      activeFile,
      workspace,
    };
    window.localStorage.setItem(WORKSPACE_SYNC_BACKUP_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors; IndexedDB holds the primary copy
  }
}

const INITIAL_FALLBACK = makeWorkspaceFromTemplate(P1_PRESETS[0]!);

class WorkspaceState {
  workspaces = $state<Workspace[]>([cloneWorkspace(INITIAL_FALLBACK)]);
  current = $state<Workspace>(cloneWorkspace(INITIAL_FALLBACK));
  activeFile = $state<string>(INITIAL_FALLBACK.entryFile);
  undoStack = $state<EditorUndoEntry[]>([]);

  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  get savedWorkspaces(): Workspace[] {
    return this.workspaces;
  }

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

  get detectedFramework(): DetectedFramework {
    return detectWorkspaceFramework(this.current.files);
  }

  async init(): Promise<void> {
    const rawStored = await listStoredWorkspaces();
    const migrated: Workspace[] = [];

    for (const item of rawStored) {
      if (item.id === LEGACY_DRAFT_ID || item.kind === 'draft') {
        const promoted = normalizeStoredWorkspace({
          ...item,
          id: createId('ws'),
          kind: item.gitMeta ? 'git' : 'local',
        });
        migrated.push(promoted);
        await putStoredWorkspace(promoted);
        await deleteStoredWorkspace(item.id);
      } else if (item.files && Object.keys(item.files).length > 0) {
        migrated.push(normalizeStoredWorkspace(item));
      }
    }

    const syncBackup = readSyncBackup();
    if (syncBackup) {
      const backupWs = syncBackup.workspace;
      if (backupWs.id !== LEGACY_DRAFT_ID) {
        const existingIdx = migrated.findIndex((w) => w.id === backupWs.id);
        if (existingIdx >= 0) {
          if (backupWs.updatedAt >= migrated[existingIdx]!.updatedAt) {
            migrated[existingIdx] = backupWs;
            await putStoredWorkspace(backupWs);
          }
        } else {
          migrated.push(backupWs);
          await putStoredWorkspace(backupWs);
        }
      } else if (migrated.length === 0) {
        const promoted = normalizeStoredWorkspace({ ...backupWs, id: createId('ws'), kind: 'local' });
        migrated.push(promoted);
        await putStoredWorkspace(promoted);
      }
    }

    if (migrated.length === 0) {
      const starter = makeWorkspaceFromTemplate(P1_PRESETS[0]!);
      migrated.push(starter);
      await putStoredWorkspace(starter);
    }

    migrated.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    this.workspaces = migrated;

    const target =
      (syncBackup
        ? migrated.find((w) => w.id === syncBackup.activeWorkspaceId)
        : undefined) ?? migrated[0]!;

    this.current = cloneWorkspace(target);
    this.activeFile =
      syncBackup?.activeFile && target.files[syncBackup.activeFile]
        ? syncBackup.activeFile
        : target.files[target.entryFile]
          ? target.entryFile
          : Object.keys(target.files)[0]!;
    writeSyncBackup(cloneWorkspace(this.current), this.activeFile);
  }

  openWorkspaceById(id: string): void {
    if (id === this.current.id) return;
    this.flushDraftSave();
    const target = this.workspaces.find((w) => w.id === id);
    if (!target) return;
    this.current = cloneWorkspace(target);
    this.activeFile = target.files[target.entryFile]
      ? target.entryFile
      : Object.keys(target.files)[0]!;
    this.undoStack = [];
    writeSyncBackup(cloneWorkspace(this.current), this.activeFile);
  }

  createWorkspaceFromTemplate(templateId: string, customTitle?: string): Workspace {
    this.flushDraftSave();
    const template = ALL_PRESETS.find((p) => p.id === templateId) ?? P1_PRESETS[0]!;
    const baseTitle = customTitle?.trim() || template.title;
    const uniqueTitle = this.dedupeTitle(baseTitle);
    const created = makeWorkspaceFromTemplate(template, uniqueTitle);

    this.workspaces = [cloneWorkspace(created), ...this.workspaces];
    this.current = cloneWorkspace(created);
    this.activeFile = created.entryFile;
    this.undoStack = [];
    this.flushDraftSave();
    return created;
  }

  duplicateWorkspace(id: string): Workspace | null {
    this.flushDraftSave();
    const source = id === this.current.id ? this.current : this.workspaces.find((w) => w.id === id);
    if (!source) return null;
    const now = new Date().toISOString();
    const copyTitle = this.dedupeTitle(`${source.title} (Copy)`);
    const copy = normalizeStoredWorkspace({
      ...cloneWorkspace(source),
      id: createId('ws'),
      title: copyTitle,
      kind: 'local',
      gitMeta: null,
      createdAt: now,
      updatedAt: now,
    });

    this.workspaces = [cloneWorkspace(copy), ...this.workspaces];
    this.current = cloneWorkspace(copy);
    this.activeFile = copy.entryFile;
    this.undoStack = [];
    this.flushDraftSave();
    return copy;
  }

  renameWorkspace(id: string, rawTitle: string): void {
    const title = validateWorkspaceTitle(rawTitle);
    const now = new Date().toISOString();
    if (this.current.id === id) {
      this.current.title = title;
      this.current.updatedAt = now;
      this.flushDraftSave();
      return;
    }
    const target = this.workspaces.find((w) => w.id === id);
    if (!target) return;
    target.title = title;
    target.updatedAt = now;
    this.workspaces = [...this.workspaces].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    void putStoredWorkspace(cloneWorkspace(target));
  }

  async deleteWorkspace(id: string): Promise<void> {
    await deleteStoredWorkspace(id);
    const remaining = this.workspaces.filter((w) => w.id !== id);

    if (remaining.length === 0) {
      const emptyTemplate = ALL_PRESETS.find((p) => p.id === 'preset-empty-ts') ?? P1_PRESETS[0]!;
      const fresh = makeWorkspaceFromTemplate(emptyTemplate);
      this.workspaces = [cloneWorkspace(fresh)];
      this.current = cloneWorkspace(fresh);
      this.activeFile = fresh.entryFile;
      this.undoStack = [];
      this.flushDraftSave();
      return;
    }

    this.workspaces = remaining;
    if (this.current.id === id) {
      const next = remaining[0]!;
      this.current = cloneWorkspace(next);
      this.activeFile = next.files[next.entryFile]
        ? next.entryFile
        : Object.keys(next.files)[0]!;
      this.undoStack = [];
      writeSyncBackup(cloneWorkspace(this.current), this.activeFile);
    }
  }

  loadWorkspace(ws: Workspace, pushUndoReason?: 'git-load'): void {
    if (pushUndoReason) {
      this.pushUndoSnapshot(pushUndoReason, this.activeFile);
    }
    const normalized = normalizeStoredWorkspace(cloneWorkspace(ws));
    this.current = normalized;
    this.activeFile = normalized.files[normalized.entryFile]
      ? normalized.entryFile
      : Object.keys(normalized.files)[0]!;
    this.syncCurrentIntoList();
    this.flushDraftSave();
  }

  loadPresetById(presetId: string): void {
    this.createWorkspaceFromTemplate(presetId);
  }

  setActiveFile(path: string): void {
    if (this.current.files[path]) {
      this.activeFile = path;
      writeSyncBackup(cloneWorkspace(this.current), this.activeFile);
    }
  }

  setEntryFile(path: string): void {
    if (!this.current.files[path]) {
      throw new Error(`File "${path}" does not exist in workspace.`);
    }
    this.current.entryFile = path;
    this.current.updatedAt = new Date().toISOString();
    this.flushDraftSave();
  }

  setExecutionMode(executionMode: WorkspaceExecutionMode): void {
    this.current.executionMode = executionMode;
    this.current.mode =
      executionMode === 'pseudo-fullstack'
        ? 'pseudo-fullstack'
        : detectWorkspaceFramework(this.current.files);
    this.current.updatedAt = new Date().toISOString();
    this.flushDraftSave();
  }

  setMode(mode: WorkspaceMode): void {
    this.setExecutionMode(mode === 'pseudo-fullstack' ? 'pseudo-fullstack' : 'entry');
  }

  updateFileContent(path: string, nextContent: string): void {
    const file = this.current.files[path];
    if (!file || file.content === nextContent) return;
    file.content = nextContent;
    this.syncDerivedMode();
    this.current.updatedAt = new Date().toISOString();
    this.scheduleDraftSave();
  }

  applyAiPatch(targetPath: string, proposedCode: string): EditorUndoEntry {
    const normalized = this.current.files[targetPath] ? targetPath : this.activeFile;
    const entry = this.pushUndoSnapshot('ai-patch', normalized);
    this.updateFileContent(normalized, proposedCode);
    this.activeFile = normalized;
    this.flushDraftSave();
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

    this.flushDraftSave();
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
    this.syncDerivedMode();
    this.current.updatedAt = new Date().toISOString();
    this.flushDraftSave();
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
    this.syncDerivedMode();
    this.current.updatedAt = new Date().toISOString();
    this.flushDraftSave();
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
    this.syncDerivedMode();
    this.current.updatedAt = new Date().toISOString();
    this.flushDraftSave();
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
    this.syncDerivedMode();
    this.current.updatedAt = new Date().toISOString();
    this.flushDraftSave();
  }

  setGitMeta(meta: GitLinkMeta | null): void {
    this.current.gitMeta = meta ? structuredClone($state.snapshot(meta)) : null;
    if (meta) {
      this.current.kind = 'git';
    }
    this.current.updatedAt = new Date().toISOString();
    this.flushDraftSave();
  }

  async saveCurrentAsSnippet(rawTitle: string): Promise<Workspace> {
    const title = validateWorkspaceTitle(rawTitle);
    const now = new Date().toISOString();
    const copy = normalizeStoredWorkspace({
      ...cloneWorkspace(this.current),
      id: createId('ws'),
      title,
      kind: 'local',
      gitMeta: null,
      createdAt: now,
      updatedAt: now,
    });

    await putStoredWorkspace(copy);
    this.workspaces = [cloneWorkspace(copy), ...this.workspaces];
    this.current = cloneWorkspace(copy);
    this.activeFile = copy.entryFile;
    writeSyncBackup(cloneWorkspace(this.current), this.activeFile);
    return copy;
  }

  async removeSavedSnippet(id: string): Promise<void> {
    await this.deleteWorkspace(id);
  }

  flushDraftSave(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const snapshot = cloneWorkspace(this.current);
    this.syncCurrentIntoList(snapshot);
    writeSyncBackup(snapshot, this.activeFile);
    void putStoredWorkspace(snapshot);
  }

  private scheduleDraftSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.flushDraftSave();
    }, 250);
  }

  private syncDerivedMode(): void {
    this.current.mode =
      this.current.executionMode === 'pseudo-fullstack'
        ? 'pseudo-fullstack'
        : detectWorkspaceFramework(this.current.files);
  }

  private syncCurrentIntoList(snapshot?: Workspace): void {
    const copy = snapshot ? cloneWorkspace(snapshot) : cloneWorkspace(this.current);
    const idx = this.workspaces.findIndex((w) => w.id === copy.id);
    if (idx >= 0) {
      const next = [...this.workspaces];
      next[idx] = copy;
      this.workspaces = next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } else {
      this.workspaces = [copy, ...this.workspaces].sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
    }
  }

  private dedupeTitle(base: string): string {
    const existing = new Set(this.workspaces.map((w) => w.title));
    if (!existing.has(base)) return base;
    let n = 2;
    while (existing.has(`${base} (${n})`)) {
      n += 1;
    }
    return `${base} (${n})`;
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
}

export const workspaceState = new WorkspaceState();
