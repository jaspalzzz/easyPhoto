import Link from "next/link";
import { ArrowDown } from "lucide-react";
import type { FaqItem } from "@/components/site/Faq";
import { AdSlot } from "@/components/site/AdSlot";
import { PortalResizer } from "@/components/tools/PortalResizer";
import { SupportCard } from "@/components/site/SupportCard";
import { buttonVariants } from "@/components/ui/button";
import { formatIsoDate } from "@/lib/specRegistry";
import {
  JEE_BULLETIN,
  JEE_NEET_PAGE,
  NEET_2027_STATUS_URL,
  NEET_BULLETIN,
  NEET_IMPRESSIONS_KB,
} from "@/lib/jeeNeetPage";

/**
 * Body of /exam-requirements/jee-main-neet/. Facts come from the JEE Main 2027
 * bulletin (printed pages 5, 8–9 and 31) and the NEET UG 2026 bulletin (printed
 * pages 14–17, 46–47 and 106), read on 27 Dec 2026; each appears once.
 */

export const JEE_NEET_FAQ: FaqItem[] = [
  {
    q: "Can I use one photo for both JEE Main and NEET?",
    a: "Yes, if it is in colour and new enough for NEET, which sets a date the photo must be taken after. Both ask for the same file type and size, so one file is inside the limits of both forms.",
  },
  {
    q: "My photo is already under 200 KB. Do I still need to resize it?",
    a: "Not for size, if it is a JPG and also above 10 KB. Add it to the tool above anyway to see how much of the picture your face fills, because a photo can be the right size in KB and still show too much shoulder and wall.",
  },
  {
    q: "Which ink should I sign in?",
    a: "Neither bulletin names a colour. A black or dark blue pen on plain white paper gives the clearest scan.",
  },
];

const h2 = "text-lg font-semibold";
const prose = "max-w-2xl text-sm leading-relaxed text-muted-foreground";
const link = "font-medium text-brand hover:underline";

const strong = (text: string) => <strong className="font-semibold">{text}</strong>;

const DIFFERENCES: ReadonlyArray<{ item: string; jee: string; neet: string }> = [
  { item: "Photo colour", jee: "Colour", neet: "Colour, or black and white" },
  { item: "Photo date", jee: "“Recent”, with no date given", neet: "2026 form: after 1 January 2026. Check the 2027 bulletin for the new date" },
  { item: "Finger and thumb impressions", jee: "Not asked for", neet: "One JPG for both hands" },
  { item: "Class 10 papers", jee: "Certificate or marksheet", neet: "Certificate and marksheet, a PDF each" },
  { item: "Address proof", jee: "Not asked for", neet: "Present and permanent address in one PDF" },
  {
    item: "Mistakes after you submit",
    jee: "Session 2: only what NTA opens for correction, 8–10 February 2027",
    neet: "Photo, signature and impressions can’t be corrected. NTA writes by email and SMS if there is a problem with the photo or signature",
  },
];

export function JeeNeetGuide() {
  const checked = formatIsoDate(JEE_NEET_PAGE.checkedOn);
  const impressions = `${NEET_IMPRESSIONS_KB.min} to ${NEET_IMPRESSIONS_KB.max} KB`;
  return (
    <>
      <section
        aria-label="JEE Main and NEET photo and signature at a glance"
        className="space-y-3 rounded-lg border border-hairline bg-card p-5 sm:p-6"
      >
        <p className="text-[15px] leading-relaxed text-ink">
          {strong("Photo, both exams:")} {strong("10–200 KB")}, saved as a JPG. White background, no mask, both ears
          showing, and your face filling {strong("80%")} of the picture.
        </p>
        <p className="text-[15px] leading-relaxed text-ink">
          {strong("Signature, both exams:")} {strong("10–100 KB")}, also a JPG.
        </p>
        <p className="text-[15px] leading-relaxed text-ink">
          {strong("Certificates, both exams:")} {strong("50–300 KB")} each, as PDFs.
        </p>
        <a href="#resizer" className={buttonVariants({ variant: "cta", className: "min-h-11 w-full sm:w-auto" })}>
          Resize the photo and signature <ArrowDown className="h-4 w-4" />
        </a>
      </section>

      <section id="resizer" className="scroll-mt-20 space-y-4 rounded-lg border border-brand/25 bg-brand-soft/15 p-5 sm:p-6">
        <h2 className="text-base font-semibold tracking-tight">Make your JEE Main or NEET files the right size</h2>
        <PortalResizer portalId={JEE_NEET_PAGE.presetId} displayName="JEE Main and NEET" hideDescription compact />
        <p className="text-sm leading-relaxed text-muted-foreground">
          NTA gives no width or height for either file, in pixels or in centimetres. So your photo keeps its own
          shape unless you crop it.
        </p>
        <p className="text-xs text-muted-foreground">
          The resizing happens on your own device, so we never receive your files.{" "}
          <Link href="/how-photo-checking-works/" className={link}>
            What this tool can and can&apos;t check
          </Link>
        </p>
      </section>

      {/* Appears only after a file from the tool above is saved. */}
      <SupportCard tool="exam-jee-main-neet" />

      {/* Below the tool, so the button above stays on a phone's first screen; 48 px clear of the tool's controls. */}
      <AdSlot placement="exam-top" className="!mb-0 !mt-12" />

      <section className="space-y-3 border-t border-hairline pt-8">
        <h2 className={h2}>Where the two forms differ</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-ink">
                <th scope="col" className="py-2 pr-3 font-semibold">Rule</th>
                <th scope="col" className="py-2 pr-3 font-semibold">JEE Main 2027</th>
                <th scope="col" className="py-2 font-semibold">NEET UG 2026</th>
              </tr>
            </thead>
            <tbody className="align-top text-muted-foreground">
              {DIFFERENCES.map((row) => (
                <tr key={row.item} className="border-b border-hairline last:border-0">
                  <th scope="row" className="py-2 pr-3 font-medium text-ink">{row.item}</th>
                  <td className="py-2 pr-3">{row.jee}</td>
                  <td className="py-2">{row.neet}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className={h2}>NEET finger and thumb impressions: save them at {impressions}</h2>
        <p className={prose}>
          The bulletin gives two sizes for this file. Page 16, and the picture of the upload screen on page 106, say
          10–200 KB. Page 17 says 50–300 KB. A file of {impressions} is right by both.
        </p>
        <ol className={`${prose} list-decimal space-y-1.5 pl-5`}>
          <li>
            The form has one upload box for both hands, so put the finger and thumb prints of both hands on one
            sheet of plain white paper.
          </li>
          <li>Photograph the sheet from straight above, in daylight, and cut away the table around it.</li>
          <li>
            Open the photo in our{" "}
            <Link href={`/tools/resize-kb/?target=${NEET_IMPRESSIONS_KB.max}`} className={link}>
              image resizer
            </Link>
            , which opens set to {NEET_IMPRESSIONS_KB.max} KB. Under More options, type {NEET_IMPRESSIONS_KB.min} as
            the minimum, then tap Compress to size.
          </li>
          <li>Zoom in on the saved file. NTA rejects unclear prints, so every ridge should be sharp.</li>
        </ol>
      </section>

      <section className="space-y-2">
        <h2 className={h2}>Class 10 certificate and other PDFs</h2>
        <p className={prose}>
          Scan too big? Our{" "}
          <Link href="/tools/pdf-compress/?target=300" className={link}>
            PDF compressor
          </Link>{" "}
          gets it under 300 KB, or tells you when it can&apos;t. If all you have is phone photos of the paper,{" "}
          <Link href="/tools/jpg-to-pdf/" className={link}>
            JPG to PDF
          </Link>{" "}
          joins them into one file and sets the limit in the same step. Then check the lower limit yourself: a
          one-page black-and-white scan can easily come out under 50 KB.
        </p>
        <p className={prose}>
          If you claim a disability, both forms take that certificate (or your UDID card) as a PDF too. NEET wants a
          category certificate as a PDF, but your ID as a JPG, and only if you don&apos;t verify with Aadhaar or
          DigiLocker. The bulletin again prints two sizes for the ID, and {impressions} again suits both.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={h2}>The live photo comes on top of the file</h2>
        <p className={prose}>
          Both forms also take your picture through the camera while you apply. If your computer has no camera,
          use the form&apos;s QR code to do this step on your phone. Sit in good light, alone in the frame, with a
          white wall behind you: JEE Main asks for white, and NEET for any light colour. The 80% face rule counts
          here too, so sit close, take off any mask and keep your ears uncovered.
        </p>
        <p className={prose}>
          NEET compares this picture with your Aadhaar photo. If the two don&apos;t match, or if you prove your
          identity without Aadhaar, you must upload the certificate in Annexure VI of the bulletin. It carries a
          recent photo of you and is signed by your school principal or headmaster, or by a Class-I gazetted officer.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={h2}>Taking the photo</h2>
        <ul className={`${prose} list-disc space-y-1.5 pl-5`}>
          <li>Stand in front of a real white wall. NEET doesn&apos;t accept computer-made or Polaroid pictures.</li>
          <li>Never stretch the photo to fit. NEET treats an out-of-shape picture as unfair means.</li>
          <li>Keep your spectacles on only if you wear them all the time.</li>
          <li>
            When you add the photo above, the tool measures how much of it your face fills and offers a closer
            crop if that is too little.
          </li>
        </ul>
        <p className={prose}>
          We tried that on 27 December 2026, in Chrome on a computer, with a square head-and-shoulders photo, 2400
          pixels a side. The face filled about 25% of it. After one tap on Crop closer it filled about 83%, with the
          top of the head, the chin and both ears still in the picture. It saved as a JPG of 190 KB, 1166 pixels wide
          and 1540 high.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={h2}>Prints to keep for exam day</h2>
        <p className={prose}>
          For JEE Main, carry two passport-size prints of the photo you uploaded. For NEET, the bulletin tells you
          to keep 6 to 8 passport-size prints and 4 to 6 postcard-size ones (4 × 6 inches), in colour on white. The
          postcard photo is not an upload: you paste one on the sheet that downloads with your admit card and
          bring it to the exam centre.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className={h2}>Which notices these figures come from</h2>
        <p className={prose}>
          JEE Main:{" "}
          <a href={JEE_BULLETIN.url} target="_blank" rel="noopener noreferrer" className={link}>
            {JEE_BULLETIN.label}
          </a>
          , pages 8 and 9 for the files, 5 for the dates and 31 for the exam-day prints. Session 2 applications:
          5 January to 3 February 2027, and to 7 February with a late fee.
        </p>
        <p className={prose}>
          NEET:{" "}
          <a href={NEET_BULLETIN.url} target="_blank" rel="noopener noreferrer" className={link}>
            {NEET_BULLETIN.label}
          </a>
          , pages 14, 16, 17, 46, 47 and 106. NTA&apos;s{" "}
          <a href={NEET_2027_STATUS_URL} target="_blank" rel="noopener noreferrer" className={link}>
            NEET page
          </a>{" "}
          says to expect the 2027 bulletin in February 2027. Once it is out, follow it wherever it differs from
          this page.
        </p>
        <p className={prose}>We checked both on {checked}.</p>
      </section>
    </>
  );
}
