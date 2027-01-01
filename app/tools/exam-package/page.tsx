import { pageMetadata } from "@/lib/seo";
import { ToolPage } from "@/components/tools/ToolPage";
import { ExamPackageTool } from "@/components/tools/ExamPackageTool";
import { ExamSearchProvider, ExamSearchControls } from "@/components/tools/ExamSearch";
import { BeforeAfterSlider } from "@/components/site/BeforeAfterSlider";
import { LAST_EXAM_SCRIPT } from "@/lib/lastExam";
import { getTool } from "@/lib/toolsCatalog";
import { EXAM_PACKAGE_FAQ } from "@/lib/faqs";

const tool = getTool("exam-package")!;

export const metadata = pageMetadata({
  title: "Exam Photo & Signature Resizer — SSC UPSC IBPS RRB All-in-One",
  description:
    "Prepare your exam photo and signature together for SSC, UPSC, IBPS, RRB, state PSCs and more, " +
    "each to its form's size. Check the notice before uploading.",
  path: `/tools/${tool.slug}/`,
});

export default function Page() {
  return (
    <ExamSearchProvider>
      <ToolPage
        title="Exam Application Kit"
        slug={tool.slug}
        blurb={tool.blurb}
        faqItems={EXAM_PACKAGE_FAQ}
        hero={
          <BeforeAfterSlider
            beforeSrc="/images/sample4_before_384.webp"
            afterSrc="/images/sample4_after_384.webp"
            caption="Drag to compare an example source and prepared result"
          />
        }
        heroLeftBelow={<ExamSearchControls />}
        wide
        inlineContentAd
      >
        <div id="exam-picker" className="scroll-mt-24" suppressHydrationWarning>
          <script dangerouslySetInnerHTML={{ __html: LAST_EXAM_SCRIPT }} />
          <ExamPackageTool />
        </div>
      </ToolPage>
    </ExamSearchProvider>
  );
}
