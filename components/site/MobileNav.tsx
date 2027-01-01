"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu, X, ArrowRight, Search,
  SquarePlus, Share,
} from "lucide-react";
import { track } from "@/lib/analytics";
import { MENU_COLUMNS, OPEN_TOOLS_DRAWER, POPULAR_TOOLS, type ColTool } from "@/lib/toolMenu";
import { pickedSameExam, SEARCH_FAILED, useToolSearch } from "@/components/site/useToolSearch";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

/** Top-level destinations mirrored from the desktop nav. */
const PRIMARY_LINKS: { href: string; label: string }[] = [
  { href: "/passport-photo/", label: "Passport" },
  { href: "/tools/exam-package/", label: "Exams" },
  { href: "/blog/", label: "Blog" },
];

/** Selectors for all naturally focusable elements (used by focus trap). */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const MAX_RESULTS = 8;

/** Space between the drawer's last link and Google's bottom ad. */
const AD_GAP_PX = 48;

/** Height of Google's bottom (anchor) ad while it is shown, else 0. */
function anchorAdHeight(): number {
  const ad = document.querySelector('[data-anchor-status="displayed"]')?.getBoundingClientRect();
  if (!ad || ad.height === 0 || ad.bottom < window.innerHeight - 1) return 0;
  return Math.max(0, window.innerHeight - ad.top);
}

/**
 * Keeps the drawer's links above the anchor ad, which Google draws over
 * everything: without it the last links sat under the ad, and a tap there hit
 * the ad. Watches only while the drawer is open, as the ad can come and go.
 */
function useAnchorAdHeight(active: boolean): number {
  const [height, setHeight] = React.useState(0);
  React.useEffect(() => {
    if (!active) return;
    const measure = () => setHeight(anchorAdHeight());
    measure();
    const changes = new MutationObserver(measure);
    changes.observe(document.body, { childList: true, subtree: true, attributeFilter: ["data-anchor-status", "style"] });
    // An ad that slides in is measured again once it stops.
    const settled = ["transitionend", "animationend"] as const;
    settled.forEach((name) => document.addEventListener(name, measure));
    window.addEventListener("resize", measure);
    return () => {
      changes.disconnect();
      settled.forEach((name) => document.removeEventListener(name, measure));
      window.removeEventListener("resize", measure);
    };
  }, [active]);
  return height;
}

function ToolRows({ tools, onPick }: { tools: ColTool[]; onPick: () => void }) {
  return (
    <ul className="space-y-0.5">
      {tools.map((t) => (
        <li key={t.href}>
          <Link
            href={t.href}
            onClick={onPick}
            className="flex min-h-11 items-center gap-2.5 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-accent/60"
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-hairline bg-card text-ink-soft">
              <t.Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
            </span>
            {t.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Search box at the top of the drawer; while there's a query, its matches replace the menu. */
function DrawerSearch({ onPick, children }: { onPick: () => void; children: React.ReactNode }) {
  const pathname = usePathname();
  const surface = pathname === "/" ? "homepage" : "tools";
  const [query, setQuery] = React.useState("");
  // The drawer is open whenever this is on screen, so the list is usually here
  // before the first key press. Until it is, the menu stays.
  const { results, loaded, failed } = useToolSearch(true, query, MAX_RESULTS);
  const searching = query.trim().length > 0 && (loaded || failed);
  return (
    <>
      <div className="flex h-12 items-center gap-2.5 rounded-xl border border-hairline bg-surface px-3 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/30">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={2} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onBlur={() => {
            if (searching && loaded && results.length === 0) track({ name: "search_use", surface, result: "no_result" });
          }}
          // The matches are already on screen: Enter puts the keyboard away.
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          aria-label="Search tools"
          placeholder="Search tools"
          // 16px: iOS zooms the page into any smaller field.
          className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>
      {searching ? (
        <div className="mt-3">
          {results.length > 0 ? (
            <ul aria-label="Search results" className="space-y-0.5">
              {results.map((item) => (
                <li key={item.path}>
                  <Link
                    href={item.path}
                    onClick={(e) => {
                      if (pickedSameExam(item.path)) e.preventDefault();
                      track({ name: "search_use", surface, result: "selected" });
                      onPick();
                    }}
                    className="block min-h-11 rounded-md px-2 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent/60"
                  >
                    {item.title}
                    <span className="block text-xs font-normal text-muted-foreground">{item.category}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="px-2 py-3 text-sm text-muted-foreground">
              {failed ? SEARCH_FAILED : "No tools found. Try a shorter word, such as signature or SSC."}
            </p>
          )}
        </div>
      ) : children}
    </>
  );
}

export function MobileNav({ onDark = false }: { onDark?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const adHeight = useAnchorAdHeight(open);
  const pathname = usePathname();

  // PWA install — independent of the one-time popup dismiss flag
  const [installMode, setInstallMode] = React.useState<"hidden" | "native" | "ios">("hidden");
  const deferredPrompt = React.useRef<BeforeInstallPromptEvent | null>(null);

  React.useEffect(() => {
    const ua = navigator.userAgent;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const isIosSafari =
      /iPhone|iPad|iPod/.test(ua) &&
      /Safari/.test(ua) &&
      !/CriOS|FxiOS|EdgiOS|Instagram|FBAV/.test(ua);

    if (isIosSafari) setInstallMode("ios");

    const onBeforeInstall = (e: Event) => {
      deferredPrompt.current = e as BeforeInstallPromptEvent;
      setInstallMode("native");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const handleInstall = async () => {
    const p = deferredPrompt.current;
    if (!p) return;
    try { await p.prompt(); } catch { /* dismissed */ }
    close();
  };

  /** The button that opened the drawer (Tools or ☰), so focus can return to it on close. */
  const openerRef = React.useRef<HTMLElement | null>(null);

  // The button comes from the event: Safari doesn't focus a button on tap.
  const openDrawer = React.useCallback((e: Event | React.MouseEvent) => {
    openerRef.current = ("nativeEvent" in e ? e.currentTarget : e.target) as HTMLElement;
    setOpen(true);
  }, []);

  React.useEffect(() => {
    document.addEventListener(OPEN_TOOLS_DRAWER, openDrawer);
    return () => document.removeEventListener(OPEN_TOOLS_DRAWER, openDrawer);
  }, [openDrawer]);

  /** Ref for the close button inside the panel — receives focus on open. */
  const closeButtonRef = React.useRef<HTMLButtonElement>(null);
  /** Ref for the panel div used to scope the focus trap. */
  const panelRef = React.useRef<HTMLDivElement>(null);

  // Lock body scroll + close on Escape while the drawer is open.
  // Also moves initial focus into the panel and returns it on close.
  React.useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move focus into the drawer.
    closeButtonRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        openerRef.current?.focus();
        return;
      }

      // Focus trap: keep Tab/Shift+Tab inside the panel.
      if (e.key === "Tab" && panelRef.current) {
        const focusable = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)
        ).filter((el) => el.offsetParent !== null); // exclude hidden elements

        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (!panelRef.current.contains(document.activeElement)) {
          // Nothing in the drawer has focus, as after Enter in its search.
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    openerRef.current?.focus();
  };

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={openDrawer}
        aria-label="Open menu"
        aria-expanded={open}
        aria-haspopup="dialog"
        className={
          onDark
            ? "inline-flex h-10 w-10 items-center justify-center rounded-md text-white transition-colors hover:bg-white/10"
            : "inline-flex h-10 w-10 items-center justify-center rounded-md text-foreground transition-colors hover:bg-accent"
        }
      >
        <Menu className="h-6 w-6" />
      </button>

      {open && createPortal(
        // Portalled to <body>, not rendered in place: this button sits inside
        // the sticky header, which has its own z-40 stacking context — no
        // z-index on a descendant can ever escape that to outrank sibling
        // page content like the homepage search dropdown (ToolSearch, z-50
        // at the root). Rendering into body puts the dialog in the root
        // stacking context too, where z-[60] correctly outranks it.
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Site menu">
          {/* Backdrop */}
          <button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={close}
            className="absolute inset-0 bg-black/50"
          />

          {/* Panel */}
          <div ref={panelRef} className="absolute right-0 top-0 flex h-full w-[min(86vw,360px)] flex-col bg-paper shadow-pop">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-hairline px-4">
              <span className="text-sm font-semibold tracking-tight">Menu</span>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={close}
                aria-label="Close menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav
              className="flex-1 overflow-y-auto px-4 py-4"
              style={adHeight > 0 ? { marginBottom: adHeight + AD_GAP_PX } : undefined}
            >
              <DrawerSearch onPick={close}>
                {/* Same tools as the desktop mega-menu, from lib/toolMenu. */}
                <div className="mt-4 space-y-5">
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Popular tools
                    </p>
                    <ToolRows tools={POPULAR_TOOLS} onPick={close} />
                  </div>
                  <ul className="flex gap-2">
                    {PRIMARY_LINKS.map((l) => {
                      const isActive = pathname.startsWith(l.href);
                      return (
                        <li key={l.href} className="flex-1">
                          <Link
                            href={l.href}
                            onClick={close}
                            aria-current={isActive ? "page" : undefined}
                            className={`flex min-h-11 items-center justify-center rounded-lg border border-hairline text-sm font-semibold transition-colors hover:bg-accent ${
                              isActive ? "bg-accent text-brand" : "bg-surface text-foreground"
                            }`}
                          >
                            {l.label}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                  {MENU_COLUMNS.map((col) => (
                    <div key={col.label}>
                      <Link
                        href={col.viewAllHref}
                        onClick={close}
                        className="flex min-h-11 items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-brand"
                      >
                        <col.Icon className="h-3.5 w-3.5" strokeWidth={2} />
                        {col.label}
                      </Link>
                      <ToolRows tools={col.tools} onPick={close} />
                    </div>
                  ))}
                  <Link
                    href="/tools/"
                    onClick={close}
                    className="flex min-h-11 items-center justify-between rounded-xl border border-brand/30 bg-brand-soft/20 px-3 transition-colors hover:bg-brand-soft/40"
                  >
                    <span className="text-sm font-bold text-brand">View all tools</span>
                    <ArrowRight className="h-4 w-4 text-brand" />
                  </Link>
                </div>
              </DrawerSearch>

              {/* ── Install app ── */}
              {installMode !== "hidden" && (
                <div className="mt-4 border-t border-hairline pt-4">
                  {installMode === "native" ? (
                    <button
                      type="button"
                      onClick={handleInstall}
                      className="flex w-full items-center gap-2.5 rounded-md px-2 py-2.5 text-sm font-medium text-brand transition-colors hover:bg-accent"
                    >
                      <SquarePlus className="h-5 w-5 shrink-0" strokeWidth={1.75} />
                      Add easyPhoto to home screen
                    </button>
                  ) : (
                    <p className="px-2 py-2 text-xs leading-relaxed text-muted-foreground">
                      <Share className="mr-1 inline h-3.5 w-3.5 align-[-2px] text-brand" strokeWidth={2} />
                      Tap <strong className="font-semibold text-ink">Share</strong> then{" "}
                      <strong className="font-semibold text-ink">Add to Home Screen</strong> to install easyPhoto.
                    </p>
                  )}
                </div>
              )}
            </nav>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
