// One-time helper: resolves Google Places IDs for the current spots in app.html
// Usage: node scripts/resolve-place-ids.js
// Stores only your .env key locally — never prints the key.

const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const raw of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && !(k in process.env)) process.env[k] = v;
  }
}

const API_KEY = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
if (!API_KEY) {
  console.error('Set GOOGLE_MAPS_API_KEY in .env first.');
  process.exit(1);
}

const QUERIES = [
  { id: 'paiks-noodle', q: "Paik's Noodle 677 120th Ave NE Bellevue WA" },
  { id: 'soi-thai', q: 'SOI Thai Restaurant & Bar 425 Urban Plz Kirkland WA' },
  { id: 'tt-bellevue', q: 'T&T Supermarket 12620 SE 41st Pl Bellevue WA' },
  { id: 'kajiken-cap-hill', q: 'Kajiken 1640 11th Ave Seattle WA' },
  { id: 'heytea', q: 'HEYTEA Seattle WA' },
  { id: 'tp-tea', q: 'TP Tea Bellevue WA' },
  { id: 'dough-zone', q: 'Dough Zone Dumpling House International District Seattle WA' }
];

(async () => {
  for (const item of QUERIES) {
    const resp = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': API_KEY,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location'
      },
      body: JSON.stringify({ textQuery: item.q, pageSize: 1 })
    });
    const data = await resp.json();
    const p = data.places?.[0];
    if (!resp.ok || !p) {
      console.log(`${item.id}: ERROR (${data.error?.message || 'not found'})`);
    } else {
      console.log(`${item.id}: placeId="${p.id}" | ${p.displayName?.text} | ${p.location?.latitude}, ${p.location?.longitude}`);
    }
  }
})();
