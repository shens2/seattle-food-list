// Vercel Serverless Function: GET /api/config
// Returns the browser-safe Maps JavaScript API key (restrict it by HTTP referrer in Google Cloud).
// Never returns GOOGLE_PLACES_API_KEY (server-only).

module.exports = function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const mapsKey = (process.env.GOOGLE_MAPS_JS_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
  const placesKey = (process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    hasKey: Boolean(mapsKey || placesKey),
    mapsKey: mapsKey || null
  });
};
