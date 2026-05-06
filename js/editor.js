(function () {
    'use strict';

    /* ============================================================
       Preset orbits
       ============================================================ */
    const PRESETS = [
        { name: 'LEO 低轨', desc: '400km ISS-like',
          el: { a: 6778, e: 0.001, i: 51.6, raan: 0, argp: 0, nu0: 0 } },
        { name: 'SSO 太阳同步', desc: '700km 98°',
          el: { a: 7078, e: 0.001, i: 97.8, raan: 75, argp: 0, nu0: 0 } },
        { name: 'MEO 中轨', desc: '20200km GPS',
          el: { a: 26560, e: 0.005, i: 55, raan: 0, argp: 0, nu0: 0 } },
        { name: 'GEO 地球同步', desc: '35786km 0°',
          el: { a: 42164, e: 0.0001, i: 0.1, raan: 0, argp: 0, nu0: 0 } },
        { name: 'Molniya 闪电', desc: '高椭圆 63.4°',
          el: { a: 26554, e: 0.74, i: 63.4, raan: 0, argp: 270, nu0: 0 } },
        { name: 'Tundra 冻土', desc: '高椭圆 63.4° 同步',
          el: { a: 42164, e: 0.26, i: 63.4, raan: 0, argp: 270, nu0: 0 } },
        { name: '极地轨道', desc: '800km 90°',
          el: { a: 7178, e: 0.001, i: 90, raan: 0, argp: 0, nu0: 0 } },
        { name: '赤道轨道', desc: '500km 0°',
          el: { a: 6878, e: 0.001, i: 0.1, raan: 0, argp: 0, nu0: 0 } },
    ];

    /* ============================================================
       State
       ============================================================ */
    const params = ['a', 'e', 'i', 'raan', 'argp', 'nu0'];
    let currentSatId = null;
    let satellites = SatManager.load();

    /* ============================================================
       Init: read ?id= from URL
       ============================================================ */
    function init() {
        const urlParams = new URLSearchParams(window.location.search);
        const reqId = urlParams.get('id');

        // Build selector
        const sel = document.getElementById('satSelector');
        satellites.forEach(sat => {
            const opt = document.createElement('option');
            opt.value = sat.id;
            opt.textContent = sat.name;
            sel.appendChild(opt);
        });

        currentSatId = reqId && satellites.find(s => s.id === reqId) ? reqId : satellites[0].id;
        sel.value = currentSatId;

        sel.addEventListener('change', function () {
            currentSatId = this.value;
            loadSatellite();
        });

        // Build presets
        buildPresets();

        // Load initial data
        loadSatellite();

        // Color picker
        document.getElementById('colorPicker').addEventListener('input', onColorChange);

        // Add/Delete handlers
        document.getElementById('btnAddSat').addEventListener('click', addSatellite);
        document.getElementById('btnDelSat').addEventListener('click', deleteSatellite);
    }

    function addSatellite() {
        const name = prompt('请输入新卫星名称:', '新卫星 ' + (satellites.length + 1));
        if (!name) return;
        
        const newSat = {
            id: 'sat_' + Date.now(),
            name: name,
            color: '#' + Math.floor(Math.random()*16777215).toString(16).padStart(6, '0'),
            elements: { a: 7000, e: 0.01, i: 45, raan: 0, argp: 0, nu0: 0 }
        };
        
        satellites.push(newSat);
        SatManager.save(satellites);
        
        // Refresh UI
        refreshSelector();
        currentSatId = newSat.id;
        document.getElementById('satSelector').value = currentSatId;
        loadSatellite();
    }

    function deleteSatellite() {
        if (satellites.length <= 1) {
            alert('至少需要保留一个卫星。');
            return;
        }
        if (!confirm('确定要删除当前卫星吗？')) return;
        
        const idx = satellites.findIndex(s => s.id === currentSatId);
        satellites.splice(idx, 1);
        SatManager.save(satellites);
        
        refreshSelector();
        currentSatId = satellites[0].id;
        document.getElementById('satSelector').value = currentSatId;
        loadSatellite();
    }

    function refreshSelector() {
        const sel = document.getElementById('satSelector');
        sel.innerHTML = '';
        satellites.forEach(sat => {
            const opt = document.createElement('option');
            opt.value = sat.id;
            opt.textContent = sat.name;
            sel.appendChild(opt);
        });
    }

    /* ============================================================
       Load satellite data into UI
       ============================================================ */
    function loadSatellite() {
        const sat = SatManager.getById(currentSatId);
        if (!sat) return;

        params.forEach(p => {
            const slider = document.getElementById('slider-' + p);
            const input = document.getElementById('input-' + p);
            const val = sat.elements[p];
            slider.value = val;
            input.value = val;
            updateSliderFill(slider);
        });

        document.getElementById('colorPicker').value = sat.color;
        document.getElementById('colorPreview').style.background = sat.color;

        updatePreviews();
        updateInfo();
    }

    /* ============================================================
       Parameter change handlers
       ============================================================ */
    params.forEach(p => {
        const slider = document.getElementById('slider-' + p);
        const input = document.getElementById('input-' + p);

        slider.addEventListener('input', function () {
            input.value = this.value;
            updateSliderFill(this);
            onParamChange();
        });

        input.addEventListener('input', function () {
            let v = parseFloat(this.value);
            if (isNaN(v)) return;
            v = Math.max(parseFloat(this.min), Math.min(parseFloat(this.max), v));
            slider.value = v;
            updateSliderFill(slider);
            onParamChange();
        });
    });

    function updateSliderFill(slider) {
        const min = parseFloat(slider.min);
        const max = parseFloat(slider.max);
        const val = parseFloat(slider.value);
        const pct = ((val - min) / (max - min)) * 100;
        slider.style.background = `linear-gradient(90deg, var(--accent) ${pct}%, rgba(255,255,255,0.1) ${pct}%)`;
    }

    function onParamChange() {
        const el = {};
        params.forEach(p => {
            el[p] = parseFloat(document.getElementById('input-' + p).value);
        });

        // Validate semi-major axis
        if (el.a < 6571) el.a = 6571;

        // Save to localStorage
        SatManager.update(currentSatId, el);
        satellites = SatManager.load();

        updatePreviews();
        updateInfo();
    }

    function onColorChange() {
        const color = document.getElementById('colorPicker').value;
        document.getElementById('colorPreview').style.background = color;

        const data = SatManager.load();
        const sat = data.find(s => s.id === currentSatId);
        if (sat) {
            sat.color = color;
            SatManager.save(data);
            satellites = data;
        }
    }

    /* ============================================================
       Build presets
       ============================================================ */
    function buildPresets() {
        const grid = document.getElementById('presetsGrid');
        PRESETS.forEach(p => {
            const btn = document.createElement('button');
            btn.className = 'preset-btn';
            btn.innerHTML = `<span class="preset-name">${p.name}</span><span class="preset-desc">${p.desc}</span>`;
            btn.addEventListener('click', function () {
                params.forEach(k => {
                    const slider = document.getElementById('slider-' + k);
                    const input = document.getElementById('input-' + k);
                    slider.value = p.el[k];
                    input.value = p.el[k];
                    updateSliderFill(slider);
                });
                onParamChange();
            });
            grid.appendChild(btn);
        });
    }

    /* ============================================================
       Preview: Ground Track
       ============================================================ */
    function drawTrackPreview() {
        const cv = document.getElementById('trackPreview');
        const c = cv.getContext('2d');
        const w = cv.width, h = cv.height;

        // Background
        const grd = c.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, '#02060f');
        grd.addColorStop(1, '#081424');
        c.fillStyle = grd;
        c.fillRect(0, 0, w, h);

        // Grid
        c.strokeStyle = 'rgba(0,240,255,0.08)';
        c.lineWidth = 0.5;
        for (let lon = -150; lon <= 180; lon += 30) {
            const x = ((lon + 180) / 360) * w;
            c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke();
        }
        for (let lat = -60; lat <= 60; lat += 30) {
            const y = ((90 - lat) / 180) * h;
            c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
        }

        // Equator
        c.strokeStyle = 'rgba(0,240,255,0.2)';
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke();

        // Get current satellite data
        const sat = SatManager.getById(currentSatId);
        if (!sat) return;

        // Compute ground track
        const points = OrbitalMechanics.groundTrack(sat.elements, 3, 200, 0);

        // Draw track
        c.strokeStyle = sat.color;
        c.lineWidth = 1.5;
        c.shadowColor = sat.color;
        c.shadowBlur = 4;

        c.beginPath();
        let penDown = false;
        for (let k = 0; k < points.length; k++) {
            const px = ((points[k].lon + 180) / 360) * w;
            const py = ((90 - points[k].lat) / 180) * h;
            if (k > 0) {
                const prevX = ((points[k-1].lon + 180) / 360) * w;
                if (Math.abs(px - prevX) > w * 0.4) {
                    c.stroke();
                    c.beginPath();
                    c.moveTo(px, py);
                    penDown = true;
                    continue;
                }
            }
            if (!penDown) { c.moveTo(px, py); penDown = true; }
            else c.lineTo(px, py);
        }
        c.stroke();
        c.shadowBlur = 0;

        // Starting position marker
        const startPx = ((points[0].lon + 180) / 360) * w;
        const startPy = ((90 - points[0].lat) / 180) * h;
        c.beginPath();
        c.arc(startPx, startPy, 4, 0, Math.PI * 2);
        c.fillStyle = '#fff';
        c.fill();
        c.beginPath();
        c.arc(startPx, startPy, 6, 0, Math.PI * 2);
        c.strokeStyle = sat.color;
        c.lineWidth = 1;
        c.stroke();
    }

    /* ============================================================
       Preview: Orbit Shape (top-down view)
       ============================================================ */
    function drawOrbitPreview() {
        const cv = document.getElementById('orbitPreview');
        const c = cv.getContext('2d');
        const w = cv.width, h = cv.height;
        const cx = w / 2, cy = h / 2;

        // Background
        c.fillStyle = '#02060f';
        c.fillRect(0, 0, w, h);

        const sat = SatManager.getById(currentSatId);
        if (!sat) return;
        const { a, e, i } = sat.elements;

        // Scale: fit orbit in view
        const rMax = a * (1 + e);
        const scale = (Math.min(w, h) * 0.4) / rMax;

        // Earth circle
        const earthR = OrbitalMechanics.RE * scale;
        c.beginPath();
        c.arc(cx, cy, earthR, 0, Math.PI * 2);
        const earthGrd = c.createRadialGradient(cx - earthR * 0.3, cy - earthR * 0.3, 0, cx, cy, earthR);
        earthGrd.addColorStop(0, '#1a4a7a');
        earthGrd.addColorStop(1, '#0a2040');
        c.fillStyle = earthGrd;
        c.fill();
        c.strokeStyle = 'rgba(0,240,255,0.3)';
        c.lineWidth = 1;
        c.stroke();

        // Earth label
        c.font = '10px "Orbitron", monospace';
        c.fillStyle = 'rgba(0,240,255,0.5)';
        c.textAlign = 'center';
        c.fillText('Earth', cx, cy + 3);

        // Draw orbit ellipse
        const b = a * Math.sqrt(1 - e * e);  // semi-minor
        const focus = a * e;  // center to focus distance

        c.save();
        c.translate(cx, cy);

        // Orbit path
        c.strokeStyle = sat.color;
        c.lineWidth = 1.5;
        c.shadowColor = sat.color;
        c.shadowBlur = 4;

        c.beginPath();
        for (let deg = 0; deg <= 360; deg++) {
            const theta = deg * OrbitalMechanics.DEG;
            const r = a * (1 - e * e) / (1 + e * Math.cos(theta));
            const x = r * Math.cos(theta) * scale;
            const y = r * Math.sin(theta) * scale;
            // Shift so Earth is at focus
            if (deg === 0) c.moveTo(x, -y);
            else c.lineTo(x, -y);
        }
        c.closePath();
        c.stroke();
        c.shadowBlur = 0;

        // Periapsis marker
        const rPeri = a * (1 - e);
        c.beginPath();
        c.arc(rPeri * scale, 0, 3, 0, Math.PI * 2);
        c.fillStyle = '#00ffaa';
        c.fill();
        c.font = '9px "Orbitron", monospace';
        c.fillStyle = '#00ffaa';
        c.textAlign = 'left';
        c.fillText('近地点', rPeri * scale + 8, 4);

        // Apoapsis marker
        const rApo = a * (1 + e);
        c.beginPath();
        c.arc(-rApo * scale, 0, 3, 0, Math.PI * 2);
        c.fillStyle = '#ff0055';
        c.fill();
        c.textAlign = 'right';
        c.fillStyle = '#ff0055';
        c.fillText('远地点', -rApo * scale - 8, 4);

        // Current satellite position
        const nu0 = sat.elements.nu0 * OrbitalMechanics.DEG;
        const rCur = a * (1 - e * e) / (1 + e * Math.cos(nu0));
        const satX = rCur * Math.cos(nu0) * scale;
        const satY = -rCur * Math.sin(nu0) * scale;

        c.beginPath();
        c.arc(satX, satY, 5, 0, Math.PI * 2);
        c.fillStyle = sat.color;
        c.shadowColor = sat.color;
        c.shadowBlur = 8;
        c.fill();
        c.shadowBlur = 0;

        // Inclination indicator (arc)
        c.strokeStyle = 'rgba(255,255,255,0.2)';
        c.lineWidth = 0.5;
        const arcR = Math.min(w, h) * 0.15;
        c.beginPath();
        c.arc(0, 0, arcR, -Math.PI / 2, -Math.PI / 2 + i * OrbitalMechanics.DEG);
        c.stroke();
        c.font = '9px "Orbitron", monospace';
        c.fillStyle = 'rgba(255,255,255,0.4)';
        c.textAlign = 'center';
        c.fillText('i=' + i.toFixed(1) + '°', arcR * 0.7, -arcR * 0.7);

        c.restore();
    }

    /* ============================================================
       Orbital info panel
       ============================================================ */
    function updateInfo() {
        const sat = SatManager.getById(currentSatId);
        if (!sat) return;
        const { a, e, i } = sat.elements;

        const T = OrbitalMechanics.period(a);
        const altPeri = a * (1 - e) - OrbitalMechanics.RE;
        const altApo = a * (1 + e) - OrbitalMechanics.RE;
        const avgAlt = a - OrbitalMechanics.RE;
        const vel = Math.sqrt(OrbitalMechanics.MU / a);  
        const footprintDeg = OrbitalMechanics.getFootprintRadius(avgAlt);
        const footprintKm = (footprintDeg / 360) * (2 * Math.PI * OrbitalMechanics.RE);

        const info = document.getElementById('orbitalInfo');
        info.innerHTML = `
            <div class="info-item"><span class="info-item-label">轨道周期</span>
            <span class="info-item-value">${(T / 60).toFixed(1)} min</span></div>
            <div class="info-item"><span class="info-item-label">近地点高度</span>
            <span class="info-item-value">${altPeri.toFixed(0)} km</span></div>
            <div class="info-item"><span class="info-item-label">远地点高度</span>
            <span class="info-item-value">${altApo.toFixed(0)} km</span></div>
            <div class="info-item"><span class="info-item-label">覆盖半径</span>
            <span class="info-item-value">${footprintKm.toFixed(0)} km</span></div>
            <div class="info-item"><span class="info-item-label">轨道类型</span>
            <span class="info-item-value">${classifyOrbit(a, e, i)}</span></div>
            <div class="info-item"><span class="info-item-label">每日圈数</span>
            <span class="info-item-value">${(86400 / T).toFixed(1)}</span></div>
        `;
    }

    function classifyOrbit(a, e, i) {
        const alt = a - OrbitalMechanics.RE;
        if (alt < 2000) return 'LEO 低轨';
        if (Math.abs(alt - 35786) < 500 && e < 0.01) return 'GEO 同步';
        if (alt > 2000 && alt < 20000) return 'MEO 中轨';
        if (e > 0.5 && Math.abs(i - 63.4) < 2) return 'Molniya';
        if (alt > 20000) return 'HEO 高轨';
        return '—';
    }

    /* ============================================================
       Update all previews
       ============================================================ */
    function updatePreviews() {
        drawTrackPreview();
        drawOrbitPreview();
    }

    /* ============================================================
       Init
       ============================================================ */
    init();

})();
