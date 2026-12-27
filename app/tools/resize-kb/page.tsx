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
  title: "Photo & Image Resizer — Set KB, Pixels or CM",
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
      <ResizeKbTool targetFromUrl minField quickSizes simple sizeOptions photoEdit bulk />
      <AdSlot placement="tool-result" />

      <section className="mt-10 space-y-3 border-t border-hairline pt-8">
        <h2 className="text-lg font-semibold text-ink">
          Resize a photo to 20 KB, 50 KB, 100 KB or 200 KB
        </h2>
        <ol className="max-w-2xl list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>Tap Choose photos in the box above and pick your photo.</li>
          <li>
            Tap the limit your form gives: 20, 50, 100 or 200 KB. For any other limit, type it in the
            Target size box and tap Compress to size. Forms often print the limit next to the upload
            button, for example &ldquo;Max size: 50 KB&rdquo;.
          </li>
          <li>
            Check the photo and its new size, then tap Download JPG. The tool aims just under the
            limit, whether the form counts 1 KB as 1,000 or 1,024 bytes, and tells you if it can&apos;t
            get there.
          </li>
        </ol>
        <h3 className="pt-2 text-sm font-semibold text-ink">
          When your form gives a range, such as 20 KB to 50 KB
        </h3>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          A file below the lower number is refused too. Type the higher number in the Target size box.
          Then open More options, type the lower one in the Minimum box and tap Compress to size; the
          download lands between the two. A clear, full-size original usually comes out above the
          minimum on its own. If it still comes out smaller, the file is brought up to the minimum.
          The picture itself does not change.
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
          Add your photo and type your form&apos;s KB limit in the Target size box. Then open More
          options, tap Set pixels, cm or DPI and copy the numbers from your form, such as
          200&nbsp;×&nbsp;230 pixels or 3.5&nbsp;cm by 4.5&nbsp;cm. For cm, change Unit to cm. If the
          photo is a different shape, choose whether to crop its edges or add white ones. Then tap
          Compress to size and check the result before you upload it. A large pixel size may not fit a
          small KB limit; the tool tells you if it goes over.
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
          Both are under More options when you add one photo. Tap Adjust crop to cut off edges you
          don&apos;t need. If your form asks for a plain white background, tap Make background white.
          The first time, this downloads about 100&nbsp;MB, so use Wi-Fi if you can. Then tap your
          size again, and check that the hair, ears and shoulders are whole before you download.
        </p>
        <h3 className="pt-2 text-sm font-semibold text-ink">Resize many photos at once</h3>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Choose all the photos together in the box above, then tap the size you need for each photo,
          or type it in the Target size box and tap Compress to size. If your form also gives a
          minimum, first open More options and fill in Each at least (KB), then tap your size. Every
          photo gets the same settings, and they download as one ZIP. A photo that can&apos;t be read or can&apos;t meet the limit is marked with the
          reason and left out of the ZIP.
        </p>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          If you set pixels or cm under More options, photos are cropped from the centre, which can
          cut off a head. Choose Fit inside to keep the whole photo, and look at each one before you
          use it. For an exam photo, use your exam&apos;s page.
        </p>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          To get a single PDF instead, open More options and choose One PDF under Save as; the limit
          then covers the whole PDF.
        </p>
      </section>
    </ToolPage>
  );
}
