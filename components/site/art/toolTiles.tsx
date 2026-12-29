import type * as React from "react";
import { Art } from "./Art";
import { LicenceDocArt, OciDocArt, PanDocArt, VoterDocArt } from "./docArt";

/*
 * Tiles for the home page's tabbed tool list, all 72 × 60. The approved design
 * shows the first tab. The tiles after "the other tabs" are built from the
 * same paper, photo and signature so that every tab matches it.
 */

const passportTileArt = `
  <g transform='translate(13 3)'><rect x='2.22' y='3.89' width='36' height='44.64' rx='1.5' fill='#0B1524' opacity='.2'/><rect width='36' height='44.64' rx='1.5' fill='#fff'/><rect x='2.88' y='2.88' width='30.24' height='38.88' fill='#DCE6F1'/><use href='#rf-cast-mark' x='2.88' y='2.88' width='30.24' height='38.88'/></g>
  <path d='M58 6V46M54.5 6h7M54.5 46h7' fill='none' stroke='#B98A12' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>
  <path d='M16 55H46M16 51.5v7M46 51.5v7' fill='none' stroke='#B98A12' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** Passport photo maker. */
export const PassportTileArt = () => <Art viewBox="0 0 72 60" body={passportTileArt} className="rf-tool-art" />;

const visaTileArt = `
  <g transform='translate(5 8) rotate(-5)'><rect x='2.14' y='3.88' width='32' height='44' rx='3' fill='#0B1524' opacity='.2'/><rect width='32' height='44' rx='3' fill='#163D64'/><g fill='none' stroke='#F4C63F' stroke-width='1.6'><circle cx='17' cy='18' r='8'/><ellipse cx='17' cy='18' rx='3.4' ry='8'/><path d='M9 18h16'/></g><rect x='10' y='33' width='14' height='2.4' rx='1.2' fill='#F4C63F'/></g>
  <g transform='translate(34 14) rotate(6)'><rect x='2.08' y='3.72' width='29' height='35.96' rx='1.5' fill='#0B1524' opacity='.2'/><rect width='29' height='35.96' rx='1.5' fill='#fff'/><rect x='2.32' y='2.32' width='24.36' height='31.32' fill='#DCE6F1'/><use href='#rf-cast-mark' x='2.32' y='2.32' width='24.36' height='31.32'/></g>
`;

/** Visa photo maker. */
export const VisaTileArt = () => <Art viewBox="0 0 72 60" body={visaTileArt} className="rf-tool-art" />;

const babyTileArt = `
  <g transform='translate(17 2)'><rect x='2.3' y='4.02' width='40' height='51' rx='1.5' fill='#0B1524' opacity='.2'/><rect width='40' height='51' rx='1.5' fill='#fff'/><rect x='3.2' y='3.2' width='33.6' height='43.2' fill='#DCE6F1'/><path d='M8 46.4c0-7.5 4.5-11.4 12-11.4s12 3.9 12 11.4z' fill='#F4C63F'/><path d='M14.5 34.5c-.5 6 1.8 8.7 5.5 8.7s6-2.7 5.5-8.7z' fill='#fff'/><ellipse cx='7.6' cy='24.5' rx='2.3' ry='3' fill='#A86F48'/><ellipse cx='32.4' cy='24.5' rx='2.3' ry='3' fill='#A86F48'/><path d='M20 9.5c8.2 0 12.6 5.8 12.6 13.3 0 8-5.4 13.2-12.6 13.2S7.4 30.8 7.4 22.8C7.4 15.3 11.8 9.5 20 9.5z' fill='#C98F66'/><path d='M8.2 18.8C9.3 13 13.6 9.5 20 9.5c6.4 0 10.7 3.5 11.8 9.3-3.2-3.3-6.3-4.6-9.4-4.3 1-1.2 1.2-2 1-3-1.8 2.6-9.8 1.9-15.2 7.3z' fill='#231815'/><path d='M12.8 24.2c1-1.3 3-1.3 4 0M23.2 24.2c1-1.3 3-1.3 4 0' fill='none' stroke='#231815' stroke-width='1.5' stroke-linecap='round'/><path d='M17.3 29.8c1.5 1.3 3.9 1.3 5.4 0' fill='none' stroke='#7E443A' stroke-width='1.4' stroke-linecap='round'/></g>
`;

/** Baby passport photo. */
export const BabyTileArt = () => <Art viewBox="0 0 72 60" body={babyTileArt} className="rf-tool-art" />;

const resumeTileArt = `
  <g transform='translate(16 2)'><rect x='2.34' y='4.06' width='42' height='53' rx='2' fill='#0B1524' opacity='.2'/><rect width='42' height='53' rx='2' fill='#fff'/><rect x='5' y='5' width='14' height='18' fill='#DCE6F1'/><use href='#rf-cast-mark' x='5' y='5' width='14' height='18'/><rect x='23' y='7' width='14' height='3' rx='1.5' fill='#163D64'/><rect x='23' y='13' width='14' height='3' rx='1.5' fill='#C3D3E5'/><rect x='23' y='19' width='10' height='3' rx='1.5' fill='#C3D3E5'/><rect x='5' y='29' width='32' height='3' rx='1.5' fill='#C3D3E5'/><rect x='5' y='35' width='32' height='3' rx='1.5' fill='#C3D3E5'/><rect x='5' y='41' width='22' height='3' rx='1.5' fill='#C3D3E5'/></g>
`;

/** Resume photo. */
export const ResumeTileArt = () => <Art viewBox="0 0 72 60" body={resumeTileArt} className="rf-tool-art" />;

const checkTileArt = `
  <g transform='translate(8 3) rotate(-3)'><rect x='2.18' y='3.84' width='34' height='42.16' rx='1.5' fill='#0B1524' opacity='.2'/><rect width='34' height='42.16' rx='1.5' fill='#fff'/><rect x='2.72' y='2.72' width='28.56' height='36.72' fill='#DCE6F1'/><use href='#rf-cast-mark' x='2.72' y='2.72' width='28.56' height='36.72'/></g>
  <g transform='translate(32 34) rotate(3)'><rect x='2.18' y='3.4' width='34' height='20' rx='1.5' fill='#0B1524' opacity='.2'/><rect width='34' height='20' rx='1.5' fill='#fff'/><use href='#rf-art-sign' x='4' y='3.5' width='26' height='10.4' color='#163D64'/></g>
  <circle cx='56' cy='18' r='9' fill='#163D64'/>
  <path d='M51.4 16.9a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M57.6 19.6l2.7 2.7' fill='none' stroke='#fff' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** Pre-submission check. */
export const CheckTileArt = () => <Art viewBox="0 0 72 60" body={checkTileArt} className="rf-tool-art" />;

const aadhaarTileArt = `
  <g transform='translate(3 10)'><rect x='2.78' y='3.82' width='64' height='41' rx='4' fill='#0B1524' opacity='.2'/><rect width='64' height='41' rx='4' fill='#fff'/><rect y='6' width='64' height='3' fill='#F4C63F'/><rect y='9' width='64' height='3' fill='#163D64'/><rect x='7' y='17' width='14' height='18' fill='#E6EEF7'/><use href='#rf-cast-mark' x='7' y='17' width='14' height='18'/><rect x='27' y='18' width='26' height='3' rx='1.5' fill='#5B7FA8'/><rect x='27' y='25' width='18' height='3' rx='1.5' fill='#C3D3E5'/><rect x='27' y='32' width='30' height='3' rx='1.5' fill='#163D64'/></g>
`;

/** Aadhaar photo. */
export const AadhaarTileArt = () => <Art viewBox="0 0 72 60" body={aadhaarTileArt} className="rf-tool-art" />;

/* ---- the other tabs ---- */

const GOLD_LINE =
  "fill='none' stroke='#B98A12' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'";

/** A sheet of paper with its shadow. */
const paper = (width: number, height: number) =>
  `<rect x='2.2' y='3.9' width='${width}' height='${height}' rx='1.5' fill='#0B1524' opacity='.2'/>` +
  `<rect width='${width}' height='${height}' rx='1.5' fill='#fff'/>`;

/** The photo itself: the figure on its background. */
const photo = (x: number, y: number, width: number, height: number, background = "#DCE6F1") =>
  `<rect x='${x}' y='${y}' width='${width}' height='${height}' fill='${background}'/>` +
  `<use href='#rf-cast-mark' x='${x}' y='${y}' width='${width}' height='${height}'/>`;

const signature = (x: number, y: number, width: number) =>
  `<use href='#rf-art-sign' x='${x}' y='${y}' width='${width}' height='${width * 0.4}' color='#163D64'/>`;

const bar = (x: number, y: number, width: number, fill = "#C3D3E5") =>
  `<rect x='${x}' y='${y}' width='${width}' height='3' rx='1.5' fill='${fill}'/>`;

const tile = (body: string) => <Art viewBox="0 0 72 60" body={body} className="rf-tool-art" />;

/** An application form. Each exam gets its own band colour. */
const formTile = (band: string) =>
  tile(
    `<g transform='translate(15 2)'>${paper(42, 53)}<rect width='42' height='7' rx='1.5' fill='${band}'/>` +
      `${bar(5, 13, 16, "#163D64")}${bar(5, 19, 14)}${bar(5, 25, 16)}${photo(25, 12, 12, 15.4)}` +
      `${bar(5, 34, 32)}<rect x='5' y='40' width='22' height='9' fill='#F4F7FB'/>${signature(7, 40.5, 18)}</g>`
  );

const kitTile = tile(
  `<rect x='10' y='15' width='24' height='10' rx='2' fill='#0B1524'/><rect x='10' y='19' width='52' height='33' rx='2' fill='#0B1524'/>` +
    `<g transform='translate(14 8) rotate(-5)'>${paper(22, 30)}${bar(4, 5, 13, "#163D64")}${bar(4, 11, 14)}</g>` +
    `<g transform='translate(35 4) rotate(4)'>${paper(23, 29)}${photo(2, 2, 19, 24.4)}</g>` +
    `<path d='M6 30a2 2 0 0 1 2-2h56a2 2 0 0 1 2 2l-3 23a3 3 0 0 1-3 2H12a3 3 0 0 1-3-2z' fill='#163D64'/>${bar(15, 44, 20, "#F4C63F")}`
);

const mergeTile = tile(
  `<g transform='translate(6 11)'>${paper(60, 37)}${photo(5, 5, 21, 27)}<rect x='30' y='11' width='25' height='15' fill='#F4F7FB'/>${signature(31.5, 13.5, 22)}</g>`
);

const backgroundRemoverTile = tile(
  `<g transform='translate(15 2)'>${paper(42, 52)}<use href='#rf-art-room' x='3' y='3' width='36' height='46.3'/>` +
    `<rect x='21' y='3' width='18' height='46.3' fill='#fff'/><use href='#rf-cast-mark' x='3' y='3' width='36' height='46.3'/>` +
    `<path d='M21 0V52' stroke='#163D64' stroke-width='1.6'/></g>`
);

const kbTile = tile(
  `<g transform='translate(9 9)'><rect x='-3' y='-3' width='30' height='37' rx='1.5' fill='#C3D3E5'/><rect x='-6' y='-6' width='30' height='37' rx='1.5' fill='#8EA9C8'/>${paper(30, 37)}${photo(2.4, 2.4, 25.2, 32.4)}</g>` +
    `<g transform='translate(50 24)'>${paper(17, 21)}${photo(1.4, 1.4, 14.2, 18.2)}</g><path d='M42 20h12M50 16l4 4-4 4' ${GOLD_LINE}/>`
);

const whiteBackgroundTile = tile(
  `<g transform='translate(17 3)'>${paper(38, 49)}<rect x='3' y='3' width='32' height='43' fill='#fff' stroke='#8EA9C8' stroke-dasharray='3 2.4'/>` +
    `<use href='#rf-cast-mark' x='3' y='4.9' width='32' height='41.1'/></g>`
);

const dpiTile = tile(
  `<g transform='translate(17 3)'>${paper(38, 49)}${photo(3, 3, 32, 41.1)}` +
    `<path d='M3 11.2h32M3 19.4h32M3 27.6h32M3 35.8h32M11 3v41M19 3v41M27 3v41' stroke='#fff' stroke-width='.9' opacity='.75'/></g>` +
    `<path d='M8 6V44.1M5 6h6M5 25h6M5 44.1h6' ${GOLD_LINE}/>`
);

const nameDateTile = tile(
  `<g transform='translate(17 2)'>${paper(38, 53)}${photo(3, 3, 32, 36)}${bar(8, 42.5, 22, "#163D64")}${bar(11, 47.5, 16, "#5B7FA8")}</g>`
);

const faceCenteringTile = tile(
  `<g transform='translate(17 3)'>${paper(38, 49)}${photo(3, 3, 32, 41.1)}<path d='M19 5v37' stroke='#5B7FA8' stroke-dasharray='3 2.6'/>` +
    `<path d='M9 14V8h6M23 8h6v6M29 24v6h-6M15 30H9v-6' ${GOLD_LINE}/></g>`
);

const convertTile = tile(
  `<g transform='translate(7 5)'>${paper(29, 36)}${photo(2.3, 2.3, 24.4, 31.4)}</g><g transform='translate(36 17)'>${paper(29, 36)}${photo(2.3, 2.3, 24.4, 31.4)}</g>` +
    `<circle cx='36' cy='29' r='8' fill='#F4C63F'/><path d='M32 29h8M37 26l3 3-3 3' fill='none' stroke='#0B1524' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/>`
);

const signatureSlip = `${paper(58, 32)}${signature(6, 6.5, 46)}`;

const signatureBackgroundTile = tile(
  `<g transform='translate(7 13)'>${paper(58, 32)}<path d='M0 0h8v8H0zM16 0h8v8h-8zM32 0h8v8h-8zM48 0h8v8h-8zM8 8h8v8H8zM24 8h8v8h-8zM40 8h8v8h-8zM0 16h8v8H0zM16 16h8v8h-8zM32 16h8v8h-8zM48 16h8v8h-8zM8 24h8v8H8zM24 24h8v8h-8zM40 24h8v8h-8z' fill='#DCE6F1'/>${signature(6, 6.5, 46)}</g>`
);

const signatureResizeTile = tile(
  `<g transform='translate(4 7)'>${signatureSlip}</g><path d='M4 51h58M4 47.5v7M62 47.5v7M68 7v32M65.5 7h5M65.5 39h5' ${GOLD_LINE}/>`
);

const signatureCropTile = tile(
  `<g transform='translate(7 14)'>${signatureSlip}<path d='M-3 4v-7h7M54 -3h7v7M61 28v7h-7M4 35h-7v-7' ${GOLD_LINE}/></g>`
);

const signatureCleanerTile = tile(
  `<g transform='translate(5 17)'>${signatureSlip}</g><path d='M60 4l2.2 6.8L69 13l-6.8 2.2L60 22l-2.2-6.8L51 13l6.8-2.2zM46 5l1 3 3 1-3 1-1 3-1-3-3-1 3-1z' fill='#F4C63F'/>`
);

const signPhotoTile = tile(
  `<g transform='translate(17 2)'>${paper(38, 53)}${photo(3, 3, 32, 36)}${signature(3, 38.5, 32)}</g>`
);

/** The drawing for each link in the tabbed tool list, by its href. */
export const TOOL_TILE_ART: Record<string, React.ReactNode> = {
  "/passport-photo/": <PassportTileArt />,
  "/visa-photo/": <VisaTileArt />,
  "/baby-passport-photo/": <BabyTileArt />,
  "/tools/resume-photo/": <ResumeTileArt />,
  "/tools/compliance-checker/": <CheckTileArt />,
  "/aadhaar-photo/": <AadhaarTileArt />,
  "/tools/exam-package/": kitTile,
  "/exam-requirements/ssc/": formTile("#163D64"),
  "/exam-requirements/upsc/": formTile("#F4C63F"),
  "/exam-requirements/rrb/": formTile("#5B7FA8"),
  "/exam-requirements/ibps/": formTile("#0B1524"),
  "/tools/photo-signature-merge/": mergeTile,
  "/tools/background-removal/": backgroundRemoverTile,
  "/tools/resize-kb/": kbTile,
  "/tools/white-background/": whiteBackgroundTile,
  "/tools/dpi-converter/": dpiTile,
  "/tools/photo-with-name-date/": nameDateTile,
  "/tools/face-centering/": faceCenteringTile,
  "/exam-requirements/pan/": <PanDocArt tile />,
  "/exam-requirements/voter-id/": <VoterDocArt tile />,
  "/exam-requirements/driving-licence/": <LicenceDocArt tile />,
  "/exam-requirements/oci/": <OciDocArt tile />,
  "/convert/": convertTile,
  "/tools/signature-background-removal/": signatureBackgroundTile,
  "/tools/signature-resize/": signatureResizeTile,
  "/tools/signature-crop/": signatureCropTile,
  "/tools/signature-cleaner/": signatureCleanerTile,
  "/tools/sign-image/": signPhotoTile,
};
