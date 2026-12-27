import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const dynamic = "force-static";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "JPG to PDF under a KB limit — easyPhoto";

export default function Image() {
  return ogImage({
    title: "JPG to PDF under a KB limit",
    subtitle: "Join photos of your papers into one PDF for an online form.",
  });
}
