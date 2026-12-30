# Vehicles

`npm run validate`, dry flat road, simulated / published. Cars without traction control or ABS are launched and braked with
ideal slip in this test, as a professional tester would.

| Car | 0-100 km/h, s | Top speed, km/h | 100-0 km/h, m | Same, wet | Peak lateral g | Published figures from |
|---|---|---|---|---|---|---|
| prius | 10.1 / 10.4 | 180 / 180 | 40.2 / n/a | 54.0 | 0.82 | carexpert.com.au, auto-data.net |
| civic | 7.4 / 6.7 | 232 / 225 | 36.2 / n/a | 48.5 | 0.92 | not checked yet |
| ae86 | 8.0 / 8.3 | 205 / 195 | 39.9 / n/a | 53.7 | 0.80 | not checked yet |
| camry | 8.3 / 8.1 | 217 / 217 | 40.3 / n/a | 54.3 | 0.83 | not checked yet |
| crv | 8.5 / 8.6 | 200 / 200 | 41.4 / n/a | 55.5 | 0.78 | not checked yet |
| rav4 | 7.8 / 8.1 | 180 / 180 | 41.3 / n/a | 55.4 | 0.78 | not checked yet |
| f150 | 5.7 / 6 | 172 / 172 | 44.1 / n/a | 59.4 | 0.72 | not checked yet |
| gclass | 6.4 / 6.1 | 210 / 210 | 44.1 / n/a | 59.1 | 0.69 | auto-data.net |
| model3 | 4.6 / 4.4 | 233 / 233 | 36.7 / n/a | 49.8 | 0.89 | ev-database.org |
| challenger | 5.3 / 4.9 | 297 / 283 | 34.1 / n/a | 45.8 | 0.94 | Car and Driver via Yahoo Autos, Edmunds, jordantimes.com (gear ratios) |
| p930 | 6.2 / 5.5 | 253 / 250 | 36.7 / n/a | 49.4 | 0.83 | newsroom.porsche.com data sheet, supercars.net (final drive) |
| r34 | 5.2 / 4.9 | 259 / 250 | 35.0 / 39.7 | 46.6 | 0.91 | autoevolution.com, supercars.net and jbskyline.net (gear ratios, 60-0 mph braking) |
| nsx | 6.0 / 5.9 | 277 / 270 | 34.7 / n/a | 46.9 | 0.90 | auto-data.net |
| f458 | 3.6 / 3.4 | 327 / 320 | 32.0 / 32.8 | 39.9 | 1.04 | ferrari.com, sbraceengineering.co.uk (factory data) |

**Outside the ±12 % band:** the Porsche 930 is slower than Porsche's claim of 5.5 s; one tested car took about 6.1 s to 60 mph.
The Skyline stops shorter than a period test.

**Skyline power.** The car was rated 280 PS under the Japanese makers' agreement. With exactly that the published acceleration
is out of reach, so its torque curve peaks near 315 PS. The game shows the official 280.

**Not checked yet.** Six cars (Civic, AE86, Camry, CR-V, RAV4, F-150) use figures from general knowledge. The game says so on
their specification sheet. Centre-of-gravity heights, spring rates, drag areas, tyre grip and torque-curve shapes are
estimates for every car, tuned so that the measurable results above come out right.

Edit cars in `tools/make-vehicles.mjs`, then `npm run vehicles` and `npm run validate`.
