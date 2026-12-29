# Street vehicles

Thirteen GLB files, built from code in the same materials and proportions as the minibus.
All under 0.25 MB each, all forward **+Z**, all sitting on y = 0 with the origin between the
wheels.

| file | what it is | size (m) | tris |
| --- | --- | --- | --- |
| `minibus_white.glb` | the base minibus, off white | 4.70 × 1.70 × 2.00 | 1,700 |
| `minibus_blue.glb` | same, blue | 4.70 × 1.70 × 2.00 | 1,700 |
| `minibus_red.glb` | same, red | 4.70 × 1.70 × 2.00 | 1,700 |
| `minibus_striped.glb` | white with the blue and red Alexandria band | 4.70 × 1.70 × 2.00 | 1,760 |
| `minibus_worn.glb` | old and tired: beige, rust at the sills and arches, bleached roof, faded stripes | 4.70 × 1.70 × 2.00 | 2,036 |
| `minibus_private.glb` | private minibus: dark paint, taller windows, no stripe | 4.70 × 1.70 × 2.00 | 1,700 |
| `sedan_white.glb` | plain saloon | 4.50 × 1.75 × 1.46 | 1,196 |
| `sedan_blue.glb` | saloon, blue | 4.50 × 1.75 × 1.46 | 1,196 |
| `sedan_red.glb` | saloon, red | 4.50 × 1.75 × 1.46 | 1,196 |
| `hatchback_grey.glb` | small hatchback | 3.86 × 1.62 × 1.44 | 1,160 |
| `hatchback_white.glb` | small hatchback, white | 3.86 × 1.62 × 1.44 | 1,160 |
| `tuktuk_blue.glb` | auto rickshaw, canvas roof | 2.80 × 1.26 × 1.70 | 772 |
| `tuktuk_green.glb` | auto rickshaw, green | 2.80 × 1.26 × 1.70 | 772 |

## Named parts

Cars and minibuses: `body`, `door_side` (minibus only), `lights_front`, `lights_rear`,
`wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, plus `interior` and detail nodes.

Tuktuk has three wheels: `wheel_fl` is the single front wheel, `wheel_rl` and `wheel_rr` are
the rear pair.

Wheels spin on their local X axis.

## Source

`minibus.js` (shared materials and the minibus builder with the stripe, rust and window
options) and `streetcars.js` (sedan, hatchback, tuktuk). `export_all.mjs` writes every GLB:

```bash
node export_all.mjs
```

To add a colour, add a line to the `jobs` array. To make a worn version of any other body,
pass `{ rough: 0.78, metal: 0.04 }` and a duller colour.
