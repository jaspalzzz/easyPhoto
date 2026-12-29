import { Art } from "./Art";

/* Drawings for the KB resizer's three steps and its size range. */

const howToUploadArt = `
  <rect x='52' y='20' width='166' height='112' rx='8' fill='none' stroke='#5B7FA8' stroke-width='2' stroke-dasharray='7 6'/>
  <g transform='translate(94 12) rotate(-5)'><g class='rf-lift'><rect x='3.06' y='4.94' width='78' height='97.17' rx='2' fill='#0B1524' opacity='.16'/><rect width='78' height='97.17' rx='2' fill='#fff'/><rect x='5.46' y='5.46' width='67.08' height='86.25' fill='#DCE6F1'/><use href='#rf-cast-parted' x='5.46' y='5.46' width='67.08' height='86.25'/></g></g>
  <circle cx='184' cy='106' r='17' fill='#F4C63F'/>
  <path d='M184 114V98M177 105l7-7 7 7' fill='none' stroke='#0B1524' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** Step 1: upload a photo. */
export const HowToUploadArt = () => <Art viewBox="0 0 270 150" body={howToUploadArt} />;

const howToTargetArt = `
  <g transform='translate(38 24)'><rect x='3.4' y='4' width='90' height='44' rx='6' fill='#0B1524' opacity='.16'/><rect width='90' height='44' rx='6' fill='#fff'/><rect x='32' y='18' width='26' height='8' rx='4' fill='#C3D3E5'/></g>
  <g transform='translate(142 24)'><rect x='3.4' y='4' width='90' height='44' rx='6' fill='#0B1524' opacity='.16'/><rect width='90' height='44' rx='6' fill='#163D64'/><rect x='1.5' y='1.5' width='87' height='41' rx='5' fill='none' stroke='#B98A12' stroke-width='3'/><rect x='32' y='18' width='26' height='8' rx='4' fill='#fff'/></g>
  <g transform='translate(38 82)'><rect x='3.4' y='4' width='90' height='44' rx='6' fill='#0B1524' opacity='.16'/><rect width='90' height='44' rx='6' fill='#fff'/><rect x='27' y='18' width='36' height='8' rx='4' fill='#C3D3E5'/></g>
  <g transform='translate(142 82)'><rect x='3.4' y='4' width='90' height='44' rx='6' fill='#0B1524' opacity='.16'/><rect width='90' height='44' rx='6' fill='#fff'/><rect x='27' y='18' width='36' height='8' rx='4' fill='#C3D3E5'/></g>
`;

/** Step 2: tap the size. One button of four is chosen. */
export const HowToTargetArt = () => <Art viewBox="0 0 270 150" body={howToTargetArt} />;

const howToDownloadArt = `
  <g transform='translate(66 12)'><rect x='3.46' y='5.52' width='98' height='126' rx='3' fill='#0B1524' opacity='.16'/><rect width='98' height='126' rx='3' fill='#fff'/><rect x='19' y='14' width='60' height='77.14' fill='#DCE6F1'/><use href='#rf-cast-bun' x='19' y='14' width='60' height='77.14'/><rect x='19' y='102' width='60' height='5' rx='2.5' fill='#C3D3E5'/><rect x='19' y='111' width='38' height='5' rx='2.5' fill='#C3D3E5'/></g>
  <path d='M202 44v44M188 76l14 14 14-14' fill='none' stroke='#B98A12' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/>
  <path d='M180 96v12h44V96' fill='none' stroke='#163D64' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** Step 3: download. */
export const HowToDownloadArt = () => <Art viewBox="0 0 270 150" body={howToDownloadArt} />;

const sizeRangeArt = `
  <g><rect x='20' y='112' width='300' height='16' rx='8' fill='#C3D3E5'/><rect x='100' y='112' width='140' height='16' fill='#163D64'/></g>
  <path d='M100 100v40M240 100v40' fill='none' stroke='#B98A12' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/>
  <path d='M91 92h18l-9 11zM231 92h18l-9 11z' fill='#B98A12'/>
  <g transform='translate(134 10)'><rect x='2.94' y='4.79' width='72' height='89.69' rx='2' fill='#0B1524' opacity='.2'/><rect width='72' height='89.69' rx='2' fill='#fff'/><rect x='5.04' y='5.04' width='61.92' height='79.61' fill='#DCE6F1'/><use href='#rf-cast-plait' x='5.04' y='5.04' width='61.92' height='79.61'/></g>
  <circle cx='204' cy='20' r='12' fill='#2F7D5B'/>
  <path d='M198.96 20.6l3.6 3.84 6.96-7.92' fill='none' stroke='#fff' stroke-width='2.64' stroke-linecap='round' stroke-linejoin='round'/>
  <path d='M48 114.5l11 11m0-11l-11 11M281 114.5l11 11m0-11l-11 11' fill='none' stroke='#B2301F' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** A file that lands between the two limits. */
export const SizeRangeArt = () => <Art viewBox="0 0 340 170" body={sizeRangeArt} />;
