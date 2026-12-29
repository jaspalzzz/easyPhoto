"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown, ArrowRight, Lock, Zap,
  Search, Star, ShieldCheck, BadgeCheck,
} from "lucide-react";
import { MENU_COLUMNS, OPEN_TOOLS_DRAWER, POPULAR_TOOLS } from "@/lib/toolMenu";
import { cn } from "@/lib/utils";

/* ── Footer trust signals ─────────────────────────────────────────────── */
/* Files-only claims: pages with ads run Google's ad cookies (see Footer). */
const FOOTER_SIGNALS = [
  { Icon: ShieldCheck, label: "Your files stay with you", sub: "Your files never leave your device", iconBg: "bg-amber-100 dark:bg-amber-900/30",   iconText: "text-amber-700 dark:text-amber-400"  },
  { Icon: Zap,         label: "Browser Processing",   sub: "No uploads, no waiting",             iconBg: "bg-blue-100 dark:bg-blue-900/30",     iconText: "text-blue-700 dark:text-blue-400"    },
  { Icon: Lock,        label: "No sign-up",           sub: "No account to create",               iconBg: "bg-emerald-100 dark:bg-emerald-900/30", iconText: "text-emerald-700 dark:text-emerald-400"},
  { Icon: BadgeCheck,  label: "Checked for measurable requirements", sub: "Against published requirements", iconBg: "bg-violet-100 dark:bg-violet-900/30", iconText: "text-violet-700 dark:text-violet-400" },
] as const;

/** Tailwind's md: below it the Tools button opens the phone drawer (MobileNav). */
const WIDE = "(min-width: 768px)";
const isWide = () => window.matchMedia(WIDE).matches;

/* ═══════════════════════════════════════════════════════════════════════
   MainNav
   ═══════════════════════════════════════════════════════════════════════ */
export function MainNav({ onDark = false, toolCount }: {
  onDark?: boolean;
  /** From the layout: importing SITE_COUNTS here would add every exam and country rule to each page. */
  toolCount: number;
}) {
  const [open, setOpen] = React.useState(false);
  const [searchVal, setSearchVal] = React.useState("");
  // Below md the button opens the drawer, a dialog, instead of this menu.
  const [phone, setPhone] = React.useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Pointing at the button opens the menu, so the click that follows must
  // keep it open instead of toggling it shut.
  const openedByHover = React.useRef(false);

  /* Close on outside click / Escape */
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node))
        setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  /* Close + clear search whenever the page changes (client-side nav) */
  React.useEffect(() => {
    setOpen(false);
    setSearchVal("");
  }, [pathname]);

  /* The five columns don't fit a phone or a narrowed window: close there. */
  React.useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const onChange = () => {
      setPhone(!wide.matches);
      if (!wide.matches) setOpen(false);
    };
    onChange();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  /* ⌘K / Ctrl+K → open and focus search */
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        if (!isWide()) return; // the command palette opens on its own
        setOpen(true);
        setTimeout(() => searchRef.current?.focus(), 50);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  React.useEffect(
    () => () => { if (closeTimer.current) clearTimeout(closeTimer.current); },
    []
  );

  // Clamp the mega-menu so it never overflows the left viewport edge.
  // Problem: `absolute right-0` is relative to the small "Tools" button div,
  // not the viewport. On ~1366px laptops or at 125% Windows DPI scaling the
  // 1220px-wide panel can bleed off the left side. We measure after open and
  // nudge the right offset until the left edge has at least 8px clearance.
  React.useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    if (!open) { el.style.right = ""; return; }
    el.style.right = "";                              // reset any prior correction
    const overflow = 8 - el.getBoundingClientRect().left; // px short of safe zone
    if (overflow > 0) el.style.right = `${-overflow}px`;  // shift panel right
  }, [open]);

  // Hover is for a mouse only: a tap also sends "enter" just before its click.
  const onEnter = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !isWide()) return;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (!open) openedByHover.current = true;
    setOpen(true);
  };
  const onLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    closeTimer.current = setTimeout(() => setOpen(false), 150);
  };
  const close = () => setOpen(false);

  const onToolsClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!isWide()) {
      e.currentTarget.dispatchEvent(new CustomEvent(OPEN_TOOLS_DRAWER, { bubbles: true }));
      return;
    }
    const keepOpen = open && openedByHover.current;
    openedByHover.current = false;
    setOpen(keepOpen || !open);
  };

  const handleSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && searchVal.trim()) {
      router.push(`/tools/?q=${encodeURIComponent(searchVal.trim())}`);
      setSearchVal("");
      close();
    }
  };

  const linkCls = (active: boolean) =>
    cn(
      "hidden rounded-md px-3 py-2 transition-colors md:block",
      onDark
        ? cn("hover:bg-white/10 hover:text-white", active ? "font-medium text-white" : "text-white/70")
        : cn("hover:bg-accent hover:text-foreground", active ? "font-medium text-foreground" : "text-muted-foreground")
    );

  return (
    <nav className="flex items-center gap-1 text-sm font-medium">
      <Link
        href="/passport-photo/"
        aria-current={pathname === "/passport-photo/" ? "page" : undefined}
        className={linkCls(pathname === "/passport-photo/")}
      >
        Passport
      </Link>

      <Link
        href="/tools/exam-package/"
        aria-current={pathname === "/tools/exam-package/" ? "page" : undefined}
        className={linkCls(pathname === "/tools/exam-package/")}
      >
        Exams
      </Link>

      <Link
        href="/blog/"
        aria-current={pathname === "/blog/" || pathname.startsWith("/blog/") ? "page" : undefined}
        className={linkCls(pathname === "/blog/" || pathname.startsWith("/blog/"))}
      >
        Blog
      </Link>

      <div
        ref={wrapRef}
        className="relative"
        onPointerEnter={onEnter}
        onPointerLeave={onLeave}
      >
        {/* Trigger button */}
        <button
          type="button"
          onClick={onToolsClick}
          aria-expanded={phone ? undefined : open}
          aria-haspopup={phone ? "dialog" : "menu"}
          aria-controls={open ? "tools-mega-menu" : undefined}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-3 py-2 transition-colors max-md:min-h-11 max-md:bg-white/10 max-md:text-white max-[359px]:px-1.5",
            onDark
              ? cn("hover:bg-white/10 hover:text-white", open ? "bg-white/10 text-white" : "text-white/70")
              : cn("hover:bg-accent hover:text-foreground", open ? "bg-accent text-foreground" : "text-muted-foreground")
          )}
        >
          Tools
          <ChevronDown className={cn("h-4 w-4 transition-transform duration-200 max-[359px]:hidden", open && "rotate-180")} />
        </button>

        {open && (
          <div
            ref={menuRef}
            id="tools-mega-menu"
            role="menu"
            className="ep-fade-in absolute right-0 z-50 mt-1.5 w-[min(96vw,1220px)] max-h-[calc(100vh-72px)] overflow-x-hidden overflow-y-auto rounded-2xl border border-hairline bg-surface shadow-[0_8px_48px_rgba(0,0,0,0.14)]"
          >

            {/* ── Search + Popular ──────────────────────────────────── */}
            <div className="flex items-center gap-4 border-b border-hairline bg-paper px-4 py-3">
              {/* Search */}
              <div className="flex min-w-[220px] max-w-[280px] items-center gap-2.5 rounded-lg border border-hairline bg-surface px-3 py-2 transition-all focus-within:border-brand/40 focus-within:ring-1 focus-within:ring-brand/20">
                <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.75} />
                <input
                  ref={searchRef}
                  value={searchVal}
                  onChange={(e) => setSearchVal(e.target.value)}
                  onKeyDown={handleSearch}
                  placeholder="Search any tool..."
                  className="flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground"
                />
                <span className="shrink-0 rounded border border-hairline bg-paper px-1.5 py-0.5 text-xs font-semibold leading-tight text-muted-foreground">
                  ⌘K
                </span>
              </div>

              {/* Popular */}
              <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
                <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-muted-foreground">
                  <Star className="h-3.5 w-3.5 text-orange-500" strokeWidth={2} />
                  Popular tools
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                  {POPULAR_TOOLS.map((t) => (
                    <Link
                      key={t.href}
                      href={t.href}
                      onClick={close}
                      role="menuitem"
                      className="shrink-0 rounded-full border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-accent"
                    >
                      {t.title}
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {/* ── 5-column tool list ────────────────────────────────── */}
            <div className="grid grid-cols-5 divide-x divide-hairline bg-surface px-2 py-2">
              {MENU_COLUMNS.map((col) => (
                <div key={col.label} className="flex flex-col px-3 py-2">
                  {/* Column header with color accent bar */}
                  <Link
                    href={col.href}
                    onClick={close}
                    role="menuitem"
                    className="mb-2.5 flex items-center gap-2 rounded-md px-1 py-1.5 transition-colors hover:bg-accent/50"
                  >
                    <span className={cn("h-4 w-[3px] shrink-0 rounded-full", col.barCls)} />
                    <col.Icon className={cn("h-3.5 w-3.5 shrink-0", col.tileText)} strokeWidth={1.75} />
                    <span className="text-[12px] font-bold uppercase tracking-[0.09em] text-ink">
                      {col.label}
                    </span>
                  </Link>

                  {/* Tool rows with colored icon tiles */}
                  <div className="flex flex-col gap-0.5">
                    {col.tools.map((t) => (
                      <Link
                        key={t.href}
                        href={t.href}
                        onClick={close}
                        role="menuitem"
                        className="group/item flex items-center gap-2.5 rounded-lg px-1 py-1.5 transition-colors hover:bg-accent/60"
                      >
                        {/* Colored icon tile */}
                        <span className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                          col.tileBg, col.tileText
                        )}>
                          <t.Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </span>

                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] font-semibold leading-tight text-ink">
                            {t.title}
                          </p>
                          <p className="mt-0.5 text-[12px] leading-none text-muted-foreground">
                            {t.tag}
                          </p>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      </Link>
                    ))}
                  </div>

                  {/* View all → */}
                  <Link
                    href={col.viewAllHref}
                    onClick={close}
                    role="menuitem"
                    className={cn("mt-3 flex items-center gap-1 text-xs font-bold hover:underline", col.tileText)}
                  >
                    {col.viewAllLabel}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            </div>

            {/* ── Footer trust strip ────────────────────────────────── */}
            <div className="flex items-center justify-between border-t border-hairline bg-paper px-4 py-3">
              <div className="flex items-center gap-5">
                {FOOTER_SIGNALS.map(({ Icon, label, sub, iconBg, iconText }) => (
                  <span key={label} className="flex items-center gap-2">
                    <span className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                      iconBg, iconText
                    )}>
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </span>
                    <span>
                      <p className="text-[12px] font-bold text-ink">{label}</p>
                      <p className="hidden text-xs leading-tight text-muted-foreground xl:block">{sub}</p>
                    </span>
                  </span>
                ))}
              </div>
              <Link
                href="/tools/"
                onClick={close}
                role="menuitem"
                className="inline-flex items-center gap-1.5 rounded-lg border border-hairline-strong bg-surface px-3.5 py-2 text-[12px] font-bold text-ink shadow-sm transition-colors hover:bg-accent"
              >
                View all {toolCount} tools
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

          </div>
        )}
      </div>
    </nav>
  );
}
