# teachers.fyi

What school districts pay teachers, by role, degree and years taught, on a map.

```
npm install
npm run dev        # http://localhost:3000
npm test
npm run build      # static site in out/
```

## How it fits together

- `app/`, `components/`: the Explore page and the district page (`components/District.tsx`, opened with `?loc=TX&open=<district id>`). Next.js, exported as static files. The maps are SVG drawn with d3.
- `lib/pay.ts`: filters to figures. `lib/ask.ts`: a sentence to filters, by matching words. `lib/url.ts`: filters to a shareable link. `lib/schedule.ts`: reads a printed schedule for the pay calculator.
- `public/data/`: what the page loads. `states.json` (state averages), `d/TX.json` (one file per state), `r/TX-principal.json` (subjects, grades and other staff, where a state splits them), `s/TX.json` (schools), `f/TX.json` (full printed schedules, for the district page), `index.json` (place search).
- `public/geo/`: county shapes per state, from `node scripts/build_geo.mjs`.
- `scripts/build_data.py`: rebuilds `public/data/` from the collected pay files. Point `PAY_DATA` at them. They stay out of this repository, because some list individual staff.

## Rules for the figures

- **Posted** (what a schedule says) and **paid** (what staff were paid) are never ranked together.
- Missing stays blank. **≈** marks a figure that rests on a guess, such as years read off step order.
- Every district shows its source and school year.
- No names or staff IDs, ever. Small groups are shown.

## Sources

State education agencies, district salary schedules, NEA state averages, and NCES for locations. County and state shapes come from [us-atlas](https://github.com/topojson/us-atlas). Statewide schedule collections compiled by teacher unions in Connecticut and Missouri are left out until their reuse terms are settled. Inter and Inter Tight are under the [Open Font License](app/fonts/OFL.txt).

## License

The code is open source under the [MIT License](LICENSE). That covers the code only. The pay figures in `public/data/` and the averages in `scripts/nea-state-pay.json` come from the sources above, which may set their own terms for reuse.
