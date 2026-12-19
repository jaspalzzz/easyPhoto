import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { ToolPage } from "@/components/tools/ToolPage";
import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { getTool } from "@/lib/toolsCatalog";
import { KB_TARGETS, kbPath } from "@/lib/kbTargets";
import { PHOTO_RESIZE_FAQ } from "@/lib/faqs";
import { AdSlot } from "@/components/site/AdSlot";

const tool = getTool("resize-kb")!;

export const metadata = pageMetadata({
  title: "Image & Photo Resizer in KB — 20, 50, 100 KB",
  description:
    "Resize a photo or image to 20, 50, 100 or 200 KB for a form. Set pixels, cm or DPI, " +
    "or resize many at once. Works on your phone; your files are never uploaded.",
  path: `/tools/${tool.slug}/`,
});

export default function Page() {
  return (
    <ToolPage
      inlineResultAd
      phoneToolFirst
      title="Photo Resizer in KB"
      slug={tool.slug}
      blurb={tool.blurb}
      faqItems={PHOTO_RESIZE_FAQ}
    >
      <ResizeKbTool targetFromUrl minField quickSizes sizesFirst sizeOptions photoEdit bulk />
      <AdSlot placement="tool-result" />

      <section className="mt-10 space-y-3 border-t border-hairline pt-8">
        <h2 className="text-lg font-semibold text-ink">
          Resize a photo to 20 KB, 50 KB, 100 KB or 200 KB
        </h2>
        <ol className="max-w-2xl list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>Upload your photo in the box above.</li>
          <li>
            In the Target size box, type the limit your form gives, such as 20, 50, 100 or 200.
            Forms often print it next to the upload button, for example &ldquo;Max size: 50 KB&rdquo;.
          </li>
          <li>
            Tap Compress to size, then download. The tool aims just under the limit, whether the form
            counts 1 KB as 1,000 or 1,024 bytes, and tells you if it can&apos;t get there.
          </li>
        </ol>
        <h3 className="pt-2 text-sm font-semibold text-ink">
          When your form gives a range, such as 20 KB to 50 KB
        </h3>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          A file below the lower number is refused too. Type the lower number in the Minimum box and
          the higher one in the Target size box; the download lands between the two. A clear,
          full-size original usually comes out above the minimum on its own. If it still comes out
          smaller, the file is brought up to the minimum. The picture itself does not change.
        </p>
        <p className="text-sm text-muted-foreground">Or open the tool set to a common size:</p>
        <div className="flex flex-wrap gap-2">
          {KB_TARGETS.map((kb) => (
            <Link
              key={kb}
              href={kbPath(kb)}
              className="rounded-md border border-hairline px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:border-ink/30 hover:bg-accent/40 hover:text-foreground"
            >
              Resize to {kb} KB
            </Link>
          ))}
        </div>
        <h3 className="pt-2 text-sm font-semibold text-ink">
          When your form also gives pixels, cm or DPI
        </h3>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          After adding your photo, tap Set pixels, cm or DPI and copy the numbers from your form, such
          as 200&nbsp;×&nbsp;230 pixels or 3.5&nbsp;cm by 4.5&nbsp;cm. If the photo is a different
          shape, choose whether to crop its edges or add white ones, and check the result before you
          upload it. A large pixel size may not fit a small KB limit; the tool tells you if it goes over.
        </p>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          A size in cm needs a DPI too: 3.5&nbsp;cm by 4.5&nbsp;cm is 276&nbsp;×&nbsp;354 pixels at 200
          DPI, but 413&nbsp;×&nbsp;531 at 300 DPI. If your form gives no DPI, leave it empty and the
          tool uses 200, our default.
        </p>
        <h3 className="pt-2 text-sm font-semibold text-ink">
          Crop the photo or make its background white
        </h3>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Tap Adjust crop to cut off edges you don&apos;t need. If your form asks for a plain white
          background, tap Make background white. The first time, this downloads about 100&nbsp;MB, so
          use Wi-Fi if you can. Check that the hair, ears and shoulders are whole before you download.
        </p>
        <h3 className="pt-2 text-sm font-semibold text-ink">Resize many photos at once</h3>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Choose all the photos together in the box above, then type the limit in Each under. The
          settings apply to every photo, and they download as one ZIP. A photo that can&apos;t be read
          or can&apos;t meet the limit is marked with the reason and left out of the ZIP.
        </p>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          If you set a size, photos are cropped from the centre unless you choose Fit inside, and
          faces aren&apos;t checked, so for an exam photo use your exam&apos;s page.
        </p>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          To get a single PDF instead, choose One PDF under Save as; the limit then covers the whole
          PDF.
        </p>
      </section>
    </ToolPage>
  );
}
