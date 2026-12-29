import { Art } from "./Art";

/* Drawings used only on the home page. */

const pathExamArt = `
  <g transform='translate(112 30) rotate(-3)'><rect x='6.58' y='9.4' width='254' height='320' rx='4' fill='#0B1524' opacity='.3'/><rect width='254' height='320' rx='4' fill='#fff'/><rect x='26' y='32' width='124' height='10' rx='5' fill='#163D64'/><rect x='26' y='60' width='100' height='6' rx='3' fill='#C3D3E5'/><rect x='26' y='76' width='112' height='6' rx='3' fill='#C3D3E5'/><rect x='26' y='92' width='84' height='6' rx='3' fill='#C3D3E5'/><rect x='26' y='108' width='104' height='6' rx='3' fill='#C3D3E5'/><rect x='158' y='26' width='72' height='92.6' fill='#E6EEF7' stroke='#5B7FA8' stroke-width='1.5' stroke-dasharray='5 4'/><rect x='26' y='146' width='204' height='6' rx='3' fill='#C3D3E5'/><rect x='26' y='164' width='176' height='6' rx='3' fill='#C3D3E5'/><rect x='26' y='182' width='204' height='6' rx='3' fill='#C3D3E5'/></g>
  <g transform='translate(286 22) rotate(5)'><g class='rf-lift'><rect x='3.62' y='5.64' width='106' height='132.05' rx='2' fill='#0B1524' opacity='.32'/><rect width='106' height='132.05' rx='2' fill='#fff'/><rect x='7.42' y='7.42' width='91.16' height='117.21' fill='#DCE6F1'/><use href='#rf-cast-parted' x='7.42' y='7.42' width='91.16' height='117.21'/></g></g>
  <g class='rf-slip' transform='translate(338 164) rotate(5)'><rect x='3.98' y='4.2' width='124' height='60' rx='3' fill='#0B1524' opacity='.32'/><rect width='124' height='60' rx='3' fill='#fff'/><use href='#rf-art-sign' x='12' y='8' width='100' height='40' color='#163D64'/></g>
`;

/** Form, photo and signature: the "Start here" path. */
export const PathExamArt = () => <Art viewBox="0 0 560 240" body={pathExamArt} fit="xMidYMin slice" />;

const pathPassportArt = `
  <g transform='translate(12 34) rotate(-6)'><rect x='3.66' y='5.92' width='108' height='146' rx='7' fill='#0B1524' opacity='.2'/><rect width='108' height='146' rx='7' fill='#163D64'/><rect width='9' height='146' fill='#0B1524' opacity='.3'/><g fill='none' stroke='#F4C63F' stroke-width='2'><circle cx='58' cy='60' r='22'/><ellipse cx='58' cy='60' rx='9.5' ry='22'/><path d='M36 60h44M39.5 48.5h37M39.5 71.5h37'/></g><rect x='38' y='102' width='40' height='3.5' rx='1.75' fill='#F4C63F'/><rect x='45' y='112' width='26' height='3.5' rx='1.75' fill='#F4C63F'/></g>
  <g transform='translate(48 108) rotate(6)'><g class='rf-lift'><rect x='3.26' y='5.19' width='88' height='109.62' rx='2' fill='#0B1524' opacity='.24'/><rect width='88' height='109.62' rx='2' fill='#fff'/><rect x='6.16' y='6.16' width='75.68' height='97.3' fill='#DCE6F1'/><use href='#rf-cast-bun' x='6.16' y='6.16' width='75.68' height='97.3'/></g></g>
`;

/** Passport and photo: the passport and visa path. */
export const PathPassportArt = () => <Art viewBox="0 0 170 250" body={pathPassportArt} fit="xMidYMid slice" />;

const pathToolsArt = `
  <g transform='translate(12 38) rotate(-5)'><rect x='4.22' y='4.68' width='136' height='84' rx='3' fill='#0B1524' opacity='.16'/><rect width='136' height='84' rx='3' fill='#F6F2EA'/><path d='M0 26h136M0 46h136M0 66h136' fill='none' stroke='#DDD5C4' stroke-width='1.2' stroke-linecap='round' stroke-linejoin='round'/><use href='#rf-art-sign' x='16' y='18' width='104' height='41.6' color='#163D64'/></g>
  <g transform='translate(46 108) rotate(4)'><g class='rf-lift'><rect x='3.26' y='5.19' width='88' height='109.62' rx='2' fill='#0B1524' opacity='.24'/><rect width='88' height='109.62' rx='2' fill='#fff'/><rect x='6.16' y='6.16' width='75.68' height='97.3' fill='#DCE6F1'/><use href='#rf-cast-turban' x='6.16' y='6.16' width='75.68' height='97.3'/></g></g>
`;

/** Signature slip and photo: the document utilities path. */
export const PathToolsArt = () => <Art viewBox="0 0 170 250" body={pathToolsArt} fit="xMidYMid slice" />;

const printSheetArt = `
  <g class='rf-sheet' transform='translate(48 50) rotate(-6)'><rect x='9.1' y='8.08' width='380' height='254' rx='3' fill='#0B1524' opacity='.4'/><rect width='380' height='254' rx='3' fill='#fff'/><rect x='16' y='18' width='78' height='100.29' fill='#DCE6F1'/><use href='#rf-cast-plait' x='16' y='18' width='78' height='100.29'/><rect x='106' y='18' width='78' height='100.29' fill='#DCE6F1'/><use href='#rf-cast-plait' x='106' y='18' width='78' height='100.29'/><rect x='196' y='18' width='78' height='100.29' fill='#DCE6F1'/><use href='#rf-cast-plait' x='196' y='18' width='78' height='100.29'/><rect x='286' y='18' width='78' height='100.29' fill='#DCE6F1'/><use href='#rf-cast-plait' x='286' y='18' width='78' height='100.29'/><rect x='16' y='131' width='78' height='100.29' fill='#DCE6F1'/><use href='#rf-cast-plait' x='16' y='131' width='78' height='100.29'/><rect x='106' y='131' width='78' height='100.29' fill='#DCE6F1'/><use href='#rf-cast-plait' x='106' y='131' width='78' height='100.29'/><rect x='196' y='131' width='78' height='100.29' fill='#DCE6F1'/><use href='#rf-cast-plait' x='196' y='131' width='78' height='100.29'/><rect x='286' y='131' width='78' height='100.29' fill='#DCE6F1'/><use href='#rf-cast-plait' x='286' y='131' width='78' height='100.29'/><path d='M10 124.5H370' fill='none' stroke='#8EA9C8' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round' stroke-dasharray='5 5'/><path d='M100 8V246M190 8V246M280 8V246' fill='none' stroke='#8EA9C8' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round' stroke-dasharray='5 5'/></g>
  <g class='rf-loose' transform='translate(364 150) rotate(8)'><g class='rf-lift'><rect x='3.94' y='6.04' width='122' height='152' rx='2' fill='#0B1524' opacity='.45'/><rect width='122' height='152' rx='2' fill='#fff'/><rect x='8' y='8' width='106' height='136.29' fill='#DCE6F1'/><use href='#rf-cast-plait' x='8' y='8' width='106' height='136.29'/></g></g>
`;

/** A sheet of eight passport photos: the most popular task. */
export const PrintSheetArt = () => <Art viewBox="0 0 520 350" body={printSheetArt} />;

const faultHeadSizeArt = `
  <rect width='70' height='90' fill='#DCE6F1'/>
  <svg width='70' height='90' viewBox='64 38 222 285.4'><use href='#rf-cast-parted' width='350' height='450'/></svg>
  <path class='rf-fault-line' d='M35 13.5c13 0 21.5 11.5 21.5 28.5S48 76 35 76 13.5 59 13.5 42 22 13.5 35 13.5z'/>
`;

/** Rejection reason: wrong head size. */
export const FaultHeadSizeArt = () => <Art viewBox="0 0 70 90" body={faultHeadSizeArt} className="rf-fault" />;

const faultBackgroundArt = `
  <use href='#rf-art-room' width='70' height='90'/>
  <use href='#rf-cast-turban' width='70' height='90'/>
  <path class='rf-fault-line' d='M4 87V4H66V87'/>
`;

/** Rejection reason: incorrect background. */
export const FaultBackgroundArt = () => <Art viewBox="0 0 70 90" body={faultBackgroundArt} className="rf-fault" />;

const faultLightingArt = `
  <rect width='70' height='90' fill='#DCE6F1'/>
  <use href='#rf-cast-elder' width='70' height='90'/>
  <path d='M35 0h35v90H31c3-14 8-20 5-34-3-12-3-30-1-56z' fill='#0B1524' opacity='.6'/>
  <path class='rf-fault-line' d='M35 3c-2 25-2 41 1 53 3 13-1 19-4 31'/>
`;

/** Rejection reason: poor lighting. */
export const FaultLightingArt = () => <Art viewBox="0 0 70 90" body={faultLightingArt} className="rf-fault" />;

const faultOffCentreArt = `
  <rect width='70' height='90' fill='#DCE6F1'/>
  <use href='#rf-cast-bun' x='21' y='0' width='70' height='90'/>
  <path class='rf-fault-line' d='M15 37a14.5 23 0 1 1 29 0a14.5 23 0 1 1-29 0'/>
`;

/** Rejection reason: face not centered. */
export const FaultOffCentreArt = () => <Art viewBox="0 0 70 90" body={faultOffCentreArt} className="rf-fault" />;

const faultDimensionsArt = `
  <rect width='70' height='90' fill='#fff'/>
  <rect y='21' width='70' height='48' fill='#DCE6F1'/>
  <use href='#rf-cast-plait' x='16.3' y='21' width='37.4' height='48.09'/>
  <path class='rf-fault-line' d='M3 3H67V87H3z'/>
`;

/** Rejection reason: wrong dimensions. */
export const FaultDimensionsArt = () => <Art viewBox="0 0 70 90" body={faultDimensionsArt} className="rf-fault" />;

const faultEyesArt = `
  <rect width='70' height='90' fill='#DCE6F1'/>
  <use href='#rf-cast-parted' width='70' height='90'/>
  <path d='M20 33.5c5-1.5 10-1.5 14 0h2c4-1.5 9-1.5 14 0v4c0 5-2.5 7-6.5 7s-6.5-2.5-7-7h-3c-.5 4.5-3 7-7 7s-6.5-2-6.5-7z' fill='#0B1524'/>
  <path d='M23.5 39l3-4M39.5 39l3-4' fill='none' stroke='#8EA9C8' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'/>
  <path class='rf-fault-line' d='M15 29H55V48H15z'/>
`;

/** Rejection reason: eyes not visible. */
export const FaultEyesArt = () => <Art viewBox="0 0 70 90" body={faultEyesArt} className="rf-fault" />;

/**
 * One step of the walkthrough: the sample photo with the step's marks drawn on
 * it. The photo is a CSS background (.rf-step in app/refined/home.css), not an
 * SVG <image>, which would download with the page however far down it is.
 */
function StepPhoto({ step, viewBox, marks }: { step: string; viewBox: string; marks: string }) {
  return (
    <div className={`rf-step ${step}`} aria-hidden="true">
      <div />
      <Art viewBox={viewBox} body={marks} />
    </div>
  );
}

const stepFindFaceMarks = `
  <path d='M98 70V50H118M168 50H188V70M188 130V150H168M118 150H98V130' stroke-width='7.5' fill='none' stroke='#F4C63F' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** Walkthrough step on the sample photo: find face. */
export const StepFindFaceArt = () => (
  <StepPhoto step="rf-step-before" viewBox="31 0 218 280" marks={stepFindFaceMarks} />
);

const stepCropMarks = `
  <path d='M31 0h218v280H31zM77 28v171h133V28z' fill='#0B1524' opacity='.62' fill-rule='evenodd'/>
  <path d='M77 52V28H101M186 28H210V52M210 175V199H186M101 199H77V175' stroke-width='7.5' fill='none' stroke='#F4C63F' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** Walkthrough step on the sample photo: crop. */
export const StepCropArt = () => (
  <StepPhoto step="rf-step-before" viewBox="31 0 218 280" marks={stepCropMarks} />
);

const stepBackgroundMarks = `
  <path d='M128 6V250' stroke-width='6.5' fill='none' stroke='#F4C63F' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** Walkthrough step on the sample photo: background. */
export const StepBackgroundArt = () => (
  <StepPhoto step="rf-step-split" viewBox="28 0 199 256" marks={stepBackgroundMarks} />
);

const stepResizeMarks = `
  <path d='M7 6h48v61.7H7z' fill='none' stroke='#C3D3E5'/>
  <path d='M8 79H54M8 75v8M54 75v8M63 7V67M59 7h8M59 67h8' fill='none' stroke='#B98A12' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** Walkthrough step on the sample photo: resize. */
export const StepResizeArt = () => (
  <StepPhoto step="rf-step-after" viewBox="0 0 70 90" marks={stepResizeMarks} />
);

const guideArt = `
  <g transform='translate(48 106.41)'><rect x='3.42' y='5.39' width='96' height='119.59' rx='2' fill='#0B1524' opacity='.2'/><rect width='96' height='119.59' rx='2' fill='#fff'/><rect x='6.72' y='6.72' width='82.56' height='106.15' fill='#DCE6F1'/><use href='#rf-cast-plait' x='6.72' y='6.72' width='82.56' height='106.15'/></g>
  <path d='M50 92.41H142M50 87.41v10M142 87.41v10' fill='none' stroke='#B98A12' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>
  <g transform='translate(160 66.55)'><rect x='4.06' y='6.19' width='128' height='159.45' rx='2' fill='#0B1524' opacity='.2'/><rect width='128' height='159.45' rx='2' fill='#fff'/><rect x='8.96' y='8.96' width='110.08' height='141.53' fill='#DCE6F1'/><use href='#rf-cast-turban' x='8.96' y='8.96' width='110.08' height='141.53'/></g>
  <path d='M162 52.55H286M162 47.55v10M286 47.55v10' fill='none' stroke='#B98A12' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>
  <g transform='translate(304 91.46)'><rect x='3.66' y='5.69' width='108' height='134.54' rx='2' fill='#0B1524' opacity='.2'/><rect width='108' height='134.54' rx='2' fill='#fff'/><rect x='7.56' y='7.56' width='92.88' height='119.42' fill='#DCE6F1'/><use href='#rf-cast-elder' x='7.56' y='7.56' width='92.88' height='119.42'/></g>
  <path d='M306 77.46H410M306 72.46v10M410 72.46v10' fill='none' stroke='#B98A12' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>
  <g transform='translate(428 121.36)'><rect x='3.18' y='5.09' width='84' height='104.64' rx='2' fill='#0B1524' opacity='.2'/><rect width='84' height='104.64' rx='2' fill='#fff'/><rect x='5.88' y='5.88' width='72.24' height='92.88' fill='#DCE6F1'/><use href='#rf-cast-bun' x='5.88' y='5.88' width='72.24' height='92.88'/></g>
  <path d='M430 107.36H510M430 102.36v10M510 102.36v10' fill='none' stroke='#B98A12' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>
  <rect x='35' y='231' width='496' height='34' rx='3' fill='#0B1524' opacity='.18'/>
  <rect x='32' y='226' width='496' height='34' rx='3' fill='#F4C63F'/>
  <path d='M42 226v14M52 226v8M62 226v8M72 226v8M82 226v8M92 226v14M102 226v8M112 226v8M122 226v8M132 226v8M142 226v14M152 226v8M162 226v8M172 226v8M182 226v8M192 226v14M202 226v8M212 226v8M222 226v8M232 226v8M242 226v14M252 226v8M262 226v8M272 226v8M282 226v8M292 226v14M302 226v8M312 226v8M322 226v8M332 226v8M342 226v14M352 226v8M362 226v8M372 226v8M382 226v8M392 226v14M402 226v8M412 226v8M422 226v8M432 226v8M442 226v14M452 226v8M462 226v8M472 226v8M482 226v8M492 226v14M502 226v8M512 226v8' fill='none' stroke='#0B1524' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round' opacity='.75'/>
`;

/** Four prints measured on one ruler: the first guide. */
export const GuideArt = () => <Art viewBox="0 0 560 300" body={guideArt} fit="xMidYMid slice" />;

const privacyArt = `
  <rect x='56' y='44' width='340' height='214' rx='14' fill='#04080F' opacity='.7'/>
  <rect x='50' y='38' width='340' height='214' rx='14' fill='#1D3F69'/>
  <rect x='62' y='50' width='316' height='190' rx='5' fill='#F2F6FA'/>
  <path d='M67 50h306a5 5 0 0 1 5 5v12H62V55a5 5 0 0 1 5-5z' fill='#C3D3E5'/>
  <path d='M14 252h412a4 4 0 0 1 4 4c0 12-8 20-20 20H30c-12 0-20-8-20-20a4 4 0 0 1 4-4z' fill='#2B5D9A'/>
  <path d='M180 252h80c0 6-4 9-10 9h-60c-6 0-10-3-10-9z' fill='#163D64'/>
  <g transform='translate(84 82)'><rect x='3.7' y='5.74' width='110' height='137' rx='2' fill='#0B1524' opacity='.16'/><rect width='110' height='137' rx='2' fill='#fff'/><use href='#rf-art-room' x='8' y='8' width='94' height='121'/><use href='#rf-cast-parted' x='8' y='8' width='94' height='120.86' class='rf-as-face'/><use href='#rf-cast-mark' x='8' y='8' width='94' height='120.86' class='rf-as-mark'/><path d='M19 33V19H33M77 19H91V33M91 101V115H77M33 115H19V101' fill='none' stroke='#B98A12' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/></g>
  <path d='M210 152h24M226 144l9 8-9 8' fill='none' stroke='#163D64' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'/>
  <g transform='translate(250 82)'><rect x='3.66' y='5.69' width='108' height='134.54' rx='2' fill='#0B1524' opacity='.16'/><rect width='108' height='134.54' rx='2' fill='#fff'/><rect x='7.56' y='7.56' width='92.88' height='119.42' fill='#DCE6F1'/><use href='#rf-cast-parted' x='7.56' y='7.56' width='92.88' height='119.42' class='rf-as-face'/><use href='#rf-cast-mark' x='7.56' y='7.56' width='92.88' height='119.42' class='rf-as-mark'/></g>
  <g><path d='M426 104h34a18 18 0 0 0 2-36 26 26 0 0 0-49-5 21 21 0 0 0-3 41z' fill='none' stroke='#8EA9C8' stroke-width='3' stroke-linecap='round' stroke-linejoin='round' stroke-dasharray='7 6'/><path d='M412 118L468 40' fill='none' stroke='#F4C63F' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/></g>
  <g transform='translate(440 146)'><rect x='-23' y='0' width='46' height='38' rx='6' fill='#F4C63F'/><path d='M-13 0v-11a13 13 0 0 1 26 0V0' fill='none' stroke='#F4C63F' stroke-width='6' stroke-linecap='round' stroke-linejoin='round'/><circle cy='15' r='5' fill='#0B1524'/><path d='M0 17v9' fill='none' stroke='#0B1524' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/></g>
`;

/** A laptop that keeps the photo to itself: the privacy band. */
export const PrivacyArt = () => <Art viewBox="0 0 500 310" body={privacyArt} />;
