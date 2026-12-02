import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import NoteRefactor from "../src/main";
import NRDoc from "../src/doc";
import ObsidianFile from "../src/obsidian-file";
import NRFile from "../src/file";
import ModalNoteCreation from "../src/modal-note-creation";
import { NoteRefactorSettings, Location } from "../src/settings";
import {
  UPSTREAM_PLUGIN_ID,
  readUpstreamSettings,
  upstreamPluginEnabled,
} from "../src/upstream-plugin";
import { App, MarkdownView, Notice, TFile, TFolder, normalizePath } from "obsidian";

class MemoryEditor {
  private text: string;
  private selection = "";
  private cursor = { line: 0, ch: 0 };

  constructor(initialText: string) {
    this.text = initialText;
  }

  getValue(): string {
    return this.text;
  }

  setValue(val: string): void {
    this.text = val;
  }

  getSelection(): string {
    return this.selection;
  }

  setSelection(val: string): void {
    this.selection = val;
  }

  replaceSelection(replacement: string): void {
    this.text = this.text.replace(this.selection, () => replacement);
  }

  getCursor(): { line: number; ch: number } {
    return this.cursor;
  }

  setCursor(line: number, ch = 0): void {
    this.cursor = { line, ch };
  }

  offsetToPos(offset: number): { line: number; ch: number } {
    const prefix = this.text.slice(0, offset);
    const lines = prefix.split("\n");
    return { line: lines.length - 1, ch: lines[lines.length - 1].length };
  }

  getRange(from: { line: number; ch: number }, to: { line: number; ch: number }): string {
    const lines = this.text.split("\n");
    return lines.slice(from.line, to.line + 1).join("\n");
  }

  replaceRange(replacement: string, _from: { line: number; ch: number }): void {
    this.text = replacement;
  }
}

function createMemoryApp(options?: {
  enabledPlugins?: string[];
  manifests?: Record<string, { id: string; dir?: string }>;
  adapterFiles?: Record<string, string>;
  vaultFiles?: Record<string, string>;
  activeFilePath?: string;
  editorText?: string;
}) {
  const adapterFiles = new Map<string, string>(Object.entries(options?.adapterFiles ?? {}));
  const vaultFiles = new Map<string, string>();
  const folders = new Set<string>(["/", ""]);
  const fileObjs = new Map<string, TFile>();
  const folderObjs = new Map<string, TFolder>();

  const rootFolder = new TFolder("/");
  folderObjs.set("/", rootFolder);
  folderObjs.set("", rootFolder);

  const ensureFolder = (folderPath: string): TFolder => {
    const norm = normalizePath(folderPath);
    if (norm === "" || norm === "/") return rootFolder;
    const existing = folderObjs.get(norm);
    if (existing) return existing;
    const parts = norm.split("/");
    let cur = "";
    let parent = rootFolder;
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      let folder = folderObjs.get(cur);
      if (!folder) {
        folder = new TFolder(cur);
        folder.parent = parent;
        folderObjs.set(cur, folder);
        folders.add(cur);
      }
      parent = folder;
    }
    return parent;
  };

  const registerFile = (filePath: string, content: string): TFile => {
    const norm = normalizePath(filePath);
    const dir = norm.includes("/") ? norm.slice(0, norm.lastIndexOf("/")) : "/";
    const parent = ensureFolder(dir);
    let tf = fileObjs.get(norm);
    if (!tf) {
      tf = new TFile(norm);
      tf.parent = parent;
      fileObjs.set(norm, tf);
    }
    vaultFiles.set(norm, content);
    return tf;
  };

  for (const [p, c] of Object.entries(options?.vaultFiles ?? {})) {
    registerFile(p, c);
  }

  const editor = new MemoryEditor(options?.editorText ?? "");
  const view = new MarkdownView();
  const activePath = options?.activeFilePath ?? "Source Note.md";
  if (!fileObjs.has(activePath)) {
    registerFile(activePath, options?.editorText ?? "");
  }
  view.file = fileObjs.get(activePath) ?? null;
  view.editor = editor as unknown as MarkdownView["editor"];

  const app = {
    vault: {
      configDir: ".obsidian",
      adapter: {
        exists: async (p: string) => adapterFiles.has(p) || vaultFiles.has(p) || folders.has(p),
        read: async (p: string) => {
          if (adapterFiles.has(p)) return adapterFiles.get(p)!;
          if (vaultFiles.has(p)) return vaultFiles.get(p)!;
          throw new Error(`Missing file: ${p}`);
        },
        write: async (p: string, data: string) => {
          adapterFiles.set(p, data);
        },
      },
      getRoot: () => rootFolder,
      getAbstractFileByPath: (p: string) => {
        const norm = normalizePath(p);
        return fileObjs.get(norm) ?? folderObjs.get(norm) ?? null;
      },
      getMarkdownFiles: () => [...fileObjs.values()],
      create: async (p: string, data: string) => {
        // Small tick to expose any unawaited concurrency bugs in splitOnHeading.
        await Promise.resolve();
        return registerFile(p, data);
      },
      createFolder: async (p: string) => {
        ensureFolder(p);
      },
      read: async (file: TFile) => vaultFiles.get(file.path) ?? "",
      modify: async (file: TFile, data: string) => {
        vaultFiles.set(file.path, data);
      },
      process: async (file: TFile, fn: (data: string) => string) => {
        await Promise.resolve();
        const cur = vaultFiles.get(file.path) ?? "";
        const next = fn(cur);
        vaultFiles.set(file.path, next);
        return next;
      },
    },
    fileManager: {
      generateMarkdownLink: (file: TFile) => `[[${file.basename}]]`,
    },
    workspace: {
      getActiveViewOfType: () => view,
      openLinkText: async () => {},
    },
    plugins: {
      enabledPlugins: new Set(options?.enabledPlugins ?? []),
      manifests: options?.manifests ?? {},
    },
  };

  return {
    app: app as unknown as App,
    editor,
    view,
    vaultFiles,
    fileObjs,
  };
}

describe("Upstream plugin detection and settings migration", () => {
  const originalDocument = globalThis.document;

  beforeEach(() => {
    Notice.messages = [];
    if (typeof globalThis.document === "undefined") {
      (globalThis as unknown as { document: unknown }).document = {
        createElement: () => ({ className: "", innerText: "" }),
      };
    }
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = originalDocument;
  });

  it("detects when upstream plugin is enabled with manifest present", () => {
    const { app } = createMemoryApp({
      enabledPlugins: [UPSTREAM_PLUGIN_ID],
      manifests: { [UPSTREAM_PLUGIN_ID]: { id: UPSTREAM_PLUGIN_ID } },
    });
    expect(
      upstreamPluginEnabled(app, { id: "note-refactor-maintained", name: "N", version: "1.0.0" }),
    ).toBe(true);

    const { app: staleApp } = createMemoryApp({
      enabledPlugins: [UPSTREAM_PLUGIN_ID],
      manifests: {},
    });
    expect(
      upstreamPluginEnabled(staleApp, {
        id: "note-refactor-maintained",
        name: "N",
        version: "1.0.0",
      }),
    ).toBe(false);
  });

  it("reads valid upstream data.json and ignores missing/corrupt files", async () => {
    const { app } = createMemoryApp({
      manifests: { [UPSTREAM_PLUGIN_ID]: { id: UPSTREAM_PLUGIN_ID, dir: ".obsidian/plugins/nr" } },
      adapterFiles: {
        ".obsidian/plugins/nr/data.json": JSON.stringify({
          transcludeByDefault: true,
          fileNamePrefix: "NR-",
        }),
      },
    });
    const loaded = await readUpstreamSettings(app, {
      id: "note-refactor-maintained",
      name: "N",
      version: "1.0.0",
    });
    expect(loaded).toEqual({ transcludeByDefault: true, fileNamePrefix: "NR-" });

    const { app: badApp } = createMemoryApp({
      adapterFiles: {
        ".obsidian/plugins/note-refactor-obsidian/data.json": "{not-json",
      },
    });
    expect(
      await readUpstreamSettings(badApp, {
        id: "note-refactor-maintained",
        name: "N",
        version: "1.0.0",
      }),
    ).toBeNull();
  });

  it("aborts onload with persistent Notice when upstream plugin is enabled", async () => {
    const { app } = createMemoryApp({
      enabledPlugins: [UPSTREAM_PLUGIN_ID],
      manifests: { [UPSTREAM_PLUGIN_ID]: { id: UPSTREAM_PLUGIN_ID } },
    });
    const plugin = new NoteRefactor(app, {
      id: "note-refactor-maintained",
      name: "Note Refactor (Maintained)",
      version: "1.8.2-maintained.1",
    });
    const commands: unknown[] = [];
    const tabs: unknown[] = [];
    plugin.addCommand = (cmd: unknown) => commands.push(cmd);
    plugin.addSettingTab = (tab: unknown) => tabs.push(tab);

    await plugin.onload();
    expect(commands.length).toBe(0);
    expect(tabs.length).toBe(0);
    expect(Notice.messages.length).toBe(1);
    expect(Notice.messages[0].duration).toBe(0);
  });

  it("imports upstream settings on first launch and keeps own settings on subsequent launches", async () => {
    const { app } = createMemoryApp({
      adapterFiles: {
        ".obsidian/plugins/note-refactor-obsidian/data.json": JSON.stringify({
          transcludeByDefault: true,
          fileNamePrefix: "MIGRATED-",
        }),
      },
    });
    const plugin = new NoteRefactor(app, {
      id: "note-refactor-maintained",
      name: "Note Refactor (Maintained)",
      version: "1.8.2-maintained.1",
    });
    let savedData: unknown = null;
    const commands: Array<{ id: string }> = [];
    plugin.loadData = async () => null;
    plugin.saveData = async (data: unknown) => {
      savedData = data;
    };
    plugin.addCommand = (cmd: unknown) => commands.push(cmd as { id: string });
    plugin.addSettingTab = () => {};

    await plugin.onload();
    expect(plugin.settings.transcludeByDefault).toBe(true);
    expect(plugin.settings.fileNamePrefix).toBe("MIGRATED-");
    expect((savedData as NoteRefactorSettings).fileNamePrefix).toBe("MIGRATED-");
    expect(commands.length).toBe(8);

    const plugin2 = new NoteRefactor(app, {
      id: "note-refactor-maintained",
      name: "Note Refactor (Maintained)",
      version: "1.8.2-maintained.1",
    });
    let savedOnSecondLoad = false;
    plugin2.loadData = async () => ({ fileNamePrefix: "OWN-", transcludeByDefault: false });
    plugin2.saveData = async () => {
      savedOnSecondLoad = true;
    };
    plugin2.addCommand = () => {};
    plugin2.addSettingTab = () => {};

    await plugin2.onload();
    expect(plugin2.settings.fileNamePrefix).toBe("OWN-");
    expect(plugin2.settings.transcludeByDefault).toBe(false);
    expect(savedOnSecondLoad).toBe(false);
  });
});

describe("Maintained fixes: PR #139, PR #142, and LF line endings", () => {
  it("PR #139: splitOnHeading awaits sequentially and replaces full heading section", async () => {
    const sourceText = ["## First", "Second", "", "## Second", "Body 2"].join("\n");
    const { app, editor, vaultFiles } = createMemoryApp({
      activeFilePath: "Source.md",
      editorText: sourceText,
    });
    const plugin = new NoteRefactor(app, {
      id: "note-refactor-maintained",
      name: "Note Refactor (Maintained)",
      version: "1.8.2-maintained.1",
    });
    plugin.settings = new NoteRefactorSettings();
    plugin.settings.excludeFirstLineInNote = true;
    plugin.obsFile = new ObsidianFile(plugin.settings, app);
    plugin.file = new NRFile(plugin.settings);
    plugin.NRDoc = new NRDoc(plugin.settings, app.vault, app.fileManager);

    await plugin.splitOnHeading(2);

    expect(vaultFiles.get("First.md")).toBe("Second");
    expect(vaultFiles.get("Second.md")).toBe("Body 2");
    expect(editor.getValue()).toBe("[[First]]\n\n[[Second]]");
  });

  it("PR #142: passes filePath to {{new_note_path}} and {{new_note_path_encoded}}", async () => {
    const sourceText = "## K Nearest Neighbors\nSome body";
    const { app, editor, vaultFiles } = createMemoryApp({
      activeFilePath: "Source.md",
      editorText: sourceText,
    });
    const plugin = new NoteRefactor(app, {
      id: "note-refactor-maintained",
      name: "Note Refactor (Maintained)",
      version: "1.8.2-maintained.1",
    });
    plugin.settings = new NoteRefactorSettings();
    plugin.settings.newFileLocation = Location.SpecifiedFolder;
    plugin.settings.customFolder = "0 Inbox/Refactor Notes";
    plugin.settings.openNewNote = false;
    plugin.settings.noteLinkTemplate =
      "[[{{new_note_path}}|{{new_note_title}}]] (obsidian://open?path={{new_note_path_encoded}})";
    plugin.settings.refactoredNoteTemplate =
      "Path: {{new_note_path}}\nEncoded: {{new_note_path_encoded}}\n\n{{new_note_content}}";
    plugin.obsFile = new ObsidianFile(plugin.settings, app);
    plugin.file = new NRFile(plugin.settings);
    plugin.NRDoc = new NRDoc(plugin.settings, app.vault, app.fileManager);

    editor.setSelection(sourceText);
    await plugin.extractSelectionFirstLine("replace-selection");

    expect(vaultFiles.get("0 Inbox/Refactor Notes/K Nearest Neighbors.md")).toBe(
      "Path: 0 Inbox/Refactor Notes/K Nearest Neighbors.md\n" +
        "Encoded: 0%20Inbox/Refactor%20Notes/K%20Nearest%20Neighbors.md\n\n" +
        "## K Nearest Neighbors\nSome body",
    );
    expect(editor.getValue()).toBe(
      "[[0 Inbox/Refactor Notes/K Nearest Neighbors.md|K Nearest Neighbors]] (obsidian://open?path=0%20Inbox/Refactor%20Notes/K%20Nearest%20Neighbors.md)",
    );
  });

  it("uses LF (\\n\\n) instead of \\r\\r when appending and ignores empty appends", async () => {
    const { app, vaultFiles, fileObjs, editor } = createMemoryApp({
      activeFilePath: "Source.md",
      vaultFiles: {
        "Target.md": "First block",
        "ModalTarget.md": "Initial",
      },
      editorText: "Extracted paragraph",
    });
    const settings = new NoteRefactorSettings();
    const obsFile = new ObsidianFile(settings, app);
    const nrDoc = new NRDoc(settings, app.vault, app.fileManager);
    const nrFile = new NRFile(settings);

    const reservedPath = await obsFile.createOrAppendFile("Target", "");
    expect(reservedPath).toBe("Target.md");
    expect(vaultFiles.get("Target.md")).toBe("First block");

    await obsFile.createOrAppendFile("Target", "Second block");
    const targetContent = vaultFiles.get("Target.md")!;
    expect(targetContent).toBe("First block\n\nSecond block");
    expect(targetContent.includes("\r")).toBe(false);

    editor.setSelection("Extracted paragraph");
    const modalCreation = new ModalNoteCreation(
      app,
      settings,
      nrDoc,
      nrFile,
      obsFile,
      "Extracted paragraph",
      editor as unknown as MarkdownView["editor"],
      "replace-selection",
      fileObjs.get("Source.md")!,
    );
    await modalCreation.append(fileObjs.get("ModalTarget.md")!);
    const modalContent = vaultFiles.get("ModalTarget.md")!;
    expect(modalContent).toBe("Initial\n\nExtracted paragraph");
    expect(modalContent.includes("\r")).toBe(false);
  });
});

describe("Production main.js bundle checks", () => {
  it("starts with strict directive, emits native ES6 classes, and omits __extends / _super", () => {
    const mainJsPath = path.resolve(process.cwd(), "main.js");
    expect(existsSync(mainJsPath)).toBe(true);
    const bundle = readFileSync(mainJsPath, "utf8");
    expect(bundle.startsWith('"use strict";')).toBe(true);
    expect(bundle).toMatch(/class\s+[\w$]*\s*extends\s+/);
    expect(bundle).not.toContain("__extends");
    expect(bundle).not.toContain("_super.call");
    expect(bundle).not.toContain("_super.apply");
    expect(bundle.length).toBeLessThan(100_000);
  });
});
