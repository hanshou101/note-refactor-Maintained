import { App, FuzzyMatch, FuzzySuggestModal, TFile } from "obsidian";
import ModalNoteCreation from "./modal-note-creation";

const EMPTY_TEXT = "No files found to append content. Enter to create a new one.";
const PLACEHOLDER_TEXT = "Type file to append to or create";
const instructions = [
  { command: "↑↓", purpose: "to navigate" },
  { command: "↵", purpose: "to append content to file" },
  { command: "esc", purpose: "to dismiss" },
];

export default class NoteRefactorModal extends FuzzySuggestModal<TFile> {
  modalNoteCreation: ModalNoteCreation;
  files: TFile[] = [];
  noSuggestion = false;

  constructor(app: App, modalNoteCreation: ModalNoteCreation) {
    super(app);
    this.modalNoteCreation = modalNoteCreation;
    this.init();
  }

  init(): void {
    this.files = this.app.vault.getMarkdownFiles();
    this.emptyStateText = EMPTY_TEXT;
    this.setPlaceholder(PLACEHOLDER_TEXT);
    this.setInstructions(instructions);
  }

  getItems(): TFile[] {
    const inputName = this.inputEl.value;
    if (
      inputName.length === 0 ||
      this.files.filter((f) => this.isMatch(f.path, `${inputName}.md`)).length > 0
    ) {
      return this.files;
    }
    const newFile = {
      basename: inputName,
      path: inputName,
    } as unknown as TFile;
    return [newFile, ...this.files];
  }

  getItemText(item: TFile): string {
    this.noSuggestion = false;
    return item.path;
  }

  onChooseItem(item: TFile, _evt: MouseEvent | KeyboardEvent): void {
    if (this.noSuggestion || item.vault === undefined) {
      void this.modalNoteCreation.create(this.inputEl.value);
    } else {
      void this.modalNoteCreation.append(item);
    }
  }

  renderSuggestion(item: FuzzyMatch<TFile>, el: HTMLElement): void {
    el.innerText = item.item.path.replace(".md", "");
    if (item.item.vault === undefined) {
      this.itemInstructionMessage(el, "Enter to create new file");
    }
  }

  itemInstructionMessage(resultEl: HTMLElement, message: string): void {
    const el = document.createElement("kbd");
    el.addClass("suggestion-hotkey");
    el.innerText = message;
    resultEl.appendChild(el);
  }

  isMatch(input: string, match: string): boolean {
    return input.toLocaleLowerCase() === match.toLocaleLowerCase();
  }
}
