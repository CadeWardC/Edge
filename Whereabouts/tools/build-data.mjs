// Rebuild the data the game ships with: node Whereabouts/tools/build-data.mjs <folder with node_modules>
// The folder needs `npm i all-the-cities world-atlas world-countries` run in it first. Sources:
//   all-the-cities   GeoNames places with at least 1,000 people (CC BY 4.0, geonames.org)
//   world-atlas      Natural Earth 1:50m country shapes as TopoJSON (public domain)
//   world-countries  names, regions and flags of countries (ODbL)
// Writes data/cities.txt, data/countries.json and data/world.json beside this folder.
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = resolve(process.argv[2] || '.');
const require = createRequire(join(src, 'x.js'));
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const MIN_POP = 5000;

// Countries: code -> [name, continent, flag, ISO number (the id of its shape on the map), 1 if a sovereign state]
const CONTINENTS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania'];
const SHORT = { US: 'USA', GB: 'UK', AE: 'UAE', CD: 'DR Congo', CG: 'Congo', BA: 'Bosnia', CF: 'Central African Rep.', DO: 'Dominican Rep.' };
const countries = {};
for (const c of require('world-countries')) {
  let cont = c.region === 'Americas' ? (c.subregion === 'South America' ? 'South America' : 'North America') : c.region;
  if (!CONTINENTS.includes(cont)) continue; // Antarctic
  countries[c.cca2] = [SHORT[c.cca2] || c.name.common, CONTINENTS.indexOf(cont), c.flag || '', c.ccn3 || '', c.independent ? 1 : 0];
}

// Cities. Parts of a city (PPLX: Brooklyn, Queens) and places nobody lives in any more are left out.
const SKIP = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH', 'STLMT']);
const CA = { '01': 'AB', '02': 'BC', '03': 'MB', '04': 'NB', '05': 'NL', '07': 'NS', '08': 'ON', '09': 'PE', '10': 'QC', '11': 'SK', '12': 'YT', '13': 'NT', '14': 'NU' };
const AU = { '01': 'ACT', '02': 'NSW', '03': 'NT', '04': 'QLD', '05': 'SA', '06': 'TAS', '07': 'VIC', '08': 'WA' };
const rows = [], seen = new Set();
for (const c of require('all-the-cities')) {
  if ((c.population < MIN_POP && c.featureCode !== 'PPLC') || SKIP.has(c.featureCode) || !countries[c.country]) continue;
  const [lon, lat] = c.loc.coordinates;
  if (lat > 83 || lat < -56) continue;
  const admin = c.country === 'US' ? c.adminCode : c.country === 'CA' ? CA[c.adminCode] || '' : c.country === 'AU' ? AU[c.adminCode] || '' : '';
  const key = c.name + '|' + c.country + '|' + admin + '|' + lat.toFixed(1) + '|' + lon.toFixed(1);
  if (seen.has(key)) continue;
  seen.add(key);
  rows.push({ name: c.name.replace(/[\t\n]/g, ' '), cc: c.country, admin, lat, lon, pop: c.population, cap: c.featureCode === 'PPLC' ? 1 : 0 });
}
rows.sort((a, b) => b.pop - a.pop || (a.name < b.name ? -1 : 1));
// One capital per country: the most populous place marked as one.
const capOf = new Set();
for (const r of rows) if (r.cap) { if (capOf.has(r.cc)) r.cap = 0; else capOf.add(r.cc); }
writeFileSync(join(out, 'cities.txt'), rows.map(r => [r.name, r.cc, r.admin, r.lat.toFixed(3), r.lon.toFixed(3), r.pop, r.cap || ''].join('\t')).join('\n'));
writeFileSync(join(out, 'countries.json'), JSON.stringify({ continents: CONTINENTS, countries }));

// The map: every country but Antarctica, names dropped (the game has its own).
const world = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'));
const geoms = world.objects.countries.geometries.filter(g => g.id !== '010').map(g => ({ type: g.type, id: g.id, arcs: g.arcs }));
// Keep only the arcs still in use, renumbered.
const used = new Map(), arcs = [];
const renum = a => { const i = a < 0 ? ~a : a; if (!used.has(i)) { used.set(i, arcs.length); arcs.push(world.arcs[i]); } const n = used.get(i); return a < 0 ? ~n : n; };
for (const g of geoms) g.arcs = g.type === 'Polygon' ? g.arcs.map(r => r.map(renum)) : g.arcs.map(p => p.map(r => r.map(renum)));
writeFileSync(join(out, 'world.json'), JSON.stringify({ transform: world.transform, arcs, countries: geoms }));
console.log(`${rows.length} cities, ${Object.keys(countries).length} countries, ${geoms.length} shapes, ${capOf.size} capitals`);
