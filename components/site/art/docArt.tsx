import { Art } from "./Art";

/* Small ID documents for the home page's document list. */

/** `tile` pads the drawing to the shape used in the tabbed tool list. */
const doc = (body: string, tile?: boolean) => (
  <Art
    viewBox={tile ? "-6 -9 72 60" : "0 0 60 42"}
    body={body}
    className={tile ? "rf-tool-art" : "rf-doc"}
  />
);

const aadhaarDocArt = `
  <rect x='1' y='3' width='58' height='36' rx='4' fill='#fff' stroke='#C3D3E5' stroke-width='1.3'/>
  <rect x='1.6' y='8' width='56.8' height='2.4' fill='#F4C63F'/>
  <rect x='1.6' y='10.4' width='56.8' height='2.4' fill='#163D64'/>
  <rect x='6' y='17' width='13' height='16.7' fill='#E6EEF7'/>
  <use href='#rf-cast-mark' x='6' y='17' width='13' height='16.71'/>
  <rect x='24' y='18' width='24' height='3' rx='1.5' fill='#5B7FA8'/>
  <rect x='24' y='24' width='17' height='3' rx='1.5' fill='#C3D3E5'/>
  <rect x='24' y='31' width='30' height='3' rx='1.5' fill='#163D64'/>
`;

/** Aadhaar card. */
export const AadhaarDocArt = ({ tile }: { tile?: boolean }) => doc(aadhaarDocArt, tile);

const panDocArt = `
  <rect x='1' y='3' width='58' height='36' rx='4' fill='#E6EEF7' stroke='#C3D3E5' stroke-width='1.3'/>
  <rect x='6' y='9' width='28' height='3' rx='1.5' fill='#163D64'/>
  <rect x='6' y='16' width='20' height='3' rx='1.5' fill='#5B7FA8'/>
  <use href='#rf-art-sign' x='6' y='23' width='26' height='10.4' color='#163D64'/>
  <rect x='41' y='10' width='13' height='16.7' fill='#fff'/>
  <use href='#rf-cast-mark' x='41' y='10' width='13' height='16.71'/>
`;

/** PAN card. */
export const PanDocArt = ({ tile }: { tile?: boolean }) => doc(panDocArt, tile);

const ociDocArt = `
  <rect x='16' y='1' width='28' height='40' rx='3' fill='#163D64'/>
  <circle cx='30' cy='16' r='6.5' fill='none' stroke='#F4C63F' stroke-width='1.6'/>
  <path d='M23.5 16h13M30 9.5v13' stroke='#F4C63F' stroke-width='1.2'/>
  <rect x='23' y='28' width='14' height='2' rx='1' fill='#F4C63F'/>
  <rect x='25.5' y='32.5' width='9' height='2' rx='1' fill='#F4C63F'/>
`;

/** OCI booklet. */
export const OciDocArt = ({ tile }: { tile?: boolean }) => doc(ociDocArt, tile);

const licenceDocArt = `
  <rect x='1' y='3' width='58' height='36' rx='4' fill='#fff' stroke='#C3D3E5' stroke-width='1.3'/>
  <rect x='6' y='9' width='10' height='8' rx='1.5' fill='#F4C63F'/>
  <path d='M6 13h10M11 9v8' fill='none' stroke='#B98A12' stroke-width='.9' stroke-linecap='round' stroke-linejoin='round'/>
  <rect x='6' y='23' width='24' height='3' rx='1.5' fill='#5B7FA8'/>
  <rect x='6' y='30' width='30' height='3' rx='1.5' fill='#C3D3E5'/>
  <rect x='41' y='10' width='13' height='16.7' fill='#E6EEF7'/>
  <use href='#rf-cast-mark' x='41' y='10' width='13' height='16.71'/>
`;

/** Driving licence. */
export const LicenceDocArt = ({ tile }: { tile?: boolean }) => doc(licenceDocArt, tile);

const voterDocArt = `
  <rect x='15' y='1' width='30' height='40' rx='3' fill='#fff' stroke='#C3D3E5' stroke-width='1.3'/>
  <path d='M18 1.6h24a2.4 2.4 0 0 1 2.4 2.4v4H15.6V4A2.4 2.4 0 0 1 18 1.6z' fill='#163D64'/>
  <rect x='23.5' y='11' width='13' height='16.7' fill='#E6EEF7'/>
  <use href='#rf-cast-mark' x='23.5' y='11' width='13' height='16.71'/>
  <rect x='21' y='31' width='18' height='3' rx='1.5' fill='#5B7FA8'/>
  <rect x='24' y='36' width='12' height='2.2' rx='1.1' fill='#C3D3E5'/>
`;

/** Voter ID card. */
export const VoterDocArt = ({ tile }: { tile?: boolean }) => doc(voterDocArt, tile);
