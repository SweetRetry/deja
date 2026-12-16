import type { Transition } from "motion/react";

export const mediaLayoutId = (relPath: string) => `media:${relPath}`;

export const GROW: Transition = { layout: { duration: 0.24 } };
export const SWAP: Transition = { layout: { duration: 0 } };
