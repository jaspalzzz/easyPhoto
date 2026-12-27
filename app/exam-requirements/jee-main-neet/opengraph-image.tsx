import { ogImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og";

export const dynamic = "force-static";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;
export const alt = "JEE Main and NEET photo and signature size — easyPhoto";

export default function Image() {
  return ogImage({
    title: "JEE Main & NEET Photo & Signature Size",
    subtitle: "Photo 10–200 KB, signature 10–100 KB, both JPG. Resize both free, in your browser.",
  });
}
