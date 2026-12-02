import { Editor, MarkdownView, Notice, Plugin, getLinkpath } from "obsidian";
import MomentDateRegex from "./moment-date-regex";
import { NoteRefactorSettingsTab } from "./settings-tab";
import { NoteRefactorSettings } from "./settings";
import NRFile from "./file";
import ObsidianFile from "./obsidian-file";
import NRDoc, { ReplaceMode } from "./doc";
import NoteRefactorModal from "./note-modal";
import ModalNoteCreation from "./modal-note-creation";
import { readUpstreamSettings, upstreamPluginEnabled } from "./upstream-plugin";

export default class NoteRefactor extends Plugin {
  declare settings: NoteRefactorSettings;
  momentDateRegex: MomentDateRegex;
  obsFile: ObsidianFile;
  file: NRFile;
  NRDoc: NRDoc;

  onInit(): void {}

  async onload(): Promise<void> {
    if (upstreamPluginEnabled(this.app, this.manifest)) {
      new Notice(
        "Note Refactor (Maintained) did not start because the upstream Note Refactor plugin is enabled. Disable Note Refactor in Community plugins, then re-enable Note Refactor (Maintained).",
        0,
      );
      return;
    }

    console.log("Loading Note Refactor (Maintained) plugin");
    const ownData = (await this.loadData()) as Partial<NoteRefactorSettings> | null;
    if (ownData == null) {
      const upstreamData = await readUpstreamSettings(this.app, this.manifest);
      this.settings = Object.assign(new NoteRefactorSettings(), upstreamData ?? {});
      if (upstreamData != null) {
        await this.saveData(this.settings);
      }
    } else {
      this.settings = Object.assign(new NoteRefactorSettings(), ownData);
    }

    this.momentDateRegex = new MomentDateRegex();
    this.obsFile = new ObsidianFile(this.settings, this.app);
    this.file = new NRFile(this.settings);
    this.NRDoc = new NRDoc(this.settings, this.app.vault, this.app.fileManager);

    this.addCommand({
      id: "app:extract-selection-first-line",
      name: "Extract selection to new note - first line as file name",
      callback: () =>
        this.editModeGuard(async () => await this.extractSelectionFirstLine("replace-selection")),
      hotkeys: [
        {
          modifiers: ["Mod", "Shift"],
          key: "n",
        },
      ],
    });

    this.addCommand({
      id: "app:extract-selection-content-only",
      name: "Extract selection to new note - content only",
      callback: () => this.editModeGuard(() => this.extractSelectionContentOnly("replace-selection")),
      hotkeys: [
        {
          modifiers: ["Mod", "Shift"],
          key: "c",
        },
      ],
    });

    this.addCommand({
      id: "app:extract-selection-autogenerate-name",
      name: "Extract selection to new note - only prefix as file name",
      callback: () =>
        this.editModeGuard(() => this.extractSelectionAutogenerate("replace-selection")),
    });

    this.addCommand({
      id: "app:split-note-first-line",
      name: "Split note here - first line as file name",
      callback: () => this.editModeGuard(() => this.extractSelectionFirstLine("split")),
    });

    this.addCommand({
      id: "app:split-note-content-only",
      name: "Split note here - content only",
      callback: () => this.editModeGuard(() => this.extractSelectionContentOnly("split")),
    });

    this.addCommand({
      id: "app:split-note-by-heading-h1",
      name: "Split note by headings - H1",
      callback: () => this.editModeGuard(() => this.splitOnHeading(1)),
    });

    this.addCommand({
      id: "app:split-note-by-heading-h2",
      name: "Split note by headings - H2",
      callback: () => this.editModeGuard(() => this.splitOnHeading(2)),
    });

    this.addCommand({
      id: "app:split-note-by-heading-h3",
      name: "Split note by headings - H3",
      callback: () => this.editModeGuard(() => this.splitOnHeading(3)),
    });

    this.addSettingTab(new NoteRefactorSettingsTab(this.app, this));
  }

  onunload(): void {
    console.log("Unloading Note Refactor (Maintained) plugin");
  }

  editModeGuard(command: () => unknown): void {
    const mdView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!mdView || mdView.getMode() !== "source") {
      new Notice("Please use Note Refactor (Maintained) in edit mode");
      return;
    }
    void command();
  }

  async splitOnHeading(headingLevel: number): Promise<void> {
    const mdView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!mdView || !mdView.file) {
      return;
    }
    const doc = mdView.editor;
    const headingNotes = this.NRDoc.contentSplitByHeading(doc, headingLevel);
    const dedupedFileNames = this.file.ensureUniqueFileNames(headingNotes);
    // Sequential await is required because each replacement reads and rewrites the editor buffer.
    for (let i = 0; i < headingNotes.length; i++) {
      await this.createNoteWithFirstLineAsFileName(
        dedupedFileNames[i],
        headingNotes[i],
        mdView,
        doc,
        "replace-headings",
        true,
      );
    }
  }

  async extractSelectionFirstLine(mode: ReplaceMode): Promise<void> {
    const mdView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!mdView || !mdView.file) {
      return;
    }
    const doc = mdView.editor;

    const selectedContent =
      mode === "split" ? this.NRDoc.noteRemainder(doc) : this.NRDoc.selectedContent(doc);
    if (selectedContent.length <= 0) {
      return;
    }

    await this.createNoteWithFirstLineAsFileName(
      selectedContent[0],
      selectedContent,
      mdView,
      doc,
      mode,
      false,
    );
  }

  async extractSelectionAutogenerate(mode: ReplaceMode): Promise<void> {
    const mdView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!mdView || !mdView.file) {
      return;
    }
    const doc = mdView.editor;

    const selectedContent =
      mode === "split" ? this.NRDoc.noteRemainder(doc) : this.NRDoc.selectedContent(doc);
    if (selectedContent.length <= 0) {
      return;
    }

    await this.createAutogeneratedNote(selectedContent, mdView, doc, mode, true);
  }

  private async createAutogeneratedNote(
    selectedContent: string[],
    mdView: MarkdownView,
    doc: Editor,
    mode: ReplaceMode,
    isMultiple: boolean,
  ): Promise<void> {
    if (!mdView.file) {
      return;
    }
    const [header, ...contentArr] = selectedContent;

    const fileName = this.file.fileNamePrefix();
    const originalNote = this.NRDoc.noteContent(header, contentArr);
    let note = originalNote;
    const filePath = await this.obsFile.createOrAppendFile(fileName, "");
    if (!filePath) {
      return;
    }

    if (
      this.settings.refactoredNoteTemplate !== undefined &&
      this.settings.refactoredNoteTemplate !== ""
    ) {
      const link = this.app.fileManager.generateMarkdownLink(mdView.file, "", "", "");
      const newNoteLink = await this.NRDoc.markdownLink(filePath);
      note = this.NRDoc.templatedContent(
        note,
        this.settings.refactoredNoteTemplate,
        mdView.file.basename,
        link,
        fileName,
        newNoteLink,
        filePath,
        note,
      );
    }

    await this.obsFile.createOrAppendFile(fileName, note);
    await this.NRDoc.replaceContent(fileName, filePath, doc, mdView.file, note, originalNote, mode);
    if (!isMultiple) {
      await this.app.workspace.openLinkText(fileName, getLinkpath(filePath), true);
    }
  }

  private async createNoteWithFirstLineAsFileName(
    dedupedHeader: string,
    selectedContent: string[],
    mdView: MarkdownView,
    doc: Editor,
    mode: ReplaceMode,
    isMultiple: boolean,
  ): Promise<void> {
    if (!mdView.file) {
      return;
    }
    const [originalHeader, ...contentArr] = selectedContent;

    const fileName = this.file.sanitisedFileName(dedupedHeader);
    const originalNote = this.NRDoc.noteContent(originalHeader, contentArr);
    let note = originalNote;
    const filePath = await this.obsFile.createOrAppendFile(fileName, "");
    if (!filePath) {
      return;
    }

    if (
      this.settings.refactoredNoteTemplate !== undefined &&
      this.settings.refactoredNoteTemplate !== ""
    ) {
      const link = this.app.fileManager.generateMarkdownLink(mdView.file, "", "", "");
      const newNoteLink = await this.NRDoc.markdownLink(filePath);
      note = this.NRDoc.templatedContent(
        note,
        this.settings.refactoredNoteTemplate,
        mdView.file.basename,
        link,
        fileName,
        newNoteLink,
        filePath,
        note,
      );
    }
    await this.obsFile.createOrAppendFile(fileName, note);
    // For 'replace-headings', include the heading line so search matches the whole section
    // even when excludeFirstLineInNote is enabled or body text appears inside a later heading.
    const searchInOriginal =
      mode === "replace-headings" ? selectedContent.join("\n").replace(/\n+$/, "") : originalNote;
    await this.NRDoc.replaceContent(
      fileName,
      filePath,
      doc,
      mdView.file,
      note,
      searchInOriginal,
      mode,
    );
    if (!isMultiple && this.settings.openNewNote) {
      await this.app.workspace.openLinkText(fileName, getLinkpath(filePath), true);
    }
  }

  extractSelectionContentOnly(mode: ReplaceMode): void {
    const mdView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!mdView || !mdView.file) {
      return;
    }
    const doc = mdView.editor;

    const contentArr =
      mode === "split" ? this.NRDoc.noteRemainder(doc) : this.NRDoc.selectedContent(doc);
    if (contentArr.length <= 0) {
      return;
    }
    this.loadModal(contentArr, doc, mode, mdView.file);
  }

  loadModal(
    contentArr: string[],
    doc: Editor,
    mode: ReplaceMode,
    sourceFile: ModalNoteCreation["sourceFile"] = null,
  ): void {
    const note = this.NRDoc.noteContent(contentArr[0], contentArr.slice(1), true);
    const modalCreation = new ModalNoteCreation(
      this.app,
      this.settings,
      this.NRDoc,
      this.file,
      this.obsFile,
      note,
      doc,
      mode,
      sourceFile,
    );
    new NoteRefactorModal(this.app, modalCreation).open();
  }
}
