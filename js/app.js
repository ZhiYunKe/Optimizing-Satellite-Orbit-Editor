(function () {
    'use strict';

    console.log('Satellite Dashboard Initialization Started');

    const canvas = document.getElementById('mapCanvas');
    if (!canvas) {
        console.error('Canvas element #mapCanvas not found!');
        return;
    }
    const ctx = canvas.getContext('2d');
    
    let W, H, scale = 1, offsetX = 0, offsetY = 0;
    let earthImg = null, earthLoaded = false;
    let satellites = [], filteredSats = [], trackCache = {}, trailCache = {};
    let simTime = 0, timeSpeed = 100, playing = true, hoveredSat = null, searchQuery = '';

    // Initialize Canvas
    function resize() {
        W = canvas.width = window.innerWidth;
        H = canvas.height = window.innerHeight;
        rebuildTracks();
    }
    window.addEventListener('resize', resize);

    // Initialize Image
    const img = new Image();
    img.onload = () => { earthImg = img; earthLoaded = true; console.log('Map Loaded'); };
    img.onerror = () => console.error('Map Load Failed');
    img.src = 'assets/earth_map.jpg';

    // Initialize Data
    function initData() {
        try {
            satellites = SatManager.load();
            if (!satellites || satellites.length === 0) {
                console.warn('No satellites found, re-seeding...');
                localStorage.removeItem(SatManager.STORAGE_KEY);
                satellites = SatManager.load();
            }
            console.log('Satellites initialized:', satellites.length);
            filterSatellites();
        } catch (e) {
            console.error('Data initialization failed:', e);
        }
    }

    function filterSatellites() {
        filteredSats = satellites.filter(s => 
            s.name.toLowerCase().includes(searchQuery) || s.id.toLowerCase().includes(searchQuery)
        );
        buildSidebar();
    }

    function buildSidebar() {
        const el = document.getElementById('sidebarContent');
        if (!el) return;
        let html = '';
        filteredSats.forEach(sat => {
            const T = OrbitalMechanics.period(sat.elements.a);
            const alt = (sat.elements.a - OrbitalMechanics.RE).toFixed(0);
            const isVisible = sat.visible !== false;
            html += `
            <div class="sat-item ${hoveredSat === sat.id ? 'active' : ''} ${!isVisible ? 'hidden-sat' : ''}" data-id="${sat.id}">
                <div class="sat-color" style="color:${sat.color};background:${sat.color}"></div>
                <div class="sat-info">
                    <div class="sat-name">${sat.name}</div>
                    <div class="sat-orbit-type">ALT ${alt}km · ${(T/60).toFixed(0)}min</div>
                </div>
                <div class="sat-actions">
                    <button class="sat-vis-btn" data-id="${sat.id}" title="${isVisible ? '隐藏' : '显示'}">
                        ${isVisible ? '👁' : '👁‍🗨'}
                    </button>
                    <button class="sat-edit-btn" data-id="${sat.id}">✎</button>
                </div>
            </div>`;
        });
        el.innerHTML = html;

        el.querySelectorAll('.sat-vis-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                const sat = satellites.find(s => s.id === btn.dataset.id);
                if (sat) {
                    sat.visible = sat.visible === false;
                    SatManager.save(satellites);
                    buildSidebar();
                }
            };
        });

        el.querySelectorAll('.sat-item').forEach(item => {
            item.onmouseenter = () => { hoveredSat = item.dataset.id; };
            item.onmouseleave = () => { hoveredSat = null; };
            item.onclick = () => {
                const sat = satellites.find(s => s.id === item.dataset.id);
                if (sat) focusOnSatellite(sat);
            };
        });

        el.querySelectorAll('.sat-edit-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                window.open('orbit-editor.html?id=' + btn.dataset.id, '_blank');
            };
        });
    }

    function focusOnSatellite(sat) {
        const pos = OrbitalMechanics.positionAt(sat.elements, simTime, 0);
        const px = OrbitalMechanics.latLonToPixel(pos.lat, pos.lon, W, H);
        offsetX = W/2 - px.x * scale;
        offsetY = H/2 - px.y * scale;
    }

    function rebuildTracks() {
        if (!W || !H || !satellites.length) return;
        trackCache = {};
        satellites.forEach(sat => {
            try {
                const rawPoints = OrbitalMechanics.groundTrack(sat.elements, 2, 180, 0);
                const pathPoints = [];
                for (let k = 0; k < rawPoints.length; k++) {
                    const p = OrbitalMechanics.latLonToPixel(rawPoints[k].lat, rawPoints[k].lon, W, H);
                    pathPoints.push({ x: p.x, y: p.y, isBreak: k > 0 && Math.abs(rawPoints[k].lon - rawPoints[k-1].lon) > 180 });
                }
                trackCache[sat.id] = { points: pathPoints, color: sat.color };
            } catch (e) { console.error('Track error:', sat.id, e); }
        });
    }

    function render(ts) {
        requestAnimationFrame(render);
        const dt = lastTs ? (ts - lastTs) / 1000 : 0;
        lastTs = ts;
        if (playing) simTime += dt * timeSpeed;

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.translate(offsetX, offsetY);
        ctx.scale(scale, scale);

        const copies = Math.ceil( (W / scale) / W ) + 1;
        const startCopy = Math.floor((-offsetX / scale) / W);
        
        for (let i = 0; i <= copies; i++) {
            const copy = startCopy + i;
            ctx.save();
            ctx.translate(copy * W, 0);
            if (earthLoaded) {
                ctx.drawImage(earthImg, 0, 0, W, H);
                ctx.fillStyle = 'rgba(2, 6, 15, 0.4)';
                ctx.fillRect(0, 0, W, H);
            } else {
                ctx.fillStyle = '#081424';
                ctx.fillRect(0, 0, W, H);
            }
            GROUND_STATIONS.forEach(gs => {
                const px = OrbitalMechanics.latLonToPixel(gs.lat, gs.lon, W, H);
                ctx.save(); ctx.translate(px.x, px.y); ctx.scale(1/scale, 1/scale);
                ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(5, 4); ctx.lineTo(-5, 4); ctx.closePath();
                ctx.fillStyle = '#00f0ff'; ctx.fill(); ctx.restore();
            });
            for (let id in trackCache) {
                const sat = satellites.find(s => s.id === id);
                if (sat && sat.visible === false) continue;

                ctx.strokeStyle = hexToRGBA(trackCache[id].color, 0.3);
                ctx.lineWidth = 1/scale; ctx.beginPath();
                trackCache[id].points.forEach(p => {
                    if (p.isBreak) { ctx.stroke(); ctx.beginPath(); ctx.moveTo(p.x, p.y); }
                    else ctx.lineTo(p.x, p.y);
                }); ctx.stroke();
            }
            satellites.forEach(sat => {
                if (sat.visible === false) return;

                const pos = OrbitalMechanics.positionAt(sat.elements, simTime, 0);
                const px = OrbitalMechanics.latLonToPixel(pos.lat, pos.lon, W, H);
                const r = OrbitalMechanics.getFootprintRadius(pos.alt) / 360 * W;
                ctx.beginPath(); ctx.arc(px.x, px.y, r, 0, Math.PI*2);
                ctx.fillStyle = hexToRGBA(sat.color, 0.05); ctx.fill();
                ctx.save(); ctx.translate(px.x, px.y); ctx.scale(1/scale, 1/scale);
                ctx.fillStyle = '#fff'; ctx.fillRect(-3, -3, 6, 6); ctx.restore();
                GROUND_STATIONS.forEach(gs => {
                    if (OrbitalMechanics.checkVisibility(pos, gs)) {
                        const gpx = OrbitalMechanics.latLonToPixel(gs.lat, gs.lon, W, H);
                        ctx.beginPath(); ctx.moveTo(px.x, px.y); ctx.lineTo(gpx.x, gpx.y);
                        ctx.strokeStyle = hexToRGBA(sat.color, 0.2); ctx.stroke();
                    }
                });
            });
            ctx.restore();
        }

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const td = document.getElementById('timeDisplay');
        if (td) td.textContent = new Date(simTime * 1000).toISOString().substr(11, 8);
        const tsS = document.getElementById('timeScrub');
        if (tsS && playing) tsS.value = simTime % 86400;
        updateHUD();
    }

    function updateHUD() {
        const hud = document.getElementById('hud');
        if (!hud) return;
        if (hoveredSat) {
            const sat = satellites.find(s => s.id === hoveredSat);
            const pos = OrbitalMechanics.positionAt(sat.elements, simTime, 0);
            hud.innerHTML = `<div class="hud-row"><span class="hud-label">SATELLITE</span><span class="hud-value" style="color:${sat.color}">${sat.name}</span></div>
                             <div class="hud-row"><span class="hud-label">ALTITUDE</span><span class="hud-value">${pos.alt.toFixed(0)}KM</span></div>`;
        } else {
            hud.innerHTML = `<div class="hud-row"><span class="hud-label">OBJECTS</span><span class="hud-value">${satellites.length}</span></div>
                             <div class="hud-row"><span class="hud-label">STATIONS</span><span class="hud-value">${GROUND_STATIONS.length}</span></div>`;
        }
    }

    function hexToRGBA(hex, a) {
        const r = parseInt(hex.slice(1,3), 16), g = parseInt(hex.slice(3,5), 16), b = parseInt(hex.slice(5,7), 16);
        return `rgba(${r},${g},${b},${a})`;
    }

    // Event Listeners
    window.addEventListener('storage', e => { if (e.key === SatManager.STORAGE_KEY) { initData(); rebuildTracks(); } });
    const sIn = document.getElementById('satSearch');
    if (sIn) sIn.oninput = (e) => { searchQuery = e.target.value.toLowerCase(); filterSatellites(); };
    const bPl = document.getElementById('btnPlay');
    if (bPl) bPl.onclick = () => { playing = !playing; bPl.textContent = playing ? '⏸' : '▶'; bPl.classList.toggle('active', playing); };
    const bSl = document.getElementById('btnSlower');
    if (bSl) bSl.onclick = () => { timeSpeed = Math.max(1, timeSpeed / 2); document.getElementById('speedLabel').textContent = '×' + timeSpeed; };
    const bFa = document.getElementById('btnFaster');
    if (bFa) bFa.onclick = () => { timeSpeed = Math.min(10000, timeSpeed * 2); document.getElementById('speedLabel').textContent = '×' + timeSpeed; };
    const tSc = document.getElementById('timeScrub');
    if (tSc) tSc.oninput = (e) => { simTime = parseInt(e.target.value); };

    let lastTs = 0, isDragging = false, dragStartX, dragStartY;
    canvas.onmousedown = e => { isDragging = true; dragStartX = e.clientX - offsetX; dragStartY = e.clientY - offsetY; };
    window.onmousemove = e => { if (isDragging) { offsetX = e.clientX - dragStartX; offsetY = e.clientY - dragStartY; } };
    window.onmouseup = () => isDragging = false;
    canvas.onwheel = e => { e.preventDefault(); const z = Math.exp((e.deltaY < 0 ? 1 : -1) * 0.1); const ns = Math.min(15, Math.max(0.5, scale * z));
        const wx = (e.clientX - offsetX) / scale; const wy = (e.clientY - offsetY) / scale;
        offsetX = e.clientX - wx * ns; offsetY = e.clientY - wy * ns; scale = ns; };

    initData();
    resize();
    requestAnimationFrame(render);

})();
