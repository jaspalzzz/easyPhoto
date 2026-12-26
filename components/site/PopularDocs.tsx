import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Flag } from "@/components/site/Flag";
import {
  AadhaarDocArt,
  LicenceDocArt,
  OciDocArt,
  PanDocArt,
  VoterDocArt,
} from "@/components/site/art/docArt";
import { COUNTRY_SPECS, LAUNCH_ORDER } from "@/lib/countrySpecs";
import { MAKER_PAGES, primaryMakerPath } from "@/lib/makerPages";
import { isDeindexed } from "@/lib/deindexed";

/* ── Popular Countries ─────────────────────────────────────────────────
   4 headline markets get full rows; every other launch country is
   linked as a small flag below ("long-tail" SEO links, kept but
   de-emphasised). All routes resolve via primaryMakerPath — the same helper
   the footer uses — so the URLs always match the real maker pages. */
const HERO_COUNTRIES = [
  // India keeps its canonical hub page (/passport-photo/); the rest use the
  // maker route that primaryMakerPath / the footer already point to.
  { id: "india",  name: "India",  sub: "Passport · Visa · ID", href: "/passport-photo/"        },
  { id: "us",     name: "USA",    sub: "Passport · Visa",      href: primaryMakerPath("us")     },
  { id: "uk",     name: "UK",     sub: "Passport · Visa",      href: primaryMakerPath("uk")     },
  { id: "canada", name: "Canada", sub: "Passport · Visa",      href: "/canada-passport-photo/" },
];

const HERO_IDS = new Set(HERO_COUNTRIES.map((c) => c.id));

/* Only countries that actually have a generated maker page can be linked —
   MAKER_PAGES is the source of truth (it drives generateStaticParams). A few
   launch countries (e.g. the Gulf states) have spec data but no maker page yet,
   so primaryMakerPath would otherwise resolve to a 404. */
const MAKER_COUNTRY_IDS = new Set(MAKER_PAGES.map((m) => m.countryId));

// Remaining launch countries → small flag links (long-tail discovery + SEO).
// Makers taken out of the index stay off the homepage, like the footer.
const MORE_COUNTRIES = LAUNCH_ORDER.filter(
  (id) => !HERO_IDS.has(id) && MAKER_COUNTRY_IDS.has(id) && !isDeindexed(primaryMakerPath(id))
)
  .map((id) => ({
    id,
    label: COUNTRY_SPECS[id]?.label ?? id,
    href: primaryMakerPath(id),
  }))
  .filter((c) => Boolean(c.label));

// Identity documents. The second line says what the page
// helps with, never the authority's name: an authority label beside our link
// reads as if the department stands behind the tool.
const ID_DOCS = [
  { label: "Aadhaar Card",    sub: "How to change the photo", href: "/aadhaar-photo/",                       Art: AadhaarDocArt },
  { label: "PAN Card",        sub: "Photo & signature sizes",  href: "/exam-requirements/pan/",               Art: PanDocArt     },
  { label: "OCI Card",        sub: "Photo & signature upload", href: "/exam-requirements/oci/",               Art: OciDocArt     },
  { label: "Driving Licence", sub: "Sarathi upload sizes",     href: "/exam-requirements/driving-licence/",   Art: LicenceDocArt },
  { label: "Voter ID Card",   sub: "Form 6 photo",             href: "/exam-requirements/voter-id/",          Art: VoterDocArt   },
];

const POPULAR_EXAMS = [
  { label: "SSC",          sub: "CGL, CHSL, MTS",        href: "/exam-requirements/ssc/"       },
  { label: "UPSC",         sub: "Civil Services",        href: "/exam-requirements/upsc/"      },
  { label: "Railway RRB",  sub: "NTPC, Group D",         href: "/exam-requirements/rrb/"       },
  { label: "IBPS Banking", sub: "PO, Clerk, SO",         href: "/exam-requirements/ibps/"      },
  { label: "CSIR-NET",     sub: "NTA, CSIR-UGC NET",     href: "/exam-requirements/csir-net/"  },
  { label: "UP Police",    sub: "Police recruitment",    href: "/exam-requirements/up-police/" },
];

export function PopularDocs() {
  return (
    <section className="rf-band rf-on-paper">
      <div className="container">
        <div className="rf-lists">

          {/* Popular Countries — 4 rows + the other countries as small flags */}
          <div className="rf-list-col">
            <div className="rf-list-head">
              <h2>Popular Countries</h2>
            </div>
            <Link href="/visa-photo/" className="rf-link rf-from-sm">
              View all countries <ArrowRight className="rf-ic rf-arrow" />
            </Link>
            <div className="rf-list">
              {HERO_COUNTRIES.map(({ id, name, sub, href }) => (
                <Link key={href} href={href} className="rf-row">
                  <span className="rf-row-flag">
                    <Flag country={id} />
                  </span>
                  <div className="rf-row-text">
                    <p>{name}</p>
                    <p>{sub}</p>
                  </div>
                  <span className="rf-link">
                    Make photo <ArrowRight className="rf-ic rf-arrow" />
                  </span>
                </Link>
              ))}
            </div>

            <p className="rf-kicker">More countries</p>
            <div className="rf-more">
              {MORE_COUNTRIES.map(({ id, label, href }) => (
                <Link key={href} href={href}>
                  <Flag country={id} />
                  {label}
                </Link>
              ))}
            </div>
          </div>

          {/* Popular Documents — identity documents */}
          <div className="rf-list-col">
            <div className="rf-list-head">
              <h2>Popular Documents</h2>
              <p>ID &amp; Other Documents</p>
            </div>
            <div className="rf-list">
              {ID_DOCS.map(({ label, sub, href, Art }) => (
                <Link key={href + label} href={href} className="rf-row">
                  <Art />
                  <div className="rf-row-text">
                    <p>{label}</p>
                    <p>{sub}</p>
                  </div>
                  <ArrowRight className="rf-ic rf-arrow" />
                </Link>
              ))}
            </div>
            <Link href="/passport-photo/" className="rf-link">
              View all documents <ArrowRight className="rf-ic rf-arrow" />
            </Link>
          </div>

          {/* Popular Exams */}
          <div className="rf-list-col">
            <div className="rf-list-head">
              <h2>Popular Exams</h2>
            </div>
            <div className="rf-list rf-exams">
              {POPULAR_EXAMS.map((exam) => (
                <Link key={exam.href + exam.label} href={exam.href} className="rf-row">
                  <div className="rf-row-text">
                    <p>{exam.label}</p>
                    <p>{exam.sub}</p>
                  </div>
                  <ArrowRight className="rf-ic rf-arrow" />
                </Link>
              ))}
            </div>
            <Link href="/tools/exam-package/" className="rf-link">
              View all exams <ArrowRight className="rf-ic rf-arrow" />
            </Link>
          </div>

        </div>
      </div>
    </section>
  );
}
