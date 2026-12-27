import { pageMetadata } from "@/lib/seo";
import { ToolPage } from "@/components/tools/ToolPage";
import { JpgToPdfTool } from "@/components/tools/JpgToPdfTool";
import { getTool } from "@/lib/toolsCatalog";
import { JPG_TO_PDF_FAQ } from "@/lib/faqs";
import { JEE_MAIN_2027_BULLETIN } from "@/lib/jeeMainBulletin";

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

        <h3 className="pt-2 font-semibold text-ink">How many pages fit under the limit?</h3>
        <p>
          The pages share the limit, so each extra photo leaves less room for the others. On 19 December
          2026 we made PDFs from three test marksheets, drawn on a computer at the size of a
          12-megapixel photo with camera-like grain added:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Colour, under 200 KB: 194 KB, and the small print was readable.</li>
          <li>Colour, under 100 KB: 98 KB, but the small print was blurred.</li>
          <li>Black and white, under 100 KB: 80 KB, and the small print was sharp.</li>
          <li>Black and white, under 50 KB: 45 KB, still readable.</li>
        </ul>
        <p>
          Real photos vary. When pages come out too small to read comfortably, the tool warns you before
          you download.
        </p>

        <h3 className="pt-2 font-semibold text-ink">Colour or black and white?</h3>
        <p>
          Keep colour for anything with a photo, a coloured seal, a pale watermark or white print on a
          coloured band, and whenever the
          form says &ldquo;colour scan&rdquo;. Black and white suits typed letters, marks tables and
          affidavits. It also lightens a soft shadow across the paper. A dark, sharp-edged shadow can still leave
          black marks, so take that photo again.
        </p>

        <h3 className="pt-2 font-semibold text-ink">If your form has a minimum size</h3>
        <p>
          A single page in black and white can come out very small. JEE Main 2027 wants the Class 10
          certificate PDF to be at least 50 KB and at most 300 KB (
          <a href={JEE_MAIN_2027_BULLETIN.url} target="_blank" rel="noopener noreferrer" className="underline">
            NTA bulletin
          </a>
          , page 8, checked {JEE_MAIN_2027_BULLETIN.checked}), so keep colour for one like that.
        </p>

        <h3 className="pt-2 font-semibold text-ink">Photos that make a clear PDF</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>Lay the paper flat near a window and hold the phone directly above it.</li>
          <li>Fill the frame with the page, so little of the table shows. The table uses up KB, and can print as a black border in black and white.</li>
          <li>Turn off the flash if the document is laminated.</li>
          <li>Use the original photo. A copy that came through a chat app has already lost detail.</li>
        </ul>
      </section>
    </ToolPage>
  );
}
