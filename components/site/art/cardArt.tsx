import { Art } from "./Art";

/* Drawings for the task cards on the home page and the related tools on tool pages. */

const examKitArt = `
  <rect x='48' y='38' width='62' height='24' rx='5' fill='#0B1524'/>
  <rect x='48' y='50' width='156' height='84' rx='5' fill='#0B1524'/>
  <g transform='translate(64 26) rotate(-7)'><rect x='2.82' y='4.76' width='66' height='88' rx='3' fill='#0B1524' opacity='.16'/><rect width='66' height='88' rx='3' fill='#fff'/><rect x='9' y='13' width='36' height='4.5' rx='2.25' fill='#163D64'/><rect x='9' y='25' width='46' height='4' rx='2' fill='#C3D3E5'/><rect x='9' y='35' width='40' height='4' rx='2' fill='#C3D3E5'/><rect x='9' y='45' width='46' height='4' rx='2' fill='#C3D3E5'/></g>
  <g transform='translate(106 10) rotate(2)'><g class='rf-lift'><rect x='2.78' y='4.59' width='64' height='79.73' rx='2' fill='#0B1524' opacity='.16'/><rect width='64' height='79.73' rx='2' fill='#fff'/><rect x='4.48' y='4.48' width='55.04' height='70.77' fill='#DCE6F1'/><use href='#rf-cast-elder' x='4.48' y='4.48' width='55.04' height='70.77' class='rf-as-face'/><use href='#rf-cast-mark' x='4.48' y='4.48' width='55.04' height='70.77' class='rf-as-mark'/></g></g>
  <g transform='translate(160 46) rotate(8)'><rect x='2.62' y='3.8' width='56' height='40' rx='3' fill='#0B1524' opacity='.16'/><rect width='56' height='40' rx='3' fill='#fff'/><use href='#rf-art-sign' x='5' y='8' width='46' height='18.4' color='#163D64'/></g>
  <path d='M36 86a5 5 0 0 1 5-5h170a5 5 0 0 1 5 5l-7 48a7 7 0 0 1-7 6H50a7 7 0 0 1-7-6z' fill='#163D64'/>
  <rect x='56' y='116' width='46' height='4' rx='2' fill='#F4C63F'/>
  <rect x='56' y='126' width='28' height='4' rx='2' fill='#F4C63F'/>
`;

/** A folder with form, photo and signature. */
export const ExamKitArt = () => <Art viewBox="0 0 252 150" body={examKitArt} />;

const signatureArt = `
  <g transform='translate(24 48) rotate(-5)'><rect x='4.46' y='4.68' width='148' height='84' rx='3' fill='#0B1524' opacity='.16'/><rect width='148' height='84' rx='3' fill='#F6F2EA'/><path d='M0 26h148M0 46h148M0 66h148' fill='none' stroke='#DDD5C4' stroke-width='1.2' stroke-linecap='round' stroke-linejoin='round'/><use href='#rf-art-sign' x='20' y='18' width='108' height='43.2' color='#5B7FA8' opacity='.5'/></g>
  <g transform='translate(88 18)'><g class='rf-lift'><rect x='4.3' y='4.32' width='140' height='66' rx='2' fill='#0B1524' opacity='.16'/><rect width='140' height='66' rx='2' fill='#fff'/><path d='M0 0h11v11h-11zM22 0h11v11h-11zM44 0h11v11h-11zM66 0h11v11h-11zM88 0h11v11h-11zM110 0h11v11h-11zM132 0h8v11h-8zM11 11h11v11h-11zM33 11h11v11h-11zM55 11h11v11h-11zM77 11h11v11h-11zM99 11h11v11h-11zM121 11h11v11h-11zM0 22h11v11h-11zM22 22h11v11h-11zM44 22h11v11h-11zM66 22h11v11h-11zM88 22h11v11h-11zM110 22h11v11h-11zM132 22h8v11h-8zM11 33h11v11h-11zM33 33h11v11h-11zM55 33h11v11h-11zM77 33h11v11h-11zM99 33h11v11h-11zM121 33h11v11h-11zM0 44h11v11h-11zM22 44h11v11h-11zM44 44h11v11h-11zM66 44h11v11h-11zM88 44h11v11h-11zM110 44h11v11h-11zM132 44h8v11h-8zM11 55h11v11h-11zM33 55h11v11h-11zM55 55h11v11h-11zM77 55h11v11h-11zM99 55h11v11h-11zM121 55h11v11h-11z' fill='#E6EEF7'/><use href='#rf-art-sign' x='17' y='10' width='106' height='42.4' color='#163D64'/><path d='M-7 6V-7H6M134 -7H147V6M147 60V73H134M6 73H-7V60' fill='none' stroke='#B98A12' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/></g></g>
`;

/** A signature lifted off its paper. */
export const SignatureArt = () => <Art viewBox="0 0 252 150" body={signatureArt} />;

const resizeStackArt = `
  <rect x='67' y='37' width='76' height='97.71' rx='2' fill='#0B1524' opacity='.16'/>
  <rect x='64' y='32' width='76' height='97.71' rx='2' fill='#8EA9C8'/>
  <rect x='60' y='28' width='76' height='97.71' rx='2' fill='#C3D3E5'/>
  <rect x='56' y='24' width='76' height='97.71' rx='2' fill='#8EA9C8'/>
  <rect x='52' y='20' width='76' height='97.71' rx='2' fill='#C3D3E5'/>
  <rect x='48' y='16' width='76' height='97.71' rx='2' fill='#8EA9C8'/>
  <rect x='44' y='12' width='76' height='97.71' rx='2' fill='#fff'/>
  <rect x='49.32' y='17.32' width='65.36' height='84.03' fill='#DCE6F1'/>
  <use href='#rf-cast-parted' x='49.32' y='17.32' width='65.36' height='84.03' class='rf-as-face'/>
  <use href='#rf-cast-mark' x='49.32' y='17.32' width='65.36' height='84.03' class='rf-as-mark'/>
  <path d='M150 75h20M163 68l8 7-8 7' fill='none' stroke='#B98A12' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/>
  <g transform='translate(184 46)'><g class='rf-lift'><rect x='2.46' y='4.2' width='48' height='59.79' rx='2' fill='#0B1524' opacity='.16'/><rect width='48' height='59.79' rx='2' fill='#fff'/><rect x='3.36' y='3.36' width='41.28' height='53.07' fill='#DCE6F1'/><use href='#rf-cast-parted' x='3.36' y='3.36' width='41.28' height='53.07' class='rf-as-face'/><use href='#rf-cast-mark' x='3.36' y='3.36' width='41.28' height='53.07' class='rf-as-mark'/></g></g>
`;

/** A heavy photo made light. */
export const ResizeStackArt = () => <Art viewBox="0 0 252 150" body={resizeStackArt} />;

const idCardsArt = `
  <g transform='translate(80 14) rotate(7)'><rect x='4.42' y='4.84' width='146' height='92' rx='6' fill='#0B1524' opacity='.16'/><rect width='146' height='92' rx='6' fill='#163D64'/><rect y='16' width='146' height='14' fill='#0B1524'/></g>
  <g transform='translate(30 40) rotate(-4)'><rect x='4.62' y='4.96' width='156' height='98' rx='6' fill='#0B1524' opacity='.16'/><rect width='156' height='98' rx='6' fill='#fff'/><path d='M6 0h144a6 6 0 0 1 6 6v15H0V6a6 6 0 0 1 6-6z' fill='#E6EEF7'/><rect x='12' y='8' width='62' height='6' rx='3' fill='#163D64'/><rect x='12' y='29' width='48' height='61.71' fill='#DCE6F1'/><use href='#rf-cast-bun' x='12' y='29' width='48' height='61.71' class='rf-as-face'/><use href='#rf-cast-mark' x='12' y='29' width='48' height='61.71' class='rf-as-mark'/><rect x='72' y='34' width='68' height='5' rx='2.5' fill='#5B7FA8'/><rect x='72' y='46' width='50' height='5' rx='2.5' fill='#C3D3E5'/><rect x='72' y='58' width='60' height='5' rx='2.5' fill='#C3D3E5'/><use href='#rf-art-sign' x='72' y='68' width='54' height='21.6' color='#163D64'/></g>
`;

/** Two ID cards. */
export const IdCardsArt = () => <Art viewBox="0 0 252 150" body={idCardsArt} />;

const photoCheckArt = `
  <g transform='translate(52 14) rotate(-4)'><rect x='3.1' y='4.99' width='80' height='99.66' rx='2' fill='#0B1524' opacity='.16'/><rect width='80' height='99.66' rx='2' fill='#fff'/><rect x='5.6' y='5.6' width='68.8' height='88.46' fill='#DCE6F1'/><use href='#rf-cast-turban' x='5.6' y='5.6' width='68.8' height='88.46' class='rf-as-face'/><use href='#rf-cast-mark' x='5.6' y='5.6' width='68.8' height='88.46' class='rf-as-mark'/></g>
  <g transform='translate(116 82) rotate(4)'><rect x='3.46' y='3.96' width='98' height='48' rx='3' fill='#0B1524' opacity='.16'/><rect width='98' height='48' rx='3' fill='#fff'/><use href='#rf-art-sign' x='9' y='6' width='80' height='32' color='#163D64'/></g>
  <circle cx='136' cy='26' r='13' fill='#163D64'/>
  <path d='M129.4 24.4a5 5 0 1 0 10 0a5 5 0 1 0-10 0M138.2 28.2l4 4' fill='none' stroke='#fff' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/>
  <circle cx='212' cy='82' r='13' fill='#163D64'/>
  <path d='M205.4 80.4a5 5 0 1 0 10 0a5 5 0 1 0-10 0M214.2 84.2l4 4' fill='none' stroke='#fff' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** A photo and a signature under a magnifier. No ticks: a check can warn, not approve. */
export const PhotoCheckArt = () => <Art viewBox="0 0 252 150" body={photoCheckArt} />;

const backgroundRemoverArt = `
  <g transform='translate(76 8)'><rect x='3.5' y='5.5' width='100' height='125.2' rx='2' fill='#0B1524' opacity='.16'/><rect width='100' height='125.2' rx='2' fill='#fff'/><use href='#rf-art-room' x='7' y='7' width='86' height='110.6'/><rect x='50' y='7' width='43' height='110.6' fill='#fff'/><use href='#rf-cast-bun' x='7' y='7' width='86' height='110.57' class='rf-as-face'/><use href='#rf-cast-mark' x='7' y='7' width='86' height='110.57' class='rf-as-mark'/><path d='M50 0V125' fill='none' stroke='#163D64' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'/><circle cx='50' cy='104' r='11' fill='#163D64'/><path d='M46 100l-4 4 4 4M54 100l4 4-4 4' fill='none' stroke='#fff' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/></g>
`;

/** One photo, half with its room and half on white. */
export const BackgroundRemoverArt = () => <Art viewBox="0 0 252 150" body={backgroundRemoverArt} />;
