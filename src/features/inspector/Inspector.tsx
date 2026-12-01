import { Fragment } from "react";
import { usePicked, useSelectedEntry } from "@/app/selectors";
import { InspectorHeader } from "./InspectorHeader";
import { NoteField } from "./NoteField";
import { Palette } from "./Palette";
import { Preview } from "./Preview";
import { Properties } from "./Properties";
import { Selection } from "./Selection";
import { TagField } from "./TagField";

export function Inspector() {
  const entry = useSelectedEntry();
  const picking = usePicked().length > 0;

  if (picking) return <Selection />;

  if (!entry) {
    return (
      <aside className="relative isolate flex h-full w-full flex-col pt-12" aria-label="检视面板">
        <InspectorHeader entry={null} />
      </aside>
    );
  }

  return (
    <aside className="relative isolate h-full w-full" aria-label="检视面板" data-entry={entry.relPath}>
      <InspectorHeader entry={entry} />
      <div className="flex h-full flex-col gap-6 overflow-y-auto px-6 pt-16 pb-6">
        <Preview entry={entry} />
        <Palette entry={entry} />
        <Properties entry={entry} />
        {/* Drafts belong to one file: a new selection starts them fresh. */}
        <Fragment key={entry.relPath}>
          <TagField relPath={entry.relPath} />
          <NoteField relPath={entry.relPath} />
        </Fragment>
      </div>
    </aside>
  );
}
