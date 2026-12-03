# OffsetCalc

Hull offsets to hydrostatics, curves of form, Bonjean curves, large-angle stability (IMO 2008 IS Code), a faired lines plan and a 3D hull. Everything is calculated in the browser; hulls are stored in the browser's local storage.

Live: https://offsetcalc.sujikumar.com

## Pages

| Path | What it does |
|---|---|
| `/` | Dashboard, live validation table |
| `/offsets/` | Offset table editor: paste from Excel, CSV import/export, m or mm, deck heights |
| `/fairness/` | Leave-one-out residual heat map, suggested values, inflexions, curvature |
| `/lines/` | Body plan, profile, half-breadth plan; DXF R12 and SVG export |
| `/3d/` | three.js view; STL, OBJ, PNG export |
| `/hydrostatics/` | Any draught and trim, free-trim equilibrium, Simpson worked sheet vs spline |
| `/curves/` | Curves of form, Bonjean curves, sectional-area curves |
| `/stability/` | KN/GZ by direct integration (Web Worker), cross curves, IS Code 2.2 criteria |
| `/projects/` | Several hulls, reference hulls, JSON backup/restore, v1 import |
| `/guide/` | Methods, conventions, validation, references |

## Engine (`src/lib`)

- `geom.ts`: monotone PCHIP (Fritsch–Carlson) surface through the offsets, and the dense integration grid.
- `hydro.ts`: hydrostatics at any waterline, sectional areas, Bonjean, curves of form, draught for a displacement, free-trim equilibrium.
- `stab.ts`: heeled-section polygon clipping, KN, GZ, and the IMO criteria.
- `tools.ts`: fairness residuals, Simpson sheet, table parsing, v1 import, DXF, STL and OBJ.
- `samples.ts`: Series 60 Cb 0.60 (Todd 1963, Table 3), Wigley, box barge, and the v1 sample hulls.

## Develop

```
npm ci
npm test        # engine validation: box exact, Wigley closed form, Series 60 published values
npm run build   # astro check + build + CSP headers
```

Cloudflare Pages settings:

- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `NODE_VERSION=22`

Old v1 URLs are redirected in `public/_redirects`.
