import { useHotkey } from "@/lib/use-hotkey";
import { actedOn, copyEntries, trashEntries } from "./commands";

function onFiles(): boolean {
  const dialog = document.activeElement?.closest("[role=dialog], [role=alertdialog]");
  return !dialog || dialog.hasAttribute("data-viewer");
}

const nothingSelected = () => onFiles() && !window.getSelection()?.toString();

export function useFileHotkeys() {
  useHotkey("mod+c", () => void copyEntries(actedOn(), "file"), { when: nothingSelected });
  useHotkey("alt+mod+c", () => void copyEntries(actedOn(), "path"), { when: onFiles });
  useHotkey("mod+backspace", () => void trashEntries(actedOn()), { when: onFiles });
}
