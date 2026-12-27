import Link from "next/link";
import { ShieldCheck, Zap, Lock, BadgeCheck, ArrowRight } from "lucide-react";
import { COUNTRY_SPECS, LAUNCH_ORDER } from "@/lib/countrySpecs";
import { MAKER_PAGES, PASSPORT_COUNTRIES, primaryMakerPath } from "@/lib/makerPages";
import { LISTED_CATALOG } from "@/lib/toolsCatalog";
import { isDeindexed } from "@/lib/deindexed";
import { Wordmark } from "@/components/site/Wordmark";
import { LogoMark } from "@/components/site/LogoMark";

/* Only link countries that have a generated maker page (MAKER_PAGES drives
   generateStaticParams). Some launch countries have spec data but no page yet,
   so linking them straight from LAUNCH_ORDER would produce 404s. Makers taken
   out of the index are left out too: the footer is on every page, so it must
   not lead a visitor or reviewer to a page we hid as thin. */
const MAKER_COUNTRY_IDS = new Set(MAKER_PAGES.map((m) => m.countryId));
const FOOTER_COUNTRY_IDS = LAUNCH_ORDER.filter(
  (id) => MAKER_COUNTRY_IDS.has(id) && !isDeindexed(primaryMakerPath(id))
);

/* ── Link groups ──────────────────────────────────────────────────────────
   The footer is a crawlable internal-link sitemap (every country + every ready
   tool gets a link → link-equity to all landing pages). Styles are
   in app/refined/footer.css: three columns of links on laptops, one group
   under another on narrower screens. */

interface FooterLink { href: string; label: string }
interface LinkGroup {
  label: string;
  /** Where "View all" goes: the group's section on /tools/. */
  viewAllHref: string;
  viewAllLabel: string;
  links: FooterLink[];
}

const COUNTRY_LINKS: FooterLink[] = FOOTER_COUNTRY_IDS.map((id) => ({
  href: primaryMakerPath(id),
  label: `${COUNTRY_SPECS[id].label} ${
    (PASSPORT_COUNTRIES as readonly string[]).includes(id) ? "passport" : "visa"
  } photo`,
}));

const LINK_GROUPS: LinkGroup[] = [
  {
    label: "Passport & Visa",
    viewAllHref: "/visa-photo/",
    viewAllLabel: "All countries",
    links: [
      { href: "/passport-photo/", label: "Passport photo maker" },
      { href: "/visa-photo/",     label: "Visa photo maker"     },
      ...COUNTRY_LINKS,
    ],
  },
  // A group with one tool isn't worth a column on every page; /tools/ lists it.
  ...LISTED_CATALOG.filter((group) => group.tools.length > 1).map((group): LinkGroup => ({
    label: group.group,
    viewAllHref: `/tools/#${group.slug}`,
    viewAllLabel: "View all",
    links: group.tools.map((t) => ({ href: `/tools/${t.slug}/`, label: t.title })),
  })),
];

/* Trust signals, as in the header mega-menu's footer strip.
   Claims are about files only: pages with ads run Google's ad cookies
   (app/privacy/page.tsx), so no blanket privacy or no-data-stored claim. */
const TRUST_SIGNALS = [
  { Icon: ShieldCheck, label: "Your files stay with you", sub: "Files never leave your device" },
  { Icon: Zap,         label: "Browser Processing",   sub: "No uploads, no waiting"        },
  { Icon: Lock,        label: "No sign-up",            sub: "No account to create"          },
  { Icon: BadgeCheck,  label: "Checked for measurable requirements", sub: "Against published requirements" },
] as const;

/**
 * Rich navy footer = a crawlable internal-link sitemap (every country + tool),
 * styled to match the navy header so the page is intentionally framed top and
 * bottom. Light text on navy, gold accents + gold top rule.
 */
export function Footer() {
  return (
    <footer className="rf-foot">
      <div className="container">
        {/* ── Brand + trust signals ─────────────────────────────────────── */}
        <div className="rf-foot-top">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5">
              <LogoMark className="h-9 w-9" onDark />
              <Wordmark className="text-[20px]" tone="light" />
            </Link>
            <p>
              Free passport &amp; visa photos and everyday photo, signature
              &amp; document tools, made in your browser.
            </p>
          </div>

          <div className="rf-foot-trust">
            {TRUST_SIGNALS.map(({ Icon, label, sub }) => (
              <div key={label}>
                <Icon className="rf-foot-ic" />
                <div>
                  <p>{label}</p>
                  <p>{sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Link groups (sitemap) ─────────────────────────────────────── */}
        <div className="rf-foot-cols">
          {LINK_GROUPS.map((group) => (
            <section key={group.label}>
              <div className="rf-foot-head">
                <h3>{group.label}</h3>
                <span>{group.links.length}</span>
                <Link href={group.viewAllHref}>
                  {group.viewAllLabel}
                  <ArrowRight className="rf-foot-ic rf-foot-arrow" />
                </Link>
              </div>
              <ul>
                {group.links.map((l) => (
                  <li key={l.href + l.label}>
                    <Link href={l.href}>{l.label}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* ── Bottom bar ────────────────────────────────────────────────── */}
        <div className="rf-foot-end">
          <div>
            <p>
              © {new Date().getFullYear()} easyPhoto. Processed in your browser, never uploaded.
              Always verify against official requirements before submitting.
            </p>
            <p>
              easyPhoto is an independent service, not affiliated with any government
              department, exam board, passport office or embassy.
            </p>
          </div>
          <nav>
            <Link href="/blog/">Blog</Link>
            <Link href="/about/">About</Link>
            <Link href="/authors/jaspal-kumar/">Author</Link>
            <Link href="/editorial-policy/">Editorial policy</Link>
            <Link href="/corrections-policy/">Corrections</Link>
            <Link href="/source-methodology/">Sources</Link>
            <Link href="/how-photo-checking-works/">How checking works</Link>
            <Link href="/contact/">Contact</Link>
            <Link href="/privacy/">Privacy</Link>
            <Link href="/terms/">Terms</Link>
            <Link href="/disclaimer/">Disclaimer</Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
