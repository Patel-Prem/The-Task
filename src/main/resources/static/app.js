(() => {
    const screens = {
        selector: document.getElementById("selector-screen"),
        result: document.getElementById("result-screen"),
        request: document.getElementById("request-screen")
    };

    const headings = {
        selector: document.getElementById("selector-heading"),
        result: document.getElementById("result-heading"),
        request: document.getElementById("request-heading")
    };

    // Selector elements
    const selectorForm = document.getElementById("selector-form");
    const yearSelect = document.getElementById("year-select");
    const makeSelect = document.getElementById("make-select");
    const modelSelect = document.getElementById("model-select");
    const trimGroup = document.getElementById("trim-group");
    const trimSelect = document.getElementById("trim-select");
    const checkFitBtn = document.getElementById("check-fit-btn");
    const selectorLoading = document.getElementById("selector-loading");
    const selectorError = document.getElementById("selector-error");
    const selectorErrorText = document.getElementById("selector-error-text");
    const selectorRetryBtn = document.getElementById("selector-retry-btn");
    const selectorResetBtn = document.getElementById("selector-reset-btn");
    const unlistedLink = document.getElementById("unlisted-link");

    // Result elements
    const resultPlateYear = document.getElementById("result-plate-year");
    const resultPlateName = document.getElementById("result-plate-name");
    const resultPlateTrim = document.getElementById("result-plate-trim");
    const productList = document.getElementById("product-list");
    const resultChangeBtn = document.getElementById("result-change-btn");

    // Request screen elements
    const requestSubtitle = document.getElementById("request-subtitle");
    const requestPlate = document.getElementById("request-plate");
    const requestPlateYear = document.getElementById("request-plate-year");
    const requestPlateName = document.getElementById("request-plate-name");
    const requestPlateTrim = document.getElementById("request-plate-trim");
    const requestSuccess = document.getElementById("request-success");
    const requestSuccessText = document.getElementById("request-success-text");
    const requestForm = document.getElementById("request-form");
    const unlistedFields = document.getElementById("unlisted-fields");
    const reqYear = document.getElementById("req-year");
    const reqMake = document.getElementById("req-make");
    const reqModel = document.getElementById("req-model");
    const reqTrim = document.getElementById("req-trim");
    const reqEmail = document.getElementById("req-email");
    const requestError = document.getElementById("request-error");
    const requestErrorText = document.getElementById("request-error-text");
    const notifyBtn = document.getElementById("notify-btn");
    const requestChangeBtn = document.getElementById("request-change-btn");
    const appVersion = document.getElementById("app-version");

    const fieldErrors = {
        year: document.getElementById("error-year"),
        make: document.getElementById("error-make"),
        model: document.getElementById("error-model"),
        trim: document.getElementById("error-trim"),
        email: document.getElementById("error-email")
    };

    const priceFormatter = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD"
    });

    const STORAGE_KEY = "roadline.selectedVehicle";

    // Guard against out-of-order responses when selections change quickly
    let optionsRequestId = 0;
    let restoreRequestId = 0;
    let lastRetryAction = null;
    let requestMode = "unlisted";
    let selectedVehicle = null;
    let isSubmitting = false;

    function readSavedVehicle() {
        try {
            const raw = window.localStorage.getItem(STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!isValidSavedVehicle(parsed)) {
                clearSavedVehicle();
                return null;
            }
            return {
                year: parsed.year,
                make: parsed.make,
                model: parsed.model,
                trim: parsed.trim || ""
            };
        } catch {
            clearSavedVehicle();
            return null;
        }
    }

    function isValidSavedVehicle(value) {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            return false;
        }
        const validYear = typeof value.year === "string" && /^\d+$/.test(value.year);
        const validMake = typeof value.make === "string" && value.make.trim().length > 0;
        const validModel = typeof value.model === "string" && value.model.trim().length > 0;
        const validTrim = value.trim === undefined || value.trim === null || typeof value.trim === "string";
        return validYear && validMake && validModel && validTrim;
    }

    function saveVehicle(vehicle) {
        try {
            window.localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({
                    year: String(vehicle.year),
                    make: vehicle.make,
                    model: vehicle.model,
                    trim: vehicle.trim || ""
                })
            );
        } catch {
            // Storage blocked or full; ignore quietly
        }
    }

    function clearSavedVehicle() {
        try {
            window.localStorage.removeItem(STORAGE_KEY);
        } catch {
            // Storage blocked; ignore quietly
        }
    }

    function showScreen(name, moveFocus = true) {
        Object.entries(screens).forEach(([key, section]) => {
            section.hidden = key !== name;
        });
        if (moveFocus) {
            headings[name].focus();
        }
    }

    function setLoading(message) {
        if (message) {
            selectorLoading.textContent = message;
            selectorLoading.hidden = false;
        } else {
            selectorLoading.textContent = "";
            selectorLoading.hidden = true;
        }
    }

    function hideSelectorError() {
        selectorError.hidden = true;
        selectorErrorText.textContent = "";
        selectorResetBtn.hidden = true;
        lastRetryAction = null;
    }

    function showSelectorError(message, retryAction, showResetOption = false) {
        selectorErrorText.textContent = message;
        selectorResetBtn.hidden = !showResetOption;
        selectorError.hidden = false;
        lastRetryAction = retryAction;
    }

    function populateSelect(select, placeholder, items) {
        select.textContent = "";
        const first = document.createElement("option");
        first.value = "";
        first.textContent = placeholder;
        select.appendChild(first);

        items.forEach((item) => {
            const option = document.createElement("option");
            option.value = item;
            option.textContent = item;
            select.appendChild(option);
        });
    }

    function resetFromMake() {
        populateSelect(makeSelect, "Select make", []);
        makeSelect.disabled = true;
        resetFromModel();
    }

    function resetFromModel() {
        populateSelect(modelSelect, "Select model", []);
        modelSelect.disabled = true;
        resetTrim();
    }

    function resetTrim() {
        populateSelect(trimSelect, "Select trim or seating", []);
        trimSelect.disabled = true;
        trimGroup.hidden = true;
        checkFitBtn.disabled = true;
    }

    function renderPlate(yearEl, nameEl, trimEl, vehicle) {
        yearEl.textContent = String(vehicle.year);
        nameEl.textContent = `${vehicle.make} ${vehicle.model}`;
        if (vehicle.trim) {
            trimEl.textContent = vehicle.trim;
            trimEl.hidden = false;
        } else {
            trimEl.textContent = "";
            trimEl.hidden = true;
        }
    }

    async function fetchOptions(params) {
        const query = new URLSearchParams(params);
        const url = query.toString() ? `/api/options?${query}` : "/api/options";
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error("Could not load vehicle options.");
        }
        return response.json();
    }

    async function loadYears() {
        const requestId = ++optionsRequestId;
        hideSelectorError();
        setLoading("Loading years…");
        populateSelect(yearSelect, "Select year", []);
        yearSelect.disabled = true;
        resetFromMake();

        try {
            const years = await fetchOptions({});
            if (requestId !== optionsRequestId) return;
            populateSelect(yearSelect, "Select year", years);
            yearSelect.disabled = false;
        } catch {
            if (requestId !== optionsRequestId) return;
            showSelectorError("Couldn't load vehicle years. Check your connection and try again.", loadYears);
        } finally {
            if (requestId === optionsRequestId) {
                setLoading("");
            }
        }
    }

    async function loadMakes(year) {
        const requestId = ++optionsRequestId;
        hideSelectorError();
        setLoading("Loading makes…");
        resetFromMake();

        try {
            const makes = await fetchOptions({ year });
            if (requestId !== optionsRequestId) return;
            populateSelect(makeSelect, "Select make", makes);
            makeSelect.disabled = false;
        } catch {
            if (requestId !== optionsRequestId) return;
            showSelectorError("Couldn't load makes for that year. Please try again.", () => loadMakes(year));
        } finally {
            if (requestId === optionsRequestId) {
                setLoading("");
            }
        }
    }

    async function loadModels(year, make) {
        const requestId = ++optionsRequestId;
        hideSelectorError();
        setLoading("Loading models…");
        resetFromModel();

        try {
            const models = await fetchOptions({ year, make });
            if (requestId !== optionsRequestId) return;
            populateSelect(modelSelect, "Select model", models);
            modelSelect.disabled = false;
        } catch {
            if (requestId !== optionsRequestId) return;
            showSelectorError("Couldn't load models for that selection. Please try again.", () => loadModels(year, make));
        } finally {
            if (requestId === optionsRequestId) {
                setLoading("");
            }
        }
    }

    async function loadTrims(year, make, model) {
        const requestId = ++optionsRequestId;
        hideSelectorError();
        setLoading("Checking trim options…");
        resetTrim();

        try {
            const trims = await fetchOptions({ year, make, model });
            if (requestId !== optionsRequestId) return;
            if (trims.length > 0) {
                populateSelect(trimSelect, "Select trim or seating", trims);
                trimSelect.disabled = false;
                trimGroup.hidden = false;
                checkFitBtn.disabled = true;
            } else {
                checkFitBtn.disabled = false;
            }
        } catch {
            if (requestId !== optionsRequestId) return;
            showSelectorError("Couldn't load trim options. Please try again.", () => loadTrims(year, make, model));
        } finally {
            if (requestId === optionsRequestId) {
                setLoading("");
            }
        }
    }

    function createMatGraphic(sku) {
        const stage = document.createElement("div");
        stage.className = "mat-stage";
        stage.setAttribute("aria-hidden", "true");

        if (sku === "MAT-AW-001") {
            const front = document.createElement("div");
            front.className = "mat-shape mat-pair-front";
            const rear = document.createElement("div");
            rear.className = "mat-shape mat-pair-rear";
            stage.appendChild(front);
            stage.appendChild(rear);
        } else if (sku === "MAT-CL-002") {
            const cargo = document.createElement("div");
            cargo.className = "mat-shape mat-cargo";
            stage.appendChild(cargo);
        } else {
            const generic = document.createElement("div");
            generic.className = "mat-shape mat-generic";
            stage.appendChild(generic);
        }

        return stage;
    }

    function renderProducts(products) {
        productList.textContent = "";

        products.forEach((product) => {
            const card = document.createElement("article");
            card.className = "product-card";

            card.appendChild(createMatGraphic(product.sku));

            const info = document.createElement("div");
            info.className = "product-info";

            const name = document.createElement("h3");
            name.className = "product-name";
            name.textContent = product.name;

            const priceRow = document.createElement("div");
            priceRow.className = "product-price-row";

            const price = document.createElement("span");
            price.className = "product-price";
            price.textContent = priceFormatter.format(product.price);

            const sampleLabel = document.createElement("span");
            sampleLabel.className = "sample-label";
            sampleLabel.textContent = "Sample price";

            priceRow.appendChild(price);
            priceRow.appendChild(sampleLabel);
            info.appendChild(name);
            info.appendChild(priceRow);
            card.appendChild(info);
            productList.appendChild(card);
        });
    }

    function buildFitParams(vehicle) {
        const params = new URLSearchParams({
            year: vehicle.year,
            make: vehicle.make,
            model: vehicle.model
        });
        if (vehicle.trim) {
            params.set("trim", vehicle.trim);
        }
        return params;
    }

    function showFitResult(vehicle, data, moveFocus = true) {
        if (data.covered) {
            renderPlate(resultPlateYear, resultPlateName, resultPlateTrim, vehicle);
            renderProducts(data.products || []);
            showScreen("result", moveFocus);
        } else {
            openRequestScreen("not-covered", vehicle, moveFocus);
        }
    }

    async function checkFit() {
        const vehicle = {
            year: yearSelect.value,
            make: makeSelect.value,
            model: modelSelect.value,
            trim: trimGroup.hidden ? "" : trimSelect.value
        };

        hideSelectorError();
        setLoading("Checking fit…");
        checkFitBtn.disabled = true;

        try {
            const response = await fetch(`/api/fit?${buildFitParams(vehicle)}`);
            if (!response.ok) {
                throw new Error("Could not check vehicle fit.");
            }
            const data = await response.json();
            saveVehicle(vehicle);
            showFitResult(vehicle, data, true);
        } catch {
            showSelectorError("Couldn't check fit right now. Please try again.", checkFit);
        } finally {
            setLoading("");
            const readyForFit =
                Boolean(yearSelect.value && makeSelect.value && modelSelect.value) &&
                (trimGroup.hidden || Boolean(trimSelect.value));
            checkFitBtn.disabled = !readyForFit;
        }
    }

    async function restoreSavedVehicle() {
        const saved = readSavedVehicle();
        if (!saved) {
            loadYears();
            return;
        }

        const requestId = ++restoreRequestId;
        hideSelectorError();
        setLoading("Restoring your saved vehicle…");
        yearSelect.disabled = true;
        resetFromMake();

        try {
            const response = await fetch(`/api/fit?${buildFitParams(saved)}`);
            if (requestId !== restoreRequestId) return;

            if (response.status === 400) {
                clearSavedVehicle();
                setLoading("");
                loadYears();
                return;
            }

            if (!response.ok) {
                throw new Error("Restore failed.");
            }

            const data = await response.json();
            if (requestId !== restoreRequestId) return;
            setLoading("");
            showFitResult(saved, data, false);
        } catch {
            if (requestId !== restoreRequestId) return;
            setLoading("");
            showSelectorError(
                "Couldn't restore your saved vehicle. Check your connection and try again.",
                restoreSavedVehicle,
                true
            );
        }
    }

    function changeVehicle() {
        restoreRequestId++;
        clearSavedVehicle();
        showScreen("selector", true);
        loadYears();
    }

    function clearRequestMessages() {
        Object.values(fieldErrors).forEach((el) => {
            el.textContent = "";
            el.hidden = true;
        });
        requestError.hidden = true;
        requestErrorText.textContent = "";
        requestSuccess.hidden = true;
        requestSuccessText.textContent = "";
    }

    function openRequestScreen(mode, vehicle = null, moveFocus = true) {
        requestMode = mode;
        selectedVehicle = vehicle;

        // Clear all fields, old errors, and any previous success message every time
        requestForm.reset();
        clearRequestMessages();
        requestForm.hidden = false;
        isSubmitting = false;
        notifyBtn.disabled = false;
        notifyBtn.textContent = "Notify me";

        if (mode === "not-covered" && vehicle) {
            requestSubtitle.textContent =
                "We don't cover this vehicle yet. Leave your email and we'll let you know when mats are available.";
            renderPlate(requestPlateYear, requestPlateName, requestPlateTrim, vehicle);
            requestPlate.hidden = false;
            unlistedFields.hidden = true;
        } else {
            requestSubtitle.textContent =
                "Tell us what you drive and your email, and we'll add your request.";
            requestPlate.hidden = true;
            unlistedFields.hidden = false;
        }

        showScreen("request", moveFocus);
    }

    function parseYearPayload(raw) {
        const cleaned = raw.trim();
        if (/^-?\d+$/.test(cleaned)) {
            return Number.parseInt(cleaned, 10);
        }
        return cleaned === "" ? null : cleaned;
    }

    function showRequestErrors(errors) {
        let generalMessage = "";

        Object.entries(errors).forEach(([field, message]) => {
            const fieldEl = fieldErrors[field];
            const fieldVisible = field === "email" || !unlistedFields.hidden;
            if (fieldEl && fieldVisible) {
                fieldEl.textContent = `${capitalize(field)} ${message}`.trim();
                fieldEl.hidden = false;
            } else {
                generalMessage = message;
            }
        });

        if (generalMessage) {
            requestErrorText.textContent = generalMessage;
            requestError.hidden = false;
        }
    }

    function capitalize(word) {
        if (!word) return "";
        return word.charAt(0).toUpperCase() + word.slice(1);
    }

    async function submitVehicleRequest(event) {
        event.preventDefault();
        if (isSubmitting) return;

        clearRequestMessages();
        isSubmitting = true;
        notifyBtn.disabled = true;
        notifyBtn.textContent = "Sending…";

        const payload =
            requestMode === "not-covered" && selectedVehicle
                ? {
                      year: parseYearPayload(selectedVehicle.year),
                      make: selectedVehicle.make,
                      model: selectedVehicle.model,
                      trim: selectedVehicle.trim || null,
                      email: reqEmail.value
                  }
                : {
                      year: parseYearPayload(reqYear.value),
                      make: reqMake.value,
                      model: reqModel.value,
                      trim: reqTrim.value,
                      email: reqEmail.value
                  };

        try {
            const response = await fetch("/api/requests", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            if (response.status === 201) {
                requestForm.hidden = true;
                requestSuccessText.textContent =
                    "Thanks! We've saved your request and will email you when this vehicle is covered.";
                requestSuccess.hidden = false;
                return;
            }

            if (response.status === 400) {
                const errors = await response.json();
                showRequestErrors(errors);
                return;
            }

            throw new Error("Unexpected server response");
        } catch {
            requestErrorText.textContent =
                "Couldn't submit your request right now. Check your connection and try again.";
            requestError.hidden = false;
        } finally {
            isSubmitting = false;
            if (!requestForm.hidden) {
                notifyBtn.disabled = false;
                notifyBtn.textContent = "Notify me";
            }
        }
    }

    // Event wiring
    yearSelect.addEventListener("change", () => {
        if (yearSelect.value) {
            loadMakes(yearSelect.value);
        } else {
            optionsRequestId++;
            hideSelectorError();
            setLoading("");
            resetFromMake();
        }
    });

    makeSelect.addEventListener("change", () => {
        if (makeSelect.value) {
            loadModels(yearSelect.value, makeSelect.value);
        } else {
            optionsRequestId++;
            hideSelectorError();
            setLoading("");
            resetFromModel();
        }
    });

    modelSelect.addEventListener("change", () => {
        if (modelSelect.value) {
            loadTrims(yearSelect.value, makeSelect.value, modelSelect.value);
        } else {
            optionsRequestId++;
            hideSelectorError();
            setLoading("");
            resetTrim();
        }
    });

    trimSelect.addEventListener("change", () => {
        checkFitBtn.disabled = !trimSelect.value;
    });

    selectorForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!checkFitBtn.disabled) {
            checkFit();
        }
    });

    selectorRetryBtn.addEventListener("click", () => {
        if (lastRetryAction) {
            lastRetryAction();
        }
    });

    selectorResetBtn.addEventListener("click", () => {
        restoreRequestId++;
        clearSavedVehicle();
        loadYears();
    });

    unlistedLink.addEventListener("click", (event) => {
        event.preventDefault();
        restoreRequestId++;
        setLoading("");
        openRequestScreen("unlisted");
    });

    resultChangeBtn.addEventListener("click", changeVehicle);
    requestChangeBtn.addEventListener("click", changeVehicle);
    requestForm.addEventListener("submit", submitVehicleRequest);

    async function loadVersion() {
        try {
            const response = await fetch("/api/version");
            if (!response.ok) {
                throw new Error("Could not load version.");
            }
            const data = await response.json();
            appVersion.textContent = data.version || "local";
        } catch {
            appVersion.textContent = "unknown";
        }
    }

    // Initial load: restore saved vehicle without moving focus, or load years
    showScreen("selector", false);
    restoreSavedVehicle();
    loadVersion();
})();
