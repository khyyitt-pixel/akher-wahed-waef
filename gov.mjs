// gov.mjs — the 27 governorates of Egypt, placed where they really are.
// One world: every governorate is a district on the same map, at real relative
// distance, and each carries its own palette, signage and landmark silhouette.

import { makeDistrict } from './map3d.mjs?v=my0boaun';

const KM = 12;          // world units per real kilometre
const LAT0 = 30.04, LON0 = 31.24;

function at(lat, lon) {
  return { x: (lon - LON0) * 96 * KM, z: -(lat - LAT0) * 111 * KM };
}

const RAW = [
  ['cairo', 'القاهرة', 30.04, 31.24, { brick: ['#c08b62', '#caa079', '#a97c55', '#d2b08a', '#b58a63', '#c79771'], paint: ['#9aa8b0', '#b07a5c', '#8aa196'], roof: ['#7a6450', '#8a7157', '#6b5844'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e9dcc0', sand: '#c9ad83' },
    { type: 'mosque', name: 'قلعة صلاح الدين', stone: '#d8cbb0', dark: '#8fae94' }, 'القاهرة'],
  ['giza', 'الجيزة', 30.01, 31.13, { brick: ['#c49a72', '#d0a87e', '#b08a62'], paint: ['#b0a48e', '#9a8f7a'], roof: ['#8a7157', '#7a6450'] },
    { sky: ['#f0e2c8', '#d6d8d4', '#9db6cf', '#5f86ad'], fog: '#e8d9bb', sand: '#cdb083' },
    { type: 'pyramid', name: 'أهرامات الجيزة وأبو الهول', stone: '#dcc79b', dark: '#b39a6c' }, 'الجيزة'],
  ['alex', 'الإسكندرية', 31.20, 29.92, { brick: ['#d8cdb6', '#c9bda4', '#e0d6c2', '#bfb59e'], paint: ['#8fa6b8', '#a8bccc', '#c3cdd6'], roof: ['#8e8574', '#7d7566'] },
    { sky: ['#e9eef2', '#c6dcea', '#8dbdd8', '#4f93bd'], fog: '#dfe9ee', sand: '#d8cfae' },
    { type: 'lighthouse', name: 'قلعة قايتباي', stone: '#e0d6c0', dark: '#a99a7e' }, 'الإسكندرية'],
  ['qalyubia', 'القليوبية', 30.55, 31.22, { brick: ['#b98a62', '#c99e77', '#a87a55'], paint: ['#93a09a', '#b0a48c'], roof: ['#7a6450', '#6b5844'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e7d9bd', sand: '#c6ab80' },
    { type: 'statue', name: 'قناطر الخيرية', stone: '#cfc2a8', dark: '#8f8878' }, 'القليوبية'],
  ['sharqia', 'الشرقية', 30.60, 31.65, { brick: ['#c9a077', '#d5b28a', '#b58c63'], paint: ['#9aa8b0', '#b08a6c'], roof: ['#8a7157', '#7a6450'] },
    { sky: ['#eee0c4', '#d2d8d8', '#8fb7dc', '#5486b8'], fog: '#e6d8ba', sand: '#c9ae84' },
    { type: 'temple', name: 'تل بسطة', stone: '#d6c8a8', dark: '#a3927a' }, 'الشرقية'],
  ['daqahlia', 'الدقهلية', 31.05, 31.55, { brick: ['#c79c73', '#d2ae86', '#b08457'], paint: ['#9fb0b8', '#a89078'], roof: ['#7d6a55', '#8a7157'] },
    { sky: ['#ecdfc6', '#ccd8e0', '#8bb2d6', '#4c83bf'], fog: '#e7dabe', sand: '#c7ad84' },
    { type: 'mosque', name: 'جامع المنصورة الكبير', stone: '#dccfb6', dark: '#8aa892' }, 'الدقهلية'],
  ['kafrelsheikh', 'كفر الشيخ', 31.11, 30.94, { brick: ['#c5a07a', '#cfae88', '#ae8660'], paint: ['#94a8a0', '#b0a084'], roof: ['#7a6450', '#876f57'] },
    { sky: ['#ecdfc6', '#ccd8e0', '#8bb2d6', '#4c83bf'], fog: '#e7dabe', sand: '#c8ad85' },
    { type: 'fort', name: 'برج البرلس', stone: '#d0c4ac', dark: '#9a8d74' }, 'كفر الشيخ'],
  ['gharbia', 'الغربية', 30.87, 31.00, { brick: ['#c08b62', '#cb9d75', '#a97c55'], paint: ['#9aa8b0', '#b07a5c'], roof: ['#7a6450', '#8a7157'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e8dabd', sand: '#c8ae83' },
    { type: 'mosque', name: 'مسجد السيد البدوي', stone: '#dccdb0', dark: '#8fae94' }, 'الغربية'],
  ['monufia', 'المنوفية', 30.55, 30.99, { brick: ['#c39972', '#ceac84', '#ab825a'], paint: ['#9aa8b0', '#a89078'], roof: ['#7a6450', '#876f57'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e7d9bc', sand: '#c7ad82' },
    { type: 'statue', name: 'ميدان شبين الكوم', stone: '#cfc2a8', dark: '#8f8878' }, 'المنوفية'],
  ['beheira', 'البحيرة', 30.75, 30.55, { brick: ['#c69b71', '#d1ab83', '#ae8359'], paint: ['#93a8a0', '#b09a7c'], roof: ['#7d6a55', '#8a7157'] },
    { sky: ['#ecdfc6', '#cdd8dd', '#8fb4d4', '#4f86bf'], fog: '#e7d9bb', sand: '#c9ae83' },
    { type: 'statue', name: 'رشيد · قلعة قايتباي الأثرية', stone: '#d8cbb0', dark: '#a08f72' }, 'البحيرة'],
  ['ismailia', 'الإسماعيلية', 30.60, 32.27, { brick: ['#c9a87e', '#d4b48c', '#b28d63'], paint: ['#93a8a8', '#a8b0a0'], roof: ['#7d6a55', '#87745c'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e8dabd', sand: '#c9ae83' },
    { type: 'canal', name: 'قناة السويس', stone: '#d0c4ac', dark: '#9a8d74' }, 'الإسماعيلية'],
  ['portsaid', 'بورسعيد', 31.26, 32.30, { brick: ['#d6ccb6', '#c8bfa8', '#e2d9c6'], paint: ['#8fa6b8', '#a8bccc'], roof: ['#8e8574', '#7d7566'] },
    { sky: ['#e9eef2', '#c6dcea', '#8dbdd8', '#4f93bd'], fog: '#dfe9ee', sand: '#d6cdae' },
    { type: 'canal', name: 'مدخل قناة السويس', stone: '#d8cdb6', dark: '#a3967c' }, 'بورسعيد'],
  ['suez', 'السويس', 29.97, 32.55, { brick: ['#c1a17c', '#cdae88', '#a98763'], paint: ['#8fa0a8', '#a8a898'], roof: ['#7d6a55', '#87745c'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e7d9bd', sand: '#c8ad84' },
    { type: 'canal', name: 'مجرى قناة السويس', stone: '#d0c4ac', dark: '#9a8d74' }, 'السويس'],
  ['nsinai', 'شمال سيناء', 31.13, 33.62, { brick: ['#d3bb95', '#c8ae88', '#ddc8a4'], paint: ['#b8a888', '#a89878'], roof: ['#8a7a5e', '#7a6a52'] },
    { sky: ['#f0e4c8', '#d8dcd4', '#9fbbd4', '#5a8ab0'], fog: '#e9dcc0', sand: '#d2b98e' },
    { type: 'fort', name: 'العريش · ساحل سيناء', stone: '#ddceb0', dark: '#a89878' }, 'شمال سيناء'],
  ['ssinai', 'جنوب سيناء', 27.92, 34.33, { brick: ['#d8c19a', '#cbb08a', '#e2ceaa'], paint: ['#b0a080', '#9c8c70'], roof: ['#8f7d5f', '#7d6c52'] },
    { sky: ['#f2e6c8', '#d0e2e6', '#7fc0d8', '#3d90b8'], fog: '#eadfc4', sand: '#d6c096' },
    { type: 'mountain', name: 'جبل موسى ودير سانت كاترين', stone: '#d9c8a8', dark: '#a68f6c' }, 'جنوب سيناء'],
  ['benisuef', 'بني سويف', 29.07, 31.10, { brick: ['#c69c72', '#d2ac84', '#ae8359'], paint: ['#94a8a0', '#b09a7c'], roof: ['#7d6a55', '#87745c'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e7d9bd', sand: '#c8ae83' },
    { type: 'pyramid', name: 'هرم ميدوم', stone: '#d8c49a', dark: '#b09a72' }, 'بني سويف'],
  ['fayoum', 'الفيوم', 29.31, 30.84, { brick: ['#c9a179', '#d5b28a', '#b58a60'], paint: ['#93a8a0', '#b0a084'], roof: ['#7d6a55', '#87745c'] },
    { sky: ['#eee2c6', '#d2dcd8', '#8fb7d8', '#4f86c4'], fog: '#e8dabd', sand: '#cbb083' },
    { type: 'temple', name: 'وادي الحيتان · قارون', stone: '#d6c8a8', dark: '#a3927a' }, 'الفيوم'],
  ['minya', 'المنيا', 28.09, 30.75, { brick: ['#c49a72', '#d0a87e', '#b08a62'], paint: ['#94a8a0', '#b09a7c'], roof: ['#7d6a55', '#87745c'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e7d9bd', sand: '#c8ae83' },
    { type: 'temple', name: 'تل العمارنة · بني حسن', stone: '#d8c9a6', dark: '#a89478' }, 'المنيا'],
  ['asyut', 'أسيوط', 27.18, 31.18, { brick: ['#c2996f', '#cfaa82', '#ab8158'], paint: ['#94a8a0', '#b09a7c'], roof: ['#7d6a55', '#87745c'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e7d9bd', sand: '#c8ae83' },
    { type: 'mosque', name: 'جامع القيسارية', stone: '#dccfb6', dark: '#8aa892' }, 'أسيوط'],
  ['sohag', 'سوهاج', 26.56, 31.70, { brick: ['#c59c73', '#d1ad85', '#ad845a'], paint: ['#94a8a0', '#b09a7c'], roof: ['#7d6a55', '#87745c'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e7d9bd', sand: '#c9ae84' },
    { type: 'temple', name: 'معبد أبيدوس', stone: '#d9caa8', dark: '#a89578' }, 'سوهاج'],
  ['qena', 'قنا', 26.16, 32.72, { brick: ['#c9a077', '#d5b28a', '#b58c63'], paint: ['#94a8a0', '#b09a7c'], roof: ['#7d6a55', '#87745c'] },
    { sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], fog: '#e7d9bd', sand: '#c9ae84' },
    { type: 'temple', name: 'معبد دندرة', stone: '#dccdaa', dark: '#a89678' }, 'قنا'],
  ['luxor', 'الأقصر', 25.69, 32.64, { brick: ['#cda87e', '#d8b78f', '#b58f66'], paint: ['#c0a888', '#a89070'], roof: ['#8a7a5e', '#7a6a52'] },
    { sky: ['#f2e4c4', '#d8dcd0', '#8fb8d8', '#4a86c0'], fog: '#ecdcbc', sand: '#d2b689' },
    { type: 'temple', name: 'معبد الكرنك', stone: '#e0d2ac', dark: '#b09a72' }, 'الأقصر'],
  ['aswan', 'أسوان', 24.09, 32.90, { brick: ['#d3b48c', '#c8a67e', '#dcbf9a'], paint: ['#b0a080', '#9c8c70'], roof: ['#8f7d5f', '#7d6c52'] },
    { sky: ['#f4e6c6', '#d6dcd8', '#8dbad8', '#3f88bd'], fog: '#eddfc0', sand: '#d8c295' },
    { type: 'temple', name: 'معبد فيلة', stone: '#e2d4ae', dark: '#b39c74' }, 'أسوان'],
  ['redsea', 'البحر الأحمر', 27.26, 33.81, { brick: ['#d8c6a0', '#cbb58e', '#e2d2b0'], paint: ['#b0a488', '#9c9074'], roof: ['#8f8062', '#7d7052'] },
    { sky: ['#f2e8cc', '#cfe4ea', '#79c0d8', '#3890bc'], fog: '#ecdfc6', sand: '#d8c49a' },
    { type: 'lighthouse', name: 'ميناء الغردقة', stone: '#e0d8c4', dark: '#a89c80' }, 'البحر الأحمر'],
  ['newvalley', 'الوادي الجديد', 25.44, 30.55, { brick: ['#d6bd94', '#c9ae84', '#e0caa6'], paint: ['#b8a888', '#a89878'], roof: ['#8f8062', '#7d7052'] },
    { sky: ['#f4e8ca', '#d8ded6', '#9dbad4', '#5a8cb2'], fog: '#ecdfc0', sand: '#d8c194' },
    { type: 'fort', name: 'واحة الخارجة · معبد هيبس', stone: '#ddceb0', dark: '#a89878' }, 'الوادي الجديد'],
  ['matrouh', 'مطروح', 31.35, 27.24, { brick: ['#ddd0b4', '#d0c2a4', '#e6dac2'], paint: ['#a8bcc4', '#bcccd2'], roof: ['#9a8f78', '#877d68'] },
    { sky: ['#eef0ec', '#c8dfe8', '#8cc0d8', '#4a92bd'], fog: '#e6e6d6', sand: '#ded0aa' },
    { type: 'fort', name: 'مرسى مطروح · شاطئ عجيبة', stone: '#e6dcc4', dark: '#a89c80' }, 'مطروح'],
  ['damietta', 'دمياط', 31.42, 31.81, { brick: ['#d2c4a8', '#c6b89c', '#ded0b6'], paint: ['#93a8b0', '#a8b4b8'], roof: ['#8e8574', '#7d7566'] },
    { sky: ['#eaeef0', '#c8dce6', '#8dbcd6', '#4a90bc'], fog: '#e2e6dd', sand: '#d6caa8' },
    { type: 'mosque', name: 'جامع عمرو بن العاص', stone: '#ded0b4', dark: '#8aa892' }, 'دمياط'],
];

export const GOVS = RAW.map(([key, name, lat, lon, pal, sky, landmark, short]) => ({
  key, name, short, pos: at(lat, lon),
  theme: {
    brick: pal.brick, paint: pal.paint, roof: pal.roof,
    fog: sky.fog, sky: sky.sky, sand: sky.sand,
    station: 'محطة ' + short,
    stationShort: short,
    line: 'خط ' + short,
    mosque: 'جامع ' + short,
    coffee: 'قهوة ' + short,
    bakery: 'مخبز ' + short,
    street: 'شارع ' + short,
    juice: 'عصير قصب',
  },
  landmark,
  open: key === 'giza',
  seed: 1000 + key.length * 37 + name.length * 13,
}));

export const CAIRO = GOVS[0];
export function govByKey(k) { return GOVS.find((g) => g.key === k) || GOVS[0]; }
export function districtSpec(gov) {
  // المقطم owns its campus: the forecourt, the gate and the cliff are laid out by hand,
  // so the ordinary blocks keep off those plots
  const reserve = gov.mokattam
    ? [{ x1: 44, z1: 6, x2: 128, z2: 58 }, { x1: 34, z1: 92, x2: 136, z2: 122 }]
    : null;
  const d = makeDistrict({ id: gov.key, seed: gov.seed, theme: gov.theme, landmark: gov.landmark, reserve });
  d.origin = gov.pos;
  d.open = !!gov.open;
  d.govKey = gov.key;
  d.govName = gov.name;
  return d;
}

// كفر الحصة — a real Nile Delta village in مركز نبروه، محافظة الدقهلية, about 20 km
// from المنصورة and 120 km from Cairo, placed on the same map at those distances.
export const VILLAGE = {
  key: 'kafr-el-hissa',
  name: 'كفر الحصة',
  short: 'كفر الحصة',
  pos: at(31.115, 31.355),
  open: true,
  village: true,
  theme: {
    brick: ['#b5643f', '#c07348', '#a85a3a', '#c98a5f', '#9e5236'],
    paint: ['#cfc6b2', '#b8ab90', '#d8d0bd'],
    roof: ['#8a7157', '#7a6450'],
    fog: '#e8dcc4', sky: ['#ecdfc6', '#cfdced', '#8fb7dc', '#4f86c4'], sand: '#c2b189',
    station: 'موقف كفر الحصة',
    stationShort: 'كفر الحصة',
    line: 'نبروه ← المنصورة',
    mosque: 'جامع كفر الحصة',
    coffee: 'قهوة عم صابر',
    bakery: 'فرن كفر الحصة',
    street: 'شارع البحر',
    juice: 'عصير قصب',
  },
  landmark: { type: 'mosque', name: 'جامع كفر الحصة', stone: '#d8cbb0', dark: '#8fae94' },
  seed: 4417,
};

// المقطم — a real district of Cairo, not a governorate: the Muqattam plateau above the
// ring road, with الجامعة الحديثة للتكنولوجيا والمعلومات (MTI) on its south edge. Every
// tour ends here: the tourist is dropped at the university gate, exactly where he asked.
// Coordinates are the real ones, so the drive from any governorate is the real drive.
export const MOKATTAM = {
  key: 'mokattam',
  name: 'المقطم',
  short: 'المقطم',
  pos: at(30.0106, 31.2947),
  open: true,
  mokattam: true,
  theme: {
    brick: ['#c9b79a', '#d3c3a6', '#bda98c', '#dccdb2', '#c2ae90'],
    paint: ['#b8b0a0', '#a89e8c', '#cfc8b6'],
    roof: ['#8f8878', '#7d7668'],
    fog: '#efe6d2', sky: ['#efe6d0', '#d8dfe4', '#9fbcd6', '#5a8cbe'], sand: '#d9cbaa',
    station: 'موقف المقطم',
    stationShort: 'المقطم',
    line: 'خط المقطم',
    mosque: 'جامع المقطم',
    coffee: 'قهوة المقطم',
    bakery: 'فرن المقطم',
    street: 'شارع المقطم',
    juice: 'عصير قصب',
  },
  landmark: { type: 'university', name: 'الجامعة الحديثة للتكنولوجيا والمعلومات', stone: '#e2dccb', dark: '#a89f8a' },
  seed: 5521,
};
