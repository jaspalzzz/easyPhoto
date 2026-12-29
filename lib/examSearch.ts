/**
 * What applicants call an exam, when that isn't in its name. "cgl", "bank po" and
 * "up police" found nothing in the Exam Kit (29 Dec 2026).
 */
export const ALSO_CALLED: Readonly<Record<string, string>> = {
  ssc: "cgl chsl mts gd constable cpo steno stenographer je",
  upsc: "ias ips ifs cse civil services",
  rrb: "railway railways ntpc group d alp je technician",
  ibps: "bank po clerk so rrb officer assistant",
  sbi: "state bank po clerk so",
  nta: "jee main neet",
  rbi: "reserve bank grade b assistant",
  lic: "aao ado insurance",
  "driving-licence": "dl driving license learner sarathi",
  "voter-id": "epic form 6 election",
  "passport-seva": "passport india",
};

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Whether every word typed is in the exam's name, id or other names. One or two letters must start a word. */
export function examMatches(exam: { id: string; name: string }, query: string): boolean {
  const known = ` ${words(`${exam.name} ${exam.id} ${ALSO_CALLED[exam.id] ?? ""}`)}`;
  return words(query).split(" ").every((word) => known.includes(word.length < 3 ? ` ${word}` : word));
}
