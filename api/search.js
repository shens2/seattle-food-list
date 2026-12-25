// Vercel Serverless Function: GET /api/search?q=<query>
// Server-side proxy for Google Places API (New) SearchText.
// Uses GOOGLE_PLACES_API_KEY (falls back to GOOGLE_MAPS_API_KEY).

const PLACES_TIMEOUT_MS = 8000;

const FIELDS = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.priceLevel',
  'places.currentOpeningHours.openNow',
  'places.currentOpeningHours.weekdayDescriptions',
  'places.nationalPhoneNumber',
  'places.websiteUri',
  'places.googleMapsUri'
].join(',');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = (process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
  if (!apiKey) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'GOOGLE_PLACES_API_KEY not configured' });
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const q = String((req.query && req.query.q) || url.searchParams.get('q') || '').trim();
  if (!q) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(400).json({ error: 'Missing q parameter' });
  }

  try {
    const resp = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': FIELDS
      },
      body: JSON.stringify({
        textQuery: q,
        pageSize: 1,
        locationBias: {
          circle: {
            center: { latitude: 47.6101, longitude: -122.2015 },
            radius: 30000
          }
        }
      }),
      signal: AbortSignal.timeout(PLACES_TIMEOUT_MS)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(resp.status).json({ error: data.error?.message || 'Places Search error' });
    }
    const first = data.places?.[0] || null;
    if (!first) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(404).json({ error: 'No matching place found' });
    }
    // Cache valid responses at Vercel's edge for 30 min (stale-while-revalidate 24h) to protect quota
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
    return res.status(200).json(first);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    const code = err.name === 'TimeoutError' || err.name === 'AbortError' ? 504 : 500;
    return res.status(code).json({ error: err.message });
  }
};
