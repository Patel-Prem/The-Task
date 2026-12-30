(() => {
    const $ = (id) => document.getElementById(id);
    const STORAGE_KEY = "tuxmat.selectedVehicle";
    const EMPTY_VEHICLE = { year: "", make: "", model: "", trim: "" };
    const ZONE_NAMES = { row1: "Front row", row2: "Second row", row3: "Third row", cargo: "Cargo area", trunk: "Trunk" };
    const priceFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

    const screens = { selector: $("selector-screen"), result: $("result-screen"), request: $("request-screen"), cart: $("cart-screen") };
    const headings = { selector: $("selector-heading"), result: $("result-heading"), request: $("request-heading"), cart: $("cart-heading") };
    const selects = { year: $("year-select"), make: $("make-select"), model: $("model-select") };
    const requestFields = { year: $("req-year"), make: $("req-make"), model: $("req-model"), trim: $("req-trim"), email: $("req-email") };

    /* ---------- Small helpers ---------- */

    // All text goes through textContent, so API and user text can never become markup
    function el(tag, className, ...children) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        node.append(...children);
        return node;
    }

    function toVehicle(source) {
        return {
            year: String(source.year ?? ""),
            make: source.make || "",
            model: source.model || "",
            trim: source.trim || ""
        };
    }

    function vehicleName(vehicle) {
        return [vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(" ");
    }

    function joinWords(words) {
        return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
    }

    function capitalize(word) {
        return word.charAt(0).toUpperCase() + word.slice(1);
    }

    /* ---------- API ---------- */

    const responseCache = new Map();

    // Catalog answers don't change during a visit, so going back is instant
    function getJson(url) {
        if (!responseCache.has(url)) {
            const pending = fetch(url).then((response) => {
                if (!response.ok) {
                    throw Object.assign(new Error("Request failed"), { status: response.status });
                }
                return response.json();
            });
            pending.catch(() => responseCache.delete(url));
            responseCache.set(url, pending);
        }
        return responseCache.get(url);
    }

    function withParams(path, vehicle) {
        const filled = Object.entries(vehicle).filter(([, value]) => value);
        return filled.length ? `${path}?${new URLSearchParams(filled)}` : path;
    }

    const getOptions = (vehicle) => getJson(withParams("/api/options", vehicle));
    const getFit = (vehicle) => getJson(withParams("/api/fit", vehicle));

    function postJson(url, body) {
        return fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
    }

    /* ---------- Remembered vehicle ---------- */

    function readSavedVehicle() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
            const valid = saved && /^\d{4}$/.test(saved.year) && typeof saved.make === "string" && saved.make
                && typeof saved.model === "string" && saved.model;
            return valid ? toVehicle(saved) : null;
        } catch {
            return null;
        }
    }

    function saveVehicle(vehicle) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(vehicle));
        } catch {
            // Storage blocked or full: the selector still works, it just won't be remembered
        }
    }

    function clearSavedVehicle() {
        try {
            localStorage.removeItem(STORAGE_KEY);
        } catch {
            // Storage blocked
        }
    }

    /* ---------- Navigation ----------
       Every screen is a browser history entry: { screen, vehicle, mode, depth }.
       The Back button on the page and the browser's own Back therefore do the same thing,
       and each entry carries the vehicle, so the choices are still there. */

    let view = { screen: "selector", vehicle: EMPTY_VEHICLE, depth: 0 };

    function updateCurrentView(changes) {
        view = { ...view, ...changes };
        history.replaceState(view, "");
    }

    function goTo(next) {
        view = { ...next, depth: view.depth + 1 };
        history.pushState(view, "");
        render(true);
    }

    function goBack() {
        if (view.depth > 0) {
            history.back();
        } else {
            updateCurrentView({ screen: "selector" });
            render(true);
        }
    }

    function startOver() {
        clearSavedVehicle();
        goTo({ screen: "selector", vehicle: EMPTY_VEHICLE });
    }

    function render(moveFocus) {
        clearSmartSearch();
        Object.entries(screens).forEach(([name, section]) => {
            section.hidden = name !== view.screen;
        });
        if (view.screen === "selector") {
            fillSelector(view.vehicle);
        } else if (view.screen === "result") {
            showResult(view.vehicle);
        } else if (view.screen === "cart") {
            showCart();
        } else {
            showRequest(view.vehicle, view.mode);
        }
        if (moveFocus) {
            window.scrollTo(0, 0);
            headings[view.screen].focus();
        }
    }

    /** Checks the fit, remembers the vehicle and opens the matching screen. Throws if the check fails. */
    async function openFit(vehicle) {
        const startedFrom = view;
        const fit = await withLoader(`Laying out mats for your ${vehicleName(vehicle)}`, getFit(vehicle));
        if (view.screen !== startedFrom.screen || view.depth !== startedFrom.depth) return;
        saveVehicle(vehicle);
        updateCurrentView({ vehicle });
        goTo(fit.covered
            ? { screen: "result", vehicle }
            : { screen: "request", mode: "not-covered", vehicle });
        // A fresh find lays the mats into the car once; going back shows them already in place
        $("cabin-map").classList.toggle("is-laying", fit.covered);
    }

    /* ---------- Selector ---------- */

    let selectorRun = 0;
    let retrySelector = null;

    function setOptions(select, placeholder, items, value) {
        const current = [...select.options].slice(1).map((option) => option.value);
        // Leave an unchanged list alone so a keyboard user keeps their place in it
        if (current.join("|") !== items.join("|")) {
            select.replaceChildren(new Option(placeholder, ""), ...items.map((item) => new Option(item, item)));
        }
        select.value = value;
        select.disabled = items.length === 0;
    }

    function showSelectorError(message, retry) {
        $("selector-error-text").textContent = message;
        $("selector-error").hidden = false;
        retrySelector = retry;
    }

    /**
     * Loads each list and keeps every choice that is still valid, so changing only the year
     * doesn't throw away the make and model.
     */
    async function fillSelector(wanted) {
        const run = ++selectorRun;
        const choice = { ...EMPTY_VEHICLE };
        $("selector-error").hidden = true;
        $("check-fit-btn").disabled = true;
        const slow = setTimeout(() => {
            showBusy($("selector-status"), "Loading vehicles…");
        }, 300);

        try {
            for (const step of ["year", "make", "model"]) {
                const ready = step === "year" || (step === "make" ? choice.year : choice.make);
                const items = ready ? await getOptions(choice) : [];
                if (run !== selectorRun) return;
                if (items.includes(wanted[step])) {
                    choice[step] = wanted[step];
                } else if (step === "model" && items.length === 1) {
                    choice.model = items[0];
                }
                setOptions(selects[step], capitalize(step), items, choice[step]);
            }

            const trims = choice.model ? await getOptions(choice) : [];
            if (run !== selectorRun) return;
            if (trims.includes(wanted.trim)) {
                choice.trim = wanted.trim;
            }
            showTrims(trims, choice.trim);
            updateCurrentView({ vehicle: choice });
            showSelectedCar(choice, trims);
            $("check-fit-btn").disabled = !choice.model || (trims.length > 0 && !choice.trim);
        } catch {
            if (run !== selectorRun) return;
            showSelectorError("Couldn't load the vehicle list. Check your connection and try again.", () => fillSelector(wanted));
        } finally {
            clearTimeout(slow);
            if (run === selectorRun) {
                $("selector-status").textContent = "";
            }
        }
    }

    function showTrims(trims, selected) {
        $("trim-group").hidden = trims.length === 0;
        $("trim-options").replaceChildren(...trims.map((trim) => {
            const radio = el("input");
            radio.type = "radio";
            radio.name = "trim";
            radio.value = trim;
            radio.checked = trim === selected;
            return el("label", "pill", radio, el("span", "", trim));
        }));
    }

    /* The car beside the form follows the selection. Until a version is chosen it previews the first one. */

    let heroRun = 0;
    let heroShown = "";

    async function showSelectedCar(vehicle, trims) {
        const run = ++heroRun;
        let layout = SAMPLE_SUV;
        let caption = "";
        let state = "is-lit";
        if (vehicle.model) {
            try {
                const fit = await getFit({ ...vehicle, trim: vehicle.trim || trims[0] || "" });
                if (run !== heroRun) return;
                if (fit.covered) {
                    layout = fit.layout;
                    caption = `${vehicleName(vehicle)}\n${toFeet(layout.size.length)} long, ${toFeet(layout.size.width)} wide`;
                } else {
                    layout = SAMPLE_SEDAN;
                    caption = `${vehicleName(vehicle)}\nNot covered yet`;
                    state = "is-empty";
                }
            } catch {
                if (run !== heroRun) return;
                // Only a picture: keep the sample car, the form reports real problems
            }
        }

        $("hero-caption").textContent = caption;
        $("hero-cabin").classList.toggle("has-vehicle", Boolean(caption));
        const drawing = state + JSON.stringify(layout);
        if (drawing === heroShown) return;
        const isFirst = heroShown === "";
        heroShown = drawing;
        const car = drawCar(layout);
        car.classList.add(state);
        $("hero-car").classList.toggle("is-laying", !isFirst && state === "is-lit");
        $("hero-car").replaceChildren(car);
    }

    async function submitSelector(event) {
        event.preventDefault();
        const button = $("check-fit-btn");
        if (button.disabled) return;
        button.disabled = true;
        $("selector-error").hidden = true;
        try {
            await openFit(view.vehicle);
        } catch {
            showSelectorError("Couldn't check the fit. Check your connection and try again.", () => $("selector-form").requestSubmit());
        } finally {
            button.disabled = false;
        }
    }

    /* ---------- Quick search and VIN ---------- */

    const smartInput = $("smart-input");
    const listbox = $("smart-listbox");
    let searchRun = 0;
    let searchTimer = null;
    let searchResults = [];
    let activeIndex = -1;

    // 17 characters ending in digits. With spaces it must also avoid I, O and Q, which VINs never use,
    // otherwise "2022 hyundai tucson" would count as a VIN.
    function looksLikeVin(text) {
        const trimmed = text.trim();
        const compact = trimmed.replace(/\s+/g, "");
        return /^[a-z0-9]{13}\d{4}$/i.test(compact) && (!/\s/.test(trimmed) || !/[ioq]/i.test(compact));
    }

    function closeSuggestions() {
        searchResults = [];
        activeIndex = -1;
        listbox.replaceChildren();
        listbox.hidden = true;
        smartInput.setAttribute("aria-expanded", "false");
        smartInput.removeAttribute("aria-activedescendant");
    }

    function clearSmartMessages() {
        $("smart-status").textContent = "";
        $("smart-error").hidden = true;
        $("smart-request-btn").hidden = true;
    }

    function clearSmartSearch() {
        searchRun++;
        clearTimeout(searchTimer);
        smartInput.value = "";
        $("decode-vin-btn").hidden = true;
        closeSuggestions();
        clearSmartMessages();
    }

    function showSmartError(message) {
        $("smart-error").textContent = message;
        $("smart-error").hidden = false;
    }

    function setActiveSuggestion(index) {
        activeIndex = index;
        [...listbox.children].forEach((item, i) => {
            item.classList.toggle("is-active", i === index);
            item.setAttribute("aria-selected", String(i === index));
        });
        smartInput.setAttribute("aria-activedescendant", listbox.children[index].id);
        listbox.children[index].scrollIntoView({ block: "nearest" });
    }

    function suggestionNote(item) {
        if (!item.covered) return "Not covered yet";
        return !item.trim && item.trims.length ? `Pick ${joinWords(item.trims).replace(" and ", " or ")}` : "";
    }

    async function runSearch(query) {
        const run = ++searchRun;
        const slow = setTimeout(() => {
            if (run === searchRun) showBusy($("smart-status"), "Searching…");
        }, LOADER_DELAY);
        let results;
        try {
            results = await getJson(`/api/search?${new URLSearchParams({ q: query })}`);
        } catch {
            if (run !== searchRun) return;
            $("smart-status").textContent = "";
            showSmartError("Search isn't responding. Use the lists below instead.");
            return;
        } finally {
            clearTimeout(slow);
        }
        if (run !== searchRun) return;
        $("smart-status").textContent = "";
        closeSuggestions();
        if (results.length === 0) {
            $("smart-status").textContent = `No match for “${query}”. Check the spelling, or ask us to add it.`;
            $("smart-request-btn").hidden = false;
            return;
        }
        searchResults = results;
        listbox.replaceChildren(...results.map((item, index) => {
            const row = el("li", "suggestion", el("strong", "", vehicleName(item)), el("small", "", suggestionNote(item)));
            row.id = `smart-option-${index}`;
            row.setAttribute("role", "option");
            row.setAttribute("aria-selected", "false");
            row.addEventListener("mousedown", (event) => {
                event.preventDefault();
                selectSuggestion(item);
            });
            return row;
        }));
        listbox.hidden = false;
        smartInput.setAttribute("aria-expanded", "true");
    }

    async function askForTrim(vehicle, message) {
        clearSmartSearch();
        $("smart-status").textContent = message;
        await fillSelector(vehicle);
        $("trim-options").querySelector("input")?.focus();
    }

    async function selectSuggestion(item) {
        const vehicle = toVehicle(item);
        if (item.covered && item.trims.length && !item.trim) {
            await askForTrim(vehicle, `${vehicleName(vehicle)} selected. Choose the version below.`);
            return;
        }
        closeSuggestions();
        try {
            await openFit(vehicle);
        } catch {
            showSmartError("Couldn't check the fit. Check your connection and try again.");
        }
    }

    async function lookUpVin() {
        const button = $("decode-vin-btn");
        if (button.disabled) return;
        button.disabled = true;
        clearSmartMessages();
        const startedFrom = view;
        try {
            const response = await withLoader("Looking up your VIN", postJson("/api/vin", { vin: smartInput.value.replace(/\s+/g, "") }));
            const data = await response.json();
            if (view.screen !== startedFrom.screen || view.depth !== startedFrom.depth) return;
            if (!response.ok) {
                showSmartError(data.message);
                return;
            }
            const vehicle = toVehicle(data);
            if (data.status === "TRIM_REQUIRED") {
                await askForTrim(vehicle, `Your VIN is a ${vehicleName(vehicle)}. It doesn't say which version, so choose it below.`);
            } else if (data.status === "UNKNOWN") {
                goTo({ screen: "request", mode: "unlisted", vehicle });
            } else {
                await openFit(vehicle);
            }
        } catch {
            showSmartError("VIN lookup isn't responding. Use the lists below instead.");
        } finally {
            button.disabled = false;
        }
    }

    function onSmartInput() {
        clearTimeout(searchTimer);
        searchRun++;
        clearSmartMessages();
        const query = smartInput.value.trim();
        const isVin = looksLikeVin(query);
        $("decode-vin-btn").hidden = !isVin;
        if (isVin || query.replace(/\s+/g, "").length < 2) {
            closeSuggestions();
            return;
        }
        searchTimer = setTimeout(() => runSearch(query), 180);
    }

    function onSmartKeydown(event) {
        if (listbox.hidden) return;
        const count = searchResults.length;
        if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveSuggestion((activeIndex + 1) % count);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveSuggestion(activeIndex <= 0 ? count - 1 : activeIndex - 1);
        } else if (event.key === "Escape") {
            event.preventDefault();
            closeSuggestions();
        }
    }

    /** Turns "2018 rav4" into a head start for the request form. */
    function vehicleFromText(text) {
        const year = text.match(/\b(19|20)\d{2}\b/)?.[0] || "";
        const [make = "", ...model] = text.replace(year, " ").trim().split(/\s+/).map(capitalize);
        return model.length
            ? { year, make, model: model.join(" "), trim: "" }
            : { year, make: "", model: make, trim: "" };
    }

    /* ---------- Car drawing ----------
       The outline is an SVG measured in centimetres, so every car is drawn to the same scale.
       The zones on top are ordinary HTML buttons. */

    const PX_PER_CM = 1.1;
    const BODY_SHAPES = {
        // Corner roundness at the front and rear, how far the nose narrows, and windshield depth, all in cm
        sedan: { front: 62, rear: 50, taper: 9, glass: 52 },
        suv: { front: 48, rear: 34, taper: 6, glass: 46 },
        minivan: { front: 66, rear: 26, taper: 10, glass: 62 },
        pickup: { front: 32, rear: 10, taper: 4, glass: 44 },
        convertible: { front: 64, rear: 58, taper: 9, glass: 32 },
        offroad: { front: 16, rear: 12, taper: 12, glass: 18 }
    };
    const DASH = 18;
    // Stand-ins when no covered vehicle is selected, sized like a Honda CR-V and a Toyota Camry
    const SAMPLE_SUV = { seats: [2, 3], tail: "cargo", body: "suv", size: { length: 459, width: 185, wheelbase: 266, frontOverhang: 91, hood: 114 } };
    const SAMPLE_SEDAN = { seats: [2, 3], tail: "trunk", body: "sedan", size: { length: 489, width: 183, wheelbase: 283, frontOverhang: 98, hood: 139 } };
    const SIDE = 17;

    function svgEl(tag, attributes, ...children) {
        const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
        Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
        node.append(...children);
        return node;
    }

    function box(className, x, y, width, height, rx) {
        return svgEl("rect", { class: className, x, y, width, height, rx });
    }

    function line(className, d) {
        return svgEl("path", { class: className, d });
    }

    function carOutline({ seats, body, size }) {
        const { length: L, width: W, wheelbase, frontOverhang, hood, bed } = size;
        const shape = BODY_SHAPES[body];
        const mid = W / 2;
        const glassEnd = hood + shape.glass;
        const cabinEnd = bed ? L - bed - 10 : L - 9;
        const { front: f, rear: b, taper: t } = shape;
        const shoulder = Math.max(f, frontOverhang - 34);

        const parts = [];
        [frontOverhang, frontOverhang + wheelbase].forEach((axle) => {
            const poke = body === "offroad" ? 7 : 3;
            parts.push(box("car-wheel", -poke, axle - 35, 26, 70, 6), box("car-wheel", W - 26 + poke, axle - 35, 26, 70, 6));
        });
        if (body === "offroad") parts.push(box("car-wheel", mid - 36, L - 6, 72, 18, 7));

        parts.push(
            line("car-mirror", `M4 ${hood + 14}L-13 ${hood + 18}q-5 2 -4 8l1 7q1 4 5 3L4 ${hood + 34}Z`),
            line("car-mirror", `M${W - 4} ${hood + 14}L${W + 13} ${hood + 18}q5 2 4 8l-1 7q-1 4 -5 3L${W - 4} ${hood + 34}Z`),
            line("car-body", `M${mid} 0C${W - f * 0.9} 0 ${W - t} ${f * 0.12} ${W - t} ${f}`
                + `Q${W - t} ${shoulder} ${W} ${shoulder + 24}V${L - b}`
                + `C${W} ${L - b * 0.2} ${W - b * 0.6} ${L} ${mid} ${L}`
                + `C${b * 0.6} ${L} 0 ${L - b * 0.2} 0 ${L - b}V${shoulder + 24}`
                + `Q${t} ${shoulder} ${t} ${f}C${t} ${f * 0.12} ${f * 0.9} 0 ${mid} 0Z`),
            line("car-crease", `M${W * 0.27} ${hood - 6}Q${W * 0.24} ${hood * 0.5} ${W * 0.33} 16M${W * 0.73} ${hood - 6}Q${W * 0.76} ${hood * 0.5} ${W * 0.67} 16`)
        );

        if (body === "offroad") {
            [14, W - 14 - 20].forEach((x) => parts.push(svgEl("circle", { class: "car-light", cx: x + 10, cy: 16, r: 8 })));
            for (let i = -3; i <= 3; i++) parts.push(line("car-crease", `M${mid + i * 11} 6v14`));
        } else {
            const top = f * 0.42;
            parts.push(
                line("car-light", `M${t + 7} ${top + 22}Q${t + 8} ${top + 2} ${t + 32} ${top - 6}Q${t + 28} ${top + 12} ${t + 7} ${top + 22}Z`),
                line("car-light", `M${W - t - 7} ${top + 22}Q${W - t - 8} ${top + 2} ${W - t - 32} ${top - 6}Q${W - t - 28} ${top + 12} ${W - t - 7} ${top + 22}Z`)
            );
        }

        // Cut-away floor, windshield, dashboard and steering wheel
        parts.push(
            box("car-floor", SIDE - 6, hood + 8, W - 2 * (SIDE - 6), cabinEnd - hood - 8, Math.min(b, 34)),
            line("car-glass", `M13 ${hood + 10}Q${mid} ${hood - 14} ${W - 13} ${hood + 10}L${W - 22} ${glassEnd}Q${mid} ${glassEnd - 12} 22 ${glassEnd}Z`),
            box("car-dash", 20, glassEnd + 1, W - 40, 9, 4),
            svgEl("ellipse", { class: "car-steering", cx: W * 0.31, cy: glassEnd + 11, rx: 17, ry: 6 })
        );

        // Door gaps: one door per side, or two when there is a second row and a long enough cabin
        const doorStart = hood + 38;
        const doorLength = Math.min(112, (cabinEnd - doorStart) * (seats.length > 1 ? 0.42 : 0.8));
        const longCabin = seats.length > 1 && cabinEnd - doorStart > 210;
        [0, 1, 2].slice(0, longCabin ? 3 : 2).forEach((i) => {
            const y = doorStart + doorLength * i;
            parts.push(line("car-crease", `M0 ${y}h${SIDE - 6}M${W} ${y}h-${SIDE - 6}`));
        });

        if (bed) {
            parts.push(box("car-bed", 13, cabinEnd + 6, W - 26, bed - 6, 4));
            for (let x = 26; x < W - 22; x += 14) parts.push(line("car-crease", `M${x} ${cabinEnd + 12}v${bed - 18}`));
        }
        const svg = svgEl("svg", { class: "car-outline", viewBox: `0 0 ${W} ${L}`, "aria-hidden": "true" }, ...parts);
        return { svg, zonesTop: glassEnd + DASH, zonesBottom: L - cabinEnd + (bed ? 6 : 8) };
    }

    function matRow(zone, seatCount) {
        // Front seats get one mat each; later rows are a single piece across the car
        const count = zone === "row1" ? Math.min(seatCount, 2) : 1;
        const isTail = zone === "cargo" || zone === "trunk";
        return Array.from({ length: count }, () =>
            el("span", isTail ? "mat-slot is-tail" : "mat-slot", el("span", "mat"), el("span", "roll")));
    }

    /** Draws the car from above. With onSelect the zones are real buttons; without it, it's only a picture. */
    function drawCar(layout, onSelect) {
        const { size, seats, tail, body } = layout;
        const { svg, zonesTop, zonesBottom } = carOutline(layout);
        const zones = el("div", "car-zones");
        zones.style.inset = [zonesTop, SIDE, zonesBottom, SIDE].map((cm) => `${cm * PX_PER_CM}px`).join(" ");

        const addZone = (zone, seatCount) => {
            const node = el(onSelect ? "button" : "div", "zone", el("span", "zone-mats", ...matRow(zone, seatCount)));
            if (seatCount) {
                node.append(el("span", "zone-seats", ...Array.from({ length: seatCount }, () => el("span", "seat"))));
            }
            if (onSelect) {
                node.type = "button";
                node.dataset.zone = zone;
                node.setAttribute("aria-pressed", "false");
                node.append(el("span", "zone-label", ZONE_NAMES[zone]));
                node.addEventListener("click", () => onSelect(zone));
            }
            zones.append(node);
        };
        seats.forEach((seatCount, index) => addZone(`row${index + 1}`, seatCount));
        if (tail !== "bed") addZone(tail, 0);

        // Mats are laid one after another, front to back
        zones.querySelectorAll(".mat-slot").forEach((slot, index) => slot.style.setProperty("--order", index));

        const car = el("div", `car car-${body}`, svg, zones);
        car.style.width = `${size.width * PX_PER_CM}px`;
        car.style.height = `${size.length * PX_PER_CM}px`;
        if (size.bed) {
            const label = el("span", "bed-label", "Truck bed");
            label.style.height = `${size.bed * PX_PER_CM}px`;
            if (onSelect) car.append(label);
        }
        return car;
    }

    function toFeet(cm) {
        const inches = Math.round(cm / 2.54);
        return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
    }

    /* ---------- Loader ----------
       Mats unroll into the car, front to back. It appears only when an answer takes longer than
       300 ms, and then stays long enough to be readable instead of flashing. */

    const LOADER_DELAY = 300;
    const LOADER_MINIMUM = 700;
    let loaderRun = 0;

    async function withLoader(message, promise) {
        const run = ++loaderRun;
        let shownAt = 0;
        const timer = setTimeout(() => {
            if (run !== loaderRun) return;
            shownAt = Date.now();
            $("loader-text").textContent = message;
            $("loader").classList.add("is-active");
        }, LOADER_DELAY);
        try {
            return await promise;
        } finally {
            clearTimeout(timer);
            if (shownAt) {
                await new Promise((resolve) => setTimeout(resolve, LOADER_MINIMUM - (Date.now() - shownAt)));
            }
            if (run === loaderRun) {
                $("loader").classList.remove("is-active");
                $("loader-text").textContent = "";
            }
        }
    }

    /** Small inline version for lists and search: three mats filling in turn. */
    function showBusy(node, message) {
        const mats = el("span", "mini-mats", el("span"), el("span"), el("span"));
        mats.setAttribute("aria-hidden", "true");
        node.replaceChildren(mats, message);
    }

    /* ---------- Result ---------- */

    let resultRun = 0;

    async function showResult(vehicle) {
        const run = ++resultRun;
        headings.result.textContent = `Mats for your ${vehicleName(vehicle)}`;
        $("result-body").hidden = true;
        $("result-error").hidden = true;
        $("cabin-map").classList.remove("is-laying");
        try {
            const fit = await withLoader(`Laying out mats for your ${vehicleName(vehicle)}`, getFit(vehicle));
            if (run !== resultRun || view.screen !== "result") return;
            if (!fit.covered) {
                updateCurrentView({ screen: "request", mode: "not-covered" });
                render(false);
                return;
            }
            saveVehicle(vehicle);
            renderFit(vehicle, fit);
        } catch (error) {
            if (run !== resultRun || view.screen !== "result") return;
            if (error.status === 400) {
                // The catalog no longer accepts this vehicle or trim
                clearSavedVehicle();
                updateCurrentView({ screen: "selector" });
                render(false);
                return;
            }
            $("result-error").hidden = false;
        }
    }

    function zoneCaption(zone, products) {
        const names = products.filter((product) => product.zones.includes(zone))
            .map((product) => `${product.name} (${priceFormatter.format(product.price)})`);
        return `${ZONE_NAMES[zone]}: ${joinWords(names)}`;
    }

    /* The 3D view and its library load only when someone opens it */
    let cabin = null;

    function closeCabin() {
        cabin?.close();
        cabin = null;
    }

    async function openInside(vehicle, fit, startZone) {
        const dialog = $("inside-dialog");
        const zones = fit.layout.seats.map((_, index) => `row${index + 1}`);
        if (fit.layout.tail !== "bed") zones.push(fit.layout.tail);

        // A new canvas each time, because closing the view gives its graphics memory back
        const canvas = el("canvas", "inside-canvas");
        canvas.tabIndex = 0;
        canvas.setAttribute("role", "application");
        canvas.setAttribute("aria-label", "Inside the car. Use the arrow keys to look around.");
        $("inside-stage").replaceChildren(canvas);
        $("inside-heading").textContent = `Inside your ${vehicleName(vehicle)}`;
        $("inside-caption").textContent = "";
        $("inside-zones").replaceChildren();
        $("inside-status").textContent = "Loading the inside view…";
        dialog.showModal();

        closeCabin();
        dialog.onclose = () => {
            // The browser can report a close late, after the view was opened again
            if (!dialog.open) closeCabin();
        };

        try {
            const { openCabin } = await import("./inside.js");
            if (!dialog.open || !canvas.isConnected) return;
            cabin = openCabin(canvas, fit.layout, vehicle);
        } catch {
            if (!canvas.isConnected) return;
            canvas.remove();
            $("inside-status").textContent = "Couldn't show the inside view on this device or connection. The car map still shows where each mat goes.";
            return;
        }
        $("inside-status").textContent = "";
        // Fills the browser window. Real full screen is missing on many iPhones.
        $("inside-dialog").classList.remove("is-large");
        const expand = el("button", "inside-expand");
        expand.type = "button";
        expand.setAttribute("aria-label", "Larger view");
        expand.setAttribute("aria-pressed", "false");
        expand.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>';
        expand.addEventListener("click", () => {
            expand.setAttribute("aria-pressed", String($("inside-dialog").classList.toggle("is-large")));
        });
        $("inside-stage").append(expand);
        // A reminder on the picture itself, until the first drag or key press
        const tip = el("span", "inside-tip", "Drag to look around");
        tip.setAttribute("aria-hidden", "true");
        $("inside-stage").append(tip);
        for (const name of ["pointerdown", "keydown"]) canvas.addEventListener(name, () => tip.remove(), { once: true });

        const names = { around: "360° view", pedals: "Pedals", ...ZONE_NAMES };
        const show = (zone) => {
            cabin.show(zone);
            $("inside-caption").textContent = ZONE_NAMES[zone] ? zoneCaption(zone, fit.products) : cabin.controls;
            [...$("inside-zones").children].forEach((button) => {
                button.setAttribute("aria-pressed", String(button.dataset.zone === zone));
            });
        };
        $("inside-zones").replaceChildren(...["around", "pedals", ...zones].map((zone) => {
            const button = el("button", "inside-zone", names[zone]);
            button.type = "button";
            button.dataset.zone = zone;
            button.addEventListener("click", () => show(zone));
            return button;
        }));
        show(startZone || "around");
    }

    function renderFit(vehicle, fit) {
        const cards = fit.products.map((product) => productCard(product, fit.layout, vehicle, fit.products));
        let selectedZone = null;

        const selectZone = (zone) => {
            selectedZone = selectedZone === zone ? null : zone;
            map.querySelectorAll("button").forEach((button) => {
                button.setAttribute("aria-pressed", String(button.dataset.zone === selectedZone));
            });
            fit.products.forEach((product, index) => {
                cards[index].classList.toggle("is-match", product.zones.includes(selectedZone));
            });
            $("cabin-caption").textContent = selectedZone ? zoneCaption(selectedZone, fit.products) : "";
        };

        const map = drawCar(fit.layout, selectZone);
        // Pointing at a product lights up the floor it protects
        cards.forEach((card, index) => {
            const light = (on) => map.querySelectorAll("button").forEach((button) => {
                button.classList.toggle("is-lit", on && fit.products[index].zones.includes(button.dataset.zone));
            });
            card.addEventListener("mouseenter", () => light(true));
            card.addEventListener("mouseleave", () => light(false));
        });

        const { length, width } = fit.layout.size;
        $("cabin-map").replaceChildren(map);
        $("inside-btn").onclick = () => openInside(vehicle, fit, selectedZone);
        $("cabin-size").textContent = `${toFeet(length)} long, ${toFeet(width)} wide`;
        $("cabin-note").textContent = `${length} × ${width} cm. Drawn to scale, simplified.`;
        $("cabin-caption").textContent = "";
        $("fit-note").textContent = vehicle.trim
            ? `Shaped for the ${vehicle.trim} ${vehicle.model}, not just any ${vehicle.model}.`
            : `One shape fits every ${vehicle.year} ${vehicle.model}.`;
        $("product-list").replaceChildren(...cards);
        $("result-body").hidden = false;
    }

    function productArt(product, layout) {
        const art = el("div", "product-art", ...product.zones.map((zone) =>
            el("div", "", ...matRow(zone, layout.seats[0]))));
        art.setAttribute("aria-hidden", "true");
        return art;
    }

    function productCard(product, layout, vehicle, products) {
        const covers = joinWords(product.zones.map((zone) => ZONE_NAMES[zone].toLowerCase()));
        const add = el("button", "btn btn-primary btn-small", "Add to cart");
        add.type = "button";
        add.setAttribute("aria-label", `Add to cart: ${product.name}`);
        const inCart = el("span", "in-cart");
        const showQuantity = () => {
            const quantity = cartItem(product, vehicle)?.quantity || 0;
            inCart.textContent = quantity ? `${quantity} in cart` : "";
            add.disabled = quantity >= MAX_QUANTITY;
        };
        add.addEventListener("click", () => addWithCheck(product, vehicle, products, () => {
            // A swap changes other products too, so update every card
            [...$("product-list").children].forEach((card) => card.showQuantity());
        }));
        showQuantity();
        const card = el("li", "product",
            productArt(product, layout),
            el("div", "product-top",
                el("h3", "", product.name),
                el("span", "product-price", priceFormatter.format(product.price))),
            el("p", "", product.description),
            el("p", "product-zones", `Covers the ${covers}`),
            el("div", "product-actions", add, inCart));
        card.showQuantity = showQuantity;
        return card;
    }

    /* ---------- Cart ----------
       Only the product code, vehicle and quantity are saved. Names and prices always come from the
       server, so a cart opened next week never shows an old price. */

    const CART_KEY = "tuxmat.cart";
    const MAX_QUANTITY = 10;
    let cart = readCart();
    let cartRun = 0;

    function readCart() {
        try {
            const saved = JSON.parse(localStorage.getItem(CART_KEY));
            if (!Array.isArray(saved)) return [];
            return saved
                .filter((item) => item && typeof item.sku === "string" && item.vehicle?.model
                    && Number.isInteger(item.quantity) && item.quantity > 0)
                .map((item) => ({
                    sku: item.sku,
                    vehicle: toVehicle(item.vehicle),
                    quantity: Math.min(item.quantity, MAX_QUANTITY)
                }));
        } catch {
            return [];
        }
    }

    function saveCart() {
        try {
            localStorage.setItem(CART_KEY, JSON.stringify(cart));
        } catch {
            // Storage blocked or full: the cart still works until the page is closed
        }
        showCartCount();
    }

    function sameItem(a, b) {
        return a.sku === b.sku && vehicleName(a.vehicle) === vehicleName(b.vehicle);
    }

    function cartCount() {
        return cart.reduce((sum, item) => sum + item.quantity, 0);
    }

    function countLabel(count) {
        return `${count} ${count === 1 ? "item" : "items"}`;
    }

    function showCartCount() {
        const count = cartCount();
        $("cart-count").textContent = count;
        $("cart-count").hidden = count === 0;
        $("cart-btn").setAttribute("aria-label", `Cart, ${countLabel(count)}`);
    }

    function addToCart(product, vehicle) {
        const entry = { sku: product.sku, vehicle: toVehicle(vehicle), quantity: 1 };
        const existing = cart.find((item) => sameItem(item, entry));
        if (existing) {
            existing.quantity = Math.min(existing.quantity + 1, MAX_QUANTITY);
        } else {
            cart.push(entry);
        }
        saveCart();
        $("cart-status").textContent = `${product.name} added. ${countLabel(cartCount())} in your cart.`;
    }

    function cartItem(product, vehicle) {
        return cart.find((item) => sameItem(item, { sku: product.sku, vehicle }));
    }

    /** True when the bigger product, such as the Full Cabin Set, covers everything the smaller one does. */
    function includes(bigger, smaller) {
        return bigger.zones.length > smaller.zones.length
            && smaller.zones.every((zone) => bigger.zones.includes(zone));
    }

    /** Adds a product, but asks first when the cart already has mats for the same floor of the same vehicle. */
    function addWithCheck(product, vehicle, products, onChange) {
        const addNow = () => {
            addToCart(product, vehicle);
            onChange();
        };
        const set = products.find((other) => includes(other, product) && cartItem(other, vehicle));
        const separate = cartItem(product, vehicle) ? []
            : products.filter((other) => includes(product, other) && cartItem(other, vehicle));
        const price = priceFormatter.format(product.price);

        if (set) {
            askAboutCart("You already have the full set",
                `The ${set.name} for your ${vehicleName(vehicle)} is in your cart, and it includes the ${product.name}. `
                    + `Do you still want to add the ${product.name} separately for ${price}?`,
                [["Keep just the set"], ["Add it anyway", addNow]]);
        } else if (separate.length) {
            const names = joinWords(separate.map((other) => {
                const { quantity } = cartItem(other, vehicle);
                return quantity > 1 ? `${other.name} (${quantity})` : other.name;
            }));
            askAboutCart("You already have separate mats",
                `Your cart has the ${names} for your ${vehicleName(vehicle)}. The ${product.name} (${price}) already covers the same floor. `
                    + `Do you want to swap for the set?`,
                [["Swap for the set", () => {
                    cart = cart.filter((item) => !separate.some((other) => sameItem(item, { sku: other.sku, vehicle })));
                    addToCart(product, vehicle);
                    $("cart-status").textContent = `Swapped for the ${product.name}. ${countLabel(cartCount())} in your cart.`;
                    onChange();
                }], ["Add the set too", addNow]]);
        } else {
            addNow();
        }
    }

    /** Choices are [label, action]. One without an action only closes, as do the close button, Escape and Back. */
    function askAboutCart(heading, text, choices) {
        const dialog = $("cart-dialog");
        $("cart-dialog-heading").textContent = heading;
        $("cart-dialog-text").textContent = text;
        $("cart-dialog-actions").replaceChildren(...choices.map(([label, action], index) => {
            const button = el("button", index === 0 ? "btn btn-primary" : "btn btn-quiet", label);
            button.type = "button";
            button.addEventListener("click", () => {
                dialog.close();
                action?.();
            });
            return button;
        }));
        dialog.showModal();
    }

    async function showCart() {
        const run = ++cartRun;
        $("cart-error").hidden = true;
        $("cart-body").hidden = true;
        $("cart-empty").hidden = cart.length > 0;
        if (cart.length === 0) return;
        try {
            const fits = await withLoader("Opening your cart", Promise.all(cart.map((item) =>
                getFit(item.vehicle).catch((error) => {
                    if (error.status === 400) return { products: [] };
                    throw error;
                }))));
            if (run !== cartRun || view.screen !== "cart") return;

            const lines = cart.map((item, index) => ({
                item,
                layout: fits[index].layout,
                product: fits[index].products.find((product) => product.sku === item.sku)
            }));
            const available = lines.filter((line) => line.product);
            $("cart-notice").textContent = available.length < lines.length
                ? "Some items are no longer sold for your vehicle, so we removed them."
                : "";
            if (available.length < lines.length) {
                cart = available.map((line) => line.item);
                saveCart();
            }
            const subtotal = available.reduce((sum, { item, product }) => sum + item.quantity * Math.round(product.price * 100), 0) / 100;
            $("cart-list").replaceChildren(...available.map(cartLine));
            $("cart-subtotal").textContent = priceFormatter.format(subtotal);
            $("cart-body").hidden = available.length === 0;
            $("cart-empty").hidden = available.length > 0;
        } catch {
            if (run === cartRun && view.screen === "cart") $("cart-error").hidden = false;
        }
    }

    function cartLine({ item, layout, product }) {
        const name = `${product.name} for ${vehicleName(item.vehicle)}`;
        const control = (action, text, label, change) => {
            const button = el("button", action === "remove" ? "btn btn-quiet" : "btn btn-step", text);
            button.type = "button";
            button.dataset.action = action;
            button.setAttribute("aria-label", `${label}: ${name}`);
            button.addEventListener("click", () => change(button));
            return button;
        };
        const changeQuantity = (step) => async () => {
            const index = cart.indexOf(item);
            item.quantity += step;
            saveCart();
            await showCart();
            $("cart-status").textContent = `${product.name}: ${item.quantity}. Subtotal ${$("cart-subtotal").textContent}.`;
            // The list was redrawn, so put the focus back on the button that was used
            const row = $("cart-list").children[index];
            const used = row?.querySelector(`[data-action="${step > 0 ? "more" : "fewer"}"]`);
            (used?.disabled ? row.querySelector(`[data-action="${step > 0 ? "fewer" : "more"}"]`) : used)?.focus();
        };
        const fewer = control("fewer", "−", "One fewer", changeQuantity(-1));
        fewer.disabled = item.quantity <= 1;
        const more = control("more", "+", "One more", changeQuantity(1));
        more.disabled = item.quantity >= MAX_QUANTITY;
        const remove = control("remove", "Remove", "Remove", async () => {
            cart = cart.filter((other) => other !== item);
            saveCart();
            await showCart();
            $("cart-status").textContent = `${product.name} removed. ${countLabel(cartCount())} in your cart.`;
            headings.cart.focus();
        });
        return el("li", "product",
            productArt(product, layout),
            el("div", "product-top",
                el("h2", "", product.name),
                el("span", "product-price", priceFormatter.format(product.price * item.quantity))),
            el("p", "", vehicleName(item.vehicle)),
            el("div", "product-actions", el("span", "stepper", fewer, el("span", "quantity", String(item.quantity)), more), remove));
    }

    /* ---------- Request a vehicle ---------- */

    let sendingRequest = false;

    function showRequest(vehicle, mode) {
        const known = mode === "not-covered";
        headings.request.textContent = known
            ? `We don't cover the ${vehicleName(vehicle)} yet`
            : "Tell us what you drive";
        $("request-lead").textContent = known
            ? "Leave your email and we'll save your request for it."
            : "It isn't in our list yet. Add the details and we'll save your request.";
        $("unlisted-fields").hidden = known;
        ["year", "make", "model", "trim"].forEach((name) => {
            requestFields[name].value = vehicle[name];
        });
        clearRequestErrors();
        $("request-main").hidden = false;
        $("request-done").hidden = true;
    }

    function clearRequestErrors() {
        $("request-error").hidden = true;
        Object.entries(requestFields).forEach(([name, input]) => {
            input.removeAttribute("aria-invalid");
            $(`error-${name}`).hidden = true;
        });
    }

    function showRequestErrors(errors) {
        let firstInvalid = null;
        const general = [];
        Object.entries(requestFields).forEach(([name, input]) => {
            if (!errors[name]) return;
            if (name !== "email" && $("unlisted-fields").hidden) {
                general.push(`${capitalize(name)} ${errors[name]}.`);
                return;
            }
            const message = $(`error-${name}`);
            message.textContent = `${capitalize(name)} ${errors[name]}`;
            message.hidden = false;
            input.setAttribute("aria-invalid", "true");
            firstInvalid ??= input;
        });
        if (firstInvalid) {
            firstInvalid.focus();
        } else {
            showRequestError(general.join(" ") || "Check the details and try again.");
        }
    }

    function showRequestError(message) {
        $("request-error").textContent = message;
        $("request-error").hidden = false;
    }

    async function submitRequest(event) {
        event.preventDefault();
        if (sendingRequest) return;
        const vehicle = toVehicle(view.vehicle);
        const email = requestFields.email.value.trim();
        const button = $("request-btn");
        const startedFrom = view;
        const leftScreen = () => view.screen !== startedFrom.screen || view.depth !== startedFrom.depth;
        clearRequestErrors();
        if (vehicle.year.trim() && !/^\d+$/.test(vehicle.year.trim())) {
            showRequestErrors({ year: "must be a number, like 2024" });
            return;
        }
        sendingRequest = true;
        button.disabled = true;
        button.textContent = "Saving…";
        try {
            const response = await postJson("/api/requests", {
                ...vehicle,
                year: vehicle.year.trim() ? Number(vehicle.year) : null,
                trim: vehicle.trim || null,
                email
            });
            const data = await response.json();
            if (leftScreen()) return;
            if (response.status === 201) {
                $("done-text").textContent = `We've added the ${vehicleName(vehicle)} for ${email}. Your request number is ${data.id}.`;
                $("request-main").hidden = true;
                $("request-done").hidden = false;
                $("done-heading").focus();
            } else if (response.status === 400) {
                button.disabled = false;
                showRequestErrors(data);
            } else {
                throw new Error("Unexpected response");
            }
        } catch {
            if (!leftScreen()) showRequestError("Couldn't save your request. Check your connection and try again.");
        } finally {
            sendingRequest = false;
            button.disabled = false;
            button.textContent = "Request this vehicle";
        }
    }

    /* ---------- Wiring ---------- */

    // A new choice keeps the later ones; fillSelector drops whatever no longer exists
    Object.entries(selects).forEach(([name, select]) => {
        select.addEventListener("change", () => {
            clearSmartMessages();
            fillSelector({ ...view.vehicle, [name]: select.value });
        });
    });
    $("trim-options").addEventListener("change", (event) => {
        updateCurrentView({ vehicle: { ...view.vehicle, trim: event.target.value } });
        showSelectedCar(view.vehicle, []);
        $("check-fit-btn").disabled = false;
    });
    $("selector-form").addEventListener("submit", submitSelector);
    $("selector-retry-btn").addEventListener("click", () => retrySelector?.());
    $("unlisted-btn").addEventListener("click", () => {
        goTo({ screen: "request", mode: "unlisted", vehicle: view.vehicle });
    });

    smartInput.addEventListener("input", onSmartInput);
    smartInput.addEventListener("keydown", onSmartKeydown);
    smartInput.addEventListener("blur", closeSuggestions);
    $("smart-form").addEventListener("submit", (event) => {
        event.preventDefault();
        if (looksLikeVin(smartInput.value)) {
            lookUpVin();
        } else if (searchResults.length) {
            selectSuggestion(searchResults[Math.max(activeIndex, 0)]);
        }
    });
    $("smart-request-btn").addEventListener("click", () => {
        goTo({ screen: "request", mode: "unlisted", vehicle: vehicleFromText(smartInput.value) });
    });

    $("result-retry-btn").addEventListener("click", () => showResult(view.vehicle));
    $("request-form").addEventListener("submit", submitRequest);
    $("unlisted-fields").addEventListener("input", (event) => {
        updateCurrentView({ vehicle: { ...view.vehicle, [event.target.name]: event.target.value } });
    });

    document.querySelectorAll('[data-action="back"]').forEach((button) => button.addEventListener("click", goBack));
    document.querySelectorAll('[data-action="restart"]').forEach((button) => button.addEventListener("click", startOver));
    $("home-link").addEventListener("click", (event) => {
        event.preventDefault();
        if (view.screen !== "selector") goTo({ screen: "selector", vehicle: view.vehicle });
    });
    $("cart-btn").addEventListener("click", () => {
        if (view.screen !== "cart") goTo({ screen: "cart", vehicle: view.vehicle });
    });
    $("cart-retry-btn").addEventListener("click", showCart);
    $("cart-find-btn").addEventListener("click", () => goTo({ screen: "selector", vehicle: view.vehicle }));
    window.addEventListener("storage", (event) => {
        // The cart was changed in another tab
        if (event.key !== CART_KEY && event.key !== null) return;
        cart = readCart();
        showCartCount();
        if (view.screen === "cart") showCart();
    });
    window.addEventListener("popstate", (event) => {
        if (!event.state?.screen) return;
        $("cart-dialog").close();
        $("inside-dialog").close();
        view = event.state;
        render(true);
    });

    /* ---------- Start ---------- */

    async function start() {
        if (history.state?.screen) {
            // Reload: stay on the same screen with the same choices
            view = history.state;
            render(false);
            return;
        }
        const saved = readSavedVehicle();
        updateCurrentView({ vehicle: saved || EMPTY_VEHICLE });
        if (!saved) {
            render(false);
            return;
        }
        // Returning visitor: put the filled-in selector underneath so Back works from the first screen
        view = { screen: "result", vehicle: saved, depth: 1 };
        history.pushState(view, "");
        render(false);
    }

    const emptyCar = drawCar(SAMPLE_SEDAN);
    emptyCar.classList.add("is-empty");
    $("request-cabin").append(emptyCar);
    const loaderCar = drawCar(SAMPLE_SUV);
    loaderCar.classList.add("is-lit");
    $("loader-car").append(loaderCar);

    showCartCount();
    start();
    // The deployed site shows its commit; a local run has none to show
    getJson("/api/version")
        .then(({ version }) => {
            $("app-version").textContent = version;
            $("app-commit").hidden = version === "local";
        })
        .catch(() => {});
})();
