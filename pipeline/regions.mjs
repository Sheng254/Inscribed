// Which administrative level people actually expect, per country.
// Natural Earth admin-1 mixes levels (Italian provinces, French departments), so some countries are grouped up.
const GROUP_BY_REGION = new Set([
  'IT',
  'FR',
  'ES',
  'BE',
  'PH',
  'SI',
  'AZ',
  'LV',
  'MT',
  'MK',
  'HU',
  'LK',
  'PT',
]);
const RENAME = {
  Toscana: 'Tuscany',
  Piemonte: 'Piedmont',
  Lombardia: 'Lombardy',
  Sicilia: 'Sicily',
  Sardegna: 'Sardinia',
  Puglia: 'Apulia',
  "Valle d'Aosta": 'Aosta Valley',
  'Friuli-Venezia Giulia': 'Friuli Venezia Giulia',
  'Trentino-Alto Adige': 'Trentino-Alto Adige',
  Bretagne: 'Brittany',
  Normandie: 'Normandy',
  Corse: 'Corsica',
  'Guyane française': 'French Guiana',
  'La Réunion': 'Réunion',
  "Provence-Alpes-Côte-d'Azur": "Provence-Alpes-Côte d'Azur",
  Andalucía: 'Andalusia',
  Cataluña: 'Catalonia',
  Aragón: 'Aragon',
  'País Vasco': 'Basque Country',
  'Castilla y León': 'Castile and León',
  'Castilla-La Mancha': 'Castilla-La Mancha',
  Valenciana: 'Valencian Community',
  'Islas Baleares': 'Balearic Islands',
  'Canary Is.': 'Canary Islands',
  'Foral de Navarra': 'Navarre',
  Walloon: 'Wallonia',
  Flemish: 'Flanders',
  'Capital Region': 'Brussels',
};
const SI = {
  'Jugovzhodna Slovenija': 'Southeast Slovenia',
  'Notranjsko-kraška': 'Littoral–Inner Carniola',
  Goriška: 'Gorizia',
  Osrednjeslovenska: 'Central Slovenia',
  'Obalno-kraška': 'Coastal–Karst',
};
Object.assign(RENAME, SI);

/**
 * Reviewed by hand. Where boundary data and UNESCO's own listing disagree we follow UNESCO's listing,
 * and marine sites are filed under the region that manages them.
 */
/** Single locations that sit on the wrong side of a simplified border. */
export const PART_OVERRIDES = {
  '1133quinquies-004': { iso: 'UA', name: 'Zakarpattia' },
  '1133quinquies-014': { iso: 'AT', name: 'Lower Austria' },
};
export const OVERRIDES = {
  1046: { iso: 'PT', name: 'Norte' },
  1411: { iso: 'UA', name: 'Sevastopol' }, // Tauric Chersonese, listed under Ukraine
  724: { iso: 'RS', name: 'Kosovo' }, // Medieval Monuments in Kosovo, listed under Serbia
  154: { iso: 'AU', name: 'Queensland' }, // Great Barrier Reef
  1326: { iso: 'US', name: 'Hawaii' }, // Papahānaumokuākea
};
/** Names that are wrong, transliterated or superseded in the boundary data, keyed by country. */
const FIX = {
  'LK:Uturumæ̆da paḷāta': 'North Central Province',
  'LK:Madhyama paḷāta': 'Central Province',
  'LK:Sabaragamuva paḷāta': 'Sabaragamuwa Province',
  'LK:Dakuṇu paḷāta': 'Southern Province',
  'DK:Denmark': 'Capital Region',
  'CO:Colombia': 'Pacific islands',
  'MX:Mexico': 'Mexico City',
  'BZ:Belize': 'Belize District',
  'FI:Finland Proper': 'Southwest Finland',
  'MT:Malta Xlokk': 'Malta, south-east',
  'MT:Malta Majjistral': 'Malta, north-west',
  'SG:Central Singapore Community Development Council': 'Central Singapore',
  'GR:Thessalia': 'Thessaly',
  'GR:Centre Macedonia': 'Central Macedonia',
  'NO:Hordaland': 'Vestland',
  'NO:Sogn og Fjordane': 'Vestland',
  'NO:Sør-Trøndelag': 'Trøndelag',
  'NO:Nord-Trøndelag': 'Trøndelag',
  'NO:Hedmark': 'Innlandet',
  'NO:Oppland': 'Innlandet',
  'NP:Narayani Zone': 'Bagmati Province',
  'NP:Bagmati Zone': 'Bagmati Province',
  'NP:Lumbini Zone': 'Lumbini Province',
  'NP:Sagarmatha Zone': 'Koshi Province',
  'MA:Meknès-Tafilalet': 'Fès-Meknès',
  'MA:Fès-méknas-boulmane': 'Fès-Meknès',
  'MA:Marrakesh-Tensift-El Haouz': 'Marrakesh-Safi',
  'MA:Tangier-Tetouan': 'Tangier-Tetouan-Al Hoceima',
  'MA:Doukkala Abda': 'Casablanca-Settat',
  'MA:Suss-Massa-Draa': 'Drâa-Tafilalet',
  'MA:Rabat-Salé-Zemmour-Zaër': 'Rabat-Salé-Kénitra',
};
const GB_NATIONS = new Set(['Scotland', 'Wales', 'Northern Ireland']);

/** @returns {{iso:string,name:string}} the user-facing region for one Natural Earth admin-1 feature */
export function regionOf(p, listedIso) {
  // Territories that Natural Earth treats as separate units but UNESCO lists under the sovereign state.
  if (p.iso_a2 !== listedIso) return { iso: listedIso, name: p.admin };
  if (listedIso === 'GB') {
    const nation = GB_NATIONS.has(p.geonunit) ? p.geonunit : null;
    return {
      iso: 'GB',
      name: nation ?? (p.region ? `${p.region.replace('Greater London', 'London')}, England` : 'England'),
    };
  }
  const own = p.name_en || p.name || p.admin;
  const name = GROUP_BY_REGION.has(listedIso) && p.region ? p.region : own;
  const fixed = FIX[`${listedIso}:${name}`];
  if (fixed) return { iso: listedIso, name: fixed };
  return {
    iso: listedIso,
    name: (RENAME[name] ?? name)
      .replace(/ Economic Region$/, '')
      .replace(/ \((Region .+|CAR)\)$/, '')
      .replace(
        / (Prefecture|Departament|Department|Governorate|Voivodeship|Province|Region|County|Canton|District|Oblast)$/,
        '',
      )
      .replace(/ S\.A\.R\.?$/, ''),
  };
}
