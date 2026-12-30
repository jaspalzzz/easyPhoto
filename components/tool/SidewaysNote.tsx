"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * For a photo that was saved lying on its side: no other app needed. `again`: it has been
 * turned already and looks right, but only the visitor can be sure.
 */
export function SidewaysNote({ again = false, onTurn }: { again?: boolean; onTurn: () => Promise<void> }) {
  const [turning, setTurning] = React.useState(false);
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2 text-sm", again ? "text-muted-foreground" : "border-l-2 border-amber-500 bg-amber-50/60 py-2 pl-3 pr-2 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200")}>
      <p role="status">{again ? "Still not upright?" : "Is your photo sideways?"}</p>
      <Button
        variant="outline"
        size="sm"
        disabled={turning}
        onClick={() => {
          setTurning(true);
          void onTurn().finally(() => setTurning(false));
        }}
      >
        {turning ? "Turning…" : again ? "Turn again" : "Turn it"}
      </Button>
    </div>
  );
}
