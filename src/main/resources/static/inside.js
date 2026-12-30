/* The "Look inside" view: a 3D cabin built from the same layout and size as the car map.
   app.js imports this file only when the view is opened, so nobody else downloads the 3D library.
   Units are metres. Forward is -z, up is +y, and z = 0 is where the dashboard ends. */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

const FRONT = -0.42;
const LOOK_STEP = 0.14;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- Shapes ---------- */

/** A box with rounded edges. Texture coordinates are in metres, so patterns keep one size on every part. */
function softBox(w, h, d, radius) {
    const r = Math.min(radius, w / 2, h / 2, d / 2) * 0.999;
    const steps = r > 0.02 ? 9 : 5;
    const geometry = new THREE.BoxGeometry(1, 1, 1, steps, steps, steps);
    const { position, normal, uv } = geometry.attributes;
    const point = new THREE.Vector3();
    const inner = [w / 2 - r, h / 2 - r, d / 2 - r];
    for (let i = 0; i < position.count; i++) {
        const face = [normal.getX(i), normal.getY(i), normal.getZ(i)];
        point.fromBufferAttribute(position, i);
        const sides = [Math.sign(point.x), Math.sign(point.y), Math.sign(point.z)];
        point.normalize();
        normal.setXYZ(i, point.x, point.y, point.z);
        const at = [sides[0] * inner[0] + point.x * r, sides[1] * inner[1] + point.y * r, sides[2] * inner[2] + point.z * r];
        position.setXYZ(i, ...at);
        uv.setXY(i, face[0] ? at[2] : at[0], face[1] ? at[2] : at[1]);
    }
    return geometry;
}

function plainBox(w, h, d) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const { position, normal, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
        uv.setXY(i, normal.getX(i) ? position.getZ(i) : position.getX(i), normal.getY(i) ? position.getZ(i) : position.getY(i));
    }
    return geometry;
}

/** Seat padding: a rounded block with raised sides and a slightly full middle. The seam texture covers the face once. */
function padding(w, thickness, length, { radius = 0.06, sides = 0.03, fullness = 0.012, taper = 0 } = {}) {
    const columns = 22, rows = 22, layers = 6;
    const source = new THREE.BoxGeometry(w, thickness, length, columns, layers, rows);
    const from = source.attributes.position;
    const points = [], uvs = [], seen = new Map(), remap = [];
    for (let i = 0; i < from.count; i++) {
        const key = `${from.getX(i).toFixed(4)},${from.getY(i).toFixed(4)},${from.getZ(i).toFixed(4)}`;
        if (!seen.has(key)) {
            seen.set(key, points.length / 3);
            let x = from.getX(i), y = from.getY(i), z = from.getZ(i);
            const r = Math.min(radius, thickness / 2);
            const core = [clamp(x, r - w / 2, w / 2 - r), clamp(y, r - thickness / 2, thickness / 2 - r), clamp(z, r - length / 2, length / 2 - r)];
            const away = new THREE.Vector3(x - core[0], y - core[1], z - core[2]);
            if (away.length() > r) away.setLength(r);
            uvs.push(x / w + 0.5, 0.5 - z / length);
            [x, y, z] = [core[0] + away.x, core[1] + away.y, core[2] + away.z];
            const across = Math.abs(x) / (w / 2), along = Math.abs(z) / (length / 2);
            const top = clamp(y / thickness + 0.5, 0, 1);
            y += top * (sides * THREE.MathUtils.smoothstep(across, 0.55, 0.88) + fullness * (1 - across * across) * (1 - along * along));
            x *= 1 - taper * clamp(0.5 - z / length, 0, 1);
            points.push(x, y, z);
        }
        remap.push(seen.get(key));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex([...source.index.array].map((index) => remap[index]));
    geometry.computeVertexNormals();
    source.dispose();
    return geometry;
}

/** Pulls a side profile, given as [z, y] points, across the car. Bend pushes the ends back or forward. */
function pulled(profile, width, bend = 0) {
    const line = new THREE.CatmullRomCurve3(profile.map(([z, y]) => new THREE.Vector3(0, y, z)), false, "centripetal").getPoints(70);
    const columns = 28;
    const points = [], uvs = [], index = [];
    let length = 0;
    line.forEach((point, i) => {
        if (i) length += point.distanceTo(line[i - 1]);
        for (let c = 0; c <= columns; c++) {
            const across = c / columns * 2 - 1;
            points.push(across * width / 2, point.y, point.z + bend * across ** 4);
            uvs.push(across * width / 2, length);
            if (i && c) {
                const a = (i - 1) * (columns + 1) + c - 1, b = i * (columns + 1) + c - 1;
                index.push(a, b, a + 1, a + 1, b, b + 1);
            }
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
}

function roundedShape(w, h, r) {
    const shape = new THREE.Shape();
    const x = w / 2, y = h / 2;
    shape.moveTo(r - x, -y);
    shape.lineTo(x - r, -y).quadraticCurveTo(x, -y, x, r - y);
    shape.lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
    shape.lineTo(r - x, y).quadraticCurveTo(-x, y, -x, y - r);
    shape.lineTo(-x, r - y).quadraticCurveTo(-x, -y, r - x, -y);
    return shape;
}

/** An open frame, such as the rim of a mat or the edge of a vent. */
function frame(w, h, r, rim, depth) {
    const outline = roundedShape(w, h, r);
    outline.holes.push(roundedShape(w - rim * 2, h - rim * 2, Math.max(r - rim, 0.002)));
    return new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: false, curveSegments: 8 });
}

/* ---------- Textures, all painted here so there is nothing more to download ---------- */

function painted(width, height, draw, { color = true, repeat } = {}) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d"), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    if (repeat) {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(repeat, repeat);
    }
    texture.anisotropy = 8;
    return texture;
}

/** The same "random" numbers every time, so a cabin never changes between visits. */
function dice(seed) {
    return () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
}

/** Fine surface relief. Marks that cross an edge are drawn again on the other side, so the tiles don't show. */
function relief(kind, repeat) {
    return painted(256, 256, (pen, size) => {
        const random = dice(kind === "carpet" ? 11 : 7);
        pen.fillStyle = "#808080";
        pen.fillRect(0, 0, size, size);
        for (let i = 0; i < (kind === "carpet" ? 9000 : 3200); i++) {
            const x = random() * size, y = random() * size, light = Math.floor(random() * 255);
            const long = kind === "carpet" ? 2 + random() * 5 : 3 + random() * 6;
            pen.strokeStyle = pen.fillStyle = `rgba(${light},${light},${light},${kind === "carpet" ? 0.5 : 0.28})`;
            const angle = random() * Math.PI;
            for (const dx of [0, x > size / 2 ? -size : size]) {
                for (const dy of [0, y > size / 2 ? -size : size]) {
                    pen.beginPath();
                    if (kind === "carpet") {
                        pen.moveTo(x + dx, y + dy);
                        pen.lineTo(x + dx + Math.cos(angle) * long, y + dy + Math.sin(angle) * long);
                        pen.stroke();
                    } else {
                        pen.ellipse(x + dx, y + dy, long, long * 0.6, angle, 0, Math.PI * 2);
                        pen.fill();
                    }
                }
            }
        }
    }, { color: false, repeat });
}

/** Seat face: smooth panels with sewn seams. Used for colour and, in grey, for relief. */
function seatFace(base, stitch, isRelief) {
    return painted(1024, 1024, (pen) => {
        const size = 512;
        pen.scale(2, 2);
        pen.fillStyle = base;
        pen.fillRect(0, 0, size, size);
        const left = size * 0.2, right = size * 0.8, across = size * 0.42;
        const seams = [[left, 0, left, size], [right, 0, right, size], [left, across, right, across]];
        const line = (color, width, gap = 0) => {
            pen.strokeStyle = color;
            pen.lineWidth = width;
            for (const [x1, y1, x2, y2] of seams) {
                const [dx, dy] = x1 === x2 ? [x1 === left ? gap : -gap, 0] : [0, gap];
                pen.beginPath();
                pen.moveTo(x1 + dx, y1 + dy);
                pen.lineTo(x2 + dx, y2 + dy);
                pen.stroke();
            }
        };
        // The padding sinks towards each seam
        for (let step = 14; step > 0; step--) line(isRelief ? "rgba(0,0,0,0.09)" : "rgba(0,0,0,0.022)", step * 4);
        line(isRelief ? "#101010" : "rgba(0,0,0,0.6)", 4);
        if (isRelief) return;
        pen.globalAlpha = 0.75;
        pen.setLineDash([5, 4]);
        line(stitch, 1.3, 7);
    }, { color: !isRelief });
}

/** The raised diamond pattern of the mats. */
function matPattern(low, high, repeat, color = true) {
    return painted(128, 128, (pen, size) => {
        pen.fillStyle = low;
        pen.fillRect(0, 0, size, size);
        pen.fillStyle = high;
        for (const [x, y] of [[0, 0], [64, 64], [128, 0], [0, 128], [128, 128]]) {
            pen.beginPath();
            pen.moveTo(x, y - 52);
            pen.lineTo(x + 52, y);
            pen.lineTo(x, y + 52);
            pen.lineTo(x - 52, y);
            pen.fill();
        }
    }, { color, repeat });
}

/** The centre screen: a map with a route, and a music tile. */
function screenPicture(width, height, showGears) {
    const w = 768, h = Math.round(768 * height / width);
    return painted(w, h, (pen) => {
        pen.fillStyle = "#0b1016";
        pen.fillRect(0, 0, w, h);
        const isTall = h > w;
        const split = isTall ? w : w * 0.64;
        const mapHeight = isTall ? h * 0.6 : h;
        pen.save();
        pen.beginPath();
        pen.rect(0, 0, split, mapHeight);
        pen.clip();
        pen.fillStyle = "#16222c";
        pen.fillRect(0, 0, split, mapHeight);
        pen.fillStyle = "#17332c";
        pen.fillRect(split * 0.62, mapHeight * 0.1, split * 0.3, mapHeight * 0.36);
        pen.strokeStyle = "#31424f";
        for (let i = -4; i < 14; i++) {
            pen.lineWidth = i % 3 ? 4 : 11;
            pen.beginPath();
            pen.moveTo(i * split / 8, 0);
            pen.lineTo(i * split / 8 + mapHeight * 0.35, mapHeight);
            pen.moveTo(0, i * mapHeight / 7);
            pen.lineTo(split, i * mapHeight / 7 - split * 0.16);
            pen.stroke();
        }
        pen.strokeStyle = "#3b9cff";
        pen.lineWidth = 13;
        pen.lineCap = pen.lineJoin = "round";
        pen.beginPath();
        pen.moveTo(split * 0.4, mapHeight * 0.86);
        pen.lineTo(split * 0.34, mapHeight * 0.56);
        pen.lineTo(split * 0.66, mapHeight * 0.46);
        pen.lineTo(split * 0.6, mapHeight * 0.12);
        pen.stroke();
        pen.fillStyle = "#ffffff";
        pen.beginPath();
        pen.arc(split * 0.4, mapHeight * 0.84, 15, 0, Math.PI * 2);
        pen.fill();
        pen.restore();
        const x = isTall ? 40 : split + 34, y = isTall ? mapHeight + 40 : 44, tile = isTall ? h * 0.2 : Math.min(w - split - 68, h * 0.42);
        const art = pen.createLinearGradient(x, y, x + tile, y + tile);
        art.addColorStop(0, "#d59a4c");
        art.addColorStop(1, "#7d3b4d");
        pen.fillStyle = art;
        pen.fillRect(x, y, tile, tile);
        pen.fillStyle = "#e8edf2";
        const under = y + tile + 34;
        pen.fillRect(x, under, tile * 0.8, 12);
        pen.fillStyle = "#6f7c88";
        pen.fillRect(x, under + 28, tile * 0.55, 9);
        pen.fillRect(x, under + 58, tile, 5);
        pen.fillStyle = "#d9b25f";
        pen.fillRect(x, under + 58, tile * 0.4, 5);
        if (showGears) {
            pen.fillStyle = "#0b1016dd";
            pen.fillRect(0, 0, 74, h);
            pen.textAlign = "center";
            pen.font = "600 46px sans-serif";
            ["P", "R", "N", "D"].forEach((letter, i) => {
                pen.fillStyle = i ? "#8d99a5" : "#ffffff";
                pen.fillText(letter, 37, h * (0.2 + i * 0.22));
            });
        }
    });
}

/** Two round dials with a small display between them. */
function dialPicture() {
    return painted(768, 288, (pen, w, h) => {
        pen.fillStyle = "#07090b";
        pen.fillRect(0, 0, w, h);
        for (const [x, turn] of [[176, 0.95], [592, 1.35]]) {
            const rim = pen.createRadialGradient(x, h / 2, 60, x, h / 2, 132);
            rim.addColorStop(0, "#0a0d10");
            rim.addColorStop(1, "#1d262d");
            pen.fillStyle = rim;
            pen.beginPath();
            pen.arc(x, h / 2, 130, 0, Math.PI * 2);
            pen.fill();
            pen.lineWidth = 4;
            pen.strokeStyle = "#a9b4bd";
            pen.stroke();
            for (let i = 0; i <= 32; i++) {
                const angle = Math.PI * (0.75 + i / 32 * 1.5);
                const from = i % 4 ? 110 : 98;
                pen.lineWidth = i % 4 ? 2 : 5;
                pen.strokeStyle = i > 27 ? "#e0574a" : "#eef2f5";
                pen.beginPath();
                pen.moveTo(x + Math.cos(angle) * from, h / 2 + Math.sin(angle) * from);
                pen.lineTo(x + Math.cos(angle) * 121, h / 2 + Math.sin(angle) * 121);
                pen.stroke();
            }
            const angle = Math.PI * turn;
            pen.lineWidth = 7;
            pen.lineCap = "round";
            pen.strokeStyle = "#ff6a3d";
            pen.beginPath();
            pen.moveTo(x, h / 2);
            pen.lineTo(x + Math.cos(angle) * 92, h / 2 + Math.sin(angle) * 92);
            pen.stroke();
            pen.lineCap = "butt";
            pen.fillStyle = "#20272d";
            pen.beginPath();
            pen.arc(x, h / 2, 20, 0, Math.PI * 2);
            pen.fill();
        }
        pen.fillStyle = "#dfe7ee";
        pen.textAlign = "center";
        pen.font = "600 62px sans-serif";
        pen.fillText("P", w / 2, h / 2 + 8);
        pen.fillStyle = "#6f9fc9";
        pen.fillRect(w / 2 - 50, h / 2 + 44, 100, 8);
    });
}

/** Small painted signs, such as P R N D. */
function signTexture(lines, width, height) {
    return painted(width, height, (pen) => {
        pen.fillStyle = "#0d0e10";
        pen.fillRect(0, 0, width, height);
        pen.fillStyle = "#f3f1ea";
        pen.textAlign = "center";
        pen.textBaseline = "middle";
        pen.font = `600 ${Math.floor(height / lines.length * 0.72)}px sans-serif`;
        lines.forEach((line, index) => pen.fillText(line, width / 2, height * (index + 0.54) / lines.length));
    });
}

/** A photo studio: soft light panels on grey. It lights the cabin and shows up in metal and glossy parts. */
function studio() {
    const texture = painted(1024, 512, (pen, w, h) => {
        const room = pen.createLinearGradient(0, 0, 0, h);
        for (const [at, color] of [[0, "#ffffff"], [0.35, "#d8d8d8"], [0.55, "#a8a7a5"], [1, "#4a4948"]]) room.addColorStop(at, color);
        pen.fillStyle = room;
        pen.fillRect(0, 0, w, h);
        pen.filter = "blur(8px)";
        pen.fillStyle = "#ffffff";
        for (const x of [0.02, 0.27, 0.52, 0.77]) pen.fillRect(w * x, h * 0.16, w * 0.17, h * 0.26);
        pen.filter = "none";
    });
    texture.mapping = THREE.EquirectangularReflectionMapping;
    return texture;
}

/* ---------- Cabin ---------- */

/* What a body type decides that the measurements don't: how far the windshield base sits ahead of the
   dashboard edge (cowl), where its top edge is (header), how much the tailgate leans, and the console width. */
const STYLES = {
    sedan: { cowl: -0.58, header: 0.36, tailLean: 0.3, console: 0.21 },
    suv: { cowl: -0.52, header: 0.28, tailLean: 0.2, console: 0.23 },
    minivan: { cowl: -0.75, header: 0.2, tailLean: 0.08, console: 0.2 },
    pickup: { cowl: -0.46, header: 0.14, tailLean: 0, console: 0.32 },
    offroad: { cowl: -0.3, header: -0.1, tailLean: 0, console: 0.22, roundVents: true },
    convertible: { cowl: -0.5, header: 0.12, tailLean: 0, console: 0.17, roundVents: true }
};

/* What makes each model's cabin its own, simplified.
   screen: [width, height, place]. "top" stands on the dashboard, "in" is part of the centre stack, "float" is a big
     tablet with no stack, and "joined" shares one long panel with the instruments.
   profile: the side shape of the dashboard. soft is rounded, slim is thin over an open lower half, shelf has a ledge
     that sticks out, and flat is upright.
   stack: panel hangs from the dashboard, flow slopes down into the console. parts: what is on it, from the top.
   band: vents and slats that run the whole width. wheel: [spokes, hub shape, flat bottom].
   gear: lever and manual stand on the console, dash is a lever on the dashboard, column and stalk are on the
     steering column, buttons and dash-buttons replace the lever, touch is on the screen.
   accent: a strip of this material across the dashboard. from: changes that arrived in a model year.
   Leather, stitch and trim are one typical choice; real cars were sold in several. */
const BLACK = "#343437", GREY = "#8b8884", BROWN = "#6b4632", WHITE = "#dedbd4";
const INTERIORS = {
    "RAV4": { screen: [0.25, 0.15, "top"], profile: "shelf", stack: "panel", parts: ["vents", "dials2", "keys"], wheel: [3, "square"], leather: BLACK, stitch: "#6d9bc4", accent: "hide" },
    "Camry": { screen: [0.24, 0.15, "in"], profile: "soft", stack: "flow", parts: ["screen", "vents", "dials2", "keys"], stackWidth: 0.33, wheel: [3, "square"], leather: GREY, accent: "hide" },
    "Corolla": { screen: [0.25, 0.14, "top"], profile: "slim", stack: "flow", parts: ["vents", "dials2", "keys"], stackWidth: 0.25, wheel: [3, "square"], leather: BLACK, trim: "gloss", accent: "hide" },
    "Highlander": { screen: [0.36, 0.15, "in"], profile: "shelf", stack: "panel", parts: ["screen", "vents", "dials2", "keys"], wheel: [4, "square"], leather: BROWN, trim: "metal", accent: "hide" },
    "CR-V": { screen: [0.21, 0.13, "in"], profile: "soft", stack: "panel", parts: ["vents", "screen", "keys"], wheel: [3, "round"], leather: GREY, trim: "wood", accent: "wood", gear: ({ trim }) => (trim === "Hybrid" ? "buttons" : "dash") },
    "Civic": { screen: [0.25, 0.13, "top"], profile: "slim", stack: "flow", parts: ["dials3", "keys"], stackWidth: 0.28, band: true, wheel: [3, "round"], leather: BLACK, stitch: "#c23b34" },
    "Accord": { screen: [0.25, 0.14, "top"], profile: "soft", stack: "panel", parts: ["vents", "dials3", "keys"], wheel: [3, "square"], leather: BLACK, trim: "wood", accent: "wood",
        from: { 2023: { screen: [0.31, 0.16, "top"], profile: "slim", stack: "flow", parts: ["dials2", "keys"], band: true, accent: null, trim: "metal" } } },
    "Odyssey": { screen: [0.25, 0.14, "top"], profile: "soft", stack: "panel", parts: ["vents", "keys", "keys"], stackWidth: 0.34, wheel: [3, "square"], leather: GREY, trim: "gloss", accent: "hide", gear: () => "dash-buttons" },
    "F-150": { screen: [0.32, 0.18, "in"], profile: "flat", stack: "panel", parts: ["screen", "dials2", "keys"], sideVents: true, stackWidth: 0.4, wheel: [4, "square"], leather: "#5a5550", trim: "metal", gear: ({ trim }) => (trim === "Regular Cab" ? "column" : "lever") },
    "Model Y": { screen: [0.4, 0.24, "float"], wheel: [2, "round"], leather: WHITE, trim: "wood", gear: ({ year }) => (year >= 2025 ? "touch" : "stalk"), from: { 2025: { trim: "hide" } } },
    "Model 3": { screen: [0.4, 0.24, "float"], wheel: [2, "round"], leather: BLACK, trim: "wood", gear: ({ year }) => (year >= 2024 ? "touch" : "stalk"), from: { 2024: { trim: "hide", leather: WHITE } } },
    "Outback": { screen: [0.21, 0.28, "in"], profile: "soft", stack: "panel", parts: ["screen", "keys"], sideVents: true, stackWidth: 0.25, wheel: [3, "square"], leather: BROWN, accent: "hide" },
    "Forester": { screen: [0.21, 0.13, "in"], profile: "soft", stack: "flow", parts: ["screen", "dials3", "keys"], sideVents: true, topDisplay: true, wheel: [3, "square"], leather: BLACK, stitch: "#c77b3b" },
    "CX-5": { screen: [0.28, 0.1, "top"], profile: "slim", stack: "flow", parts: ["vents", "dials3"], stackWidth: 0.26, wheel: [3, "round"], leather: "#d2cabb", trim: "metal", accent: "hide" },
    "MX-5 Miata": { screen: [0.2, 0.11, "top"], profile: "slim", stack: "flow", parts: ["dials3"], stackWidth: 0.26, wheel: [3, "round"], leather: BLACK, stitch: "#c23b34", gear: () => "manual", handbrake: true },
    "Tucson": { screen: [0.27, 0.15, "in"], profile: "soft", stack: "flow", parts: ["screen", "keys", "keys"], stackWidth: 0.34, band: true, flatDials: true, wheel: [4, "round"], leather: GREY, trim: "metal",
        gear: ({ trim, year }) => (trim !== "Hybrid" ? "lever" : year >= 2025 ? "stalk" : "buttons"),
        from: { 2025: { screen: [0.32, 0.12, "joined"], profile: "shelf", stack: "panel", parts: ["dials2", "keys"], accent: "hide", wheel: [3, "round"] } } },
    "Telluride": { screen: [0.32, 0.12, "joined"], profile: "shelf", stack: "panel", parts: ["keys", "dials2"], stackWidth: 0.36, band: true, handles: true, wheel: [4, "square"], leather: BROWN, trim: "wood", accent: "wood" },
    "Wrangler": { screen: [0.22, 0.14, "in"], profile: "flat", stack: "panel", parts: ["screen", "dials3", "keys"], stackWidth: 0.27, wheel: [3, "round"], leather: BLACK, stitch: "#b9553f", accent: "paint", gear: () => "manual", handbrake: true,
        from: { 2024: { screen: [0.32, 0.14, "in"], stackWidth: 0.36, accent: "hide" } } },
    "Tiguan": { screen: [0.22, 0.13, "in"], profile: "soft", stack: "panel", parts: ["vents", "screen", "dials3"], wheel: [3, "round", true], leather: BLACK, trim: "metal" },
    "R1T": { screen: [0.42, 0.22, "float"], flatDials: true, wheel: [4, "square"], leather: "#5d6661", trim: "wood", gear: () => "stalk" }
};
const GEAR_TEXT = {
    lever: "an automatic gear lever on the console",
    manual: "a manual gear lever. An automatic was also sold",
    dash: "an automatic gear lever on the dashboard",
    column: "an automatic gear lever on the steering column",
    stalk: "a gear stalk on the steering column",
    buttons: "gear buttons on the console",
    "dash-buttons": "gear buttons on the dashboard",
    touch: "gears chosen on the touchscreen"
};

function interiorFor({ model, trim, year }) {
    const interior = {
        screen: [0.25, 0.14, "in"], profile: "soft", stack: "panel", parts: ["screen", "vents", "dials2", "keys"], wheel: [3, "square"],
        leather: BLACK, trim: "metal", stitch: "#8f8b84", ...INTERIORS[model]
    };
    for (const [since, change] of Object.entries(interior.from || {})) {
        if (Number(year) >= Number(since)) Object.assign(interior, change);
    }
    return { ...interior, gear: interior.gear?.({ trim, year: Number(year) }) || "lever" };
}

function makeMaterials({ leather, stitch }) {
    const grain = relief("leather", 9), pile = relief("carpet", 5);
    const make = (color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
    const soft = { bumpMap: grain, bumpScale: 0.9 };
    return {
        dash: make("#2f2f31", 0.8, { ...soft, side: THREE.DoubleSide }),
        door: make("#38383a", 0.82, soft),
        body: make("#141517", 0.5),
        gloss: new THREE.MeshPhysicalMaterial({ color: "#121213", roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.15 }),
        metal: make("#9c9c9e", 0.38, { metalness: 0.9 }),
        wood: new THREE.MeshPhysicalMaterial({ map: painted(512, 128, (pen, w, h) => {
            const random = dice(23);
            pen.fillStyle = "#7a5637";
            pen.fillRect(0, 0, w, h);
            for (let i = 0; i < 150; i++) {
                const y = random() * h;
                pen.strokeStyle = random() > 0.5 ? "rgba(58,34,18,0.35)" : "rgba(176,128,84,0.25)";
                pen.lineWidth = 0.6 + random() * 2;
                pen.beginPath();
                pen.moveTo(0, y);
                pen.bezierCurveTo(w * 0.3, y + 5 * random(), w * 0.7, y - 5 * random(), w, y);
                pen.stroke();
            }
        }, { repeat: 2.2 }), roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
        carpet: make("#4a4a4b", 1, { bumpMap: pile, bumpScale: 2 }),
        roof: make("#b9b7b3", 0.95, { bumpMap: pile, bumpScale: 0.4, side: THREE.DoubleSide }),
        rubber: make("#1c1c1e", 0.85),
        leather: make("#ffffff", 0.55, { map: seatFace(leather, stitch), bumpMap: seatFace("#c8c8c8", "", true), bumpScale: 4 }),
        hide: make(leather, 0.58, { ...soft, side: THREE.DoubleSide }),
        shell: make("#26272a", 0.8, soft),
        stitch: make(stitch, 0.8),
        mirror: make("#dfe5ea", 0.04, { metalness: 1 }),
        paint: new THREE.MeshPhysicalMaterial({ color: "#5f6b78", metalness: 0.55, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.08 }),
        belt: make("#1b1b1c", 0.7),
        buckle: make("#b3201c", 0.5),
        speaker: make("#ffffff", 0.7, { map: painted(64, 64, (pen) => {
            pen.fillStyle = "#3a3b3f";
            pen.fillRect(0, 0, 64, 64);
            pen.fillStyle = "#0b0b0c";
            for (const [x, y] of [[16, 16], [48, 48], [48, 16], [16, 48]]) {
                pen.beginPath();
                pen.arc(x, y, 9, 0, Math.PI * 2);
                pen.fill();
            }
        }, { repeat: 9 }) })
    };
}

function buildCabin({ seats, tail, body, size }, interior) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#eff0f1");
    const surroundings = studio();
    scene.add(new THREE.HemisphereLight("#ffffff", "#c4c0ba", 1.25));
    const sun = new THREE.DirectionalLight("#fffaf2", 1.7);
    sun.position.set(-2.4, 4, -1.6);
    sun.target.position.set(0, 0, 1.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.012;
    sun.shadow.radius = 9;
    Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3.5, bottom: -3.5, near: 0.5, far: 10 });
    scene.add(sun, sun.target);

    const materials = makeMaterials(interior);
    let extras = 0;
    let host = scene;
    const special = (material) => materials[`special${extras++}`] = material;
    const add = (geometry, material, x, y, z, { shadow = true, turn = 0, lean = 0, spin = 0, parent = host } = {}) => {
        const mesh = new THREE.Mesh(geometry, typeof material === "string" ? materials[material] : material);
        mesh.position.set(x, y, z);
        mesh.rotation.set(turn, spin, lean);
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
    };
    const box = (w, h, d, ...rest) => add(plainBox(w, h, d), ...rest);
    const soft = (w, h, d, r, ...rest) => add(softBox(w, h, d, r), ...rest);
    const cushions = new Map();
    const cushion = (...measures) => {
        const key = JSON.stringify(measures);
        if (!cushions.has(key)) cushions.set(key, padding(...measures));
        return cushions.get(key);
    };
    const round = (top, bottom, h, ...rest) => add(new THREE.CylinderGeometry(top, bottom, h, 32), ...rest);
    const bar = (from, to, material = "door", thickness = 0.035, options = {}) => {
        const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
        const mesh = add(new THREE.CylinderGeometry(thickness, thickness, a.distanceTo(b), 14), material, 0, 0, 0, { shadow: false, ...options });
        mesh.position.copy(a).add(b).divideScalar(2);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        return mesh;
    };
    // Flat trim between two points, for pillars and roof edges
    const post = (from, to, wide, thick, material, options = {}) => {
        const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
        const mesh = soft(thick, a.distanceTo(b) + 0.05, wide, Math.min(thick, wide) * 0.45, material, 0, 0, 0, { shadow: false, ...options });
        mesh.position.copy(a).add(b).divideScalar(2);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        return mesh;
    };
    const lit = (texture, strength = 0.9) => special(new THREE.MeshPhysicalMaterial({
        color: "#050607", emissive: "#ffffff", emissiveMap: texture, emissiveIntensity: strength, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.08
    }));

    // The real car decides the shape: NHTSA gives the outside size, window line, glass height and roof width
    const style = STYLES[body];
    const isOpen = body === "convertible";
    const isUpright = body === "offroad";
    const hasScreenDash = interior.screen[2] === "float";
    const half = size.width / 200 - 0.18;
    const width = half * 2;
    const sill = size.beltline / 100 - 0.14;
    const roofY = sill + (size.glass || 36) / 100 + 0.12;
    const roofHalf = Math.min(size.roofWidth / 200, half);
    const scale = clamp(roofY / 1.4, 0.8, 1);

    // Rows sit between the dashboard and the rear axle, or the back of the cab in a pickup
    const dashDepth = 0.08 - style.cowl;
    const cabinStart = size.hood / 100 + dashDepth;
    const rowsEnd = (size.bed ? size.length - size.bed - 25 : size.frontOverhang + size.wheelbase + 10) / 100 - cabinStart;
    const pitch = clamp(rowsEnd / Math.min(seats.length, 2), 0.84, 1.1);
    const rowStart = seats.map((_, row) => (row < 2 ? row * pitch : 2 * pitch + (row - 2) * 0.84));
    const rowEnd = seats.map((_, row) => rowStart[row] + (row < 2 ? pitch : 0.84));
    const footEnd = (row) => rowEnd[row] - 0.58;
    const cabinEnd = rowEnd[seats.length - 1];
    const tailDepth = tail === "bed" ? 0 : clamp(size.length / 100 - 0.12 - cabinStart - cabinEnd, 0.42, 1.1);
    const end = cabinEnd + tailDepth;
    const front = style.cowl;
    const wallStart = Math.min(front, FRONT);

    box(width, 0.05, end - FRONT, "carpet", 0, -0.025, (end + FRONT) / 2);
    box(width, sill - 0.1, 0.05, "carpet", 0, (sill - 0.1) / 2, FRONT);
    // Doors, window line and pillars. The pillars lean in as far as the real roof is narrower than the body.
    const pillar = isUpright ? "body" : "roof";
    for (const side of [-1, 1]) {
        const x = side * (half + 0.04);
        const top = side * roofHalf;
        const face = side * half;
        const upright = (z, topZ = z, wide = 0.1) => post([x, sill - 0.02, z], [top, roofY, topZ], wide, 0.07, pillar);
        box(0.08, sill, cabinEnd - wallStart, "door", x, sill / 2, (cabinEnd + wallStart) / 2, { shadow: false });
        soft(0.12, 0.09, cabinEnd - front, 0.04, "dash", x, sill - 0.02, (cabinEnd + front) / 2, { shadow: false });
        seats.forEach((_, row) => {
            if (row > 1) return;
            const z = footEnd(row) + 0.06;
            // Leather panel, armrest with switches, handle, pocket and speaker
            soft(0.03, 0.17, 0.62, 0.014, "hide", face, sill - 0.17, z, { shadow: false });
            soft(0.036, 0.01, 0.62, 0.004, interior.trim, face, sill - 0.076, z, { shadow: false });
            soft(0.13, 0.055, 0.46, 0.026, "hide", face - side * 0.035, sill - 0.28, z + 0.04);
            soft(0.055, 0.012, 0.15, 0.005, "gloss", face - side * 0.055, sill - 0.25, z - 0.09, { shadow: false });
            for (const step of [0, 1]) soft(0.026, 0.012, 0.03, 0.005, "metal", face - side * 0.055, sill - 0.241, z - 0.12 + step * 0.055, { shadow: false });
            soft(0.02, 0.028, 0.13, 0.01, "metal", face - side * 0.022, sill - 0.13, z - 0.2, { shadow: false });
            soft(0.07, 0.13, 0.5, 0.03, "door", face - side * 0.012, 0.13, z - 0.02, { shadow: false });
            round(0.075, 0.075, 0.012, "speaker", face - side * 0.004, sill * 0.42, z - 0.28, { shadow: false, lean: Math.PI / 2 });
            const ring = add(new THREE.TorusGeometry(0.077, 0.004, 8, 40), "metal", face - side * 0.01, sill * 0.42, z - 0.28, { shadow: false, spin: Math.PI / 2 });
            ring.receiveShadow = false;
        });
        upright(front, style.header, 0.12);
        if (!isOpen) {
            rowEnd.forEach((z) => upright(z - 0.04, z - 0.04, 0.17));
            soft(0.13, 0.09, cabinEnd - style.header + 0.06, 0.042, pillar, top - side * 0.01, roofY, (style.header + cabinEnd) / 2, { shadow: false });
            seats.forEach((_, row) => {
                if (row > 1 || (row === 0 && side < 0)) return;
                // Folding handle above the door
                const z = rowEnd[row] - 0.42;
                soft(0.022, 0.02, 0.2, 0.009, "door", top - side * 0.1, roofY - 0.055, z, { shadow: false });
                for (const tip of [-1, 1]) soft(0.04, 0.032, 0.03, 0.01, "door", top - side * 0.085, roofY - 0.045, z + tip * 0.09, { shadow: false });
            });
            // Belt from the pillar down to the seat
            const beltTop = [x + (top - x) * 0.72 - side * 0.045, sill + (roofY - sill) * 0.72, rowEnd[0] - 0.05];
            const beltEnd = [side * (half - 0.05), 0.3, rowEnd[0] - 0.1];
            post(beltTop, beltEnd, 0.046, 0.004, "belt");
            soft(0.03, 0.07, 0.05, 0.012, "body", ...beltTop, { shadow: false });
            soft(0.012, 0.055, 0.05, 0.005, "metal", beltTop[0] + (beltEnd[0] - beltTop[0]) * 0.45 - side * 0.006, beltTop[1] + (beltEnd[1] - beltTop[1]) * 0.45, beltTop[2] - 0.022, { shadow: false });
        }
    }
    soft(roofHalf * 2 + 0.06, 0.06, 0.11, 0.028, isOpen ? "body" : pillar, 0, roofY, style.header, { shadow: false });
    // Mirror and sun visors
    soft(0.2, 0.055, 0.028, 0.025, "body", 0, roofY - 0.11, style.header - 0.16, { shadow: false, turn: 0.12 });
    add(new THREE.PlaneGeometry(0.18, 0.039), "mirror", 0, roofY - 0.1118, style.header - 0.1445, { shadow: false, turn: 0.12 });
    bar([0, roofY - 0.09, style.header - 0.165], [0, roofY - 0.015, style.header - 0.06], "body", 0.009);
    if (!isOpen) {
        for (const side of [-1, 1]) {
            soft(roofHalf * 0.66, 0.022, 0.17, 0.01, "roof", side * roofHalf * 0.56, roofY - 0.038, style.header + 0.13, { shadow: false, turn: 0.12 });
            soft(0.09, 0.006, 0.05, 0.003, "door", side * roofHalf * 0.56, roofY - 0.0515, style.header + 0.14, { shadow: false, turn: 0.12 });
        }
        // Overhead console with reading lights
        soft(0.2, 0.035, 0.26, 0.016, hasScreenDash ? "door" : "roof", 0, roofY - 0.02, style.header + 0.16, { shadow: false });
        soft(0.13, 0.006, 0.045, 0.003, "gloss", 0, roofY - 0.0385, style.header + 0.09, { shadow: false });
        for (const side of [-1, 1]) round(0.021, 0.021, 0.006, lit(painted(8, 8, (pen) => { pen.fillStyle = "#fff7e6"; pen.fillRect(0, 0, 8, 8); }), 0.8), side * 0.05, roofY - 0.039, style.header + 0.21, { shadow: false });
    }

    // Dashboard: a curved pad, a trim strip set into it, and a lower pad
    const dashY = sill - 0.02;
    const driverX = -half * 0.52;
    const { gear } = interior;
    const sign = (lines, w, h, x, y, z, turn = 0) => add(new THREE.PlaneGeometry(w, h),
        special(new THREE.MeshStandardMaterial({ map: signTexture(lines, Math.round(w * 1800), Math.round(h * 1800)), roughness: 0.4 })), x, y, z, { shadow: false, turn });
    const vent = (x, y, z, w = 0.15, h = 0.05) => {
        if (style.roundVents) {
            add(new THREE.TorusGeometry(0.043, 0.007, 12, 36), "metal", x, y, z + 0.012, { shadow: false });
            add(new THREE.CircleGeometry(0.042, 32), "body", x, y, z + 0.006, { shadow: false });
            for (const line of [-0.02, 0, 0.02]) box(2 * Math.sqrt(0.04 ** 2 - line ** 2), 0.004, 0.012, "shell", x, y + line, z + 0.01, { shadow: false, turn: 0.5 });
            soft(0.01, 0.03, 0.012, 0.004, "metal", x, y, z + 0.016, { shadow: false });
            return;
        }
        add(frame(w, h, 0.012, 0.004, 0.016), "metal", x, y, z, { shadow: false });
        box(w - 0.006, h - 0.006, 0.004, "body", x, y, z + 0.002, { shadow: false });
        const slats = Math.max(3, Math.round(h / 0.016));
        for (let slat = 0; slat < slats; slat++) box(w - 0.01, 0.003, 0.014, "shell", x, y + ((slat + 0.5) / slats - 0.5) * (h - 0.01), z + 0.008, { shadow: false, turn: 0.45 });
        soft(0.012, 0.02, 0.012, 0.004, "metal", x, y, z + 0.015, { shadow: false });
    };
    const picture = (w, h, texture, x, y, z, turn = 0) => {
        soft(w + 0.016, h + 0.016, 0.02, 0.009, "gloss", x, y, z, { turn, shadow: true });
        add(new THREE.PlaneGeometry(w, h), lit(texture), x, y + Math.sin(-turn) * 0.0108, z + Math.cos(turn) * 0.0108, { shadow: false, turn });
    };
    const [screenWidth, screenHeight, screenPlace] = interior.screen;
    const screenImage = screenPicture(screenWidth, screenHeight, gear === "touch");
    const ends = body === "sedan" || body === "convertible" ? 0.05 : 0.02;
    if (hasScreenDash) {
        add(pulled([[front, 0.07], [-0.2, 0.12], [-0.03, 0.11], [0.02, 0.08], [0.015, 0.055], [-0.02, 0.045], [-0.02, -0.02], [0.02, -0.035], [0.02, -0.08], [-0.06, -0.13], [front, -0.13]].map(([z, y]) => [z, y + dashY]), width, ends), "dash", 0, 0, 0);
        add(pulled([[0, 0.048], [0.004, 0.02], [0, -0.022]].map(([z, y]) => [z, y + dashY]), width, ends), interior.trim, 0, 0, 0, { shadow: false });
        box(width, 0.006, 0.01, "body", 0, dashY + 0.055, 0.004, { shadow: false });
        picture(screenWidth, screenHeight, screenImage, 0, dashY + 0.17, 0.09, -0.08);
        bar([0, dashY + 0.06, -0.03], [0, dashY + 0.15, 0.075], "body", 0.022);
    } else {
        const { profile } = interior;
        const low = { soft: -0.23, slim: -0.19, shelf: -0.24, flat: body === "pickup" ? -0.3 : -0.22 }[profile];
        const reach = { soft: 0.04, slim: 0, shelf: 0.066, flat: 0.014 }[profile];
        const edge = profile === "flat" ? 0.012 : 0;
        add(pulled([[front, 0.05], [-0.22, 0.12 - (profile === "slim" ? 0.012 : 0)], [-0.06, 0.13], [0.005 + edge, 0.108 + edge], [0.022, 0.085], [-0.008, 0.074], [-0.012, 0.0], [0.024, -0.014], [reach + 0.012, -0.07], [reach - 0.01, low + 0.06], [-0.05, low], [front, low + 0.04]].map(([z, y]) => [z, y + dashY]), width, ends), "dash", 0, 0, 0);
        const strip = interior.trim;
        if (interior.band) {
            // Slats that hide the vents all the way across
            box(width - 0.03, 0.058, 0.004, "body", 0, dashY + 0.037, 0.0, { shadow: false });
            for (let slat = 0; slat < 5; slat++) box(width - 0.06, 0.0026, 0.012, "shell", 0, dashY + 0.016 + slat * 0.011, 0.006, { shadow: false, turn: 0.4 });
            box(width - 0.04, 0.003, 0.006, "metal", 0, dashY + 0.066, 0.008, { shadow: false });
        }
        add(pulled([[-0.002, interior.band ? 0.009 : 0.026], [0.006, 0.004], [0.006, 0]].map(([z, y]) => [z, y + dashY]), width - 0.02, ends), strip, 0, 0, 0, { shadow: false });
        // Sewn line along the edge of the pad
        for (let x = -half + 0.05; x < half - 0.05; x += 0.011) {
            if (Math.abs(x - driverX) > 0.19) box(0.007, 0.0014, 0.0014, "stitch", x, dashY + 0.1155, -0.004 + ends * (x / half) ** 4, { shadow: false });
        }
        // A strip of leather, wood or paint under the trim
        if (interior.accent) add(pulled([[0.029, -0.02], [reach + 0.013, -0.04], [reach + 0.0165, -0.058]].map(([z, y]) => [z, y + dashY]), width - 0.01, ends), interior.accent, 0, 0, 0, { shadow: false });
        // Glove box
        add(frame(half * 0.86, 0.11, 0.02, 0.0025, 0.004), "body", half * 0.52, dashY - 0.122, reach + 0.008, { shadow: false, turn: 0.05 });
        soft(0.075, 0.014, 0.012, 0.005, "metal", half * 0.52, dashY - 0.085, reach + 0.014, { shadow: false });

        // The centre stack. Everything on it is placed from its top edge down.
        const flows = interior.stack === "flow" && seats[0] === 2;
        const consoleY = 0.38 * scale;
        const stackWidth = interior.stackWidth || Math.max(screenPlace === "in" ? screenWidth : 0, 0.24) + 0.05;
        const topY = dashY + (screenPlace === "in" ? 0.075 : 0.045), topZ = 0.036 + Math.max(0, reach - 0.03);
        const bottomY = flows ? consoleY - 0.02 : dashY - 0.25, bottomZ = flows ? 0.12 : topZ;
        const stackLength = Math.hypot(topY - bottomY, bottomZ - topZ);
        const stack = new THREE.Group();
        stack.position.set(0, topY, topZ);
        stack.rotation.x = -Math.atan2(bottomZ - topZ, topY - bottomY);
        scene.add(stack);
        host = stack;
        soft(stackWidth, stackLength, 0.06, flows ? 0.024 : 0.018, flows ? "door" : "gloss", 0, -stackLength / 2, 0);
        if (flows) {
            soft(stackWidth - 0.035, stackLength - 0.03, 0.012, 0.005, "gloss", 0, -stackLength / 2, 0.028, { shadow: false });
            for (const side of [-1, 1]) soft(0.007, stackLength - 0.02, 0.012, 0.003, "metal", side * (stackWidth / 2 - 0.014), -stackLength / 2, 0.031, { shadow: false });
        } else {
            add(frame(stackWidth + 0.01, stackLength + 0.01, 0.02, 0.006, 0.03), "metal", 0, -stackLength / 2, -0.012, { shadow: false });
        }
        const faceZ = flows ? 0.035 : 0.031;
        let down = 0.014;
        for (const part of interior.parts) {
            if (part === "screen") {
                picture(screenWidth, screenHeight, screenImage, 0, -down - screenHeight / 2 - 0.006, faceZ);
                down += screenHeight + 0.026;
            } else if (part === "vents") {
                for (const side of [-1, 1]) vent(side * stackWidth * 0.24, -down - 0.024, faceZ, stackWidth * 0.43, 0.044);
                down += 0.062;
            } else if (part === "keys") {
                for (let key = 0; key < 6; key++) soft(stackWidth * 0.115, 0.015, 0.008, 0.003, "shell", (key - 2.5) * stackWidth * 0.14, -down - 0.01, faceZ, { shadow: false });
                down += 0.028;
            } else {
                const count = part === "dials3" ? 3 : 2, size = count === 3 ? 0.026 : 0.021;
                for (let dial = 0; dial < count; dial++) {
                    const x = (dial - (count - 1) / 2) * stackWidth * (count === 3 ? 0.31 : 0.66);
                    round(size, size + 0.002, 0.026, "body", x, -down - 0.03, faceZ + 0.012, { turn: Math.PI / 2 });
                    add(new THREE.TorusGeometry(size + 0.001, 0.0028, 10, 36), "metal", x, -down - 0.03, faceZ + 0.023, { shadow: false });
                    box(0.002, 0.012, 0.002, "stitch", x, -down - 0.03 + size * 0.55, faceZ + 0.026, { shadow: false });
                }
                down += 0.066;
            }
        }
        host = scene;
        if (screenPlace === "top") picture(screenWidth, screenHeight, screenImage, 0, dashY + 0.115 + screenHeight / 2, 0.02, -0.12);
        if (interior.topDisplay) {
            // A small second display under its own cover
            soft(0.24, 0.022, 0.13, 0.01, "dash", 0, dashY + 0.2, -0.07, { shadow: false });
            picture(0.19, 0.045, painted(384, 92, (pen) => {
                pen.fillStyle = "#0a1016";
                pen.fillRect(0, 0, 384, 92);
                pen.fillStyle = "#cfe0ee";
                pen.font = "600 44px sans-serif";
                pen.fillText("10:24", 24, 62);
                pen.fillText("21°", 296, 62);
            }), 0, dashY + 0.16, -0.035);
        }
        const tallVents = interior.sideVents;
        if (tallVents) {
            for (const side of [-1, 1]) vent(side * (stackWidth / 2 + 0.036), dashY - 0.005, reach + 0.014, 0.05, 0.13);
        } else if (isUpright) {
            for (const side of [-1, 1]) vent(side * (stackWidth / 2 + 0.075), dashY + 0.045, 0.014);
        }
        if (!interior.band) {
            for (const side of [-1, 1]) vent(side * (half - (profile === "flat" ? 0.09 : 0.11)), dashY + 0.045, 0.014 + ends * 0.6, profile === "flat" ? 0.11 : 0.15, profile === "slim" ? 0.036 : 0.05);
        }
        if (isUpright) {
            // Bolts on the flat panel
            for (const x of [-0.62, -0.3, 0.3, 0.55, 0.8]) round(0.006, 0.006, 0.006, "metal", x * half, dashY - 0.04, reach + 0.017, { turn: Math.PI / 2, shadow: false });
        }
        if (isUpright) {
            // The passenger's grab handle
            bar([half * 0.38, dashY + 0.045, 0.07], [half * 0.68, dashY + 0.045, 0.07], "body", 0.014);
            for (const x of [0.38, 0.68]) bar([half * x, dashY + 0.045, -0.02], [half * x, dashY + 0.045, 0.07], "body", 0.014);
        }
    }

    // Instruments behind the wheel; the Teslas have none
    if (screenPlace === "joined") {
        // One long panel for the instruments and the screen
        const from = driverX - 0.17, to = screenWidth / 2 + 0.02;
        soft(to - from, 0.145, 0.022, 0.01, "gloss", (from + to) / 2, dashY + 0.178, -0.002, { turn: -0.12 });
        add(new THREE.PlaneGeometry(0.31, 0.116), lit(dialPicture()), driverX, dashY + 0.18, 0.011, { shadow: false, turn: -0.12 });
        add(new THREE.PlaneGeometry(screenWidth, screenHeight), lit(screenImage), 0, dashY + 0.18, 0.011, { shadow: false, turn: -0.12 });
    } else if (interior.flatDials) {
        picture(0.3, 0.1125, dialPicture(), driverX, dashY + 0.18, 0, -0.12);
    } else if (!hasScreenDash) {
        add(frame(0.37, 0.165, 0.07, 0.014, 0.17), "dash", driverX, dashY + 0.1, -0.14, { turn: -0.14 });
        add(new THREE.PlaneGeometry(0.34, 0.1275), lit(dialPicture()), driverX, dashY + 0.105, -0.045, { shadow: false, turn: -0.14 });
        soft(0.36, 0.16, 0.02, 0.01, "body", driverX, dashY + 0.1, -0.065, { shadow: false, turn: -0.14 });
    }

    // Steering wheel
    const wheelY = dashY + 0.07;
    const wheel = new THREE.Group();
    wheel.position.set(driverX, wheelY, 0.19);
    wheel.rotation.x = body === "minivan" ? -0.55 : -0.38;
    scene.add(wheel);
    const onWheel = { parent: wheel };
    const rim = body === "pickup" ? 0.192 : 0.18;
    const [spokes, hub, isFlat] = interior.wheel;
    const ring = new THREE.TorusGeometry(rim, 0.0165, 18, 96);
    if (isFlat) {
        const { position } = ring.attributes;
        for (let i = 0; i < position.count; i++) position.setY(i, Math.max(position.getY(i), -rim * 0.84 + (position.getY(i) + rim) * 0.12));
        ring.computeVertexNormals();
    }
    add(ring, "shell", 0, 0, 0, onWheel);
    for (const angle of [0.12, Math.PI - 0.12]) soft(0.034, 0.1, 0.036, 0.015, "rubber", Math.cos(angle) * rim, Math.sin(angle) * rim + 0.02, 0.002, { ...onWheel, lean: angle > 1 ? 0.18 : -0.18 });
    if (hub === "round") {
        const cap = add(new THREE.SphereGeometry(0.058, 36, 18), "shell", 0, 0, 0.002, onWheel);
        cap.scale.z = 0.5;
        add(new THREE.TorusGeometry(0.058, 0.0024, 10, 48), "metal", 0, 0, 0.006, onWheel);
    } else {
        soft(0.135, 0.11, 0.05, 0.024, "shell", 0, -0.006, 0.006, onWheel);
    }
    add(new THREE.TorusGeometry(0.02, 0.0032, 10, 32), "metal", 0, 0.002, 0.032, onWheel);
    for (const side of [-1, 1]) {
        soft(0.115, spokes === 2 ? 0.04 : 0.05, 0.024, 0.011, spokes === 2 ? "metal" : "shell", side * 0.112, 0, -0.002, onWheel);
        soft(0.056, 0.032, 0.012, 0.005, "gloss", side * 0.106, 0.001, 0.011, onWheel);
        for (const step of [-1, 1]) soft(0.02, 0.009, 0.006, 0.0025, "metal", side * 0.106 + step * 0.014, 0.001, 0.017, onWheel);
        if (spokes === 4) soft(0.026, 0.13, 0.018, 0.008, "metal", side * 0.06, -0.108, -0.004, { ...onWheel, lean: side * 0.34 });
    }
    if (spokes === 3) {
        soft(0.062, 0.125, 0.018, 0.008, "metal", 0, -0.105, -0.004, onWheel);
        soft(0.026, 0.08, 0.02, 0.008, "shell", 0, -0.112, -0.003, onWheel);
    }
    bar([driverX, wheelY - 0.02, 0.17], [driverX, dashY - 0.02, -0.08], "shell", 0.042);

    // Pedals: brake and accelerator, a clutch in a manual, and a rest for the left foot
    const isManual = gear === "manual";
    const hangingPedal = (x, w) => {
        soft(w, 0.075, 0.018, 0.008, "metal", x, 0.19, -0.27, { turn: -0.45 });
        for (const line of [-0.022, -0.007, 0.008, 0.023]) soft(w - 0.022, 0.007, 0.008, 0.003, "rubber", x, 0.19 + line * 0.9, -0.259 - line * 0.43, { shadow: false, turn: -0.45 });
        bar([x, 0.2, -0.285], [x, Math.max(0.36, dashY - 0.12), -0.38], "body", 0.011);
    };
    const accelerator = soft(0.06, 0.2, 0.02, 0.009, "metal", driverX + 0.15, 0.13, -0.29, { turn: -0.62 });
    for (let line = -4; line <= 4; line++) soft(0.042, 0.007, 0.008, 0.003, "rubber", 0, line * 0.02, 0.011, { shadow: false, parent: accelerator });
    hangingPedal(driverX + (isManual ? 0.035 : 0.02), isManual ? 0.085 : 0.125);
    if (isManual) hangingPedal(driverX - 0.095, 0.08);
    soft(0.075, 0.22, 0.02, 0.009, "rubber", Math.max(driverX - 0.2, -half + 0.06), 0.13, -0.3, { turn: -0.7 });

    // Console between the front seats
    const hasConsole = seats[0] === 2;
    const consoleHalf = hasConsole ? style.console / 2 : 0;
    const consoleTop = 0.38 * scale;
    if (hasConsole) {
        const from = body === "minivan" || hasScreenDash ? 0.12 : FRONT + 0.05;
        const to = footEnd(0) + 0.46;
        soft(style.console, consoleTop, to - from, 0.035, "door", 0, consoleTop / 2, (from + to) / 2);
        const deck = Math.max(from, 0.04) + 0.02, deckEnd = to - 0.27;
        soft(style.console - 0.05, 0.012, deckEnd - deck, 0.005, "gloss", 0, consoleTop + 0.002, (deck + deckEnd) / 2);
        for (const side of [-1, 1]) soft(0.006, 0.012, deckEnd - deck, 0.0025, "metal", side * (style.console / 2 - 0.022), consoleTop + 0.004, (deck + deckEnd) / 2, { shadow: false });
        add(cushion(style.console - 0.01, 0.075, 0.26, { radius: 0.03, sides: 0, fullness: 0.012 }), "hide", 0, consoleTop + 0.03, to - 0.13);
        for (const side of [-1, 1]) {
            if (style.console < 0.2 && side > 0) continue;
            const x = style.console < 0.2 ? 0 : side * 0.043;
            round(0.034, 0.034, 0.004, "rubber", x, consoleTop + 0.008, to - 0.325, { shadow: false });
            add(new THREE.TorusGeometry(0.036, 0.0032, 10, 36), "metal", x, consoleTop + 0.01, to - 0.325, { shadow: false, turn: Math.PI / 2 });
        }
    }

    if (interior.handles) {
        // Two grab handles along the console
        for (const side of [-1, 1]) {
            const x = side * (style.console / 2 - 0.004);
            bar([x, consoleTop + 0.05, 0.12], [x, consoleTop + 0.05, 0.36], "metal", 0.011, { shadow: true });
            for (const z of [0.12, 0.36]) bar([x, consoleTop - 0.01, z], [x, consoleTop + 0.05, z], "metal", 0.011);
        }
    }

    // Gear selector
    const gearZ = interior.stack === "flow" ? 0.26 : 0.17;
    const letters = ["P", "R", "N", "D"];
    if (gear === "manual") {
        // Leather boot, short lever and a round knob with the gear pattern in front of it
        round(0.013, 0.052, 0.075, "hide", 0, consoleTop + 0.042, gearZ);
        add(new THREE.TorusGeometry(0.053, 0.004, 10, 36), "metal", 0, consoleTop + 0.01, gearZ, { turn: Math.PI / 2 });
        bar([0, consoleTop + 0.06, gearZ], [0, consoleTop + 0.135, gearZ + 0.018], "metal", 0.007, { shadow: true });
        add(new THREE.SphereGeometry(0.027, 28, 20), "shell", 0, consoleTop + 0.152, gearZ + 0.022);
        round(0.017, 0.017, 0.004, "metal", 0, consoleTop + 0.178, gearZ + 0.026, { turn: 0.14 });
        sign(["1 3 5", "2 4 6", "R"], 0.06, 0.05, 0, consoleTop + 0.0092, gearZ - 0.09, -Math.PI / 2);
    } else if (gear === "lever") {
        round(0.016, 0.044, 0.055, "hide", -0.014, consoleTop + 0.034, gearZ);
        bar([-0.014, consoleTop + 0.04, gearZ], [-0.014, consoleTop + 0.095, gearZ + 0.016], "metal", 0.0085, { shadow: true });
        soft(0.042, 0.072, 0.048, 0.02, "shell", -0.014, consoleTop + 0.125, gearZ + 0.022);
        soft(0.028, 0.004, 0.034, 0.002, "metal", -0.014, consoleTop + 0.1615, gearZ + 0.022);
        sign(letters, 0.02, 0.1, 0.05, consoleTop + 0.0092, gearZ, -Math.PI / 2);
    } else if (gear === "buttons") {
        letters.forEach((letter, index) => {
            const z = gearZ - 0.08 + index * 0.046;
            soft(0.062, 0.018, 0.036, 0.006, "shell", 0, consoleTop + 0.01, z);
            sign([letter], 0.04, 0.024, 0, consoleTop + 0.0195, z, -Math.PI / 2);
        });
    } else if (gear === "dash-buttons") {
        letters.forEach((letter, index) => {
            soft(0.048, 0.032, 0.016, 0.006, "shell", -0.084 + index * 0.056, dashY - 0.17, 0.082, { shadow: false });
            sign([letter], 0.032, 0.022, -0.084 + index * 0.056, dashY - 0.17, 0.0908);
        });
    } else if (gear === "dash") {
        soft(0.085, 0.12, 0.05, 0.02, "shell", 0, dashY - 0.19, 0.075);
        bar([-0.012, dashY - 0.19, 0.09], [-0.012, dashY - 0.145, 0.17], "metal", 0.0085);
        soft(0.042, 0.046, 0.07, 0.019, "shell", -0.012, dashY - 0.13, 0.19);
        sign(letters, 0.018, 0.09, 0.028, dashY - 0.19, 0.1008);
    } else if (gear === "column") {
        bar([driverX + 0.03, wheelY + 0.01, 0.1], [driverX + 0.23, wheelY + 0.1, 0.15], "metal", 0.008);
        soft(0.075, 0.032, 0.032, 0.014, "shell", driverX + 0.25, wheelY + 0.108, 0.155);
    } else if (gear === "stalk") {
        bar([driverX + 0.03, wheelY, 0.12], [driverX + 0.21, wheelY + 0.035, 0.14], "shell", 0.0105);
        soft(0.045, 0.024, 0.024, 0.01, "metal", driverX + 0.225, wheelY + 0.038, 0.142);
    }
    // Turn signal stalk on the left
    if (gear !== "touch" || body !== "sedan") bar([driverX - 0.03, wheelY, 0.12], [driverX - 0.21, wheelY + 0.03, 0.14], "shell", 0.0095);
    if (interior.handbrake) {
        bar([0.055, consoleTop, 0.42], [0.055, consoleTop + 0.075, 0.25], "hide", 0.016, { shadow: true });
        round(0.008, 0.008, 0.02, "metal", 0.055, consoleTop + 0.081, 0.236, { turn: -1.15 });
    }

    // Seats, lower and smaller in a low car
    seats.forEach((count, row) => {
        const seatWidth = count === 2 ? Math.min(0.54, half - consoleHalf - 0.03) : width / count - 0.008;
        for (let seat = 0; seat < count; seat++) {
            const isBucket = count === 2;
            const x = isBucket ? (seat ? 1 : -1) * (consoleHalf + (half - consoleHalf) / 2) : (seat - (count - 1) / 2) * (width / count);
            const z = footEnd(row);
            const sides = isBucket ? 0.035 : 0.012;
            const tall = 0.62 * scale;
            add(cushion(seatWidth, 0.17, 0.52, { sides }), "leather", x, 0.36 * scale, z + 0.25, { turn: 0.06 });
            soft(seatWidth - 0.06, 0.22 * scale, 0.42, 0.03, "shell", x, 0.15 * scale, z + 0.27);
            const back = new THREE.Group();
            back.position.set(x, 0.7 * scale, z + 0.51);
            back.rotation.x = 0.16;
            scene.add(back);
            const onBack = { parent: back };
            add(cushion(seatWidth, 0.13, tall, { sides, taper: isBucket ? 0.16 : 0.03 }), "leather", 0, 0, 0, { ...onBack, turn: Math.PI / 2 });
            soft(seatWidth * (isBucket ? 0.84 : 0.97), tall * 0.94, 0.05, 0.024, "shell", 0, -0.012, 0.055, onBack);
            if (isBucket && row + 1 < seats.length) {
                soft(seatWidth * 0.62, tall * 0.4, 0.016, 0.007, "door", 0, -tall * 0.2, 0.084, onBack);
                soft(seatWidth * 0.62, 0.012, 0.02, 0.005, "hide", 0, 0, 0.086, onBack);
            }
            for (const side of [-1, 1]) bar([side * 0.055, tall / 2 - 0.02, 0.01], [side * 0.055, tall / 2 + 0.07, 0.01], "metal", 0.0065, onBack);
            add(cushion(Math.min(0.27, seatWidth - 0.06), 0.1, 0.17 * scale, { radius: 0.045, sides: 0.008, taper: 0.1 }), "hide", 0, tall / 2 + 0.1 * scale + 0.02, 0, { ...onBack, turn: Math.PI / 2 });
        }
    });

    seats.forEach((count, row) => {
        for (const x of count === 2 ? [-consoleHalf - 0.012, consoleHalf + 0.012] : [-width / 6, width / 6]) {
            const y = count === 2 ? 0.45 * scale : 0.46 * scale, z = footEnd(row) + 0.41;
            soft(0.026, 0.09, 0.034, 0.008, "body", x, y, z, { shadow: false, turn: 0.35 });
            soft(0.02, 0.012, 0.024, 0.004, "buckle", x, y + 0.041, z + 0.014, { shadow: false, turn: 0.35 });
        }
    });

    // Behind the last row
    if (tail === "bed") {
        const bed = size.bed / 100;
        box(width + 0.16, sill, 0.06, "door", 0, sill / 2, end + 0.05, { shadow: false });
        for (const side of [-1, 1]) box(0.07, 0.52, bed, "paint", side * (half + 0.06), sill - 0.3, end + 0.1 + bed / 2);
        box(width + 0.16, 0.05, bed, "body", 0, sill - 0.56, end + 0.1 + bed / 2);
        box(width + 0.16, 0.52, 0.06, "body", 0, sill - 0.3, end + 0.1 + bed);
        bar([-roofHalf, roofY, end - 0.04], [roofHalf, roofY, end - 0.04], "roof", 0.05);
    } else {
        const wall = tail === "trunk" ? sill - 0.02 : sill;
        for (const side of [-1, 1]) {
            box(0.08, wall, tailDepth, "door", side * (half + 0.04), wall / 2, cabinEnd + tailDepth / 2, { shadow: false });
            soft(0.1, 0.05, tailDepth, 0.02, "dash", side * (half + 0.04), wall, cabinEnd + tailDepth / 2, { shadow: false });
        }
        if (tail === "cargo") {
            const roofBack = end - (hasScreenDash ? Math.min(0.5, tailDepth) : style.tailLean);
            box(width + 0.16, sill * 0.8, 0.06, "door", 0, sill * 0.4, end + 0.03, { shadow: false });
            for (const side of [-1, 1]) {
                post([side * (half + 0.03), sill, end], [side * roofHalf, roofY, roofBack], 0.2, 0.08, pillar);
                soft(0.13, 0.09, roofBack - cabinEnd + 0.1, 0.042, pillar, side * (roofHalf - 0.01), roofY, (cabinEnd + roofBack) / 2, { shadow: false });
            }
            soft(roofHalf * 2 + 0.08, 0.09, 0.1, 0.042, pillar, 0, roofY, roofBack, { shadow: false });
        } else {
            // The trunk is a space of its own, closed off by the shelf and drawn with its lid open
            const shelf = isOpen ? 0.2 : 0.3;
            box(width, sill, 0.05, "door", 0, sill / 2, cabinEnd + 0.03, { shadow: false });
            box(width + 0.16, 0.05, shelf, "door", 0, sill + 0.02, cabinEnd + shelf / 2, { shadow: false });
            box(width + 0.16, sill * 0.75, 0.06, "door", 0, sill * 0.375, end + 0.03, { shadow: false });
            if (isOpen) {
                // Roll hoops behind the seats
                for (const side of [-1, 1]) {
                    add(new THREE.TorusGeometry(0.15, 0.022, 10, 24, Math.PI), "body", side * half * 0.52, sill + 0.04, cabinEnd + 0.08);
                }
            } else {
                for (const side of [-1, 1]) {
                    post([side * (half - 0.02), sill + 0.03, cabinEnd + shelf], [side * roofHalf, roofY, cabinEnd - 0.12], 0.2, 0.08, pillar);
                }
                soft(roofHalf * 2 + 0.06, 0.08, 0.1, 0.036, pillar, 0, roofY, cabinEnd - 0.12, { shadow: false });
            }
        }
    }
    if (isUpright) {
        // The roll cage crosses over behind each row
        rowEnd.forEach((z) => bar([-roofHalf, roofY - 0.03, z - 0.04], [roofHalf, roofY - 0.03, z - 0.04], "body", 0.035));
    }
    if (!isOpen) {
        const roofEnd = tail === "cargo" ? end - (hasScreenDash ? Math.min(0.5, tailDepth) : style.tailLean) : cabinEnd - (tail === "trunk" ? 0.12 : 0.02);
        const roofLength = roofEnd - style.header;
        if (hasScreenDash) {
            materials.glassRoof = new THREE.MeshPhysicalMaterial({ color: "#1c2529", transparent: true, opacity: 0.55, roughness: 0.08 });
            box(roofHalf * 2, 0.02, roofLength, materials.glassRoof, 0, roofY + 0.02, style.header + roofLength / 2, { shadow: false });
        } else {
            soft(roofHalf * 2 + 0.04, 0.05, roofLength, 0.02, "roof", 0, roofY + 0.03, style.header + roofLength / 2, { shadow: false });
        }
    }

    // Mats, with the raised edge that keeps spills in
    const weave = matPattern("#505050", "#c8c8c8", 34, false);
    const rubber = {
        plain: new THREE.MeshStandardMaterial({ color: "#1d1d1f", bumpMap: weave, bumpScale: 2, roughness: 0.75 }),
        plainEdge: new THREE.MeshStandardMaterial({ color: "#232325", roughness: 0.7 }),
        chosen: new THREE.MeshStandardMaterial({ map: matPattern("#a87e38", "#be934c", 34), bumpMap: weave, bumpScale: 2, roughness: 0.6 }),
        chosenEdge: new THREE.MeshStandardMaterial({ color: "#d3a957", roughness: 0.5 })
    };
    const mats = [];
    const addMat = (zone, x, z, w, d) => {
        const base = add(new THREE.ExtrudeGeometry(roundedShape(w, d, 0.06), { depth: 0.02, bevelEnabled: false, curveSegments: 8 }),
            rubber.plain, x, 0.002, z, { turn: -Math.PI / 2 });
        const edge = add(frame(w, d, 0.06, 0.016, 0.06), rubber.plainEdge, x, 0.004, z, { turn: -Math.PI / 2 });
        mats.push({ zone, base, edge });
    };
    seats.forEach((_, row) => {
        const from = row ? rowStart[row] + 0.03 : FRONT + 0.08;
        const to = footEnd(row) + 0.06;
        if (row) {
            addMat(`row${row + 1}`, 0, (from + to) / 2, width - 0.06, to - from);
        } else {
            const inner = consoleHalf + 0.02;
            const matWidth = half - inner - 0.03;
            for (const side of [-1, 1]) addMat("row1", side * (inner + matWidth / 2), (from + to) / 2, matWidth, to - from);
        }
    });
    if (tailDepth) {
        const from = cabinEnd + (tail === "trunk" ? 0.07 : 0.04);
        addMat(tail, 0, (from + end) / 2, width - 0.06, end - from - 0.04);
    }

    // Where to stand and look for each zone. Yaw 0 faces forward.
    const eyeY = roofY - 0.1;
    const pedalsY = Math.min(0.52, dashY - 0.17);
    const views = {
        // Between the front seats at head height, to turn all the way round
        around: { eye: [0, eyeY - 0.03, footEnd(0) + 0.3], yaw: 0, pitch: -0.42, mat: "row1" },
        // From under the steering wheel, which hides the pedals from the seat
        pedals: { eye: [driverX + 0.01, pedalsY, 0.17], yaw: 0, pitch: -Math.atan((pedalsY - 0.12) / 0.45), mat: "row1" },
        row1: { eye: [0, eyeY, footEnd(0) + 0.32], yaw: 0, pitch: -0.88 }
    };
    for (let row = 1; row < seats.length; row++) {
        views[`row${row + 1}`] = { eye: [0, eyeY, footEnd(row) + 0.1], yaw: 0, pitch: -1.12 };
    }
    if (tail === "cargo") views.cargo = { eye: [0, eyeY, cabinEnd + 0.08], yaw: Math.PI, pitch: tailDepth < 0.6 ? -1.2 : -0.98 };
    if (tail === "trunk") views.trunk = { eye: [0, sill + 0.8, end + 0.32], yaw: 0, pitch: -1 };

    return {
        scene,
        views,
        surroundings,
        choose(zone) {
            for (const mat of mats) {
                mat.base.material = mat.zone === zone ? rubber.chosen : rubber.plain;
                mat.edge.material = mat.zone === zone ? rubber.chosenEdge : rubber.plainEdge;
            }
        },
        dispose() {
            scene.traverse((node) => node.geometry?.dispose());
            for (const material of [...Object.values(materials), ...Object.values(rubber)]) {
                for (const texture of [material.map, material.bumpMap, material.emissiveMap]) texture?.dispose();
                material.dispose();
            }
            surroundings.dispose();
            sun.shadow.map?.dispose();
        }
    };
}

/* ---------- Looking around ---------- */

/** Draws the cabin on the canvas. Returns { controls, show(zone), close() }. Zone can also be "around" or "pedals".
    Throws if the device can't show 3D. */
export function openCabin(canvas, layout, vehicle) {
    const interior = interiorFor(vehicle);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.12;

    const cabin = buildCabin(layout, interior);
    const lighting = new THREE.PMREMGenerator(renderer);
    const reflections = lighting.fromEquirectangular(cabin.surroundings);
    lighting.dispose();
    cabin.scene.environment = reflections.texture;
    cabin.scene.environmentIntensity = 0.8;
    // Nothing in the cabin moves, so its shadows are worked out once
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    const camera = new THREE.PerspectiveCamera(70, 1, 0.03, 60);
    camera.rotation.order = "YXZ";
    const events = new AbortController();
    const on = (target, name, action) => target.addEventListener(name, action, { signal: events.signal });
    const look = { eye: new THREE.Vector3(), yaw: 0, pitch: 0 };
    let move = null;
    let glide = null;
    let frame = 0;

    const render = () => {
        camera.position.copy(look.eye);
        camera.rotation.set(look.pitch, look.yaw, 0);
        renderer.render(cabin.scene, camera);
    };
    // Draw only when something changed, so an open view doesn't drain the battery
    const draw = () => {
        frame ||= requestAnimationFrame((now) => {
            frame = 0;
            if (move) {
                const part = clamp((now - move.start) / 650, 0, 1);
                const ease = part * part * (3 - 2 * part);
                look.eye.lerpVectors(move.from.eye, move.to.eye, ease);
                look.yaw = move.from.yaw + (move.to.yaw - move.from.yaw) * ease;
                look.pitch = move.from.pitch + (move.to.pitch - move.from.pitch) * ease;
                if (part === 1) move = null; else draw();
            }
            if (glide) {
                look.yaw += glide.yaw;
                look.pitch = clamp(look.pitch + glide.pitch, -1.45, 1.2);
                glide.yaw *= 0.93;
                glide.pitch *= 0.93;
                if (Math.hypot(glide.yaw, glide.pitch) < 0.0004) glide = null; else draw();
            }
            render();
        });
    };
    const turn = (yaw, pitch) => {
        move = glide = null;
        look.yaw += yaw;
        look.pitch = clamp(look.pitch + pitch, -1.45, 1.2);
        draw();
    };

    const fit = () => {
        const { clientWidth, clientHeight } = canvas;
        if (!clientWidth || !clientHeight) return;
        renderer.setSize(clientWidth, clientHeight, false);
        camera.aspect = clientWidth / clientHeight;
        // Keep both front mats in view on a narrow phone
        const across = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(37)) / camera.aspect);
        camera.fov = clamp(THREE.MathUtils.radToDeg(across), 66, 92);
        camera.updateProjectionMatrix();
        // Resizing clears the canvas, so redraw now instead of flashing black for a frame
        render();
    };
    const resizing = new ResizeObserver(fit);
    resizing.observe(canvas);

    let finger = null;
    on(canvas, "pointerdown", (event) => {
        if (finger || event.button) return;
        glide = null;
        finger = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw: 0, pitch: 0, at: 0 };
        canvas.setPointerCapture(event.pointerId);
    });
    on(canvas, "pointermove", (event) => {
        if (finger?.id !== event.pointerId) return;
        const perPixel = THREE.MathUtils.degToRad(camera.fov) / canvas.clientHeight;
        const yaw = (event.clientX - finger.x) * perPixel, pitch = (event.clientY - finger.y) * perPixel;
        turn(yaw, pitch);
        // Remember the recent speed, so the view can coast to a stop when let go
        Object.assign(finger, { yaw: finger.yaw * 0.6 + yaw * 0.4, pitch: finger.pitch * 0.6 + pitch * 0.4, at: event.timeStamp });
        finger.x = event.clientX;
        finger.y = event.clientY;
    });
    for (const name of ["pointerup", "pointercancel"]) {
        on(canvas, name, (event) => {
            if (finger?.id !== event.pointerId) return;
            if (!reducedMotion.matches && event.timeStamp - finger.at < 60) {
                glide = { yaw: finger.yaw, pitch: finger.pitch };
                draw();
            }
            finger = null;
        });
    }
    on(canvas, "keydown", (event) => {
        const step = { ArrowLeft: [LOOK_STEP, 0], ArrowRight: [-LOOK_STEP, 0], ArrowUp: [0, LOOK_STEP], ArrowDown: [0, -LOOK_STEP] }[event.key];
        if (!step) return;
        event.preventDefault();
        turn(...step);
    });
    on(canvas, "webglcontextrestored", () => {
        renderer.shadowMap.needsUpdate = true;
        draw();
    });

    let isFirst = true;
    return {
        controls: `${interior.gear === "manual" ? "Accelerator, brake and clutch pedals" : "Accelerator and brake pedals"}, and ${GEAR_TEXT[interior.gear]}.`,
        show(zone) {
            const { eye, yaw, pitch, mat = zone } = cabin.views[zone];
            cabin.choose(mat);
            glide = null;
            // Turn the short way round
            const nearest = yaw + Math.round((look.yaw - yaw) / (2 * Math.PI)) * 2 * Math.PI;
            const to = { eye: new THREE.Vector3(...eye), yaw: nearest, pitch };
            if (isFirst || reducedMotion.matches) {
                look.eye.copy(to.eye);
                Object.assign(look, { yaw: to.yaw, pitch });
                move = null;
            } else {
                move = { start: performance.now(), from: { eye: look.eye.clone(), yaw: look.yaw, pitch: look.pitch }, to };
            }
            if (isFirst) fit();
            isFirst = false;
            draw();
        },
        close() {
            events.abort();
            resizing.disconnect();
            cancelAnimationFrame(frame);
            cabin.dispose();
            reflections.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
        }
    };
}
