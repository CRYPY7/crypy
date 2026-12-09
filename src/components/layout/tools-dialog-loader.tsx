"use client";

import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { type PaletteStrings, setPaletteData } from "@/components/search/palette-store";
import type { PaletteGuide } from "@/lib/search/palette";
import { OPEN_TOOLS_EVENT } from "./open-tools";
import type { ToolsDialogProps } from "./tools-dialog";

// The dialog (and its UI library) is downloaded only the first time someone opens it.
const ToolsDialog = lazy(() => import("./tools-dialog").then((m) => ({ default: m.ToolsDialog })));

/**
 * Tiny always-loaded part: listens for the All tools button, the phone search button and Ctrl/Cmd + K, and shares the
 * tool and guide list with the header search (palette-store). Ctrl/Cmd + K goes to the header search where it is
 * shown (wide screens) and opens this dialog elsewhere.
 */
export function ToolsDialogLoader(
  props: Omit<ToolsDialogProps, "open" | "onOpenChange"> & { guides: PaletteGuide[]; paletteStrings: PaletteStrings },
) {
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);
  const { tools, icons, guides, paletteStrings, ...dialogProps } = props;

  const data = useMemo(
    () => ({
      tools: tools.map((tool) => ({
        id: tool.id,
        name: tool.name,
        question: tool.question,
        description: tool.description,
        categoryLabel: tool.categoryLabel,
        href: tool.href,
        status: tool.status,
        statusLabel: tool.statusLabel,
      })),
      guides,
      icons,
      strings: paletteStrings,
    }),
    [tools, guides, icons, paletteStrings],
  );
  useEffect(() => setPaletteData(data), [data]);

  useEffect(() => {
    const show = () => {
      setRequested(true);
      setOpen(true);
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        const box = document.querySelector<HTMLInputElement>("[data-header-search] input");
        if (box && box.getClientRects().length > 0 && !document.querySelector("[role=dialog]")) {
          box.focus();
          box.select();
          return;
        }
        setRequested(true);
        setOpen((value) => !value);
      }
    };
    window.addEventListener(OPEN_TOOLS_EVENT, show);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_TOOLS_EVENT, show);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!requested) return null;
  return (
    <Suspense fallback={null}>
      <ToolsDialog {...dialogProps} tools={tools} icons={icons} open={open} onOpenChange={setOpen} />
    </Suspense>
  );
}
