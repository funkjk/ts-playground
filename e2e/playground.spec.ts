import { expect, test, type Page } from '@playwright/test';

async function replaceEditorContent(page: Page, code: string): Promise<void> {
  const editor = page.locator('.cm-content').first();
  await editor.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText(code);
}

async function createWorkspaceFromTemplate(page: Page, templateTitle: string): Promise<void> {
  await page.getByRole('button', { name: 'New Workspace', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Workspaces & Templates')).toBeVisible();
  const row = dialog.locator('div.rounded-md.border', { hasText: templateTitle }).first();
  await row.getByRole('button', { name: 'Create', exact: true }).click();
}

test.describe('ts-playground E2E', () => {
  test('P1: runs Zod preset, enforces strict iframe isolation, and supports Stop/Reset', async ({
    page,
  }) => {
    await page.goto('/');

    // Rust Wasm oxc analyzer should load automatically
    await expect(page.getByText('oxc Wasm')).toBeVisible({ timeout: 15_000 });

    // Run default Zod preset and verify ACTUAL Console panel output (not editor source)
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    const consolePanel = page.getByRole('tabpanel');
    await expect(consolePanel.getByText('Parsed valid user:')).toBeVisible({ timeout: 30_000 });
    await expect(consolePanel.getByText('Ada Lovelace')).toBeVisible();
    await expect(consolePanel.getByText('Validation issues:')).toBeVisible();

    // Verify sandbox attribute is strictly "allow-scripts" (NEVER allow-same-origin)
    const sandboxAttr = await page.locator('iframe[title="Isolated TypeScript Sandbox Preview"]').getAttribute('sandbox');
    expect(sandboxAttr).toBe('allow-scripts');

    // Verify user code cannot access parent localStorage
    await page.evaluate(() => {
      window.localStorage.setItem('ts-playground:secrets:test', 'TOP_SECRET_KEY_123');
    });
    await replaceEditorContent(
      page,
      `try {
  const leaked = window.parent.localStorage.getItem("ts-playground:secrets:test");
  console.log("LEAKED:", leaked);
} catch (err) {
  console.log("ISOLATION_OK:", err instanceof Error ? err.name : String(err));
}
`,
    );
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(consolePanel.getByText('ISOLATION_OK:')).toBeVisible({ timeout: 15_000 });
    await expect(consolePanel.getByText('TOP_SECRET_KEY_123')).toHaveCount(0);

    // Stop / Reset works cleanly
    await page.getByRole('button', { name: /Stop \/ Reset/i }).click();
  });

  test('P3: manages multiple persistent workspaces across F5 reload, supports Entry File switch and execution mode toggle', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('oxc Wasm')).toBeVisible({ timeout: 15_000 });

    const markerCode = 'console.log("SURVIVED_F5_RELOAD_CHECK");\n';
    await replaceEditorContent(page, markerCode);

    // Reload immediately without waiting for debounce to verify pagehide/beforeunload sync flush
    await page.reload();
    await expect(page.locator('.cm-content')).toContainText('SURVIVED_F5_RELOAD_CHECK', {
      timeout: 15_000,
    });

    // Create a second workspace from template -> MUST NOT overwrite the first workspace
    await createWorkspaceFromTemplate(page, 'Empty TypeScript');
    await expect(page.locator('.cm-content')).toContainText('Hello, ts-playground!');

    // Switch back to the first workspace via header dropdown -> edits must still be intact
    const wsSelect = page.getByLabel('Select workspace');
    const options = await wsSelect.locator('optgroup option').all();
    expect(options.length).toBe(2);
    const zodOptionValue = await wsSelect
      .locator('optgroup option', { hasText: 'Zod Schema Validation' })
      .getAttribute('value');
    expect(zodOptionValue).toBeTruthy();
    await wsSelect.selectOption(zodOptionValue!);
    await expect(page.locator('.cm-content')).toContainText('SURVIVED_F5_RELOAD_CHECK');

    // Ensure Files pane is expanded before creating a second file
    const filesToggle = page.getByRole('button', { name: 'Files', exact: true });
    if ((await filesToggle.getAttribute('aria-pressed')) === 'false') {
      await filesToggle.click();
    }
    await page.getByRole('button', { name: 'New file', exact: true }).click();
    await page.getByPlaceholder('src/example.ts').fill('alt.ts');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await replaceEditorContent(page, 'console.log("RAN_FROM_ALT_ENTRY");\n');

    // Right-click alt.ts in TreeView and set as Entry File
    await page.getByRole('treeitem').filter({ hasText: 'alt.ts' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Set as Entry File' }).click();
    await expect(page.getByRole('treeitem').filter({ hasText: 'alt.ts' })).toContainText('ENTRY');

    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(page.getByRole('tabpanel').getByText('RAN_FROM_ALT_ENTRY')).toBeVisible({
      timeout: 15_000,
    });

    // Toggle execution mode badge Entry <-> Fullstack
    const modeToggle = page.getByRole('button', { name: 'Toggle execution mode' });
    await expect(modeToggle).toContainText('Entry');
    await modeToggle.click();
    await expect(modeToggle).toContainText('Fullstack');
    await modeToggle.click();
    await expect(modeToggle).toContainText('Entry');

    // Rename workspace in Workspaces dialog and verify it survives F5 reload
    await page.getByRole('button', { name: /^Workspaces$/i }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Rename Zod Schema Validation/ }).click();
    await dialog.locator('input').first().fill('My Persistent Workspace');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.getByText('My Persistent Workspace')).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Select workspace')).toContainText('My Persistent Workspace');
  });

  test('P3: shows real-time oxc diagnostics, secret leak guard, diff preview, and 1-click Undo', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('oxc Wasm')).toBeVisible({ timeout: 15_000 });

    // 1. Trigger syntax error without clicking Run
    await replaceEditorContent(page, 'const broken = ;\n');
    await expect(page.getByRole('button', { name: /\d+ err/ })).toBeVisible({ timeout: 5_000 });

    // 2. Trigger Secret Leak Guard before external AI send (mocked OpenAI-compatible SSE)
    await page.route('http://localhost:11434/v1/chat/completions', async (route) => {
      const sse = [
        'data: {"choices":[{"delta":{"reasoning":"Checking code..."}}]}',
        'data: {"choices":[{"delta":{"content":"Here is the fixed code:\\n```ts\\nconsole.log(\\"APPLIED_FROM_AI\\");\\n```"}}]}',
        'data: [DONE]',
      ].join('\n\n') + '\n';
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
        body: sse,
      });
    });

    await replaceEditorContent(
      page,
      'const secret = "sk-proj-1234567890abcdefghijklmnop";\nconsole.log(secret);\n',
    );
    await expect(page.getByRole('button', { name: /1 secret/ })).toBeVisible({ timeout: 5_000 });

    // Send prompt -> Secret Guard modal MUST intercept
    const aiInput = page.getByPlaceholder(/Ask AI or type \/skill-name/i);
    await aiInput.fill('Fix this');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Potential Secrets Detected Before Sending to AI')).toBeVisible();

    // Click Mask & Send -> should stream reasoning + content + code patch buttons
    await page.getByRole('button', { name: /Mask & Send/i }).click();
    await expect(page.getByText('Thought process')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Here is the fixed code:')).toBeVisible();

    // Preview Diff modal -> Apply & Run -> Undo restores previous buffer
    await page.getByRole('button', { name: /Preview Diff/i }).click();
    await expect(page.getByText(/Preview Changes —/)).toBeVisible();
    await page.getByRole('button', { name: /Apply & Run/i }).last().click();
    await expect(page.getByRole('tabpanel').getByText('APPLIED_FROM_AI')).toBeVisible({
      timeout: 15_000,
    });

    // 1-click Undo in AI panel header
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await expect(page.locator('.cm-content')).toContainText('sk-proj-1234567890');
  });

  test('P2: opt-in Auto-Apply overwrites editor without auto-running and preserves 1-click Undo', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('oxc Wasm')).toBeVisible({ timeout: 15_000 });

    // Default must be Auto-Apply OFF
    const autoApplyBtn = page.getByRole('button', { name: /Auto-Apply/i });
    await expect(autoApplyBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(autoApplyBtn).toContainText('OFF');

    // Enable Auto-Apply
    await autoApplyBtn.click();
    await expect(autoApplyBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(autoApplyBtn).toContainText('ON');

    // Configure Response Language in AI Settings and verify it is injected into system prompt
    await page.getByRole('button', { name: /AI Settings/i }).first().click();
    const langSelect = page.getByLabel('Response Language');
    await expect(langSelect).toHaveValue('auto');
    await langSelect.selectOption('Japanese');
    await page.getByRole('button', { name: 'Save Settings' }).click();

    await replaceEditorContent(page, 'console.log("ORIGINAL_BEFORE_AUTO_APPLY");\n');

    let capturedSystemPrompt = '';
    await page.route('http://localhost:11434/v1/chat/completions', async (route) => {
      const body = route.request().postDataJSON() as {
        messages?: Array<{ role: string; content: string }>;
      };
      capturedSystemPrompt = body.messages?.find((m) => m.role === 'system')?.content ?? '';
      const sse = [
        'data: {"choices":[{"delta":{"content":"Updated code:\\n```ts\\nconsole.log(\\"AUTO_APPLIED_ONLY\\");\\n```"}}]}',
        'data: [DONE]',
      ].join('\n\n') + '\n';
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
        body: sse,
      });
    });

    const aiInput = page.getByPlaceholder(/Ask AI or type \/skill-name/i);
    await aiInput.fill('Update log message');
    await page.getByRole('button', { name: 'Send', exact: true }).click();

    // Editor should automatically update with proposed code and system prompt included Japanese instruction
    await expect(page.locator('.cm-content')).toContainText('AUTO_APPLIED_ONLY', { timeout: 15_000 });
    expect(capturedSystemPrompt).toContain('Always respond in Japanese');
    await expect(page.getByRole('button', { name: 'Applied', exact: true })).toBeVisible();

    // Must NOT auto-run
    await expect(page.getByRole('tabpanel').getByText('AUTO_APPLIED_ONLY')).toHaveCount(0);

    // 1-click Undo reverts cleanly back to original code
    await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await expect(page.locator('.cm-content')).toContainText('ORIGINAL_BEFORE_AUTO_APPLY');
  });

  test('P2: failed AI request shows Retry button and resends cleanly on click', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('oxc Wasm')).toBeVisible({ timeout: 15_000 });

    let attempt = 0;
    await page.route('http://localhost:11434/v1/chat/completions', async (route) => {
      attempt += 1;
      if (attempt === 1) {
        await route.fulfill({
          status: 404,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ error: { message: "model 'wrong-model' not found" } }),
        });
        return;
      }
      const sse = [
        'data: {"choices":[{"delta":{"content":"Retry succeeded cleanly!"}}]}',
        'data: [DONE]',
      ].join('\n\n') + '\n';
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
        body: sse,
      });
    });

    const aiInput = page.getByPlaceholder(/Ask AI or type \/skill-name/i);
    await aiInput.fill('Create a dayjs sample');
    await page.getByRole('button', { name: 'Send', exact: true }).click();

    await expect(page.getByText("HTTP 404: model 'wrong-model' not found")).toBeVisible({
      timeout: 15_000,
    });
    const retryBtn = page.getByRole('button', { name: 'Retry', exact: true });
    await expect(retryBtn).toBeVisible();

    await retryBtn.click();
    await expect(page.getByText('Retry succeeded cleanly!')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("HTTP 404: model 'wrong-model' not found")).toHaveCount(0);
    expect(attempt).toBe(2);
  });

  test('P4: runs React+Zustand, Vue 3 SFC, and Svelte 5 Runes presets without runtime errors', async ({
    page,
  }) => {
    await page.goto('/');
    const frame = page.frameLocator('iframe[title="Isolated TypeScript Sandbox Preview"]');

    // 1. React + Zustand (verifies single shared React instance with zustand)
    await createWorkspaceFromTemplate(page, 'React + Zustand Counter');
    await page.getByRole('tab', { name: /^Preview$/i }).click();
    await expect(frame.getByText('React + Zustand Multi-File Demo')).toBeVisible({ timeout: 30_000 });
    await frame.getByRole('button', { name: '+1' }).click();
    await expect(frame.locator('p')).toHaveText('1');
    await page.getByRole('tab', { name: /^Console/i }).click();
    await expect(page.getByRole('tabpanel').getByText('[runtime-error]')).toHaveCount(0);

    // 2. Vue 3 SFC
    await createWorkspaceFromTemplate(page, 'Vue 3 SFC Interactive Card');
    await page.getByRole('tab', { name: /^Preview$/i }).click();
    await expect(frame.getByText('Vue 3 SFC (3 items)')).toBeVisible({ timeout: 30_000 });
    await frame.getByPlaceholder('Add a tag...').fill('Pinia');
    await frame.getByRole('button', { name: 'Add' }).click();
    await expect(frame.getByText('Vue 3 SFC (4 items)')).toBeVisible();
    await page.getByRole('tab', { name: /^Console/i }).click();
    await expect(page.getByRole('tabpanel').getByText('[runtime-error]')).toHaveCount(0);

    // 3. Svelte 5 Runes
    await createWorkspaceFromTemplate(page, 'Svelte 5 Runes Multi-File');
    await page.getByRole('tab', { name: /^Preview$/i }).click();
    await expect(frame.getByText('Svelte 5 Runes in Sandbox')).toBeVisible({ timeout: 30_000 });
    await frame.getByRole('button', { name: 'Increment' }).click();
    await expect(frame.getByText('Doubled: 4')).toBeVisible();
    await page.getByRole('tab', { name: /^Console/i }).click();
    await expect(page.getByRole('tabpanel').getByText('[runtime-error]')).toHaveCount(0);
  });

  test('P4: runs Pseudo Fullstack preset (SSR HTML + isolated /api/items)', async ({ page }) => {
    await page.goto('/');

    await createWorkspaceFromTemplate(page, 'Pseudo Fullstack (SSR + /api/items)');
    await expect(page.getByText('routes/+page.tsx').first()).toBeVisible();

    // Switch to SSR HTML tab and verify actual rendered SSR HTML was captured
    await page.getByRole('tab', { name: /SSR HTML/i }).click();
    await expect(
      page.getByRole('tabpanel').getByText('<h2>Pseudo Fullstack SSR + /api/items</h2>'),
    ).toBeVisible({
      timeout: 30_000,
    });

    // Switch to Preview, click GET /api/items inside the isolated iframe
    await page.getByRole('tab', { name: /^Preview$/i }).click();
    const frame = page.frameLocator('iframe[title="Isolated TypeScript Sandbox Preview"]');
    await frame.getByRole('button', { name: 'GET /api/items' }).click();
    await expect(frame.getByText('Isolated Pseudo API Routes')).toBeVisible({ timeout: 15_000 });

    // Verify API Log captured 200 status
    await page.getByRole('tab', { name: /API Log/i }).click();
    const apiPanel = page.getByRole('tabpanel');
    await expect(apiPanel.getByText('GET /api/items')).toBeVisible();
    await expect(apiPanel.getByText(/200 ·/)).toBeVisible();
  });

  test('P2 Live Ollama (qwen3:8b): configures AI Settings from screenshot and completes streaming response', async ({
    page,
  }) => {
    // Check whether local Ollama is reachable before running live inference test
    let ollamaReachable = false;
    try {
      const probe = await fetch('http://localhost:11434/api/tags');
      ollamaReachable = probe.ok;
    } catch {
      ollamaReachable = false;
    }
    test.skip(!ollamaReachable, 'Local Ollama server is not running on http://localhost:11434');

    await page.goto('/');

    // Open AI Settings and configure exact settings from user screenshot:
    // Provider: OpenAI-Compatible, Base URL: http://localhost:11434/v1, Model: qwen3:8b
    await page.getByRole('button', { name: /AI Settings/i }).first().click();
    await expect(page.getByText('AI Settings & Agent Skills')).toBeVisible();

    await page.getByLabel('Provider').selectOption('openai-compatible');
    await page.getByLabel('Base URL').fill('http://localhost:11434/v1');
    await page.getByLabel('Model Name').fill('qwen3:8b');
    await page.getByRole('button', { name: 'Save Settings' }).click();
    await expect(page.getByText('OpenAI-Compatible · qwen3:8b')).toBeVisible();

    // Send a prompt and verify Thinking... transitions to real streamed response and stops cleanly
    const aiInput = page.getByPlaceholder(/Ask AI or type \/skill-name/i);
    await aiInput.fill('バグありそう？短く1行で答えて');
    await page.getByRole('button', { name: 'Send', exact: true }).click();

    // Streaming starts (Stop button appears)
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    // Wait for completion (Send button comes back) — qwen3:8b reasoning may take up to 90s
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible({
      timeout: 90_000,
    });

    // CRITICAL REGRESSION CHECK: "Thinking..." MUST NOT remain stuck after completion
    await expect(page.getByText('Thinking...')).toHaveCount(0);

    // Assistant message must contain actual streamed response text (not empty, not error)
    const assistantCards = page.locator('div.rounded-md.border.bg-card');
    const lastText = await assistantCards.last().innerText();
    expect(lastText.trim().length).toBeGreaterThan(20);
  });

  test('P5 & P6: Git Sync dialog, pane minimize/restore, and theme toggle work cleanly', async ({
    page,
  }) => {
    await page.goto('/');

    // Open Git Sync dialog and verify settings tab
    await page.getByRole('button', { name: /^Git$/i }).click();
    await expect(page.getByText(/Git Sync \(Direct Browser REST API/)).toBeVisible();
    await page.getByRole('button', { name: 'Connection Settings' }).click();
    await expect(page.getByText(/Fine-grained PAT/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    // Minimize and restore Output pane
    await page.getByRole('button', { name: 'Minimize Output panel' }).click();
    await page.getByRole('button', { name: 'Output', exact: true }).click();
    await expect(page.getByRole('tab', { name: /Console/i })).toBeVisible();

    // Theme toggle switches html class
    const html = page.locator('html');
    await expect(html).toHaveClass(/dark/);
    await page.getByRole('button', { name: 'Switch color theme' }).click();
    await expect(html).not.toHaveClass(/dark/);
  });
});
