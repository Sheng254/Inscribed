import type { Cam } from './query';

/**
 * Where to land first at well-known places whose recorded point misses what people come to see.
 * UNESCO's point is often the middle of a park, or one part of several. These are chosen by hand and
 * labelled as such on screen; "UNESCO's point" is always one tap away, and every other place follows one rule.
 */
export interface MainView {
  name: string;
  cam: Cam;
  look?: 'survey' | 'imagery';
  /** Leave out mapped buildings where their boxes would misrepresent the monument, as with pyramids. */
  bare?: boolean;
  /** The monument is smaller than the terrain data can show, so the screen says so. */
  fine?: boolean;
}
const at = (
  name: string,
  lon: number,
  lat: number,
  zoom: number,
  bearing = 0,
  pitch = 64,
  look: MainView['look'] = 'imagery',
): MainView => ({ name, cam: [lon, lat, zoom, pitch, bearing], look });

export const MAIN: Record<number, MainView> = {
  28: at('Grand Prismatic Spring', -110.8382, 44.5251, 14, 0, 45),
  39: at('Ngorongoro Crater', 35.587, -3.17, 11.3, 20, 60),
  75: at('The canyon from the South Rim', -112.1, 36.09, 12.6, 10, 70),
  80: at('Mont-Saint-Michel', -1.5115, 48.6361, 15, 340, 64, 'survey'),
  86: { ...at('The Pyramids of Giza', 31.1325, 29.9765, 14.2, 320, 62, 'survey'), bare: true, fine: true },
  87: { ...at('Valley of the Kings', 32.6014, 25.7402, 14, 250, 66, 'survey'), fine: true },
  88: { ...at('Abu Simbel', 31.6258, 22.3372, 14.6, 300, 58, 'survey'), fine: true },
  98: at('The lower lakes', 15.612, 44.902, 13.6, 200, 60),
  120: at('Mount Everest', 86.925, 27.988, 12.1, 20, 72),
  202: at('The rock of Sigiriya', 80.76, 7.957, 14.4, 60, 70),
  274: at('The citadel of Machu Picchu', -72.545, -13.1631, 14.2, 335, 60),
  303: at('Devil’s Throat', -54.4367, -25.6953, 13.8, 20, 56),
  308: at('Yosemite Valley', -119.6, 37.728, 13.2, 75, 72),
  320: at('Sagrada Família', 2.1744, 41.4036, 16, 340, 58, 'survey'),
  326: { ...at('The Treasury', 35.4517, 30.3222, 14.2, 250, 64, 'survey'), fine: true },
  403: at('Kibo, the summit', 37.3556, -3.0674, 11.6, 10, 70),
  438: { ...at('The wall at Badaling', 116.012, 40.357, 13.8, 330, 66, 'survey'), fine: true },
  447: at('Uluru', 131.0369, -25.345, 13.4, 20, 70),
  455: at('The rock monasteries', 21.6285, 39.7235, 14.1, 340, 68),
  668: at('Angkor Wat', 103.867, 13.4125, 14.2, 90, 56),
  672: at('The islands of Ha Long Bay', 107.05, 20.9, 12.6, 20, 64),
  707: at('Potala Palace', 91.1172, 29.6577, 15.6, 0, 62, 'survey'),
  715: at('Rano Raraku, the statue quarry', -109.287, -27.1217, 14.1, 340, 64),
  722: { ...at('Batad rice terraces', 121.1358, 16.9346, 14, 20, 64), fine: true },
  1007: at('Table Mountain', 18.4098, -33.9628, 12.9, 180, 70),
  1037: at('Aletsch Glacier', 8.04, 46.47, 11.8, 340, 70),
  1040: at('The fortress of Masada', 35.3537, 31.3156, 14, 250, 68, 'survey'),
  1100: { ...at('Christ the Redeemer', -43.2105, -22.9519, 14.2, 90, 72), fine: true },
  1237: at('Tre Cime di Lavaredo', 12.302, 46.6187, 13.8, 180, 70),
  1418: at('The summit of Fuji', 138.7274, 35.3606, 12.3, 0, 68),
  1427: at('The summit craters', 14.9934, 37.751, 12.4, 340, 68),
  1726: at('Neuschwanstein', 10.7498, 47.5576, 15.2, 150, 68, 'survey'),
};
