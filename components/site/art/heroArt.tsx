import { Art } from "./Art";

/* The drawings inside the two upload boxes. Each is passed to a client component as a prop. */

const homeUploadArt = `
  <g transform='translate(16 18)'><rect x='4.54' y='6.68' width='152' height='184' rx='4' fill='#0B1524' opacity='.4'/><rect width='152' height='184' rx='4' fill='#fff'/><rect x='14' y='20' width='58' height='7' rx='3.5' fill='#163D64'/><rect x='14' y='38' width='66' height='5' rx='2.5' fill='#C3D3E5'/><rect x='14' y='50' width='48' height='5' rx='2.5' fill='#C3D3E5'/><rect x='14' y='62' width='60' height='5' rx='2.5' fill='#C3D3E5'/><rect x='14' y='74' width='40' height='5' rx='2.5' fill='#C3D3E5'/><rect x='92' y='20' width='46' height='59.1' fill='#E6EEF7' stroke='#5B7FA8' stroke-width='1.5' stroke-dasharray='4 3.5'/><rect x='14' y='100' width='124' height='5' rx='2.5' fill='#C3D3E5'/><rect x='14' y='112' width='124' height='5' rx='2.5' fill='#C3D3E5'/><rect x='14' y='124' width='86' height='5' rx='2.5' fill='#C3D3E5'/><rect x='14' y='142' width='62' height='28' rx='2' fill='#F4F7FB' stroke='#C3D3E5'/><use href='#rf-art-sign' x='19' y='145' width='50' height='20' color='#163D64'/><rect x='94' y='146' width='44' height='20' rx='4' fill='#163D64'/><path d='M110 156l4 4 8-9' fill='none' stroke='#fff' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'/></g>
  <g class='rf-settle'><g transform='translate(104.6 34.6)'><rect x='2.58' y='4.35' width='54' height='67.27' rx='2' fill='#0B1524' opacity='.3'/><rect width='54' height='67.27' rx='2' fill='#fff'/><rect x='3.78' y='3.78' width='46.44' height='59.71' fill='#DCE6F1'/><use href='#rf-cast-mark' x='3.78' y='3.78' width='46.44' height='59.71'/></g></g>
`;

/** A form with the photo about to land in its box: the home page upload box. */
export const HomeUploadArt = () => <Art viewBox="0 0 200 206" body={homeUploadArt} />;

const resizerUploadArt = `
  <rect x='37' y='35' width='108' height='138.86' rx='2' fill='#0B1524' opacity='.16'/>
  <rect x='34' y='30' width='108' height='138.86' rx='2' fill='#8EA9C8'/>
  <rect x='30' y='26' width='108' height='138.86' rx='2' fill='#C3D3E5'/>
  <rect x='26' y='22' width='108' height='138.86' rx='2' fill='#8EA9C8'/>
  <rect x='22' y='18' width='108' height='138.86' rx='2' fill='#C3D3E5'/>
  <rect x='18' y='14' width='108' height='138.86' rx='2' fill='#8EA9C8'/>
  <rect x='14' y='10' width='108' height='138.86' rx='2' fill='#fff'/>
  <rect x='21.56' y='17.56' width='92.88' height='119.42' fill='#DCE6F1'/>
  <use href='#rf-cast-elder' x='21.56' y='17.56' width='92.88' height='119.42'/>
  <path d='M158 90h26M176 82l9 8-9 8' fill='none' stroke='#F4C63F' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/>
  <g transform='translate(208 45)'><g class='rf-lift'><rect x='2.9' y='4.74' width='70' height='87.2' rx='2' fill='#0B1524' opacity='.16'/><rect width='70' height='87.2' rx='2' fill='#fff'/><rect x='4.9' y='4.9' width='60.2' height='77.4' fill='#DCE6F1'/><use href='#rf-cast-elder' x='4.9' y='4.9' width='60.2' height='77.4'/></g></g>
  <path d='M200 51V37H214M272 37H286V51M286 127V141H272M214 141H200V127' fill='none' stroke='#F4C63F' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/>
`;

/** A heavy photo and the same photo made light: the KB resizer upload box. */
export const ResizerUploadArt = () => <Art viewBox="0 0 290 180" body={resizerUploadArt} />;
