import { JEE_MAIN_2027_BULLETIN } from "@/lib/jeeMainBulletin";

/**
 * /exam-requirements/jee-main-neet/ — one page for NTA's two biggest entrance
 * exams. It has its own route file because the "nta" settings it uses belong to
 * an address retired in 2026 (/exam-requirements/nta/ redirects to the hub), and
 * a second preset would also create a /tools/form-resizer/ copy and a duplicate
 * entry in the Exam Kit and the checker.
 */
export const JEE_NEET_PAGE = {
  path: "/exam-requirements/jee-main-neet/",
  /** The settings in lib/portalPresets.ts its resizer uses. */
  presetId: "nta",
  /** Card and table label in the exam directories. */
  name: "JEE Main and NEET UG",
  /** Last content change: sitemap lastmod and JSON-LD dateModified. Set to the release day. */
  updated: "2026-12-27",
  /** Both bulletins read in full for their upload rules on this date. */
  checkedOn: "2026-12-27",
} as const;

/** Upload rules on printed pages 8–9, the schedule on page 5, photos for exam day on page 31. */
export const JEE_BULLETIN = {
  url: JEE_MAIN_2027_BULLETIN.url,
  label: "JEE Main 2027 Information Bulletin (NTA)",
} as const;

/**
 * NEET UG 2026 bulletin, the 23 February 2026 copy. Upload rules on printed
 * pages 16–17, the form's own upload table on page 106, the postcard photo on
 * pages 46–47.
 */
export const NEET_BULLETIN = {
  url: "https://cdnbbsr.s3waas.gov.in/s37bc1ec1d9c3426357e69acd5bf320061/uploads/2026/02/202602231394640855.pdf",
  label: "NEET UG 2026 Information Bulletin (NTA)",
} as const;

/** "Information bulletin in February 2027" and the application months. */
export const NEET_2027_STATUS_URL = "https://nta.gov.in/exams/neet/";

/**
 * Finger and thumb impressions, one JPG. The NEET bulletin gives 10–200 KB on
 * page 16 and in the form's upload table (page 106), but 50–300 KB on page 17.
 * A file from 50 to 200 KB meets both.
 */
export const NEET_IMPRESSIONS_KB = { min: 50, max: 200 } as const;
