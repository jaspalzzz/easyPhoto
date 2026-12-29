/**
 * The exam of the last Exam Kit downloaded on this device: its key, nothing about the
 * visitor or the files. People come back for the same form. Guarded like lib/recentTools:
 * private mode throws on localStorage access.
 */

const KEY = "ep:last-exam";

/**
 * Runs before the exam list is drawn: marks the element it is in when there is an exam to
 * offer, so that the list keeps its place for it and doesn't move under the finger.
 */
export const LAST_EXAM_SCRIPT =
  `try{if(localStorage.getItem("${KEY}"))document.currentScript.parentElement.dataset.lastExam=""}catch(e){}`;

export function rememberLastExam(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* private mode / storage full: the exam just isn't offered next time */
  }
}

export function lastExam(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** For an exam the site no longer has: no place is kept for it next time. */
export function forgetLastExam(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}
