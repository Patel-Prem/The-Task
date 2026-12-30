# Roadline Auto — Vehicle Floor Mat Selector

A small vehicle selector web app for a car floor mat store. Customers pick their year, make, model, and (when fit depends on it) trim/seating to check coverage, view sample products, or submit an email request for uncovered or unlisted vehicles.

## Stack

- **Backend:** Java 17+, Spring Boot `4.2.1` (Spring Web MVC, Jackson 3, Spring Data JPA, Bean Validation), Maven with wrapper (`mvnw` / `mvnw.cmd`)
- **Database:** File-based H2 locally (`./data/vehiclefit`), switchable to PostgreSQL via environment variables
- **Frontend:** Plain HTML, CSS, and JavaScript served from `src/main/resources/static/` (no build step)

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
| `GET /api/fit` | Required `year`, `make`, `model` and optional `trim`. Returns `{"covered", "products", "layout"}`. `layout` holds the seats per row and what is behind them (`cargo`, `trunk` or `bed`); each product lists the `zones` it covers. Uncovered and unknown vehicles return `200` with `covered: false`; a missing or invalid trim, or a non-numeric year, returns `400`. |
| `POST /api/requests` | JSON body `{year, make, model, trim?, email}`. Validates with Bean Validation, saves via JPA, returns `201 {"id": ..., "message": "Request saved"}` or `400` with field-level messages. No endpoint lists saved emails. |
| `GET /api/version` | Returns `{"version": "<7-char commit or local>"}`. |

## Vehicles to Try

The full list is in [`catalog.json`](src/main/resources/catalog.json).

| Try | What it shows |
| --- | --- |
| 2023 Tesla Model Y, `5-Seat` then `7-Seat` | Seating changes the products |
| 2022 Ford F-150, `Regular Cab` then `SuperCrew` | One row of mats or two |
| 2021 Toyota Camry | No trim step, because it wouldn't change the fit |
| 2018 Smart Fortwo, 2022 Ferrari Roma, 2024 Lotus Emira | Not covered yet: request by email |
| Search `crv 21` or `2022 f150 supercrew` | Short years, nicknames and trims |
| VIN `5YJ3E1EA7KF317000` | Decodes to a 2019 Tesla Model 3 |

## Design Decisions

- **Small, readable classes:** Each concern lives in a small class or Java `record` (`CatalogService`, `VehicleController`, `VehicleRequestController`, `VersionController`, `ValidationErrorHandler`, `ValidYear`, `VehicleRequest`, `VehicleRequestRepository`).
- **Static JSON catalog:** Loaded once at startup with Jackson 3 (`tools.jackson.*`); trims are stored only where they change mat fit.
- **Strict request validation:** `VehicleRequestDto` strips whitespace in its compact constructor (converting blank strings to `null`) before Bean Validation runs; `@ValidYear` enforces `1980` through `current year + 1`, and `@Email` requires a dot in the domain.
- **Safe SQL column names:** Entity columns use `vehicle_year` and `vehicle_trim` to avoid reserved-word conflicts across H2 and PostgreSQL.
- **Frontend safety & accessibility:** Zero build step; all API/user text is inserted via `textContent` (never `innerHTML`); SKUs are never shown; prices are labelled as sample prices; focus moves to the new screen's heading on transitions (not on initial load or restore); submit button disables while sending; failed loads offer a **Try again** button.
- **Smart search & VIN decoding:** One combobox above the dropdowns supports quick catalog search (`2021 crv`, keyboard arrows/Enter/Escape) and 17-character VIN decoding via NHTSA's free vPIC API (called from the backend over `POST /api/vin` with a 4s connect/read timeout). Trim detection uses `ElectrificationLevel`, `FuelTypePrimary`/`FuelTypeSecondary`, `BodyCabType`, and `Seats` rather than relying on `Trim` alone, and returns `TRIM_REQUIRED` whenever unclear instead of guessing. VINs are never stored in the database, `localStorage`, or logs.
- **Remembered vehicle (`localStorage`):** After a successful `/api/fit` check (covered or uncovered catalog vehicles), only `year`, `make`, `model`, and `trim` are saved under `roadline.selectedVehicle` (never products or email). On reload, the app shows a loading message, re-checks `/api/fit`, and restores the right screen without moving focus. **Change vehicle** clears the saved entry and resets the selector. Blocked storage, corrupt data, or a `400` response falls back to the selector (clearing corrupt/`400` entries); network or `5xx` errors keep the saved value and offer **Try again** and **Choose another vehicle**.
- **`spring.jpa.open-in-view=false`:** Keeps database sessions scoped to repository operations rather than view rendering.

## Known Limits

- Mock catalog of 23 vehicles in `catalog.json` (not connected to a live inventory system). The "not covered" examples are makes I didn't find in TuxMat's own selector in December 2026.
- Sample product names, prices, and pure-CSS mat shapes (not real product photos or pricing).
- Local file-based H2 storage is lost on ephemeral container restarts unless `SPRING_DATASOURCE_URL` points to PostgreSQL.
- No rate limiting or duplicate-request deduplication on `POST /api/requests`.
- NHTSA vPIC occasionally omits seat counts (e.g. Honda Odyssey), in which case the app asks for trim/seating or opens the prefilled request form.

## AI Tools

Built with assistance from **Antigravity** and **Claude**.
