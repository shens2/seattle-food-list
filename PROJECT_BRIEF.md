# Samuel's Seattle List — Project Brief

## Concept
A visually rich, personal guide to recommended **Food & Boba** spots across **Greater Seattle**, designed to feel curated and editorial — never generic. Built for both English and Chinese-speaking audiences (friends, visitors, and locals).

## Scope (v1)
- **Domain:** Food & Boba (data schema designed with a `kind` field so "places to go" — viewpoints, parks, cafes, activities — can be added cleanly later)
- **Geography:** Greater Seattle (Seattle neighborhoods + Bellevue, Redmond, Kirkland, Edmonds, Shoreline, etc.)
- **Languages:** English (`en`), Traditional Chinese (`zh-TW`), Simplified Chinese (`zh-CN`), persisted in user settings (`localStorage`). Always retain the original English place name alongside localized names for easy Google Maps lookup and street-sign matching.
- **Data Strategy:**
  - Start with curated placeholder Food & Boba entries in `data/` so we can design and build immediately.
  - Later ingest private Google exports dropped into `data/raw/` (gitignored), filter to Greater Seattle, deduplicate, and combine with handpicked spots and personal notes.

## Planned Features
- **Filtering:** Category/cuisine (e.g., Ramen, Dim Sum, Boba, Bakery, Sichuan, Taiwanese, Seafood, etc.), Area/Neighborhood, Vibe/Occasion, Price tier (`$`–`$$$`), and Wait/Reservation notes
- **Views:** Grid / Card layout and Compact List layout, each linking directly to Google Maps (plus optional interactive map view later)
- **Curated Details:** Personal blurb, "What to order" recommendations, practical tips (parking, best time, wait), and optional visit frequency badge from Timeline data
- **Settings:** Language switcher (`EN` / `繁體中文` / `简体中文`) and layout preference

## Tooling & Assets
- **Design guidance:** `.agents/skills/frontend-design/SKILL.md` (Anthropic `frontend-design` skill)
- **Vector visual assets:** QuiverAI MCP (`https://app.quiver.ai/mcp`) for cohesive custom SVGs (spot illustrations, category icons, decorative badges, empty states, logo/wordmark)

## Locked Design Direction (First Draft Built)
- **Colors:** Pacific Field Guide (`#F2F4F3` cloud background, `#18312A` evergreen pine ink/hero, `#C47D2C` amber accent, `#3A6678` Puget Sound slate secondary, `#DCE5D5` sage highlight)
- **Typography & Structure:** Yelp Local — `Poppins` paired with authentic `Noto Sans TC` / `Noto Sans SC` by `<html lang>`, compact list default view (with Cards / Mag / Map switcher), rating badges, spring entrance, lift hover, fade-up scroll reveal, ripple click feel, gentle float landing illustration
- **First draft:** `app.html` (standalone zero-build file with 10 Greater Seattle placeholder Food & Boba spots, full-viewport landing page, settings modal, trilingual switching, and `localStorage` persistence)

## Next Steps
- Ingest private Google exports once ready in `data/raw/` (filter to Greater Seattle, deduplicate, count visits, and replace placeholder entries)
- Authorize QuiverAI MCP (`https://app.quiver.ai/mcp`) to generate cohesive bespoke SVG illustrations & category artwork
- Optional: migrate `app.html` into a Vite + React + TypeScript project for deployment and modular data files
