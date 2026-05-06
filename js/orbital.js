/**
 * 轨道力学计算模块
 * Keplerian orbital mechanics for ground track computation
 */

/* ============================================================
   Default Ground Stations
   ============================================================ */
const GROUND_STATIONS = [
    { name: '北京站', lat: 39.9, lon: 116.4, id: 'gs-beijing' },
    { name: '库鲁站', lat: 5.2, lon: -52.7, id: 'gs-kourou' },
    { name: '卡纳维拉尔', lat: 28.5, lon: -80.6, id: 'gs-canaveral' },
    { name: '珀斯站', lat: -31.9, lon: 115.8, id: 'gs-perth' }
];

/* ============================================================
   Default satellite definitions
   ============================================================ */
const DEFAULT_SATELLITES = [
    {
        id: 'sat1', name: '天眼-1号', color: '#FF3344',
        elements: { a: 6878, e: 0.001, i: 51.6, raan: 0, argp: 0, nu0: 0 }
    },
    {
        id: 'sat2', name: '北斗-G3', color: '#FF8800',
        elements: { a: 7078, e: 0.001, i: 97.8, raan: 75, argp: 0, nu0: 120 }
    },
    {
        id: 'sat3', name: '遥感-14', color: '#FF2266',
        elements: { a: 6778, e: 0.01, i: 45, raan: 150, argp: 0, nu0: 240 }
    },
    {
        id: 'sat4', name: '侦察-7号', color: '#FFAA22',
        elements: { a: 7178, e: 0.005, i: 63.4, raan: 220, argp: 90, nu0: 60 }
    }
];

const OrbitalMechanics = (function () {
    const MU = 398600.4418;        // Earth GM (km³/s²)
    const RE = 6371.0;             // Earth mean radius (km)
    const OMEGA_E = 7.2921159e-5;  // Earth rotation rate (rad/s)
    const DEG = Math.PI / 180;
    const RAD = 180 / Math.PI;
    const TWO_PI = 2 * Math.PI;
    const J2 = 1.08262668e-3;      // Earth J2 perturbation coefficient

    /* ---------- Kepler equation ---------- */
    function solveKepler(M, e) {
        M = ((M % TWO_PI) + TWO_PI) % TWO_PI;
        let E = M;
        for (let k = 0; k < 50; k++) {
            const dE = (M - E + e * Math.sin(E)) / (1 - e * Math.cos(E));
            E += dE;
            if (Math.abs(dE) < 1e-12) break;
        }
        return E;
    }

    function trueFromEccentric(E, e) {
        return 2 * Math.atan2(
            Math.sqrt(1 + e) * Math.sin(E / 2),
            Math.sqrt(1 - e) * Math.cos(E / 2)
        );
    }

    function eccentricFromTrue(nu, e) {
        return 2 * Math.atan2(
            Math.sqrt(1 - e) * Math.sin(nu / 2),
            Math.sqrt(1 + e) * Math.cos(nu / 2)
        );
    }

    /* ---------- Orbital period & mean motion ---------- */
    function period(a) {
        return TWO_PI * Math.sqrt(a * a * a / MU);
    }

    function meanMotion(a) {
        return Math.sqrt(MU / (a * a * a));
    }

    /* ---------- J2 Perturbation Rates ---------- */
    function getJ2Rates(a, e, iRad) {
        const n = meanMotion(a);
        const p = a * (1 - e * e);
        const coeff = 1.5 * n * J2 * (RE / p) * (RE / p);
        const cosI = Math.cos(iRad);
        return {
            dRaan: -coeff * cosI,
            dArgp: coeff * 0.5 * (5 * cosI * cosI - 1)
        };
    }

    /* ---------- Orbital elements → ECI position ---------- */
    function toECI(a, e, iRad, OmegaRad, omegaRad, nuRad) {
        const r = a * (1 - e * e) / (1 + e * Math.cos(nuRad));
        const xPF = r * Math.cos(nuRad);
        const yPF = r * Math.sin(nuRad);

        const cO = Math.cos(OmegaRad), sO = Math.sin(OmegaRad);
        const cw = Math.cos(omegaRad), sw = Math.sin(omegaRad);
        const ci = Math.cos(iRad), si = Math.sin(iRad);

        const x = (cO * cw - sO * sw * ci) * xPF + (-cO * sw - sO * cw * ci) * yPF;
        const y = (sO * cw + cO * sw * ci) * xPF + (-sO * sw + cO * cw * ci) * yPF;
        const z = (sw * si) * xPF + (cw * si) * yPF;

        return { x, y, z, r };
    }

    /* ---------- ECI → lat/lon (ECEF via GMST rotation) ---------- */
    function eciToLatLon(eci, gmst) {
        const cg = Math.cos(gmst), sg = Math.sin(gmst);
        const xE = cg * eci.x + sg * eci.y;
        const yE = -sg * eci.x + cg * eci.y;
        const zE = eci.z;
        const rr = Math.sqrt(xE * xE + yE * yE + zE * zE);
        return {
            lat: Math.asin(zE / rr) * RAD,
            lon: Math.atan2(yE, xE) * RAD
        };
    }

    /* ---------- Ground track (multiple orbits) ---------- */
    function groundTrack(el, numOrbits, ptsPerOrbit, gmst0) {
        numOrbits = numOrbits || 3;
        ptsPerOrbit = ptsPerOrbit || 180;
        gmst0 = gmst0 || 0;

        const a = el.a, e = el.e;
        const iR = el.i * DEG, OR = el.raan * DEG, wR = el.argp * DEG;
        const nu0R = el.nu0 * DEG;

        const T = period(a);
        const n = meanMotion(a);
        const rates = getJ2Rates(a, e, iR);
        const E0 = eccentricFromTrue(nu0R, e);
        const M0 = E0 - e * Math.sin(E0);

        const totalPts = numOrbits * ptsPerOrbit;
        const totalTime = numOrbits * T;
        const points = [];

        for (let j = 0; j <= totalPts; j++) {
            const t = (j / totalPts) * totalTime;
            const M = M0 + n * t;
            const E = solveKepler(M, e);
            const nu = trueFromEccentric(E, e);
            
            // Apply J2 drift over time t
            const curOR = OR + rates.dRaan * t;
            const curWR = wR + rates.dArgp * t;

            const eci = toECI(a, e, iR, curOR, curWR, nu);
            const gmst = gmst0 + OMEGA_E * t;
            points.push(eciToLatLon(eci, gmst));
        }
        return points;
    }

    /* ---------- Current position at time t ---------- */
    function positionAt(el, t, gmst0) {
        gmst0 = gmst0 || 0;
        const a = el.a, e = el.e;
        const iR = el.i * DEG, OR = el.raan * DEG, wR = el.argp * DEG;
        const nu0R = el.nu0 * DEG;

        const n = meanMotion(a);
        const rates = getJ2Rates(a, e, iR);
        const E0 = eccentricFromTrue(nu0R, e);
        const M0 = E0 - e * Math.sin(E0);
        
        const M = M0 + n * t;
        const E = solveKepler(M, e);
        const nu = trueFromEccentric(E, e);
        
        // Apply J2 drift
        const curOR = OR + rates.dRaan * t;
        const curWR = wR + rates.dArgp * t;

        const eci = toECI(a, e, iR, curOR, curWR, nu);
        const gmst = gmst0 + OMEGA_E * t;
        const ll = eciToLatLon(eci, gmst);
        ll.alt = eci.r - RE;
        return ll;
    }

    /* ---------- Footprint & Visibility ---------- */
    function getFootprintRadius(alt) {
        if (alt <= 0) return 0;
        const alpha = Math.acos(RE / (RE + alt));
        return alpha * RAD;
    }

    function checkVisibility(satLL, stationLL) {
        const lat1 = satLL.lat * DEG, lon1 = satLL.lon * DEG;
        const lat2 = stationLL.lat * DEG, lon2 = stationLL.lon * DEG;
        
        const dAngle = Math.acos(
            Math.sin(lat1) * Math.sin(lat2) +
            Math.cos(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1)
        );
        
        const footprintAngle = Math.acos(RE / (RE + satLL.alt));
        return dAngle <= footprintAngle;
    }

    /* ---------- Lat/lon → Canvas pixel ---------- */
    function latLonToPixel(lat, lon, w, h) {
        return {
            x: ((lon + 180) / 360) * w,
            y: ((90 - lat) / 180) * h
        };
    }

    return {
        groundTrack, positionAt, period, meanMotion, latLonToPixel,
        getFootprintRadius, checkVisibility,
        MU, RE, OMEGA_E, DEG, RAD, TWO_PI
    };
})();

/* ============================================================
   Satellite data manager (localStorage sync)
   ============================================================ */
const SatManager = (function () {
    const STORAGE_KEY = 'satellite_orbits';

    function load() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) return JSON.parse(raw);
        } catch (_) { /* ignore */ }
        // First time — seed from defaults
        const data = DEFAULT_SATELLITES.map(s => ({
            id: s.id, name: s.name, color: s.color,
            elements: Object.assign({}, s.elements)
        }));
        save(data);
        return data;
    }

    function save(data) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }

    function getById(id) {
        return load().find(s => s.id === id) || null;
    }

    function update(id, newElements) {
        const data = load();
        const sat = data.find(s => s.id === id);
        if (sat) {
            Object.assign(sat.elements, newElements);
            save(data);
        }
        return data;
    }

    return { load, save, getById, update, STORAGE_KEY };
})();
