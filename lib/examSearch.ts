/**
 * What applicants call an exam, when that isn't in its name. "cgl", "bank po" and
 * "up police" found nothing in the Exam Kit (29 Dec 2026).
 */
export const ALSO_CALLED: Readonly<Record<string, string>> = {
  ssc: "cgl chsl mts gd constable cpo steno stenographer je junior engineer delhi police",
  upsc: "ias ips ifs cse civil services",
  ds160: "usa american",
  rrb: "railway railways ntpc group d alp je junior engineer technician",
  ibps: "bank po clerk so rrb officer assistant",
  sbi: "state bank of india po clerk so",
  nta: "jee main mains neet ug",
  rbi: "reserve bank of india grade b assistant",
  lic: "aao ado insurance",
  cuet: "ug",
  ctet: "tet",
  pan: "pancard",
  "airforce-agniveer": "agniveer vayu",
  "driving-licence": "dl driving license learner learning sarathi",
  "voter-id": "voterid voter card epic form 6 election",
  "passport-seva": "passport india",
};

/** Typed after the name, these make it another exam: NEET PG isn't NTA's, and JEE Advanced is an IIT's. */
const ANOTHER_EXAM: Record<string, string[]> = {
  nta: ["pg", "mds", "ss", "adv", "advance", "advanced"],
  cuet: ["pg"],
};

/** Words that go with every exam and tell none apart. */
const FILLER = new Set(
  (
    "exam exams examination form forms online apply application registration recruitment vacancy notification bharti " +
    "photo photos photograph pic picture signature sign image size resize resizer kb mb cm mm px pixel in for the of and to " +
    "group new correction renewal card ug pre prelim prelims main mains tier cbt paper constable tool maker"
  ).split(" "),
);
/** Years and sizes: 2026, 50kb, 4x5. */
const isFiller = (word: string) => FILLER.has(word) || /^\d+(x\d+)?(kb|mb|cm|mm|px)?$/.test(word);

/** These name a kind of exam, not one exam: Bihar Police isn't BPSC, and not UP Police either. */
const KIND = new Set(
  "police state psc bank india indian board force security selection staff national assistant officer visa".split(" "),
);

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/public service commission/g, "psc")
    .trim();

interface Exam {
  id: string;
  name: string;
}

const known = (exam: Exam) => ` ${words(`${exam.name} ${exam.id} ${ALSO_CALLED[exam.id] ?? ""}`)} `;

/** From the start of a word: "rpf" isn't CRPF, and "ssc" isn't UPSSSC. */
const has = (names: string, word: string) => names.includes(` ${word}`);
const hasWhole = (names: string, word: string) => names.includes(` ${word} `);

/**
 * The exams for what was typed. Every word has to fit; words that go with any exam ("neet ug
 * 2026 photo") are left out only when nothing fits with them. `closest`: some word fits none,
 * so these are the exams that the most of the others name in full: "karna" isn't Karnataka.
 */
export function findExams<T extends Exam>(exams: T[], query: string): { exams: T[]; closest: boolean } {
  const typed = words(query).split(" ");
  const candidates = exams.filter((exam) => !typed.some((word) => ANOTHER_EXAM[exam.id]?.includes(word)));
  const fits = (wanted: string[]) =>
    candidates.filter((exam) => {
      const names = known(exam);
      return wanted.every((word) => has(names, word));
    });

  const exact = fits(typed);
  if (exact.length) return { exams: exact, closest: false };

  const telling = typed.filter((word) => !isFiller(word));
  if (!telling.length) return { exams: [], closest: false };
  const plain = telling.length < typed.length ? fits(telling) : [];
  if (plain.length) return { exams: plain, closest: false };

  const kinds = telling.filter((word) => KIND.has(word));
  const naming = telling.filter((word) => word.length > 2 && !KIND.has(word));
  const scored = candidates.map((exam) => {
    const names = known(exam);
    const sameKind = kinds.every((word) => has(names, word));
    return { exam, score: sameKind ? naming.filter((word) => hasWhole(names, word)).length : 0 };
  });
  const best = Math.max(0, ...scored.map(({ score }) => score));
  return { exams: best ? scored.filter(({ score }) => score === best).map(({ exam }) => exam) : [], closest: best > 0 };
}
