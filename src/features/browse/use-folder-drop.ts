import { useEffect, useRef, useState } from "react";
import { carriesEntries, droppedEntries } from "./drag";
import { moveEntries } from "./commands";

const REST_DELAY = 600;

export function useFolderDrop(rel: string, onRest?: () => void) {
  const [over, setOver] = useState(false);
  const idle = useRef<number | undefined>(undefined);
  const resting = useRef<number | undefined>(undefined);
  const end = () => {
    window.clearTimeout(idle.current);
    window.clearTimeout(resting.current);
    resting.current = undefined;
    setOver(false);
  };
  useEffect(() => end, []);
  return {
    over,
    dropProps: {
      onDragOver: (event: React.DragEvent) => {
        if (!carriesEntries(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setOver(true);
        window.clearTimeout(idle.current);
        idle.current = window.setTimeout(end, 150);
        if (onRest) resting.current ??= window.setTimeout(onRest, REST_DELAY);
      },
      onDrop: (event: React.DragEvent) => {
        if (!carriesEntries(event.dataTransfer)) return;
        event.preventDefault();
        end();
        void moveEntries(droppedEntries(event.dataTransfer), rel);
      },
      "data-drop-target": over ? "true" : undefined,
    },
  };
}
