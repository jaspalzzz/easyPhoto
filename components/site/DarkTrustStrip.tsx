import { PrivacyArt } from "@/components/site/art/homeArt";

interface Item { title: string; sub: string; }

const ITEMS: Item[] = [
  {
    title: "Edited on your device",
    sub: "Cropping, background removal and compression run in your browser. Your photo is not sent to a server.",
  },
  {
    title: "Gone when you close the tab",
    sub: "Your photo is held only in the open tab. Closing or refreshing it clears the photo.",
  },
  {
    title: "No account",
    sub: "No sign-up, email or login. Open a tool and start.",
  },
  {
    title: "Counts, not content",
    sub: "We count page visits and tool use without cookies. The counts never include your photo or anything you type.",
  },
];

/* Deliberate dark band — privacy is the moat, so it gets the boldest section
   on the page. */
export function DarkTrustStrip() {
  return (
    <section className="rf-band rf-on-navy">
      <div className="container">

        <div className="rf-privacy">
          <div>
            <p className="rf-kicker">Privacy is the product</p>
            <h2>
              Why your photos stay <span className="rf-marked">private</span>
            </h2>
            <p className="rf-lead">
              A server-based editor sends documents away from your device. easyPhoto
              instead runs the editing steps inside your browser, so the selected
              photos and IDs are not uploaded to an easyPhoto server.
            </p>
          </div>
          <PrivacyArt />
        </div>

        {/* ── 4 privacy points ── */}
        <div className="rf-points">
          {ITEMS.map(({ title, sub }) => (
            <div key={title}>
              <p>{title}</p>
              <p>{sub}</p>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
