import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getPost, relatedPosts } from "@/lib/blog";
import { AuthorAvatar } from "@/components/blog/AuthorAvatar";
import { ReadingProgress } from "@/components/blog/ReadingProgress";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbSchema, faqSchema, ORG_ID, AUTHOR_ID, type Crumb } from "@/lib/schema";
import type { FaqItem } from "@/components/site/Faq";
import { absoluteUrl } from "@/lib/seo";
import { AUTHOR } from "@/lib/author";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { AdSlot } from "@/components/site/AdSlot";
import { SideAdFrame } from "@/components/site/SideAdFrame";
import { ArticleWithAds } from "@/components/blog/ArticleWithAds";

/** Shared chrome + Article schema for a blog post. */
export function BlogPostLayout({
  slug,
  children,
  ctaHref = "/passport-photo/",
  ctaLabel = "Open the photo maker",
  faqItems,
}: {
  slug: string;
  children: React.ReactNode;
  ctaHref?: string;
  ctaLabel?: string;
  /** When provided, emits FAQPage inside the post's @graph and suppresses the
   *  orphaned standalone <script> from the inline <Faq noSchema> component. */
  faqItems?: FaqItem[];
}) {
  const post = getPost(slug);
  if (!post) notFound();
  const url = `/blog/${post.slug}/`;
  // Same-topic posts first (falls back to array order to fill the 2 slots).
  const more = relatedPosts(slug, 2);

  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    { name: "Blog", path: "/blog/" },
    { name: post.title, path: url },
  ];

  return (
    <>
      <ReadingProgress />
      <SideAdFrame width="2xl" placement="article-side">
        <div className="container max-w-2xl py-12">
          <JsonLd
            schema={[
              breadcrumbSchema(crumbs),
              {
                "@type": "BlogPosting",
                headline: post.title,
                description: post.description,
                datePublished: post.dateISO,
                dateModified: post.updatedISO ?? post.dateISO,
                inLanguage: "en-IN",
                mainEntityOfPage: absoluteUrl(url),
                image: {
                  "@type": "ImageObject",
                  url: absoluteUrl(`/blog/${post.slug}/opengraph-image`),
                  width: 1200,
                  height: 630,
                },
                author: {
                  "@type": "Person",
                  "@id": AUTHOR_ID,
                  name: AUTHOR.name,
                  url: absoluteUrl(AUTHOR.url),
                  sameAs: AUTHOR.sameAs,
                  ...(AUTHOR.photo ? { image: absoluteUrl(AUTHOR.photo) } : {}),
                  jobTitle: AUTHOR.title,
                  knowsAbout: AUTHOR.knowsAbout,
                  worksFor: { "@id": ORG_ID },
                },
                publisher: { "@id": ORG_ID },
              },
              // FAQPage emitted here (not as a standalone <script>) when the
              // caller passes faqItems — prevents the orphaned schema fragment
              // that results from the inline <Faq> component's own JSON-LD.
              ...(faqItems && faqItems.length > 0 ? [faqSchema(faqItems)] : []),
            ]}
          />

          <Breadcrumbs crumbs={crumbs} />

          <header className="mt-6 space-y-5 border-b border-hairline pb-7">
            <p className="eyebrow text-brand">
              <time dateTime={post.dateISO}>{post.date}</time> · {post.readMins} min read
            </p>
            <h1 className="text-[30px] font-semibold leading-[1.12] tracking-tight text-ink sm:text-[36px]">
              {post.title}
            </h1>
            {/* Byline — named author (E-E-A-T "Who"), links to their profile. */}
            <div className="flex items-center gap-3 pt-1">
              <AuthorAvatar src={AUTHOR.photo} name={AUTHOR.name} className="h-10 w-10" />
              <div className="text-sm leading-tight">
                <Link
                  href={AUTHOR.url}
                  className="font-semibold text-ink hover:text-brand hover:underline"
                >
                  {AUTHOR.name}
                </Link>
                <p className="text-xs text-muted-foreground">{AUTHOR.title}</p>
              </div>
            </div>
          </header>

          {/* Prose: 17px, generous line-height, high-contrast ink, a "lead" first
              paragraph — all tuned for readability and reading completion. */}
          <article
            className="mt-9 text-[18px] leading-[1.75] text-ink-soft
              [&>p:first-of-type]:text-[20px] [&>p:first-of-type]:leading-relaxed [&>p:first-of-type]:text-ink-soft
              [&_a]:font-medium [&_a]:text-brand [&_a]:underline [&_a]:decoration-brand/30 [&_a]:underline-offset-2 [&_a:hover]:decoration-brand
              [&_h2]:mb-2 [&_h2]:mt-11 [&_h2]:text-[24px] [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-ink
              [&_li]:ml-1 [&_p]:mt-5 [&_strong]:font-semibold [&_strong]:text-ink
              [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5
              [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto"
          >
            <ArticleWithAds>{children}</ArticleWithAds>
          </article>

          <AdSlot placement="article-end" />

          {/* About the author — named-person E-E-A-T card with profile link. */}
          <aside className="mt-12 flex items-start gap-4 rounded-xl border border-hairline bg-card p-5">
            <AuthorAvatar src={AUTHOR.photo} name={AUTHOR.name} className="h-12 w-12" />
            <div className="text-sm leading-relaxed">
              <p className="eyebrow mb-1 text-ink-soft">About the author</p>
              <Link
                href={AUTHOR.url}
                className="font-semibold text-ink hover:text-brand hover:underline"
              >
                {AUTHOR.name}
              </Link>
              <span className="text-muted-foreground"> · {AUTHOR.title}</span>
              <p className="mt-1.5 text-ink-soft">{AUTHOR.bio}</p>
            </div>
          </aside>

          {/* Sources note — only on posts that quote official requirements, so
              a lifestyle or how-to post doesn't carry a promise it has no use for. */}
          {post.citesOfficialSources && (
            <aside className="mt-12 rounded-xl border border-hairline bg-accent/5 p-5 text-sm leading-relaxed text-ink-soft">
              <p className="font-semibold text-ink">Where these figures come from</p>
              <p className="mt-2">
                Each size or rule quoted above links to the official notice or
                portal page it comes from. Authorities change them between cycles,
                so open that link before you submit. Spotted something out of date?{" "}
                <Link href="/contact/" className="font-medium text-brand underline">
                  Tell us
                </Link>{" "}
                and we&apos;ll correct it.
              </p>
            </aside>
          )}

          {/* Closing CTA — the sentence is written for each post in lib/blog.ts. */}
          <div className="mt-12 flex flex-col items-start gap-3 rounded-xl border border-brand/25 bg-brand-soft/20 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-ink">{post.ctaText}</p>
            <Link
              href={ctaHref}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-cta px-4 py-2.5 text-sm font-semibold text-cta-foreground transition-colors hover:bg-[hsl(22_89%_46%)]"
            >
              {ctaLabel} <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </Link>
          </div>

          {/* Keep reading — reduce bounce */}
          {more.length > 0 && (
            <section className="mt-12 border-t border-hairline pt-8">
              <h2 className="eyebrow mb-4 text-ink-soft">Keep reading</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {more.map((p) => (
                  <Link
                    key={p.slug}
                    href={`/blog/${p.slug}/`}
                    className="ep-card group block p-5"
                  >
                    <p className="spec normal-case tracking-[0.06em]">
                      {p.readMins} min read
                    </p>
                    <h3 className="mt-1.5 flex items-start gap-1 text-[15px] font-semibold leading-snug tracking-tight text-ink">
                      {p.title}
                      <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 -translate-x-1 text-ink-faint opacity-0 transition-all group-hover:translate-x-0 group-hover:text-brand group-hover:opacity-100" strokeWidth={1.75} />
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {p.excerpt}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </SideAdFrame>
    </>
  );
}
