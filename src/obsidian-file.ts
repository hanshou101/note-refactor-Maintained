import { App, MarkdownView, Vault, normalizePath, TFile, TFolder } from "obsidian";
import { NoteRefactorSettings, Location } from "./settings";
import MomentDateRegex from "./moment-date-regex";

export default class ObsidianFile {
  private settings: NoteRefactorSettings;
  private vault: Vault;
  private app: App;
  private momentDateRegex: MomentDateRegex;

  constructor(setting: NoteRefactorSettings, app: App) {
    this.settings = setting;
    this.app = app;
    this.vault = app.vault;
    this.momentDateRegex = new MomentDateRegex();
  }

  filePath(view: MarkdownView | null): string {
    let path = "";
    switch (this.settings.newFileLocation) {
      case Location.VaultFolder:
        path = this.vault.getRoot().path;
        break;
      case Location.SameFolder:
        path = view?.file?.parent?.path ?? this.vault.getRoot().path;
        break;
      case Location.SpecifiedFolder:
        path = this.momentDateRegex.replace(this.settings.customFolder);
        break;
    }
    return normalizePath(path);
  }

  filePathAndFileName(fileName: string, view: MarkdownView | null): string {
    return normalizePath(`${this.filePath(view)}/${fileName}.md`);
  }

  async createOrAppendFile(fileName: string, note: string): Promise<string | undefined> {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const folderPath = this.filePath(view);
    const filePath = this.filePathAndFileName(fileName, view);

    // Check if folder exists (root "" or "/" always exists) and create if needed.
    if (folderPath !== "" && folderPath !== "/") {
      const folderExists = this.vault.getAbstractFileByPath(folderPath) instanceof TFolder;
      if (!folderExists) {
        const folders = folderPath.split("/").filter(Boolean);
        try {
          await this.createFoldersFromVaultRoot("", folders);
        } catch (error) {
          console.error(error);
        }
      }
    }

    try {
      const existing = this.vault.getAbstractFileByPath(filePath);
      if (existing instanceof TFile) {
        await this.appendFile(existing, note);
      } else {
        await this.vault.create(filePath, note);
      }
      return filePath;
    } catch (error) {
      console.error(error);
      return undefined;
    }
  }

  async appendFile(file: TFile, note: string): Promise<void> {
    // Callers may invoke createOrAppendFile(fileName, '') beforehand to ensure the
    // file exists and obtain its path; treat an empty append as a no-op so existing
    // notes do not accumulate extra blank lines before the actual content is written.
    if (note === "") {
      return;
    }
    await this.vault.process(file, (existingContent) => {
      if (existingContent.length > 0) {
        return `${existingContent}\n\n${note}`;
      }
      return note;
    });
  }

  private async createFoldersFromVaultRoot(parentPath: string, folders: string[]): Promise<void> {
    if (folders.length === 0) {
      return;
    }
    const nextSegment = folders.shift()!;
    const newFolderPath = normalizePath([parentPath, nextSegment].filter(Boolean).join("/"));
    const folderExists = this.vault.getAbstractFileByPath(newFolderPath) instanceof TFolder;
    if (folderExists) {
      await this.createFoldersFromVaultRoot(newFolderPath, folders);
    } else {
      await this.vault.createFolder(newFolderPath);
      await this.createFoldersFromVaultRoot(newFolderPath, folders);
    }
  }
}
