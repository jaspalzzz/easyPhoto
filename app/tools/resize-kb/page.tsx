import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { ToolPage } from "@/components/tools/ToolPage";
import { ResizeKbTool } from "@/components/tools/ResizeKbTool";
import { getTool } from "@/lib/toolsCatalog";
import { KB_TARGETS, kbPath } from "@/lib/kbTargets";
import { PHOTO_RESIZE_FAQ } from "@/lib/faqs";
import { AdSlot } from "@/components/site/AdSlot";
import { ArtSprite } from "@/components/site/art/ArtSprite";
import { ResizerUploadArt } from "@/components/site/art/heroArt";
import { BackgroundRemoverArt, ExamKitArt, PhotoCheckArt } from "@/components/site/art/cardArt";
import {
  HowToDownloadArt,
  HowToTargetArt,
  HowToUploadArt,
  SizeRangeArt,
} from "@/components/site/art/howToArt";
import "../../refined/base.css";
import "../../refined/resizer.css";

const tool = getTool("resize-kb")!;

/** Drawings for the related tools, by catalog slug. */
const RELATED_ART = {
  "exam-package": <ExamKitArt />,
  "compliance-checker": <PhotoCheckArt />,
  "background-removal": <BackgroundRemoverArt />,
};

export const metadata = pageMetadata({
  title: "Photo Resizer in KB — Resize Image to 20, 50, 100 KB",
  description:
    "Resize a photo or image in KB online: type 20, 50, 100 or 200 KB and download a JPG " +
    "just under that limit. Works on your phone; nothing is uploaded.",
  path: `/tools/${tool.slug}/`,
});

export default function Page() {
  return (
    <div className="rf rf-resizer">
      <ArtSprite />
      <ToolPage
        inlineResultAd
        phoneToolFirst
        title="Photo Resizer in KB"
        slug={tool.slug}
        blurb={tool.blurb}
        faqItems={PHOTO_RESIZE_FAQ}
        variant="refined"
        relatedArt={RELATED_ART}
      >
        <ResizeKbTool targetFromUrl minField quickSizes sizesFirst sizeOptions photoEdit bulk
          uploaderVariant="solo"
          uploaderArt={<ResizerUploadArt />}
        />
        <AdSlot placement="tool-result" />

        <section className="rf-howto">
          <h2>Resize a photo to 20 KB, 50 KB, 100 KB or 200 KB</h2>
          <ol>
            <li>
              <span className="rf-howto-art"><HowToUploadArt /></span>
              <span>Upload your photo in the box above.</span>
            </li>
            <li>
              <span className="rf-howto-art"><HowToTargetArt /></span>
              <span>
                In the Target size box, type the limit your form gives, such as 20, 50, 100 or 200.
                Forms often print it next to the upload button, for example &ldquo;Max size: 50 KB&rdquo;.
              </span>
            </li>
            <li>
              <span className="rf-howto-art"><HowToDownloadArt /></span>
              <span>
                Tap Compress to size, then download. The file stays under the limit whether the form
                counts 1 KB as 1,000 or 1,024 bytes.
              </span>
            </li>
          </ol>
          <div className="rf-card rf-range">
            <div>
              <h3>When your form gives a range, such as 20 KB to 50 KB</h3>
              <p>
                A file below the lower number is refused too. Type the lower number in the Minimum box and
                the higher one in the Target size box; the download lands between the two. A clear,
                full-size original usually comes out above the minimum on its own. If it still comes out
                smaller, the file is brought up to the minimum. The picture itself does not change.
              </p>
            </div>
            <SizeRangeArt />
          </div>
          <p className="rf-sizes-title">Or open the tool set to a common size:</p>
          <div className="rf-sizes">
            {KB_TARGETS.map((kb) => (
              <Link key={kb} href={kbPath(kb)}>
                <span>Resize to </span>
                <b>{kb}</b>
                <span> KB</span>
              </Link>
            ))}
          </div>
        </section>
      </ToolPage>
    </div>
  );
}
