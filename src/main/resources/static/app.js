(() => {
    const $ = (id) => document.getElementById(id);
    const STORAGE_KEY = "tuxmat.selectedVehicle";
    const EMPTY_VEHICLE = { year: "", make: "", model: "", trim: "" };
    const ZONE_NAMES = { row1: "Front row", row2: "Second row", row3: "Third row", cargo: "Cargo area", trunk: "Trunk" };
    const priceFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

    const screens = { selector: $("selector-screen"), result: $("result-screen"), request: $("request-screen") };
    const headings = { selector: $("selector-heading"), result: $("result-heading"), request: $("request-heading") };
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
        const fit = await getFit(vehicle);
        if (view.screen !== startedFrom.screen || view.depth !== startedFrom.depth) return;
        saveVehicle(vehicle);
        updateCurrentView({ vehicle });
        goTo(fit.covered
            ? { screen: "result", vehicle }
            : { screen: "request", mode: "not-covered", vehicle });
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
            $("selector-status").textContent = "Loading vehicles…";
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
        let results;
        try {
            results = await getJson(`/api/search?${new URLSearchParams({ q: query })}`);
        } catch {
            if (run === searchRun) showSmartError("Search isn't responding. Use the lists below instead.");
            return;
        }
        if (run !== searchRun) return;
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
        $("smart-status").textContent = "Looking up your VIN…";
        const startedFrom = view;
        try {
            const response = await postJson("/api/vin", { vin: smartInput.value.replace(/\s+/g, "") });
            const data = await response.json();
            if (view.screen !== startedFrom.screen || view.depth !== startedFrom.depth) return;
            $("smart-status").textContent = "";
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
            $("smart-status").textContent = "";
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

    /* ---------- Cabin drawing ---------- */

    function matRow(zone, seatCount) {
        // Front seats get one mat each; later rows are a single piece across the car
        const count = zone === "row1" ? Math.min(seatCount, 2) : 1;
        const isTail = zone === "cargo" || zone === "trunk";
        return Array.from({ length: count }, () => el("span", isTail ? "mat mat-tail" : "mat"));
    }

    /** Draws the car from above. With onSelect the zones are real buttons; without it, it's only a picture. */
    function drawCabin(layout, onSelect) {
        const cabin = el("div", "cabin", el("div", "cabin-hood"), el("div", "cabin-glass"));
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
            cabin.append(node);
        };
        layout.seats.forEach((seatCount, index) => addZone(`row${index + 1}`, seatCount));
        if (layout.tail === "bed") {
            cabin.append(el("div", "zone zone-bed", el("span", "zone-label", "Truck bed")));
        } else {
            addZone(layout.tail, 0);
        }
        return cabin;
    }

    /* ---------- Result ---------- */

    let resultRun = 0;

    async function showResult(vehicle) {
        const run = ++resultRun;
        headings.result.textContent = `Mats for your ${vehicleName(vehicle)}`;
        $("result-body").hidden = true;
        $("result-error").hidden = true;
        $("result-status").textContent = "Loading your mats…";
        try {
            const fit = await getFit(vehicle);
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
        } finally {
            if (run === resultRun) $("result-status").textContent = "";
        }
    }

    function renderFit(vehicle, fit) {
        const cards = fit.products.map((product) => productCard(product, fit.layout));
        let selectedZone = null;

        const selectZone = (zone) => {
            selectedZone = selectedZone === zone ? null : zone;
            map.querySelectorAll("button").forEach((button) => {
                button.setAttribute("aria-pressed", String(button.dataset.zone === selectedZone));
            });
            fit.products.forEach((product, index) => {
                cards[index].classList.toggle("is-match", product.zones.includes(selectedZone));
            });
            const names = fit.products.filter((product) => product.zones.includes(selectedZone))
                .map((product) => `${product.name} (${priceFormatter.format(product.price)})`);
            $("cabin-caption").textContent = selectedZone ? `${ZONE_NAMES[selectedZone]}: ${joinWords(names)}` : "";
        };

        const map = drawCabin(fit.layout, selectZone);
        // Pointing at a product lights up the floor it protects
        cards.forEach((card, index) => {
            const light = (on) => map.querySelectorAll("button").forEach((button) => {
                button.classList.toggle("is-lit", on && fit.products[index].zones.includes(button.dataset.zone));
            });
            card.addEventListener("mouseenter", () => light(true));
            card.addEventListener("mouseleave", () => light(false));
        });

        $("cabin-map").replaceChildren(map);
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

    function productCard(product, layout) {
        const covers = joinWords(product.zones.map((zone) => ZONE_NAMES[zone].toLowerCase()));
        return el("li", "product",
            productArt(product, layout),
            el("div", "product-top",
                el("h3", "", product.name),
                el("span", "product-price", priceFormatter.format(product.price))),
            el("p", "", product.description),
            el("p", "product-zones", `Covers the ${covers}`));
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
    window.addEventListener("popstate", (event) => {
        if (!event.state?.screen) return;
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

    const picture = { seats: [2, 3], tail: "cargo" };
    const heroCabin = drawCabin(picture);
    heroCabin.querySelectorAll(".zone").forEach((zone) => zone.classList.add("is-lit"));
    $("hero-cabin").append(heroCabin);
    const emptyCabin = drawCabin(picture);
    emptyCabin.classList.add("is-empty");
    $("request-cabin").append(emptyCabin);

    start();
    // The deployed site shows its commit; a local run has none to show
    getJson("/api/version")
        .then(({ version }) => {
            $("app-version").textContent = version;
            $("app-commit").hidden = version === "local";
        })
        .catch(() => {});
})();
