import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { ToolPage } from "@/components/tools/ToolPage";
import { PdfCompressTool } from "@/components/tools/PdfCompressTool";
import { getTool } from "@/lib/toolsCatalog";
import { PDF_COMPRESS_FAQ } from "@/lib/faqs";
import { JEE_MAIN_2027_BULLETIN } from "@/lib/jeeMainBulletin";

const tool = getTool("pdf-compress")!;

export const metadata = pageMetadata({
  title: "Compress a PDF to Your Form's KB Limit",
  description:
    "Type the KB limit your form gives and make your PDF fit it. Each result shows its size, " +
    "and tells you when small print may be hard to read.",
  path: `/tools/${tool.slug}/`,
});

export default function Page() {
  return (
    <ToolPage
      title="Compress a PDF to your form's KB limit"
      slug={tool.slug}
      blurb="For a marksheet, certificate or ID that a form refuses because the PDF is too big. Type the limit and get a PDF under it."
      faqItems={PDF_COMPRESS_FAQ}
    >
      <PdfCompressTool targetFromUrl />

      <section className="mt-10 max-w-2xl space-y-3 border-t border-hairline pt-8 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-lg font-semibold text-ink">Make the PDF fit, and keep it readable</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Choose the PDF, then pick the limit printed beside the form&apos;s upload button, or type it.</li>
          <li>Tap Compress. If photos inside the PDF are what make it big, only those are made smaller.</li>
          <li>
            If that isn&apos;t enough, every page is saved as a picture. The tool says so, and warns you if
            small print may be hard to read.
          </li>
          <li>Open the new PDF and zoom in on the name, dates and roll number before you upload it.</li>
        </ol>

        <h3 className="pt-2 font-semibold text-ink">When the print looks blurry, try black and white</h3>
        <p>
          A black-and-white page stores much less for each dot, so print can stay sharper in the same
          KB. When a result is hard to read, the tool offers to make this copy. We tried both on
          19 December 2026, with pages made on a computer for testing:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-hairline text-ink">
                <th scope="col" className="py-2 pr-3 font-semibold">Our test file</th>
                <th scope="col" className="py-2 pr-3 font-semibold">In colour</th>
                <th scope="col" className="py-2 font-semibold">In black and white</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-hairline">
                <th scope="row" className="py-2 pr-3 font-normal">3 test marksheets with camera-like grain, 3.55 MB, under 100 KB</th>
                <td className="py-2 pr-3">Small print blurred</td>
                <td className="py-2">Small print clear</td>
              </tr>
              <tr className="border-b border-hairline">
                <th scope="row" className="py-2 pr-3 font-normal">6 typed pages, 377 KB, under 300 KB</th>
                <td className="py-2 pr-3">Small print blurred</td>
                <td className="py-2">Small print clear</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          Don&apos;t use it if the form wants a colour scan, or if the page has a photo, a pale
          stamp or white print on a coloured band. Those can turn into dark patches or disappear.
        </p>

        <h3 className="pt-2 font-semibold text-ink">Check for a lower limit too</h3>
        <p>
          Some forms refuse a PDF that is too small. JEE Main 2027, for example, asks for the Class 10
          certificate as a PDF between 50 and 300 KB (
          <a href={JEE_MAIN_2027_BULLETIN.url} target="_blank" rel="noopener noreferrer" className="underline">
            NTA bulletin
          </a>
          , page 8, checked {JEE_MAIN_2027_BULLETIN.checked}). Type the higher number here, then compare the
          new size with the lower one. If your original is already too small, compressing won&apos;t help:
          scan or photograph the page again at a higher quality. If a black-and-white copy came out too
          small, use the colour one.
        </p>

        <h3 className="pt-2 font-semibold text-ink">If the PDF still won&apos;t fit</h3>
        <p>
          Take out pages the form didn&apos;t ask for. If you made the PDF from photos, take them again in
          daylight with the page filling the frame: a dark, grainy photo needs more KB than a clean one.
          Pages can be turned into pictures for PDFs of up to 30 pages.
        </p>
        <p>
          Our{" "}
          <Link href="/blog/how-to-prepare-documents-for-exam-applications-india/" className="underline">
            exam documents checklist
          </Link>{" "}
          covers the photo and signature files that go with it.
        </p>
      </section>
    </ToolPage>
  );
}
