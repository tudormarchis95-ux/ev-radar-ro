(() => {
    "use strict";

    // Public county-registration dashboard.

    const app = document.getElementById("county-app");
    const errorMessage = document.getElementById("error-message");
    const svg = document.getElementById("county-map");
    const mapPanel = document.getElementById("map-panel");
    const tooltip = document.getElementById("map-tooltip");
    const legend = document.getElementById("map-legend");
    const countySelect = document.getElementById("county-select");
    const compareSelect = document.getElementById("county-compare");
    const trendChart = document.getElementById("county-trend-chart");
    const trendDetail = document.getElementById("county-trend-detail");
    const shortMonthFormatter = new Intl.DateTimeFormat("ro-RO", { month: "short", timeZone: "UTC" });
    const expandButton = document.getElementById("expand-map");
    const colors = ["#e7f3f9", "#cae5f1", "#95cde3", "#55afd2", "#218bc0", "#005596"];
    const formatter = new Intl.NumberFormat("ro-RO");
    const rateFormatter = new Intl.NumberFormat("ro-RO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const monthFormatter = new Intl.DateTimeFormat("ro-RO", { month: "long", year: "numeric", timeZone: "UTC" });
    const state = { period: "rolling", owner: "pf", mode: "rate", selected: "RO424", comparison: "", trendMonth: "" };
    let registrationData;
    let mapData;
    let countyPaths = [];
    let featureByCode;
    const countyOutlines = {};

    function updateOutline(kind, path) {
        countyOutlines[kind].setAttribute("d", path?.getAttribute("d") || "");
        const visiblePaths = new Set();
        Object.values(countyOutlines).forEach(outline => {
            const geometry = outline.getAttribute("d");
            outline.setAttribute("visibility", geometry && !visiblePaths.has(geometry) ? "visible" : "hidden");
            if (geometry) visiblePaths.add(geometry);
        });
    }

    function assertData() {
        if (!registrationData || registrationData.schemaVersion !== 1 || !registrationData.monthly) {
            throw new Error("Setul de înmatriculări are un format invalid.");
        }
        if (!mapData || mapData.schemaVersion !== 1 || !Array.isArray(mapData.features) || mapData.features.length !== 42) {
            throw new Error("Harta județelor are un format invalid.");
        }
    }

    function parsePeriod(period) {
        const [year, month] = period.split("-").map(Number);
        return new Date(Date.UTC(year, month - 1, 1));
    }

    function formatPeriod(period) {
        const label = monthFormatter.format(parsePeriod(period));
        return label.charAt(0).toUpperCase() + label.slice(1);
    }

    function selectedMonths() {
        const months = registrationData.months.slice();
        if (state.period === "latest") return months.slice(-1);
        if (state.period === "ytd") {
            const latestYear = months[months.length - 1].slice(0, 4);
            return months.filter(month => month.startsWith(`${latestYear}-`));
        }
        return months;
    }

    function emptyOwner() {
        return { new: 0, used: 0 };
    }

    function aggregateCounty(code, months) {
        const result = { pf: emptyOwner(), company: emptyOwner(), foreign: emptyOwner(), diplomatic: emptyOwner() };
        months.forEach(month => {
            const county = registrationData.monthly[month].counties[code] || {};
            Object.keys(result).forEach(owner => {
                result[owner].new += Number(county[owner]?.new || 0);
                result[owner].used += Number(county[owner]?.used || 0);
            });
        });
        return result;
    }

    function displayedValues(code, months = selectedMonths()) {
        const aggregate = aggregateCounty(code, months);
        let values;
        if (state.owner === "total") {
            values = Object.values(aggregate).reduce((sum, owner) => ({
                new: sum.new + owner.new,
                used: sum.used + owner.used,
            }), emptyOwner());
        } else {
            values = aggregate[state.owner];
        }
        const total = values.new + values.used;
        const population = Number(mapData.population[code] || 0);
        return {
            ...values,
            total,
            population,
            rate: population ? total / population * 100000 : 0,
            foreign: aggregate.foreign.new + aggregate.foreign.used,
            diplomatic: aggregate.diplomatic.new + aggregate.diplomatic.used,
        };
    }

    function metric(code) {
        const values = displayedValues(code);
        return state.mode === "rate" ? values.rate : values.total;
    }

    function nameFor(code) {
        const name = featureByCode.get(code)?.properties.NAME_LATN || code;
        return name.replaceAll("ş", "ș").replaceAll("Ş", "Ș").replaceAll("ţ", "ț").replaceAll("Ţ", "Ț");
    }

    function ownerLabel() {
        if (state.owner === "pf") return "ale persoanelor fizice";
        if (state.owner === "company") return "ale companiilor";
        return "totale";
    }

    function geometryRings(geometry) {
        if (geometry.type === "Polygon") return geometry.coordinates;
        if (geometry.type === "MultiPolygon") return geometry.coordinates.flat();
        return [];
    }

    function allPoints(features) {
        return features.flatMap(feature => geometryRings(feature.geometry).flat());
    }

    function createProjector(features) {
        const points = allPoints(features);
        const minLat = Math.min(...points.map(point => point[1]));
        const maxLat = Math.max(...points.map(point => point[1]));
        const cosine = Math.cos((minLat + maxLat) / 2 * Math.PI / 180);
        const projected = points.map(point => [point[0] * cosine, -point[1]]);
        const minX = Math.min(...projected.map(point => point[0]));
        const maxX = Math.max(...projected.map(point => point[0]));
        const minY = Math.min(...projected.map(point => point[1]));
        const maxY = Math.max(...projected.map(point => point[1]));
        const padding = 48;
        const width = 820;
        const height = 560;
        const scale = Math.min((width - padding * 2) / (maxX - minX), (height - padding * 2) / (maxY - minY));
        const offsetX = (width - (maxX - minX) * scale) / 2;
        const offsetY = (height - (maxY - minY) * scale) / 2;
        return point => [
            offsetX + (point[0] * cosine - minX) * scale,
            offsetY + (-point[1] - minY) * scale,
        ];
    }

    function pathFor(feature, project) {
        return geometryRings(feature.geometry).map(ring => ring.map((point, index) => {
            const [x, y] = project(point);
            return `${index ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`;
        }).join("") + "Z").join("");
    }

    function buildMap() {
        const project = createProjector(mapData.features);
        featureByCode = new Map(mapData.features.map(feature => [feature.properties.NUTS_ID, feature]));
        const fragment = document.createDocumentFragment();
        ["selected", "hover", "focus"].forEach(kind => {
            const outline = document.createElementNS("http://www.w3.org/2000/svg", "path");
            outline.setAttribute("class", "county-outline");
            outline.setAttribute("aria-hidden", "true");
            countyOutlines[kind] = outline;
        });
        countyPaths = mapData.features.map(feature => {
            const code = feature.properties.NUTS_ID;
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("d", pathFor(feature, project));
            path.setAttribute("class", "county");
            path.setAttribute("fill-rule", "evenodd");
            path.setAttribute("tabindex", "0");
            path.setAttribute("role", "button");
            path.dataset.code = code;
            path.addEventListener("pointerenter", () => updateOutline("hover", path));
            path.addEventListener("pointermove", event => showTooltip(event, code));
            path.addEventListener("pointerleave", () => {
                updateOutline("hover", null);
                hideTooltip();
            });
            path.addEventListener("focus", () => {
                updateOutline("focus", path.matches(":focus-visible") ? path : null);
            });
            path.addEventListener("blur", () => updateOutline("focus", null));
            path.addEventListener("click", () => selectCounty(code));
            path.addEventListener("keydown", event => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectCounty(code);
                }
            });
            fragment.append(path);
            return path;
        });
        // Paint highlights above every county so neighboring fills cannot cover their borders.
        // Separate, noninteractive paths also preserve keyboard order and pointer targets.
        svg.replaceChildren(fragment, ...Object.values(countyOutlines));

        [...featureByCode.entries()]
            .sort((left, right) => left[1].properties.NAME_LATN.localeCompare(right[1].properties.NAME_LATN, "ro"))
            .forEach(([code]) => {
                const option = document.createElement("option");
                option.value = code;
                option.textContent = nameFor(code);
                countySelect.append(option);
                compareSelect.append(option.cloneNode(true));
            });
        if (!featureByCode.has(state.selected)) state.selected = mapData.features[0].properties.NUTS_ID;
        countySelect.value = state.selected;
    }

    function colorFor(value, maximum) {
        const index = Math.min(colors.length - 1, Math.floor(value / Math.max(maximum, 1) * colors.length));
        return colors[index];
    }

    function updateLegend(maximum) {
        legend.replaceChildren();
        const low = document.createElement("span");
        low.textContent = "Mai puține";
        legend.append(low);
        colors.forEach(color => {
            const swatch = document.createElement("span");
            swatch.className = "legend-swatch";
            swatch.style.backgroundColor = color;
            legend.append(swatch);
        });
        const high = document.createElement("span");
        const maxLabel = state.mode === "rate" ? rateFormatter.format(maximum) : formatter.format(maximum);
        high.textContent = `Mai multe · max. ${maxLabel}`;
        legend.append(high);
    }

    function updatePeriod() {
        const months = selectedMonths();
        const text = months.length === 1
            ? formatPeriod(months[0])
            : `${formatPeriod(months[0])} – ${formatPeriod(months[months.length - 1])}`;
        document.getElementById("period-label").textContent = `Județul înmatriculării · ${text}`;
        const unallocated = months.reduce((sum, month) => sum + Number(registrationData.monthly[month].unallocated || 0), 0);
        const notice = document.getElementById("data-notice");
        notice.hidden = unallocated === 0;
        notice.textContent = unallocated === 1
            ? "Un vehicul apare în totalul național, dar nu poate fi atribuit unui județ din lista detaliată DGPCI; nu este plasat artificial pe hartă."
            : `${formatter.format(unallocated)} vehicule apar în totalul național, dar nu pot fi atribuite unui județ din listele detaliate DGPCI; nu sunt plasate artificial pe hartă.`;
    }

    function updatePanel() {
        const values = displayedValues(state.selected);
        document.getElementById("primary-value").textContent = state.mode === "rate"
            ? rateFormatter.format(values.rate)
            : formatter.format(values.total);
        document.getElementById("primary-unit").textContent = state.mode === "rate"
            ? `înmatriculări ${ownerLabel()} / 100.000 locuitori`
            : `înmatriculări ${ownerLabel()}`;
        document.getElementById("new-value").textContent = formatter.format(values.new);
        document.getElementById("used-value").textContent = formatter.format(values.used);
        document.getElementById("total-value").textContent = formatter.format(values.total);
        document.getElementById("population-value").textContent = formatter.format(values.population);
        document.getElementById("diplomatic-value").textContent = formatter.format(values.diplomatic);
        document.getElementById("diplomatic-row").hidden = state.owner !== "total" || values.diplomatic === 0;
        document.getElementById("foreign-value").textContent = formatter.format(values.foreign);
        document.getElementById("foreign-row").hidden = state.owner !== "total" || values.foreign === 0;
        document.getElementById("context-note").textContent = state.owner === "pf"
            ? "Filtrul pentru persoane fizice reduce influența flotelor de leasing, dar harta indică județul înmatriculării, nu domiciliul sigur al utilizatorului."
            : state.owner === "company"
                ? "Înmatriculările companiilor pot reflecta sediul juridic al firmelor și operatorilor de leasing, nu locul în care sunt utilizate vehiculele."
                : "Totalul include persoane fizice, companii și categoriile distincte «persoană străină» și «misiune diplomatică». Sediile firmelor de leasing pot influența puternic distribuția.";
        countySelect.value = state.selected;
    }

    function trendValue(code, month) {
        const values = displayedValues(code, [month]);
        return state.mode === "rate" && !values.population
            ? null
            : state.mode === "rate" ? values.rate : values.total;
    }

    function trendSvg(tag, attributes) {
        const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
        Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
        return element;
    }

    function renderTrend() {
        const months = selectedMonths();
        const counties = [state.selected, state.comparison].filter(Boolean);
        const series = counties.map(code => months.map(month => trendValue(code, month)));
        const valueFormatter = state.mode === "rate" ? rateFormatter : formatter;
        const unit = state.mode === "rate" ? "la 100.000 de locuitori" : "vehicule";
        const maxValue = Math.max(1, ...series.flat().filter(value => value !== null));
        const step = Math.max(1, Math.ceil(maxValue / 3));
        const ceiling = step * 3;
        const svg = trendSvg("svg", { viewBox: "0 0 600 180", preserveAspectRatio: "none", "aria-hidden": "true" });
        const axis = document.createElement("div");
        axis.className = "county-trend-axis";
        axis.setAttribute("aria-hidden", "true");
        for (let tick = 3; tick >= 0; tick--) {
            const y = 12 + (3 - tick) * 52;
            svg.append(trendSvg("line", { x1: 0, x2: 600, y1: y, y2: y, class: "trend-gridline" }));
            const label = document.createElement("span");
            label.textContent = formatter.format(tick * step);
            axis.append(label);
        }
        const x = index => (index + 0.5) * 600 / months.length;
        const y = value => 168 - value * 156 / ceiling;
        series.forEach((values, index) => {
            const className = index === 0 ? "trend-primary" : "trend-comparison";
            const points = values.flatMap((value, i) => value === null ? [] : [[x(i), y(value)]]);
            svg.append(trendSvg("polyline", { points: points.map(point => point.join(",")).join(" "), class: className }));

        });

        const plot = document.createElement("div");
        plot.className = "county-trend-plot";
        plot.style.setProperty("--trend-months", months.length);
        const formatValues = index => counties.map((code, i) => {
            const value = series[i][index];
            return `${nameFor(code)}: ${value === null ? "date indisponibile" : valueFormatter.format(value)}`;
        }).join(" · ");
        if (!months.includes(state.trendMonth)) state.trendMonth = months.at(-1);
        const chooseMonth = index => {
            state.trendMonth = months[index];
            trendDetail.textContent = `${formatPeriod(state.trendMonth)} · ${formatValues(index)}`;
            plot.querySelectorAll("button").forEach((button, i) => {
                button.setAttribute("aria-pressed", String(i === index));
            });
        };
        months.forEach((month, index) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = shortMonthFormatter.format(parsePeriod(month)).replace(".", "");
            series.forEach((values, seriesIndex) => {
                if (values[index] === null) return;
                const marker = document.createElement("span");
                marker.className = seriesIndex === 0 ? "trend-marker trend-primary" : "trend-marker trend-comparison";
                marker.style.setProperty("--trend-position", y(values[index]) / 180);
                marker.setAttribute("aria-hidden", "true");
                button.append(marker);
            });
            button.setAttribute("aria-label", `${formatPeriod(month)} · ${formatValues(index)} · ${unit}`);
            button.addEventListener("click", () => chooseMonth(index));
            plot.append(button);
        });
        plot.prepend(svg);
        trendChart.replaceChildren(axis, plot);
        chooseMonth(months.indexOf(state.trendMonth));
        document.getElementById("county-trend-unit").textContent =
            `Înmatriculări ${ownerLabel()} · ${unit} · ${nameFor(counties[0])} (linie continuă)` +
            (counties[1] ? ` · ${nameFor(counties[1])} (linie întreruptă)` : "");
        [...compareSelect.options].forEach(option => { option.disabled = option.value === state.selected; });
        compareSelect.value = state.comparison;
    }

    function render() {
        const values = mapData.features.map(feature => metric(feature.properties.NUTS_ID));
        const maximum = Math.max(1, ...values);
        countyPaths.forEach(path => {
            const code = path.dataset.code;
            path.setAttribute("fill", colorFor(metric(code), maximum));
            path.dataset.selected = String(code === state.selected);
            const value = metric(code);
            const metricLabel = state.mode === "rate" ? `${rateFormatter.format(value)} la 100.000 locuitori` : `${formatter.format(value)} vehicule`;
            path.setAttribute("aria-label", `${nameFor(code)}: ${metricLabel}`);
        });
        updateOutline("selected", countyPaths.find(path => path.dataset.code === state.selected));
        updateLegend(maximum);
        updatePeriod();
        updatePanel();
        renderTrend();
    }

    function selectCounty(code) {
        state.selected = code;
        if (state.comparison === code) state.comparison = "";
        hideTooltip();
        render();
    }

    function showTooltip(event, code) {
        const values = displayedValues(code);
        const metricValue = state.mode === "rate" ? `${rateFormatter.format(values.rate)} / 100.000 loc.` : `${formatter.format(values.total)} vehicule`;
        tooltip.replaceChildren();
        const title = document.createElement("strong");
        title.textContent = nameFor(code);
        const detail = document.createElement("span");
        detail.textContent = `${metricValue} · ${formatter.format(values.new)} noi · ${formatter.format(values.used)} rulate`;
        tooltip.append(title, document.createElement("br"), detail);
        const panel = mapPanel.getBoundingClientRect();
        tooltip.style.left = `${Math.max(110, Math.min(panel.width - 110, event.clientX - panel.left))}px`;
        tooltip.style.top = `${Math.max(80, event.clientY - panel.top)}px`;
        tooltip.dataset.show = "true";
    }

    function hideTooltip() {
        tooltip.dataset.show = "false";
    }

    function bindControls() {
        document.querySelectorAll("button[data-control]").forEach(button => {
            button.addEventListener("click", () => {
                const control = button.dataset.control;
                state[control] = button.dataset.value;
                document.querySelectorAll(`button[data-control="${control}"]`).forEach(peer => {
                    peer.setAttribute("aria-pressed", String(peer === button));
                });
                render();
            });
        });
        countySelect.addEventListener("change", () => selectCounty(countySelect.value));
        compareSelect.addEventListener("change", () => {
            state.comparison = compareSelect.value;
            renderTrend();
            if (state.comparison && typeof window.gtag === "function") {
                window.gtag("event", "county_comparison", {
                    primary_county: state.selected,
                    comparison_county: state.comparison,
                    report_mode: state.mode,
                });
            }
        });
        expandButton.addEventListener("click", () => {
            const expanded = mapPanel.classList.toggle("is-expanded");
            expandButton.setAttribute("aria-pressed", String(expanded));
            expandButton.textContent = expanded ? "Închide harta" : "Extinde harta";
            document.body.style.overflow = expanded ? "hidden" : "";
        });
        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && mapPanel.classList.contains("is-expanded")) expandButton.click();
        });
    }

    Promise.all([
        fetch("rapoarte/county_registrations.json", { cache: "no-store" }).then(response => {
            if (!response.ok) throw new Error("Lipsesc datele DGPCI.");
            return response.json();
        }),
        fetch("rapoarte/county_map.json", { cache: "no-store" }).then(response => {
            if (!response.ok) throw new Error("Lipsește harta județelor.");
            return response.json();
        }),
    ]).then(([registrations, map]) => {
        registrationData = registrations;
        mapData = map;
        assertData();
        buildMap();
        bindControls();
        const generated = new Date(registrationData.generatedAt);
        document.getElementById("generated-at").textContent = Number.isNaN(generated.getTime())
            ? registrationData.generatedAt
            : generated.toLocaleString("ro-RO", { dateStyle: "long", timeStyle: "short" });
        render();
    }).catch(error => {
        app.hidden = true;
        errorMessage.hidden = false;
        errorMessage.textContent = `Datele nu au putut fi încărcate: ${error.message}`;
    });
})();
