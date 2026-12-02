import realMoment from "moment";

export function normalizePath(p: string): string {
  const cleaned = p.replace(/[\\/]+/g, "/");
  if (cleaned === "/") return "/";
  return cleaned.replace(/^\/+|\/+$/g, "");
}

export function getLinkpath(linktext: string): string {
  return linktext.split("#")[0].split("|")[0].replace(/\.md$/i, "");
}

export const moment = realMoment;

export class TAbstractFile {
  path: string;
  name: string;
  parent: TFolder | null = null;
  vault: Vault;

  constructor(path: string, vault?: Vault) {
    this.path = path;
    this.name = path.split("/").pop() ?? path;
    this.vault = vault as Vault;
  }
}

export class TFile extends TAbstractFile {
  basename: string;
  extension = "md";
  stat = { ctime: 0, mtime: 0, size: 0 };

  constructor(path: string, vault?: Vault) {
    super(path, vault);
    this.basename = this.name.replace(/\.md$/i, "");
  }
}

export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];

  isRoot(): boolean {
    return this.path === "" || this.path === "/";
  }
}

export class Notice {
  static messages: Array<{ message: string; duration?: number }> = [];
  message: string;
  duration?: number;

  constructor(message: string, duration?: number) {
    this.message = message;
    this.duration = duration;
    Notice.messages.push({ message, duration });
  }
}

export class Plugin {
  app: App;
  manifest: PluginManifest;

  constructor(app?: App, manifest?: PluginManifest) {
    this.app = app as App;
    this.manifest = manifest as PluginManifest;
  }

  addCommand(_command: unknown): void {}
  addSettingTab(_tab: unknown): void {}
  async loadData(): Promise<unknown> {
    return null;
  }
  async saveData(_data: unknown): Promise<void> {}
}

export class PluginSettingTab {
  app: App;
  plugin: Plugin;
  containerEl: HTMLElement = {} as HTMLElement;

  constructor(app: App, plugin: Plugin) {
    this.app = app;
    this.plugin = plugin;
  }

  display(): void {}
}

export class FuzzySuggestModal<T> {
  app: App;
  emptyStateText = "";
  inputEl: { value: string } = { value: "" };

  constructor(app: App) {
    this.app = app;
  }

  setPlaceholder(_placeholder: string): void {}
  setInstructions(_list: unknown[]): void {}
  open(): void {}
  close(): void {}
  getItems(): T[] {
    return [];
  }
  getItemText(_item: T): string {
    return "";
  }
  onChooseItem(_item: T, _evt: MouseEvent | KeyboardEvent): void {}
}

export class Setting {
  constructor(_containerEl: HTMLElement) {}
  setName(_name: string): this {
    return this;
  }
  setDesc(_desc: string | DocumentFragment): this {
    return this;
  }
  addDropdown(_cb: (d: unknown) => unknown): this {
    return this;
  }
  addTextArea(_cb: (t: unknown) => unknown): this {
    return this;
  }
  addText(_cb: (t: unknown) => unknown): this {
    return this;
  }
  addToggle(_cb: (t: unknown) => unknown): this {
    return this;
  }
}

export class MarkdownView {
  file: TFile | null = null;
  editor: Editor = {} as Editor;
  mode: "source" | "preview" = "source";

  getMode(): "source" | "preview" {
    return this.mode;
  }
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  minAppVersion?: string;
  description?: string;
  author?: string;
  dir?: string;
}

export interface FuzzyMatch<T> {
  item: T;
  match: { score: number; matches: unknown[] };
}

export interface DataAdapter {
  exists(path: string, sensitive?: boolean): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, data: string): Promise<void>;
}

export interface Vault {
  configDir: string;
  adapter: DataAdapter;
  getRoot(): TFolder;
  getAbstractFileByPath(path: string): TAbstractFile | null;
  getMarkdownFiles(): TFile[];
  create(path: string, data: string): Promise<TFile>;
  createFolder(path: string): Promise<void>;
  read(file: TFile): Promise<string>;
  modify(file: TFile, data: string): Promise<void>;
  process(file: TFile, fn: (data: string) => string): Promise<string>;
}

export interface FileManager {
  generateMarkdownLink(
    file: TFile,
    sourcePath: string,
    subpath?: string,
    alias?: string,
  ): string;
}

export interface EditorPosition {
  line: number;
  ch: number;
}

export interface Editor {
  getValue(): string;
  setValue(val: string): void;
  getSelection(): string;
  replaceSelection(replacement: string): void;
  getCursor(): EditorPosition;
  setCursor(line: number, ch?: number): void;
  offsetToPos(offset: number): EditorPosition;
  getRange(from: EditorPosition, to: EditorPosition): string;
  replaceRange(replacement: string, from: EditorPosition, to?: EditorPosition): void;
}

export interface App {
  vault: Vault;
  fileManager: FileManager;
  workspace: {
    getActiveViewOfType<T>(type: new (...args: unknown[]) => T): T | null;
    openLinkText(linktext: string, sourcePath: string, newLeaf?: boolean): Promise<void>;
  };
}
