import { ArrowRight, ShieldCheck } from "lucide-react";
import { relatedTools, getTool, categoryOf, toolColorCategory } from "@/lib/toolsCatalog";
import { ToolIconTile } from "@/components/site/ToolIcon";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { JsonLd } from "@/components/seo/JsonLd";
import { Faq, type FaqItem } from "@/components/site/Faq";
import { breadcrumbSchema, faqSchema, softwareApplicationSchema, type Crumb } from "@/lib/schema";
import { isDeindexed } from "@/lib/deindexed";
import { TrackedLink } from "@/components/site/TrackedLink";
import { hasToolDepth, ToolDepth } from "@/components/tools/ToolDepth";
import { SupportCard } from "@/components/site/SupportCard";
import { AdSlot } from "@/components/site/AdSlot";
import { SideAdFrame } from "@/components/site/SideAdFrame";
import { AUTHOR } from "@/lib/author";

/** Shared chrome for a tool page: breadcrumb, heading, body, related links. */
export function ToolPage({
  title,
  blurb,
  slug,
  path,
  children,
  footnote,
  faqItems,
  breadcrumbs: breadcrumbsProp,
  wide = false,
  dateModified,
  hero,
  heroLeftBelow,
  aside,
  inlineResultAd = false,
  inlineContentAd = false,
  phoneToolFirst = false,
  variant,
  relatedArt,
}: {
  title: string;
  blurb: string;
  /** Catalog slug — enables related cross-links + structured data. */
  slug?: string;
  /** Canonical route path, e.g. "/exam-requirements/ssc/". If provided, schemas are generated. */
  path?: string;
  children: React.ReactNode;
  footnote?: string;
  /** Optional on-page FAQ (also emits FAQPage JSON-LD). */
  faqItems?: FaqItem[];
  /** Explicit breadcrumb chain override. When provided, replaces the auto-built crumbs. */
  breadcrumbs?: Crumb[];
  /** Wider container for content-heavy tools (e.g. the exam picker grid). */
  wide?: boolean;
  /** ISO date the underlying spec was verified — emitted as schema dateModified. */
  dateModified?: string;
  /** Optional hero visual rendered beside the heading (2-col). Decorative. */
  hero?: React.ReactNode;
  /** Optional content rendered in the heading column, below the blurb (e.g. a search). */
  heroLeftBelow?: React.ReactNode;
  /** Optional sidebar rendered to the right of the tool body on desktop. */
  aside?: React.ReactNode;
  /**
   * The page places <AdSlot placement="tool-result" /> itself, right after the
   * tool, because its own guide text follows the tool inside `children`.
   * Otherwise the result ad goes after `children`.
   */
  inlineResultAd?: boolean;
  /**
   * The tool places <AdSlot placement="tool-content" /> itself (the Exam Kit,
   * between groups of its long exam picker), so the page does not put one
   * after its guide.
   */
  inlineContentAd?: boolean;
  /**
   * Phones only: show the tool before the top banner. Only the visual order
   * changes (CSS order below md); the HTML order stays the same. Opt-in per
   * page so each page's effect can be measured (docs/plan-500k-2027.md §2a).
   */
  phoneToolFirst?: boolean;
  /**
   * Style only: the redesigned KB resizer's look. Needs app/refined/base.css
   * and resizer.css, and an `.rf-resizer` wrapper around this component. It
   * does not draw `hero`, `heroLeftBelow`, `aside` or `dateModified`'s byline,
   * which that page doesn't use. Left out, the page looks as it always has.
   */
  variant?: "refined";
  /** Drawings for the related tools, by catalog slug. Used by the refined look only. */
  relatedArt?: Record<string, React.ReactNode>;
}) {
  const refined = variant === "refined";
  const related = slug ? relatedTools(slug) : [];
  // With phoneToolFirst the top banner lands right above ToolDepth on phones.
  // A tool with no ToolDepth text would then show two ads with nothing between
  // them (32 px apart on resize-kb), so its content ad follows Related tools.
  const contentAdAfterRelated = phoneToolFirst && !hasToolDepth(slug) && related.length > 0;
  const entry = slug ? getTool(slug) : undefined;
  const category = slug ? categoryOf(slug) : undefined;

  const urlPath = path || (slug ? `/tools/${slug}/` : undefined);
  const autoCrumbs: Crumb[] = [{ name: "Home", path: "/" }];
  if (urlPath) {
    if (urlPath.startsWith("/tools/") && urlPath !== "/tools/") {
      autoCrumbs.push({ name: "Tools", path: "/tools/" });
      // Skip a category hub that has left the index. The five hubs are thin
      // navigation pages and were deindexed, but they are the breadcrumb parent
      // of the tools that stayed — which left 14 indexed pages publishing a
      // hierarchy that terminates at a page Google is told to drop. The visible
      // trail and the schema both step straight from Tools to the tool.
      if (category && !isDeindexed(`/tools/${category.slug}/`)) {
        autoCrumbs.push({ name: category.group, path: `/tools/${category.slug}/` });
      }
    }
    autoCrumbs.push({ name: title, path: urlPath });
  }
  const crumbs = breadcrumbsProp ?? autoCrumbs;
  // Analytics label for the support card: the catalog slug, else the page's
  // own path segment (e.g. a Hinglish landing with no catalog entry).
  const supportTool = slug ?? urlPath?.split("/").filter(Boolean).pop();

  const headerInner = refined ? (
    <header className="rf-tool-head">
      <div>
        {category && <p className="rf-kicker">{category.group}</p>}
        <h1>{title}</h1>
        <p>{blurb}</p>
      </div>
      <p className="rf-tool-assure">
        <ShieldCheck className="rf-ic" />
        <span>Files never uploaded</span>
        <span aria-hidden>·</span>
        <span>No sign-up</span>
        <span aria-hidden>·</span>
        <span>No watermark</span>
      </p>
    </header>
  ) : (
    <header className="flex items-start gap-4">
      {entry && (
        <ToolIconTile
          name={entry.icon}
          category={slug ? toolColorCategory(slug) : "photo"}
          className="hidden shrink-0 sm:flex"
        />
      )}
      <div className="min-w-0">
        <div className="space-y-2">
          {category && (
            <span className="eyebrow block text-[#7a5c06] dark:text-cta">{category.group}</span>
          )}
          <h1 className="text-[30px] font-semibold leading-tight tracking-tight text-ink sm:text-[30px]">
            {title}
          </h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground">{blurb}</p>
          {/* Visible trust signals, up where the visitor decides whether to use
              the tool. Previously this promise lived only in the meta
              description and a footnote at the very bottom of the page. */}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-ink-soft">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={1.75} />
            <span>Files never uploaded</span>
            <span aria-hidden className="text-ink-faint">·</span>
            <span>No sign-up</span>
            <span aria-hidden className="text-ink-faint">·</span>
            <span>No watermark</span>
          </p>
          {dateModified && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[12px] font-bold text-brand">JK</span>
              <span>{AUTHOR.name}, {AUTHOR.byline}</span>
            </p>
          )}
        </div>
        {heroLeftBelow}
      </div>
    </header>
  );

  const maxW = aside ? "max-w-6xl" : wide ? "max-w-5xl" : "max-w-3xl";

  const page = (
      <div className={refined ? "container rf-tool-main" : `container pb-10 pt-4 ${maxW}`}>
        {urlPath && (
          <JsonLd
            schema={[
              breadcrumbSchema(crumbs),
              softwareApplicationSchema({
                name: title,
                description: blurb,
                url: urlPath,
                category: "MultimediaApplication",
                dateModified,
              }),
              ...(faqItems && faqItems.length > 0 ? [faqSchema(faqItems)] : []),
            ]}
          />
        )}
        <Breadcrumbs crumbs={crumbs} variant={variant} />

        {refined ? (
          headerInner
        ) : hero ? (
          <div className="mt-4 grid items-center gap-8 lg:grid-cols-2">
            {headerInner}
            <div className="min-w-0">{hero}</div>
          </div>
        ) : (
          <div className="mt-4">{headerInner}</div>
        )}

        {/* Above the tool: in view while the visitor uploads and adjusts. A
            fixed-size banner, so the tool stays on the first screen. */}
        {/* phoneToolFirst: on phones the banner follows the tool and its guide
            text, so the upload box starts higher (611 px → 467 px on
            /tools/photo-with-name-date/ at 390 × 844, 9 Dec 2026; the bottom
            anchor ad, when shown, still covers most of it until closed). The
            margin keeps the banner ≥ 48 px from anything above it. */}
        {/* The tool starts 48 px below the banner (it was 24 px, so the
            banner's edge sat 24 px from the upload box, MakeAdsenseTool,
            9 Dec 2026). With phoneToolFirst the banner follows the tool on
            phones, so the tool keeps its smaller top margin there. */}
        <div className={phoneToolFirst ? "max-md:flex max-md:flex-col" : undefined}>
        <AdSlot
          placement="tool-top"
          className={phoneToolFirst ? "mb-0 mt-6 max-md:order-2 max-md:!mt-12" : "mb-0 mt-6"}
        />

        {aside ? (
          <div className={`grid grid-cols-1 gap-8 lg:grid-cols-[1fr_300px] ${phoneToolFirst ? "mt-8 max-md:order-1 md:mt-12" : "mt-12"}`}>
            <div className="min-w-0">
              {children}
              <SupportCard tool={supportTool} />
            </div>
            <aside>{aside}</aside>
          </div>
        ) : (
          <div className={phoneToolFirst ? "mt-6 max-md:order-1 md:mt-12" : "mt-12"}>
            {children}
            <SupportCard tool={supportTool} />
          </div>
        )}
        </div>

        {/* Below the tool and its result, never inside it (components/site/AdSlot). */}
        {!inlineResultAd && <AdSlot placement="tool-result" />}

        <ToolDepth slug={slug} />

        {!inlineContentAd && !contentAdAfterRelated && <AdSlot placement="tool-content" />}

        {/* The privacy promise is made once, in the header. A footnote is only
            for a page-specific note (e.g. a first-run download). */}
        {footnote && (
          <p className="mt-4 text-xs text-muted-foreground">{footnote}</p>
        )}

        {related.length > 0 && refined && (
          <section className="rf-related">
            <h2>Related tools</h2>
            <div>
              {related.map((t) => (
                <TrackedLink
                  key={t.slug}
                  href={`/tools/${t.slug}/`}
                  event={{ name: "related_tool_click", from: slug!, to: t.slug }}
                >
                  <span className="rf-task-art">{relatedArt?.[t.slug]}</span>
                  <span>{t.title}</span>
                  <ArrowRight className="rf-ic rf-arrow" />
                </TrackedLink>
              ))}
            </div>
          </section>
        )}

        {related.length > 0 && !refined && (
          <section className="mt-12">
            <h2 className="eyebrow mb-4">Related tools</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {related.map((t) => (
                <TrackedLink
                  key={t.slug}
                  href={`/tools/${t.slug}/`}
                  event={{ name: "related_tool_click", from: slug!, to: t.slug }}
                  className="ep-card support group flex items-center gap-3 p-4"
                >
                  <ToolIconTile name={t.icon} category={toolColorCategory(t.slug)} size="sm" />
                  <span className="text-sm font-semibold leading-tight text-ink">
                    {t.title}
                  </span>
                  <ArrowRight className="ml-auto h-3.5 w-3.5 shrink-0 text-ink-faint opacity-0 transition-opacity group-hover:text-brand group-hover:opacity-100" strokeWidth={1.75} />
                </TrackedLink>
              ))}
            </div>
          </section>
        )}

        {!inlineContentAd && contentAdAfterRelated && (
          <AdSlot placement="tool-content" className="mb-0 !mt-12" />
        )}

        {faqItems && faqItems.length > 0 &&
          (refined ? (
            <Faq items={faqItems} noSchema variant="refined" />
          ) : (
            <section className="mt-12">
              <Faq items={faqItems} noSchema />
            </section>
          ))}

        {/* No site-wide "more tools" card block here: the same six cards on every
            tool page were the most repeated text on the site (1 Nov 2026 review).
            Related tools above and the header menu cover onward navigation. */}
      </div>
  );

  // Side units beside the column on wide screens (components/site/SideAdFrame).
  // A page with an aside is already wide (max-w-6xl) and has no room for them.
  if (aside) return page;
  return <SideAdFrame>{page}</SideAdFrame>;
}
