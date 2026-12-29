import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BLOG_POSTS } from "@/lib/blog";
import { isDeindexed } from "@/lib/deindexed";
import { GuideArt } from "@/components/site/art/homeArt";

/**
 * Latest written guides, surfaced on the homepage.
 *
 * The homepage previously linked to zero articles: a visitor (or a reviewer)
 * landing on it saw only tool directories and had no way to discover the
 * written guides, which are the site's original editorial work. This puts the
 * six most recent in front of them and gives the blog a route in from the
 * most-linked page on the site.
 *
 * Ordered by real publication date rather than array position so a newly
 * published guide surfaces without anyone having to reorder the registry.
 */
export function LatestGuides() {
  const posts = BLOG_POSTS.filter((post) => !isDeindexed(`/blog/${post.slug}/`))
    .sort((a, b) => (b.updatedISO ?? b.dateISO).localeCompare(a.updatedISO ?? a.dateISO))
    .slice(0, 6);

  return (
    <section className="rf-band rf-on-white">
      <div className="container">
        <div className="rf-heading rf-with-link rf-guides-head">
          <div>
            <h2>Guides to the rules</h2>
            <p>
              What each authority actually publishes, traced to the notice it came
              from — and what it does not publish, said plainly.
            </p>
          </div>
          <Link href="/blog/" className="rf-link">
            All guides <ArrowRight className="rf-ic rf-arrow" />
          </Link>
        </div>

        <div className="rf-guides">
          {posts.map((post, i) => (
            <Link key={post.slug} href={`/blog/${post.slug}/`} className="rf-guide">
              {i === 0 && (
                <span className="rf-guide-art">
                  <GuideArt />
                </span>
              )}
              <p className="rf-guide-date">
                {post.date} · {post.readMins} min read
              </p>
              <h3>{post.title}</h3>
              <p>{post.excerpt}</p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
