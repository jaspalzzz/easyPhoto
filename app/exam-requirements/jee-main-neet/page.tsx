import Link from "next/link";
import { absoluteUrl, pageMetadata } from "@/lib/seo";
import { AUTHOR } from "@/lib/author";
import { JEE_BULLETIN, JEE_NEET_PAGE } from "@/lib/jeeNeetPage";
import { breadcrumbSchema, faqSchema, softwareApplicationSchema, webPageSchema, type Crumb } from "@/lib/schema";
import { JsonLd } from "@/components/seo/JsonLd";
import { AuthorAvatar } from "@/components/blog/AuthorAvatar";
import { AdSlot } from "@/components/site/AdSlot";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { Faq } from "@/components/site/Faq";
import { SideAdFrame } from "@/components/site/SideAdFrame";
import { SpecificationProvenance } from "@/components/site/SpecificationProvenance";
import { JEE_NEET_FAQ, JeeNeetGuide } from "@/components/site/exam/JeeNeetGuide";

const { path, updated, checkedOn } = JEE_NEET_PAGE;
const H1 = "JEE Main and NEET Photo & Signature Size";
const DESCRIPTION =
  "JEE Main 2027 and NEET UG: photo 10–200 KB, signature 10–100 KB, both JPG; certificates 50–300 KB PDF. " +
  "Resize yours here. NTA's bulletins are linked.";

export const metadata = pageMetadata({
  title: "JEE Main & NEET Photo and Signature Size in KB",
  description: DESCRIPTION,
  path,
});

const crumbs: Crumb[] = [
  { name: "Home", path: "/" },
  { name: "Exam Requirements", path: "/exam-requirements/" },
  { name: JEE_NEET_PAGE.name, path },
];

export default function Page() {
  return (
    <SideAdFrame>
      <div className="container max-w-4xl space-y-8 py-10">
        <JsonLd
          schema={[
            breadcrumbSchema(crumbs),
            webPageSchema({
              name: H1,
              description: DESCRIPTION,
              url: path,
              dateModified: updated,
              author: { name: AUTHOR.name, url: absoluteUrl(AUTHOR.url) },
            }),
            softwareApplicationSchema({
              name: "JEE Main and NEET Photo & Signature Resizer",
              description: "Free browser-based resizer for the JEE Main and NEET photo and signature.",
              url: path,
              dateModified: updated,
            }),
            faqSchema(JEE_NEET_FAQ),
          ]}
        />
        <Breadcrumbs crumbs={crumbs} />

        <header className="space-y-3 border-b border-hairline pb-7">
          <h1 className="text-3xl font-semibold tracking-tightest sm:text-[36px]">{H1}</h1>
          <div className="flex items-center gap-2">
            <AuthorAvatar src={AUTHOR.photo} name={AUTHOR.name} className="h-6 w-6" />
            <p className="text-xs text-ink-soft">
              Reviewed by{" "}
              <Link href={AUTHOR.url} className="font-medium text-ink hover:text-brand hover:underline">
                {AUTHOR.name}
              </Link>
              , {AUTHOR.byline}
            </p>
          </div>
          <SpecificationProvenance
            verified
            verifiedOn={checkedOn}
            sourceUrl={JEE_BULLETIN.url}
            sourceLabel={JEE_BULLETIN.label}
          />
          <p className="max-w-2xl text-sm leading-relaxed text-ink">
            For NEET, the figures come from the 2026 bulletin, the latest one NTA has published.
          </p>
        </header>

        <AdSlot placement="exam-top" className="!my-0" />

        <JeeNeetGuide />

        <AdSlot placement="exam-mid" className="!my-0" />

        <section>
          <Faq items={JEE_NEET_FAQ} noSchema />
        </section>

        <p className="text-sm text-muted-foreground">
          Applying for something else?{" "}
          <Link href="/exam-requirements/" className="font-medium text-brand hover:underline">
            See every exam and form we cover
          </Link>
          .
        </p>
      </div>
    </SideAdFrame>
  );
}
