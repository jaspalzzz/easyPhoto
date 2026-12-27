import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const dynamic = "force-static";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "Compress a PDF to your form's KB limit — easyPhoto";

export default function Image() {
  return ogImage({
    title: "Compress a PDF to your form's KB limit",
    subtitle: "For a marksheet, certificate or ID that a form refuses because the PDF is too big.",
  });
}
