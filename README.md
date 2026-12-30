# TuxMat vehicle selector (concept)

A redesign of the TuxMat vehicle selector. Customers find their vehicle by year, make and model (plus trim or seating where it changes the fit), see sample mats that fit, or request a vehicle that isn't covered yet.

**Live site:** <https://the-task.onrender.com/>

This is a concept project with sample data. It is not an official TuxMat site. The TuxMat name and logo belong to TuxMat and are used only for this task; no TuxMat photos are used.

## Stack

- **Backend:** Java 17+, Spring Boot `4.2.1` (Spring Web MVC, Jackson 3, Spring Data JPA, Bean Validation), Maven with wrapper (`mvnw` / `mvnw.cmd`)
- **Database:** File-based H2 locally (`./data/vehiclefit`), switchable to PostgreSQL via environment variables
- **Frontend:** Plain HTML, CSS, and JavaScript served from `src/main/resources/static/` (no build step), with Poppins from Google Fonts

## Setup & Running Locally

You need JDK 17 or newer, or Docker.

### Run tests
```powershell
# Windows
.\mvnw.cmd test

# macOS / Linux
./mvnw test
```

### Start the app
```powershell
# Windows
.\mvnw.cmd spring-boot:run

# macOS / Linux
./mvnw spring-boot:run
```
Open <http://localhost:8080> (or the port set in `PORT`).

### Run with Docker
```bash
docker build -t vehicle-fit-selector .
docker run --rm -p 8080:8080 -e RENDER_GIT_COMMIT=abcdef1234567890 vehicle-fit-selector
```

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | HTTP server port |
| `SPRING_DATASOURCE_URL` | `jdbc:h2:file:./data/vehiclefit` | JDBC URL (set to `jdbc:postgresql://...` for Postgres) |
| `SPRING_DATASOURCE_USERNAME` | `sa` | Database username |
| `SPRING_DATASOURCE_PASSWORD` | *(empty)* | Database password |
| `RENDER_GIT_COMMIT` | *(empty → `"local"`)* | Full commit hash; first 7 chars are returned by `GET /api/version` |
| `VPIC_BASE_URL` | `https://vpic.nhtsa.dot.gov` | Base URL for the NHTSA vPIC VIN decoder API |

## API Endpoints

| Method & Path | Description |
| --- | --- |
| `GET /api/options` | Optional `year`, `make`, `model` query params. Returns the next list of choices as a JSON array (`[]` when no trim step is needed or vehicle is unknown). Returns `400` for out-of-order params or non-numeric `year`. |
| `GET /api/search` | Query param `q`. Understands `2021 crv`, `crv 21`, `mx5` and `f150 supercrew`; ignores case, spaces and hyphens. `trim` is filled in when the text names one. At most 8 results; `[]` for blank, very short or VIN input. |
| `POST /api/vin` | JSON body `{"vin": "..."}`. Accepts spaces and lowercase; calls NHTSA vPIC `DecodeVinValues` from the backend with a 4s timeout. Returns `COVERED`, `TRIM_REQUIRED`, `NOT_COVERED`, or `UNKNOWN`; `400` for invalid/undecodable VIN; `502` if vPIC is unavailable. Uses `POST` so VINs are not logged in URLs. |
| `GET /api/fit` | Required `year`, `make`, `model` and optional `trim`. Returns `{"covered", "products", "layout"}`. `layout` holds the seats per row, what is behind them (`cargo`, `trunk` or `bed`), the body type and the real size in cm; each product lists the `zones` it covers. Uncovered and unknown vehicles return `200` with `covered: false`; a missing or invalid trim, or a non-numeric year, returns `400`. |
| `POST /api/requests` | JSON body `{year, make, model, trim?, email}`. Validates with Bean Validation, saves via JPA, returns `201 {"id": ..., "message": "Request saved"}` or `400` with field-level messages. No endpoint lists saved emails. |
| `GET /api/version` | Returns `{"version": "<7-char commit or local>"}`. |

## Vehicles to Try

The full list is in [`catalog.json`](src/main/resources/catalog.json).

| Try | What it shows |
| --- | --- |
| 2023 Tesla Model Y, `5-Seat` then `7-Seat` | Seating changes the cabin map and the products |
| 2022 Ford F-150, `Regular Cab` then `SuperCrew` | One row or two, and a truck bed with no mat |
| 2021 Toyota Camry | No trim step, because it wouldn't change the fit |
| 2018 Smart Fortwo, 2022 Ferrari Roma, 2024 Lotus Emira | Not covered yet: request by email |
| Search `crv 21` or `2022 f150 supercrew` | Short years, nicknames and trims |
| Search `2018 rav4` | No match, with a request form that is already started |
| VIN `5YJ3E1EA7KF317000` | Decodes to a 2019 Tesla Model 3 |

## Design Decisions

### Finding a vehicle
- **Two ways in.** One box takes a vehicle name or a VIN; the year, make and model lists sit right below it. Search and VIN results fill in those same lists, so there is only one flow to learn.
- **Choices survive a change.** Changing the year keeps the make and model if they still exist. A make with a single model selects it automatically.
- **Trim only when it matters.** Trims appear as buttons, and only for vehicles where they change the fit. If a VIN doesn't reveal the trim, the app asks instead of guessing.

### Going back
- Each screen is a browser history entry that carries the vehicle. The on-page **Back** button and the browser's Back button do the same thing and return with every choice filled in.
- **Start over** is separate. It clears the remembered vehicle, and Back undoes the move to the empty selector.

### My own ideas
- **Cabin map, drawn to scale.** The result screen draws the car from above using its real length, width, wheelbase and hood length, so a Miata looks small next to an F-150. Selecting a zone highlights the mats that fit it, and pointing at a product lights up the floor it covers. Zones are real buttons, so it works by keyboard and touch.
- **Look inside.** A 360° view from between the front seats shows the cabin and where each mat goes. Drag, or use the arrow keys, to look all the way round; a button makes the view fill the window. The cabin is drawn in 3D, so it works for every car without needing the manufacturers' images. Its shape comes from the car's real length, wheelbase, window line, glass height and roof width, and the pedals, gear selector, screen and dashboard follow the usual setup of the model (some trims differ). Seat and trim colours are one example. It is a simplified drawing, not a copy of the real interior. [three.js](https://threejs.org/) loads from the jsDelivr CDN only when the view is opened; if it can't load, a message points back to the car map.
- **The main page car follows the selection.** Picking a model or version redraws the car beside the form in its real shape and size, so customers see they have the right one before moving on. A vehicle that isn't covered shows empty mat outlines.
- **A loader that lays mats.** Gold mats unroll into the car row by row while an answer loads. It appears only after 300 ms, so fast answers are never held back. On a fresh result the mats unroll into the customer's own car once.
- **Search that understands how people type**, and VIN lookup through the back end using NHTSA vPIC. VINs go in a `POST` body and are never stored or logged by this app.

### Remembering the vehicle
- Only year, make, model and trim are saved in `localStorage` (`tuxmat.selectedVehicle`), never the email. The fit is checked again on return, so old results are never shown.

### Cart
- Each product has an **Add to cart** button, and the header shows the number of items. The cart page changes quantities, removes items and shows a subtotal.
- The cart is saved in `localStorage` (`tuxmat.cart`) and survives a reload. Only the product code, vehicle and quantity are saved. Names and prices come from `/api/fit` each time, so an old cart never shows an old price.
- If the Full Cabin Set for a vehicle is already in the cart, adding a mat it includes asks first. Adding the set when separate mats are in the cart offers to swap them for it. Cargo and trunk liners are not part of the set, so they are added straight away.
- **Start over** clears the vehicle but keeps the cart. One cart can hold mats for several vehicles.

### Accessibility
- Everything works with a keyboard. Focus moves to the new screen's heading, or to the first field with an error, and status changes are announced to screen readers.
- All animation, including the loader, is turned off for people who prefer reduced motion. The loading text still shows.

### Code
- The catalog is one JSON file loaded at startup. Products are worked out from the cabin layout, so seating really does change the result.
- API and user text is only ever inserted with `textContent`, never `innerHTML`.
- Requests are validated on the server, and no endpoint lists saved emails.

## Known Limits

- 23 sample vehicles, with sample products, prices and seat layouts. Sizes come from NHTSA's [Canadian Vehicle Specifications](https://vpic.nhtsa.dot.gov/api/) for one representative model year, stored in `catalog.json`. Truck bed lengths use the common box size for each cab. Body details are simplified illustrations, not blueprints.
- The "not covered" examples are makes I didn't find in TuxMat's own selector in December 2026.
- The cart has no checkout and stays in the browser it was made in.
- Requests are saved, but no email is sent.
- The default H2 file database is lost when a container restarts. Set `SPRING_DATASOURCE_URL` to PostgreSQL to keep requests.
- `POST /api/requests` has no rate limiting or duplicate check.
- The automated tests cover the back end. The front end was checked by hand in a browser.

## AI Tools

Built with assistance from **Antigravity** and **Claude**.
