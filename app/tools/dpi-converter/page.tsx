import { pageMetadata } from "@/lib/seo";
import { ToolPage } from "@/components/tools/ToolPage";
import { DpiConverterTool } from "@/components/tools/DpiConverterTool";
import { getTool } from "@/lib/toolsCatalog";
import { AdSlot } from "@/components/site/AdSlot";

const tool = getTool("dpi-converter")!;

export const metadata = pageMetadata({
  title: "Change Image DPI to 200 or 300 — Without Re-Compressing",
  description:
    "Set a JPG's DPI to 200 (NSDL PAN) or 300 for printing, in your browser. Rewrites the DPI tag only — pixels stay byte-for-byte identical. Nothing uploaded.",
  path: `/tools/${tool.slug}/`,
});

export default function Page() {
  return (
    <ToolPage
      inlineResultAd
      title="Change Image DPI"
      slug={tool.slug}
      blurb={tool.blurb}
      faqItems={[
        {
          q: "Does changing the DPI affect image quality?",
          a: "No. DPI (dots per inch) is a label saved in the file that tells a printer or a portal how large to show the image. This tool rewrites only that label; the pixels are left exactly as they were, so nothing is lost and the file size barely changes.",
        },
        {
          q: "Why does the NSDL (Protean) PAN form ask for 200 DPI?",
          a: "The NSDL (now Protean) PAN application portal checks the declared DPI in the scanned photo and signature. If the scan was saved at 72 DPI (the browser/phone default), the portal can reject it even when the pixel dimensions are correct. Setting the tag to 200 DPI satisfies that check without re-scanning.",
        },
        {
          q: "What DPI should I use for printing a passport photo?",
          a: "300 DPI is the print-shop standard for photo prints. At 300 DPI a 35×45 mm passport photo needs roughly 413×531 pixels. For document scans some portals ask for 200 or 600 DPI — use the custom field if your form specifies a different value.",
        },
        {
          q: "Does it work on PNG files?",
          a: "No. This tool edits the DPI label in JPG files. PNG files store it differently, and most portals that check DPI ask for a JPG anyway. Convert a PNG to JPG with the format converter first, then set its DPI here.",
        },
      ]}
    >
      <DpiConverterTool />
      <AdSlot placement="tool-result" />
      {/* Forms print this exact phrase; it is the page's top query (GSC 25 Sep – 12 Oct 2026). */}
      <section className="mt-10 space-y-2 border-t border-hairline pt-8">
        <h2 className="text-lg font-semibold text-ink">My form says &ldquo;DPI should be 200&rdquo;</h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          That message means the form reads the DPI number saved inside your JPG. Get the file
          to the form&apos;s pixel size and KB limit first, then open it here, choose 200 and
          download. Upload that file: the photo is unchanged and its KB size barely moves, so it
          still fits the limit.
        </p>
      </section>
    </ToolPage>
  );
}
