import { pageMetadata } from "@/lib/seo";
import { ToolPage } from "@/components/tools/ToolPage";
import { JpgToPdfTool } from "@/components/tools/JpgToPdfTool";
import { getTool } from "@/lib/toolsCatalog";
import { JPG_TO_PDF_FAQ } from "@/lib/faqs";

const tool = getTool("jpg-to-pdf")!;

export const metadata = pageMetadata({
  title: "JPG to PDF Under a KB Limit, for Online Forms",
  description:
    "Turn photos of your documents into one PDF and set its size limit in the same step. " +
    "Put the pages in order, then download a PDF that fits your form.",
  path: `/tools/${tool.slug}/`,
});

export default function Page() {
  return (
    <ToolPage
      title="JPG to PDF, under your form's limit"
      slug={tool.slug}
      blurb="Photographed both sides of a certificate, but the form wants one small PDF? Add the photos, set the limit and download a single file."
      faqItems={JPG_TO_PDF_FAQ}
    >
      <JpgToPdfTool />

      <section className="mt-10 max-w-2xl space-y-3 border-t border-hairline pt-8 text-sm leading-relaxed text-muted-foreground">
        <h2 className="text-lg font-semibold text-ink">From phone photos to one small PDF</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Add a photo of every side or sheet. Use the arrows under each one to set the page order.</li>
          <li>Choose a size limit. It covers the whole PDF, not each page.</li>
          <li>Tap Make the PDF. The size of the finished file appears beside your limit.</li>
        </ol>

        <h3 className="pt-2 font-semibold text-ink">How many pages fit in 100 KB or 200 KB?</h3>
        <p>
          The pages share the limit, so each extra photo leaves less room for the others. We made PDFs
          from three 12-megapixel phone photos of a marksheet on 19 December 2026:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Colour, under 200 KB: 193 KB, and the small print was readable.</li>
          <li>Colour, under 100 KB: 83 KB, but the small print was blurred.</li>
          <li>Black and white, under 100 KB: 86 KB, and the small print was sharp.</li>
          <li>Black and white, under 50 KB: 48 KB, still readable.</li>
        </ul>
        <p>
          As a rough guide, allow 60 KB or more for a page in colour and 30 KB for one in black and white.
        </p>

        <h3 className="pt-2 font-semibold text-ink">Colour or black and white?</h3>
        <p>
          Keep colour for anything with a photo, a coloured seal or a pale watermark, and whenever the
          form says &ldquo;colour scan&rdquo;. Black and white suits typed letters, marks tables and
          affidavits. It also evens out a shadow across the paper.
        </p>

        <h3 className="pt-2 font-semibold text-ink">Photos that make a clear PDF</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>Lay the paper flat near a window and hold the phone directly above it.</li>
          <li>Fill the frame with the page, so little of the table shows. The table uses up KB as well.</li>
          <li>Turn off the flash if the document is laminated.</li>
          <li>Use the original photo. A copy that came through a chat app has already lost detail.</li>
        </ul>
      </section>
    </ToolPage>
  );
}
