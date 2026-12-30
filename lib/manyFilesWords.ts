/**
 * What the tools that take or make several files say. Apart from lib/toolWords.ts because
 * most pages load that one at once, and would carry these lines without ever showing them.
 */
import { CONNECTION_LOST } from "./loadError";

/** Both stand above the list of files. */
export const ZIP_NOT_MADE = "Couldn't make the ZIP. Download the files one by one below.";
export const ZIP_NOT_LOADED = `${CONNECTION_LOST} You can also download the files one by one below.`;

/** When it is so for every file chosen; for one file, see lib/imageType.ts. */
export const NO_READABLE_PICTURE = "None of these files can be opened as a picture. Choose JPG or PNG files.";
