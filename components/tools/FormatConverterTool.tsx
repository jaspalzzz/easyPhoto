"use client";

import * as React from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { CardContent, ToolCard } from "@/components/ui/card";
import { DropFace, dropBox } from "@/components/tool/DropFace";
import { useTouchWatch } from "@/components/tool/useShowOnce";
import { LazyBulkTool, preloadBulkTool, useIdleBulkPreload } from "./bulkToolLoader";

/**
 * The converter on /convert/.
 *
 * The drop box is the page's own (its HTML is what Google reads, so it is
 * unchanged). Picked files open the shared bulk view (BulkTool) with "Save as"
 * first: the same engine as bulk resize, so a conversion can also cap the KB,
 * set the size, or make one PDF, and every file that can't be made says why.
 */

const ANALYTICS_TOOL = "convert-bulk";

function isConvertible(file: File): boolean {
  const type = file.type.toLowerCase();
  return type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
}

export function FormatConverterTool() {
  const [files, setFiles] = React.useState<File[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const pickedAt = React.useRef(0);
  useTouchWatch();

  // Ready when the picker closes (see bulkToolLoader); reaching for the drop box starts it at once.
  useIdleBulkPreload();

  const addFiles = (list: File[]) => {
    const images = list.filter(isConvertible);
    if (images.length === 0) {
      setError("Please select valid image files (JPG, PNG, WebP, HEIC).");
      return;
    }
    setError(null);
    pickedAt.current = performance.now();
    setFiles(images);
  };

  return (
    <ToolCard bare={files === null}>
      <CardContent className="space-y-5 p-6">
        {files === null && (
          <div
            id="converter-dropzone"
            role="button"
            tabIndex={0}
            onPointerEnter={preloadBulkTool}
            onFocus={preloadBulkTool}
            onDragEnter={preloadBulkTool}
            onClick={() => {
              preloadBulkTool();
              fileInputRef.current?.click();
            }}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              e.currentTarget.dataset.dragging = "1";
            }}
            onDragLeave={(e) => {
              delete e.currentTarget.dataset.dragging;
            }}
            onDropCapture={(e) => {
              delete e.currentTarget.dataset.dragging;
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files) addFiles(Array.from(e.dataTransfer.files));
            }}
            className={dropBox()}
          >
            <DropFace
              title="Select images, or drop them here"
              hint="Upload multiple JPG, PNG, WebP, or iPhone HEIC photos to convert."
            />
            <input
              id="converter-file-input"
              ref={fileInputRef}
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addFiles(Array.from(e.target.files));
                e.target.value = "";
              }}
            />
          </div>
        )}

        {error && (
          <p className="border-l-2 border-destructive bg-destructive/5 py-2 pl-3 pr-2 text-sm text-destructive flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </p>
        )}

        {files !== null && (
          <React.Suspense
            fallback={
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Opening {files.length === 1 ? "1 image" : `${files.length} images`}…
              </p>
            }
          >
            <LazyBulkTool files={files} onExit={() => setFiles(null)} tool={ANALYTICS_TOOL} formatFirst pickedAt={pickedAt.current} />
          </React.Suspense>
        )}
      </CardContent>
    </ToolCard>
  );
}
