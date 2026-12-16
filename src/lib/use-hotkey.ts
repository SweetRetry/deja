import { useEffect, useRef } from "react";

export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

type Options = {
  whileTyping?: boolean;
  enabled?: boolean;
  when?: () => boolean;
};

export function useHotkey(combo: string, handler: (event: KeyboardEvent) => void, options: Options = {}) {
  const { whileTyping = false, enabled = true } = options;
  const latest = useRef(handler);
  latest.current = handler;
  const allowed = useRef(options.when);
  allowed.current = options.when;

  useEffect(() => {
    if (!enabled) return;
    const parts = combo.toLowerCase().split("+");
    const key = parts.pop() ?? "";
    const mod = parts.includes("mod");
    const shift = parts.includes("shift");
    const alt = parts.includes("alt");
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const pressed = alt && /^[a-z]$/.test(key) ? event.code === `Key${key.toUpperCase()}` : event.key.toLowerCase() === key;
      if (!pressed) return;
      if ((event.metaKey || event.ctrlKey) !== mod || event.shiftKey !== shift || event.altKey !== alt) return;
      if (!whileTyping && isTyping(event.target)) return;
      if (allowed.current && !allowed.current()) return;
      event.preventDefault();
      latest.current(event);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [combo, whileTyping, enabled]);
}
