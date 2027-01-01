export interface ExamPhotoWorkflowFlags {
  examId: string;
  /** The background the form asks for, in its own words. */
  photoBackground?: string;
  hasSignature: boolean;
  requiresNameDate?: boolean;
  requiresSlateNameDate?: boolean;
}

export interface ExamPhotoNextAction {
  slug: "photo-with-name-date" | "exam-package";
  label: string;
  hint: string;
}

/**
 * Choose only the next step supported by the selected registry flags.
 * A physical name/date slate never routes to the digital strip tool.
 */
export function examPhotoNextAction(
  flags: ExamPhotoWorkflowFlags
): ExamPhotoNextAction {
  if (!flags.requiresSlateNameDate && flags.requiresNameDate) {
    return {
      slug: "photo-with-name-date",
      label: "Add the required name & date",
      hint: "Your photo goes with you",
    };
  }

  if (flags.hasSignature) {
    return {
      slug: "exam-package",
      label: "Add your signature in the Exam Kit",
      hint: "Your exam and photo go with you",
    };
  }

  return {
    slug: "exam-package",
    label: "Continue in the Exam Kit",
    hint: "Your exam and photo go with you",
  };
}
