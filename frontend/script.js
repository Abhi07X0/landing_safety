var takeoffData = null;
var landingData = null;
var animationId = null;
var simState = null;
var canvas = null;
var ctx = null;

// ===== WEB AUDIO API SYNTHESIS =====
var audioCtx = null;
var engineOsc = null;
var engineGain = null;
var windOsc = null;
var windGain = null;

function initAudio() {
    if (audioCtx) return;
    try {
        var AudioContextClass = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AudioContextClass();
        
        // 1. Engine Hum (Sawtooth oscillator + lowpass filter)
        engineOsc = audioCtx.createOscillator();
        engineOsc.type = 'sawtooth';
        engineOsc.frequency.setValueAtTime(45, audioCtx.currentTime);
        
        var engineFilter = audioCtx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.setValueAtTime(160, audioCtx.currentTime);
        
        engineGain = audioCtx.createGain();
        engineGain.gain.setValueAtTime(0.0, audioCtx.currentTime);
        
        engineOsc.connect(engineFilter);
        engineFilter.connect(engineGain);
        engineGain.connect(audioCtx.destination);
        engineOsc.start();
        
        // 2. Wind noise (Simulated with random buffer data + bandpass filter)
        var bufferSize = 2 * audioCtx.sampleRate;
        var noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        var output = noiseBuffer.getChannelData(0);
        for (var i = 0; i < bufferSize; i++) {
            output[i] = Math.random() * 2 - 1;
        }
        
        var noiseNode = audioCtx.createBufferSource();
        noiseNode.buffer = noiseBuffer;
        noiseNode.loop = true;
        
        var noiseFilter = audioCtx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.setValueAtTime(350, audioCtx.currentTime);
        noiseFilter.Q.setValueAtTime(1.5, audioCtx.currentTime);
        
        windGain = audioCtx.createGain();
        windGain.gain.setValueAtTime(0.0, audioCtx.currentTime);
        
        noiseNode.connect(noiseFilter);
        noiseFilter.connect(windGain);
        windGain.connect(audioCtx.destination);
        noiseNode.start();
    } catch (e) {
        console.warn('AudioContext failed to initialize:', e);
    }
}

function setEngineVolume(vol, freq) {
    if (!audioCtx || !engineGain || !engineOsc) return;
    try {
        engineGain.gain.linearRampToValueAtTime(vol * 0.12, audioCtx.currentTime + 0.15);
        engineOsc.frequency.linearRampToValueAtTime(freq, audioCtx.currentTime + 0.15);
    } catch (e) {}
}

function setWindVolume(vol) {
    if (!audioCtx || !windGain) return;
    try {
        windGain.gain.linearRampToValueAtTime(vol * 0.05, audioCtx.currentTime + 0.2);
    } catch (e) {}
}

function playTouchdownSqueak() {
    if (!audioCtx) return;
    try {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.frequency.setValueAtTime(1200, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(250, audioCtx.currentTime + 0.12);
        
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.12);
        
        osc.start();
        osc.stop(audioCtx.currentTime + 0.13);
    } catch (e) {}
}

function playWarningBeeps() {
    if (!audioCtx) return;
    try {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        osc.frequency.setValueAtTime(950, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.0, audioCtx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime + 0.16);
        gain.gain.setValueAtTime(0.0, audioCtx.currentTime + 0.24);
        
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
    } catch (e) {}
}

function stopAudio() {
    if (engineGain) engineGain.gain.setValueAtTime(0, audioCtx.currentTime);
    if (windGain) windGain.gain.setValueAtTime(0, audioCtx.currentTime);
}

// ===== PARTICLES =====
function createParticles() {
    var container = document.getElementById('particles');
    if (!container) return;
    container.innerHTML = '';
    var colors = ['#00d4ff', '#8b5cf6', '#ec4899', '#3b82f6', '#10b981', '#f97316'];
    for (var i = 0; i < 50; i++) {
        var particle = document.createElement('div');
        particle.className = 'particle';
        var size = Math.random() * 5 + 2;
        particle.style.width = size + 'px';
        particle.style.height = size + 'px';
        particle.style.left = Math.random() * 100 + '%';
        particle.style.animationDuration = (Math.random() * 12 + 8) + 's';
        particle.style.animationDelay = (Math.random() * 10) + 's';
        var color = colors[Math.floor(Math.random() * colors.length)];
        particle.style.background = color;
        particle.style.boxShadow = '0 0 ' + (size * 3) + 'px ' + color;
        container.appendChild(particle);
    }
}

// ===== LOAD CITIES =====
function loadCities() {
    var cities = ['Ahmedabad','Bangalore','Chennai','Delhi','Goa','Jaipur','Kolkata','London','Mumbai','New York','Paris','Singapore','Sydney','Tokyo'].sort();
    var takeoffSelect = document.getElementById('takeoffCity');
    var landingSelect = document.getElementById('landingCity');
    if (!takeoffSelect || !landingSelect) return;
    
    takeoffSelect.innerHTML = '<option value="">🌍 City</option>';
    landingSelect.innerHTML = '<option value="">🌍 City</option>';
    
    for (var i = 0; i < cities.length; i++) {
        var opt1 = document.createElement('option');
        opt1.value = cities[i];
        opt1.textContent = cities[i];
        takeoffSelect.appendChild(opt1);
        var opt2 = document.createElement('option');
        opt2.value = cities[i];
        opt2.textContent = cities[i];
        landingSelect.appendChild(opt2);
    }
}

// ===== CITY CHANGE -> LOAD AIRPORTS =====
function setupCityChange(cityId, airportId) {
    var el = document.getElementById(cityId);
    if (!el) return;
    el.addEventListener('change', async function() {
        var city = this.value;
        var airportSelect = document.getElementById(airportId);
        if (!airportSelect) return;
        airportSelect.innerHTML = '<option value="">-- Select Airport --</option>';
        airportSelect.disabled = true;
        checkAnalyzeButton();
        if (!city) return;
        try {
            var res = await fetch('/api/airports?city=' + encodeURIComponent(city));
            var airports = await res.json();
            if (airports && airports.length > 0) {
                for (var i = 0; i < airports.length; i++) {
                    var opt = document.createElement('option');
                    opt.value = airports[i].icao;
                    opt.textContent = airports[i].name + ' (' + airports[i].icao + ')';
                    airportSelect.appendChild(opt);
                }
                airportSelect.disabled = false;
            }
        } catch (err) {
            console.error('Error:', err);
        }
    });
}

// ===== AIRPORT CHANGE -> CHECK BUTTON =====
function setupAirportChange(airportId) {
    var el = document.getElementById(airportId);
    if (!el) return;
    el.addEventListener('change', function() {
        checkAnalyzeButton();
    });
}

function checkAnalyzeButton() {
    var takeoffEl = document.getElementById('takeoffAirport');
    var landingEl = document.getElementById('landingAirport');
    var analyzeEl = document.getElementById('analyzeBtn');
    if (!takeoffEl || !landingEl || !analyzeEl) return;
    analyzeEl.disabled = !(takeoffEl.value && landingEl.value);
}

// ===== DEBOUNCED AUTO-UPDATE FOR SANDBOX =====
var debounceTimer = null;
function triggerAutoUpdate() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function() {
        runAnalysis(false);
    }, 350);
}

// ===== SANDBOX UI SLIDERS BINDING =====
function setupSandboxSliders() {
    var sliders = [
        { id: 'sliderTWindSpeed', valId: 'valTWindSpeed' },
        { id: 'sliderTWindGust', valId: 'valTWindGust' },
        { id: 'sliderTWindDir', valId: 'valTWindDir' },
        { id: 'sliderTVis', valId: 'valTVis' },
        { id: 'sliderTCeil', valId: 'valTCeil' },
        { id: 'sliderLWindSpeed', valId: 'valLWindSpeed' },
        { id: 'sliderLWindGust', valId: 'valLWindGust' },
        { id: 'sliderLWindDir', valId: 'valLWindDir' },
        { id: 'sliderLVis', valId: 'valLVis' },
        { id: 'sliderLCeil', valId: 'valLCeil' }
    ];
    
    for (var i = 0; i < sliders.length; i++) {
        var s = sliders[i];
        var el = document.getElementById(s.id);
        if (el) {
            el.addEventListener('input', (function(slider) {
                return function() {
                    document.getElementById(slider.valId).textContent = this.value;
                    var dashboard = document.getElementById('dashboard');
                    if (dashboard && !dashboard.classList.contains('hidden')) {
                        triggerAutoUpdate();
                    }
                };
            })(s));
        }
    }
    
    // Toggle sandbox panel
    var toggle = document.getElementById('sandboxToggle');
    var panel = document.getElementById('sandboxControls');
    if (toggle && panel) {
        toggle.addEventListener('change', function() {
            if (this.checked) {
                panel.classList.remove('hidden');
                panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } else {
                panel.classList.add('hidden');
            }
            var dashboard = document.getElementById('dashboard');
            if (dashboard && !dashboard.classList.contains('hidden')) {
                triggerAutoUpdate();
            }
        });
    }
    
    // Weather dropdown changes
    var selectTWeather = document.getElementById('selectTWeather');
    if (selectTWeather) {
        selectTWeather.addEventListener('change', function() {
            var dashboard = document.getElementById('dashboard');
            if (dashboard && !dashboard.classList.contains('hidden')) {
                triggerAutoUpdate();
            }
        });
    }
    var selectLWeather = document.getElementById('selectLWeather');
    if (selectLWeather) {
        selectLWeather.addEventListener('change', function() {
            var dashboard = document.getElementById('dashboard');
            if (dashboard && !dashboard.classList.contains('hidden')) {
                triggerAutoUpdate();
            }
        });
    }
    
    // Aircraft Type & Planned Arrival Time changes
    var aircraftType = document.getElementById('aircraftType');
    if (aircraftType) {
        aircraftType.addEventListener('change', function() {
            var dashboard = document.getElementById('dashboard');
            if (dashboard && !dashboard.classList.contains('hidden')) {
                triggerAutoUpdate();
            }
        });
    }
    var arrivalTimeOffset = document.getElementById('arrivalTimeOffset');
    if (arrivalTimeOffset) {
        arrivalTimeOffset.addEventListener('change', function() {
            var dashboard = document.getElementById('dashboard');
            if (dashboard && !dashboard.classList.contains('hidden')) {
                triggerAutoUpdate();
            }
        });
    }
    
    // Tabs switching
    var tabTakeoffBtn = document.getElementById('tabTakeoffBtn');
    var tabLandingBtn = document.getElementById('tabLandingBtn');
    var takeoffTab = document.getElementById('sandboxTakeoffTab');
    var landingTab = document.getElementById('sandboxLandingTab');
    
    if (tabTakeoffBtn && tabLandingBtn && takeoffTab && landingTab) {
        tabTakeoffBtn.addEventListener('click', function() {
            tabTakeoffBtn.classList.add('active');
            tabLandingBtn.classList.remove('active');
            takeoffTab.classList.remove('hidden');
            landingTab.classList.add('hidden');
        });
        
        tabLandingBtn.addEventListener('click', function() {
            tabLandingBtn.classList.add('active');
            tabTakeoffBtn.classList.remove('active');
            landingTab.classList.remove('hidden');
            takeoffTab.classList.add('hidden');
        });
    }
}

// ===== RUN SAFETY ANALYSIS =====
async function runAnalysis(showSpinner) {
    var takeoffIcao = document.getElementById('takeoffAirport').value;
    var landingIcao = document.getElementById('landingAirport').value;
    if (!takeoffIcao || !landingIcao) return;
    
    var spinner = document.getElementById('loadingSpinner');
    var dashboard = document.getElementById('dashboard');
    
    if (showSpinner) {
        spinner.classList.remove('hidden');
        dashboard.classList.add('hidden');
    }
    
    var aircraft = document.getElementById('aircraftType').value;
    var hours = document.getElementById('arrivalTimeOffset').value;
    var sandbox = document.getElementById('sandboxToggle').checked;
    
    var url = '/api/dual-risk?takeoff=' + takeoffIcao + '&landing=' + landingIcao + '&aircraft=' + aircraft + '&hours=' + hours;
    
    if (sandbox) {
        var t_speed = document.getElementById('sliderTWindSpeed').value;
        var t_gust = document.getElementById('sliderTWindGust').value;
        var t_dir = document.getElementById('sliderTWindDir').value;
        var t_vis = parseFloat(document.getElementById('sliderTVis').value) * 1000.0; // km to m
        var t_ceil = document.getElementById('sliderTCeil').value;
        var t_wx = document.getElementById('selectTWeather').value;
        
        var l_speed = document.getElementById('sliderLWindSpeed').value;
        var l_gust = document.getElementById('sliderLWindGust').value;
        var l_dir = document.getElementById('sliderLWindDir').value;
        var l_vis = parseFloat(document.getElementById('sliderLVis').value) * 1000.0; // km to m
        var l_ceil = document.getElementById('sliderLCeil').value;
        var l_wx = document.getElementById('selectLWeather').value;
        
        url += '&sandbox=true' +
               '&t_wind_speed=' + t_speed + '&t_wind_gust=' + t_gust + '&t_wind_dir=' + t_dir + '&t_vis=' + t_vis + '&t_ceil=' + t_ceil + '&t_wx=' + t_wx +
               '&l_wind_speed=' + l_speed + '&l_wind_gust=' + l_gust + '&l_wind_dir=' + l_dir + '&l_vis=' + l_vis + '&l_ceil=' + l_ceil + '&l_wx=' + l_wx;
    }
    
    try {
        var res = await fetch(url);
        var data = await res.json();
        
        takeoffData = data.takeoff;
        landingData = data.landing;
        
        if (showSpinner) {
            spinner.classList.add('hidden');
            dashboard.classList.remove('hidden');
            dashboard.scrollIntoView({ behavior: 'smooth' });
        }
        
        updateSection(takeoffData, 'takeoff');
        updateSection(landingData, 'landing');
        
        if (!simState || simState.phase === 'done') {
            document.getElementById('simResult').textContent = 'Ready to simulate full flight';
            document.getElementById('simResult').className = 'sim-result-text';
        }
    } catch (err) {
        console.error('Error:', err);
        if (showSpinner) {
            alert('Failed to fetch data. Error: ' + err.message);
            spinner.classList.add('hidden');
        }
    }
}

// ===== ANALYZE BUTTON =====
var analyzeBtn = document.getElementById('analyzeBtn');
if (analyzeBtn) {
    analyzeBtn.addEventListener('click', function() {
        runAnalysis(true);
    });
}

// ===== UPDATE ONE SECTION SAFELY =====
function drawRunwayDial(containerId, runwayHeading, runwayIdent, windDir, windSpeed) {
    var container = document.getElementById(containerId);
    if (!container) return;
    
    var isVrb = (windDir === "VRB" || windDir === null || windDir === undefined);
    var wdir = isVrb ? 0 : parseFloat(windDir);
    var wspd = parseFloat(windSpeed) || 0;
    
    var rwayHeadingDeg = parseFloat(runwayHeading) || 0;
    var cx = 55, cy = 55, r = 40;
    
    var rwayRad = (rwayHeadingDeg - 90) * Math.PI / 180;
    var rx1 = cx + (r - 5) * Math.cos(rwayRad);
    var ry1 = cy + (r - 5) * Math.sin(rwayRad);
    var rx2 = cx - (r - 5) * Math.cos(rwayRad);
    var ry2 = cy - (r - 5) * Math.sin(rwayRad);
    
    var svg = '<svg class="runway-dial-svg" viewBox="0 0 110 110">' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="2"/>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r-12) + '" fill="none" stroke="rgba(255,255,255,0.03)" stroke-width="1" stroke-dasharray="2,2"/>' +
        '<text x="' + cx + '" y="' + (cy - r + 8) + '" font-family="Poppins, sans-serif" font-size="7" font-weight="700" fill="#64748b" text-anchor="middle">N</text>' +
        '<text x="' + (cx + r - 7) + '" y="' + (cy + 2.5) + '" font-family="Poppins, sans-serif" font-size="7" font-weight="700" fill="#64748b" text-anchor="middle">E</text>' +
        '<text x="' + cx + '" y="' + (cy + r - 2) + '" font-family="Poppins, sans-serif" font-size="7" font-weight="700" fill="#64748b" text-anchor="middle">S</text>' +
        '<text x="' + (cx - r + 7) + '" y="' + (cy + 2.5) + '" font-family="Poppins, sans-serif" font-size="7" font-weight="700" fill="#64748b" text-anchor="middle">W</text>' +
        '<line x1="' + rx1 + '" y1="' + ry1 + '" x2="' + rx2 + '" y2="' + ry2 + '" stroke="#64748b" stroke-width="6" stroke-linecap="round" opacity="0.45"/>' +
        '<line x1="' + rx1 + '" y1="' + ry1 + '" x2="' + rx2 + '" y2="' + ry2 + '" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4,3" opacity="0.8"/>' +
        '<text x="' + (cx + (r-3) * Math.cos(rwayRad)) + '" y="' + (cy + (r-3) * Math.sin(rwayRad) + 3) + '" font-family="Outfit, sans-serif" font-size="6" font-weight="700" fill="#cbd5e1" text-anchor="middle" transform="rotate(' + (rwayHeadingDeg + 90) + ' ' + (cx + (r-3) * Math.cos(rwayRad)) + ' ' + (cy + (r-3) * Math.sin(rwayRad)) + ')">' + runwayIdent + '</text>';

    if (wspd > 1 && !isVrb) {
        var windRadFrom = (wdir - 90) * Math.PI / 180;
        var wx1 = cx + (r - 2) * Math.cos(windRadFrom);
        var wy1 = cy + (r - 2) * Math.sin(windRadFrom);
        var wx2 = cx + 8 * Math.cos(windRadFrom);
        var wy2 = cy + 8 * Math.sin(windRadFrom);
        
        var headLen = 6;
        var angleOffset = 25 * Math.PI / 180;
        var wah1x = wx2 + headLen * Math.cos(windRadFrom + angleOffset);
        var wah1y = wy2 + headLen * Math.sin(windRadFrom + angleOffset);
        var wah2x = wx2 + headLen * Math.cos(windRadFrom - angleOffset);
        var wah2y = wy2 + headLen * Math.sin(windRadFrom - angleOffset);
        
        var arrowColor = (wspd > 18) ? 'var(--danger)' : (wspd > 10) ? 'var(--accent-orange)' : 'var(--accent-cyan)';
        
        svg += '<g>' +
            '<line x1="' + wx1 + '" y1="' + wy1 + '" x2="' + wx2 + '" y2="' + wy2 + '" stroke="' + arrowColor + '" stroke-width="2" stroke-linecap="round"/>' +
            '<line x1="' + wx2 + '" y1="' + wy2 + '" x2="' + wah1x + '" y2="' + wah1y + '" stroke="' + arrowColor + '" stroke-width="2" stroke-linecap="round"/>' +
            '<line x1="' + wx2 + '" y1="' + wy2 + '" x2="' + wah2x + '" y2="' + wah2y + '" stroke="' + arrowColor + '" stroke-width="2" stroke-linecap="round"/>' +
            '</g>';
    } else if (isVrb && wspd > 1) {
        svg += '<path d="M ' + (cx - 10) + ' ' + cy + ' A 10 10 0 1 1 ' + cx + ' ' + (cy + 10) + '" fill="none" stroke="var(--accent-cyan)" stroke-width="1.5" stroke-dasharray="2,2"/>' +
            '<polygon points="' + cx + ',' + (cy+7) + ' ' + cx + ',' + (cy+13) + ' ' + (cx+4) + ',' + (cy+10) + '" fill="var(--accent-cyan)"/>';
    } else {
        svg += '<circle cx="' + cx + '" cy="' + cy + '" r="5" fill="none" stroke="var(--accent-green)" stroke-width="1.5"/>';
    }
    
    svg += '<circle cx="' + cx + '" cy="' + cy + '" r="2" fill="#ffffff"/>';
    
    var windText = isVrb ? 'VRB/' + Math.round(wspd) + 'kt' : Math.round(wdir) + '°/' + Math.round(wspd) + 'kt';
    svg += '<rect x="15" y="85" width="80" height="15" rx="5" fill="rgba(8, 8, 24, 0.85)" stroke="rgba(255,255,255,0.06)" stroke-width="0.5"/>' +
        '<text x="' + cx + '" y="95" font-family="Outfit, sans-serif" font-size="6.5" font-weight="700" fill="#22d3ee" text-anchor="middle">' + windText + '</text>';
        
    svg += '</svg>';
    container.innerHTML = '<div style="font-size:0.7rem; font-weight:600; text-transform:uppercase; color:#94a3b8; margin-bottom:0.4rem; letter-spacing:0.5px; text-align:center;">Runway &amp; Wind Dial</div>' + svg;
}

function updateSection(data, prefix) {
    var nameEl = document.getElementById(prefix + 'Name');
    var metarEl = document.getElementById(prefix + 'Metar');
    var gaugeFill = document.getElementById(prefix + 'Gauge');
    var percentEl = document.getElementById(prefix + 'Percent');
    var catEl = document.getElementById(prefix + 'Cat');
    var factorList = document.getElementById(prefix + 'Factors');
    var tableEl = document.getElementById(prefix + 'Table');
    
    if (!nameEl) return;
    
    if (!data) {
        nameEl.textContent = 'No data';
        if (metarEl) metarEl.textContent = 'N/A';
        return;
    }
    
    // Check for warnings element
    var warningBox = document.getElementById(prefix + 'Warnings');
    if (!warningBox) {
        warningBox = document.createElement('div');
        warningBox.id = prefix + 'Warnings';
        nameEl.parentNode.insertBefore(warningBox, nameEl.nextSibling);
    }
    
    if (data.error) {
        nameEl.textContent = 'Error: ' + data.error;
        nameEl.style.color = '#f43f5e';
        if (metarEl) metarEl.textContent = 'API Response: ' + data.error;
        if (percentEl) percentEl.textContent = 'N/A';
        if (catEl) catEl.textContent = 'ERROR';
        if (gaugeFill) gaugeFill.setAttribute('d', 'M 20 110 A 80 80 0 0 1 20 110');
        if (factorList) factorList.innerHTML = '<div class="factor-item critical"><div class="factor-name">API Status</div><div class="factor-value">FAILED</div></div>';
        if (tableEl) tableEl.innerHTML = '<tbody><tr><td style="color:#f43f5e;text-align:center;padding:1rem;">Could not compute flight safety due to missing data.</td></tr></tbody>';
        warningBox.innerHTML = '';
        return;
    }
    
    nameEl.textContent = data.airport + ' (' + data.icao + ')';
    nameEl.style.color = '';
    if (metarEl) metarEl.textContent = data.metar_raw || 'N/A';
    
    // Warnings banner
    if (data.risk && data.risk.warnings && data.risk.warnings.length > 0) {
        warningBox.innerHTML = '<div style="background: rgba(244, 63, 94, 0.12); border: 1px solid var(--danger); border-radius: 12px; padding: 0.85rem 1.1rem; margin-bottom: 1.2rem; color: var(--danger); font-size: 0.88rem; font-weight: 600; text-align: left; animation: fadeInUp 0.4s ease;">⚠️ ' + data.risk.warnings.join('<br>⚠️ ') + '</div>';
    } else {
        warningBox.innerHTML = '';
    }
    
    // Gauge
    var pct = 0;
    var category = 'Unknown';
    var d = null;
    
    if (data.risk) {
        pct = data.risk.risk_percentage || 0;
        category = data.risk.category || 'Low';
        d = data.risk.factor_details;
    }
    
    if (gaugeFill && percentEl && catEl) {
        var startAngle = -Math.PI;
        var endAngle = startAngle + (pct / 100) * Math.PI;
        var r = 80, cx = 100, cy = 110;
        var x1 = cx + r * Math.cos(startAngle);
        var y1 = cy + r * Math.sin(startAngle);
        var x2 = cx + r * Math.cos(endAngle);
        var y2 = cy + r * Math.sin(endAngle);
        var largeArc = pct > 50 ? 1 : 0;
        gaugeFill.setAttribute('d', 'M ' + x1 + ' ' + y1 + ' A ' + r + ' ' + r + ' 0 ' + largeArc + ' 1 ' + x2 + ' ' + y2);
        percentEl.textContent = pct + '%';
        catEl.textContent = category;
    }
    
    if (!d) return;
    
    var tooltipsMap = {
        'Crosswind': 'Wind blowing perpendicular to the runway. High crosswinds make keeping the aircraft centered difficult.',
        'Wind Gust': 'Sudden, brief increases in wind speed. Gusts create turbulence and sudden drops in lift near the ground.',
        'Tailwind': 'Wind blowing from behind the aircraft. Increases ground speed, requiring longer distances to takeoff or stop.',
        'Visibility': 'How far the pilot can see. Low visibility makes sighting the runway during approach critical.',
        'Ceiling': 'Height of the lowest cloud layer covering more than half the sky. Low ceilings block the runway from view.',
        'Weather': 'Weather conditions like rain, snow, or thunderstorms which reduce runway friction and visibility.',
        'Runway Length': 'The distance available for the aircraft to accelerate and takeoff, or decelerate and stop safely.'
    };

    // Factors
    var factors = [
        { name: 'Crosswind', value: d.crosswind_value + ' kt', ok: d.crosswind_value <= d.crosswind_limit },
        { name: 'Wind Gust', value: d.wind_gust_value + ' kt', ok: d.wind_gust_value <= (d.crosswind_limit * 1.2) },
        { name: 'Tailwind', value: d.tailwind_value + ' kt', ok: d.tailwind_value <= d.tailwind_limit },
        { name: 'Visibility', value: Math.round(d.visibility_value) + ' m', ok: d.visibility_value >= d.visibility_limit },
        { name: 'Ceiling', value: Math.round(d.ceiling_value) + ' ft', ok: d.ceiling_value >= d.ceiling_limit },
        { name: 'Weather', value: d.weather_codes.join(', ') || 'Clear', ok: d.weather_penalty_total === 0 },
        { name: 'Runway Length', value: Math.round(d.runway_length_value) + ' ft', ok: d.runway_length_value >= d.runway_length_limit }
    ];
    
    if (factorList) {
        factorList.innerHTML = '';
        for (var i = 0; i < factors.length; i++) {
            var f = factors[i];
            var div = document.createElement('div');
            div.className = 'factor-item ' + (f.ok ? 'safe' : 'critical');
            div.setAttribute('data-tooltip', tooltipsMap[f.name] || '');
            div.innerHTML = '<div class="factor-name">' + f.name + '</div><div class="factor-value">' + f.value + '</div>';
            factorList.appendChild(div);
        }
    }
    
    // Table (with Runway Length and Wind Gust rows)
    if (tableEl) {
        var cw = d.crosswind_value <= d.crosswind_limit;
        var gustOk = d.wind_gust_value <= (d.crosswind_limit * 1.2);
        var tw = d.tailwind_value <= d.tailwind_limit;
        var vis = d.visibility_value >= d.visibility_limit;
        var ceil = d.ceiling_value >= d.ceiling_limit;
        var wx = d.weather_penalty_total === 0;
        var rLen = d.runway_length_value >= d.runway_length_limit;
        var pass = function(c) { return c ? 'status-pass' : 'status-fail'; };
        var icon = function(c) { return c ? '✅ PASS' : '❌ FAIL'; };
        
        tableEl.innerHTML = '<thead><tr><th>Parameter</th><th>Current</th><th>Limit</th><th>Status</th></tr></thead><tbody>' +
            '<tr><td>Crosswind</td><td>' + d.crosswind_value + ' kt</td><td>' + d.crosswind_limit + ' kt</td><td class="' + pass(cw) + '">' + icon(cw) + '</td></tr>' +
            '<tr><td>Wind Gust</td><td>' + d.wind_gust_value + ' kt</td><td>Max ' + Math.round(d.crosswind_limit * 1.2) + ' kt</td><td class="' + pass(gustOk) + '">' + icon(gustOk) + '</td></tr>' +
            '<tr><td>Tailwind</td><td>' + d.tailwind_value + ' kt</td><td>' + d.tailwind_limit + ' kt</td><td class="' + pass(tw) + '">' + icon(tw) + '</td></tr>' +
            '<tr><td>Visibility</td><td>' + Math.round(d.visibility_value) + ' m</td><td>' + d.visibility_limit + ' m</td><td class="' + pass(vis) + '">' + icon(vis) + '</td></tr>' +
            '<tr><td>Ceiling</td><td>' + Math.round(d.ceiling_value) + ' ft</td><td>' + d.ceiling_limit + ' ft</td><td class="' + pass(ceil) + '">' + icon(ceil) + '</td></tr>' +
            '<tr><td>Weather</td><td>' + (d.weather_codes.join(', ') || 'Clear') + '</td><td>None</td><td class="' + pass(wx) + '">' + icon(wx) + '</td></tr>' +
            '<tr><td>Runway Length</td><td>' + Math.round(d.runway_length_value) + ' ft</td><td>Min ' + d.runway_length_limit + ' ft</td><td class="' + pass(rLen) + '">' + icon(rLen) + '</td></tr>' +
            '</tbody>';
    }

    if (data.runway && data.risk && data.risk.factor_details) {
        var rHeading = data.runway.heading || 0;
        var rIdent = data.runway.ident || '09';
        var wDir = data.risk.factor_details.wind_direction_value;
        var wGust = data.risk.factor_details.wind_gust_value || 0;
        var wSpeed = data.risk.factor_details.wind_speed_value || 0;
        var effectiveSpeed = Math.max(wSpeed, wGust);
        drawRunwayDial(prefix + 'DialContainer', rHeading, rIdent, wDir, effectiveSpeed);
    }
}

// ===== DRAW RADAR TOWER =====
function drawRadarTower(x, y) {
    ctx.strokeStyle = '#a0aec0';
    ctx.fillStyle = '#1e293b';
    ctx.lineWidth = 2;
    
    // Tower body
    ctx.beginPath();
    ctx.moveTo(x - 8, y + 40);
    ctx.lineTo(x - 4, y + 10);
    ctx.lineTo(x + 4, y + 10);
    ctx.lineTo(x + 8, y + 40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    
    // Cab
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(x, y + 8, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    
    // Radar dome
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y - 1, 5, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    
    // Rotating radar line
    var angle = (Date.now() / 1200) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(0, 212, 255, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y - 1);
    ctx.lineTo(x + 11 * Math.cos(angle), y - 1 + 11 * Math.sin(angle));
    ctx.stroke();
}

// ===== DRAW WINDSOCK =====
function drawWindsock(x, y, speed, direction, runwayHeading) {
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 22);
    ctx.stroke();
    
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y - 22, 2, 0, Math.PI * 2);
    ctx.fill();
    
    var maxSpeed = 20.0;
    var fillPercent = Math.min(1.0, speed / maxSpeed);
    var windAngle = Math.PI / 2; 
    
    if (speed > 1 && direction !== "VRB" && direction !== null && runwayHeading !== undefined) {
        var diff = direction - runwayHeading;
        windAngle = Math.PI + (diff * Math.PI / 180.0);
    }
    
    ctx.save();
    ctx.translate(x, y - 22);
    
    var flap = Math.sin(Date.now() / 80) * (0.05 + fillPercent * 0.12);
    var targetAngle = windAngle;
    if (speed <= 1) {
        targetAngle = Math.PI / 2;
    } else {
        var straightAngle = windAngle;
        targetAngle = (Math.PI / 2) * (1 - fillPercent) + straightAngle * fillPercent;
    }
    
    ctx.rotate(targetAngle + flap);
    
    var length = 5 + fillPercent * 18;
    var w1 = 5;
    var w2 = 2.5;
    
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(0, -w1);
    ctx.lineTo(length, -w2);
    ctx.lineTo(length, w2);
    ctx.lineTo(0, w1);
    ctx.closePath();
    ctx.fill();
    
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(length * 0.35, -w1 * 0.75);
    ctx.lineTo(length * 0.65, -w1 * 0.55);
    ctx.lineTo(length * 0.65, w1 * 0.55);
    ctx.lineTo(length * 0.35, w1 * 0.75);
    ctx.closePath();
    ctx.fill();
    
    ctx.restore();
}

// ===== DRAW AIRPLANE SPRITE =====
function drawAirplane(x, y, angle, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    
    var bodyGrad = ctx.createLinearGradient(0, -8, 0, 8);
    bodyGrad.addColorStop(0, '#e2e8f0');
    bodyGrad.addColorStop(0.5, '#ffffff');
    bodyGrad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(32, 0);
    ctx.bezierCurveTo(32, -6, 12, -9, -12, -7);
    ctx.lineTo(-22, -3);
    ctx.lineTo(-27, -2);
    ctx.lineTo(-27, 2);
    ctx.lineTo(-22, 3);
    ctx.lineTo(-12, 7);
    ctx.bezierCurveTo(12, 9, 32, 6, 32, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(6, -2);
    ctx.lineTo(-5, -23);
    ctx.lineTo(-16, -23);
    ctx.lineTo(-10, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    
    ctx.beginPath();
    ctx.moveTo(6, 2);
    ctx.lineTo(-5, 23);
    ctx.lineTo(-16, 23);
    ctx.lineTo(-10, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(-18, -2);
    ctx.lineTo(-24, -13);
    ctx.lineTo(-30, -13);
    ctx.lineTo(-25, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(-2, -13, 5, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-2, 13, 5, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.fillStyle = '#06b6d4';
    for (var i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(18 - i * 4.5, -1, 1.8, 0, Math.PI * 2);
        ctx.fill();
    }
    
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(22, -3);
    ctx.lineTo(26, -1);
    ctx.lineTo(26, 1);
    ctx.lineTo(22, 3);
    ctx.closePath();
    ctx.fill();
    
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(31.5, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.restore();
}

// ===== PARTICLES & WEATHER FX =====
var rainDrops = [];
var snowFlakes = [];
var mistClouds = [];
var planeParticles = [];

function initWeatherFX(weatherCodes, visib) {
    rainDrops = [];
    snowFlakes = [];
    mistClouds = [];
    planeParticles = [];
    
    var codesStr = (weatherCodes || []).join(' ').toUpperCase();
    var isRain = codesStr.includes('RA') || codesStr.includes('TS');
    var isSnow = codesStr.includes('SN');
    var isFog = codesStr.includes('FG') || codesStr.includes('BR') || codesStr.includes('HZ') || visib < 2000;
    
    if (isRain) {
        var count = codesStr.includes('+') ? 130 : 80;
        for (var i = 0; i < count; i++) {
            rainDrops.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height,
                vy: Math.random() * 6 + 11,
                vx: -Math.random() * 2 - 2,
                length: Math.random() * 8 + 8
            });
        }
    }
    if (isSnow) {
        for (var i = 0; i < 70; i++) {
            snowFlakes.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height,
                vy: Math.random() * 1.2 + 0.8,
                vx: Math.random() * 0.8 - 0.4,
                r: Math.random() * 2.5 + 1.2,
                phase: Math.random() * Math.PI * 2
            });
        }
    }
    if (isFog) {
        var fogCount = visib < 1000 ? 12 : 7;
        for (var i = 0; i < fogCount; i++) {
            mistClouds.push({
                x: Math.random() * canvas.width,
                y: canvas.height * 0.35 + Math.random() * canvas.height * 0.6,
                vx: Math.random() * 0.2 + 0.1,
                r: Math.random() * 65 + 45,
                opacity: Math.random() * 0.12 + 0.04
            });
        }
    }
}

function addPlaneParticle(x, y, type) {
    if (type === 'contrail') {
        planeParticles.push({
            x: x,
            y: y,
            vx: -2.0,
            vy: (Math.random() - 0.5) * 0.4,
            r: Math.random() * 2.5 + 1.5,
            life: 1.0,
            decay: 0.015,
            color: 'rgba(255, 255, 255, 0.35)'
        });
    } else if (type === 'smoke') {
        planeParticles.push({
            x: x,
            y: y,
            vx: (Math.random() - 0.5) * 1.5 - 1.2,
            vy: -Math.random() * 1.5 - 0.5,
            r: Math.random() * 3.5 + 3.0,
            life: 1.0,
            decay: 0.012,
            color: 'rgba(64, 64, 64, 0.55)'
        });
    } else if (type === 'spark') {
        planeParticles.push({
            x: x,
            y: y,
            vx: -Math.random() * 5 - 2,
            vy: -Math.random() * 4 - 0.5,
            r: Math.random() * 2 + 1,
            life: 1.0,
            decay: 0.04,
            color: '#f97316'
        });
    } else if (type === 'dust') {
        planeParticles.push({
            x: x,
            y: y,
            vx: -Math.random() * 3 - 1,
            vy: -Math.random() * 2,
            r: Math.random() * 4 + 2,
            life: 1.0,
            decay: 0.025,
            color: 'rgba(120, 90, 60, 0.45)'
        });
    }
}

function updateAndDrawParticles(cameraX) {
    for (var i = planeParticles.length - 1; i >= 0; i--) {
        var p = planeParticles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;
        if (p.life <= 0) {
            planeParticles.splice(i, 1);
            continue;
        }
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        if (p.color === '#f97316') {
            ctx.shadowBlur = 4;
            ctx.shadowColor = '#f97316';
            ctx.arc(p.x - cameraX, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.arc(p.x - cameraX, p.y, p.r * (1 + (1 - p.life) * 1.5), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
}

// ===== DRAW HUD OVERLAY =====
function drawHUD(alt, speed, pitch, phase, vs, crosswind, tailwind) {
    ctx.save();
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.4)';
    ctx.fillStyle = 'rgba(6, 182, 212, 0.85)';
    ctx.font = '10px Outfit, sans-serif';
    
    // Left scale (Speed Tape)
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(35, 100);
    ctx.lineTo(35, 300);
    ctx.stroke();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
    ctx.fillRect(5, 185, 30, 30);
    ctx.strokeRect(5, 185, 30, 30);
    ctx.fillStyle = 'rgba(6, 182, 212, 1)';
    ctx.font = 'bold 11px Outfit, sans-serif';
    ctx.fillText(Math.round(speed), 8, 204);
    ctx.font = '8px Outfit, sans-serif';
    ctx.fillText('IAS', 8, 175);
    
    // Right scale (Altitude Tape)
    ctx.beginPath();
    ctx.moveTo(canvas.width - 35, 100);
    ctx.lineTo(canvas.width - 35, 300);
    ctx.stroke();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
    ctx.fillRect(canvas.width - 35, 185, 30, 30);
    ctx.strokeRect(canvas.width - 35, 185, 30, 30);
    ctx.fillStyle = 'rgba(6, 182, 212, 1)';
    ctx.font = 'bold 11px Outfit, sans-serif';
    ctx.fillText(Math.round(alt), canvas.width - 32, 204);
    ctx.font = '8px Outfit, sans-serif';
    ctx.fillText('ALT', canvas.width - 32, 175);
    
    // Center Pitch ladder
    var cx = canvas.width / 2;
    var cy = canvas.height / 2;
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.3)';
    ctx.lineWidth = 1.2;
    
    ctx.beginPath();
    ctx.moveTo(cx - 55, cy);
    ctx.lineTo(cx - 20, cy);
    ctx.moveTo(cx + 20, cy);
    ctx.lineTo(cx + 55, cy);
    ctx.stroke();
    
    var pitchOffset = pitch * 160; 
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.45)';
    ctx.beginPath();
    ctx.moveTo(cx - 25, cy - 30 - pitchOffset);
    ctx.lineTo(cx - 10, cy - 30 - pitchOffset);
    ctx.lineTo(cx - 10, cy - 25 - pitchOffset);
    ctx.moveTo(cx + 25, cy - 30 - pitchOffset);
    ctx.lineTo(cx + 10, cy - 30 - pitchOffset);
    ctx.lineTo(cx + 10, cy - 25 - pitchOffset);
    ctx.setLineDash([3, 3]);
    ctx.moveTo(cx - 25, cy + 30 - pitchOffset);
    ctx.lineTo(cx - 10, cy + 30 - pitchOffset);
    ctx.lineTo(cx - 10, cy + 25 - pitchOffset);
    ctx.moveTo(cx + 25, cy + 30 - pitchOffset);
    ctx.lineTo(cx + 10, cy + 30 - pitchOffset);
    ctx.lineTo(cx + 10, cy + 25 - pitchOffset);
    ctx.stroke();
    ctx.setLineDash([]);
    
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 15, cy);
    ctx.lineTo(cx - 5, cy);
    ctx.lineTo(cx, cy + 4);
    ctx.lineTo(cx + 5, cy);
    ctx.lineTo(cx + 15, cy);
    ctx.stroke();
    
    ctx.fillStyle = 'rgba(6, 182, 212, 0.9)';
    ctx.font = '10px Outfit, sans-serif';
    ctx.fillText('V/S: ' + Math.round(vs) + ' fpm', canvas.width - 125, 45);
    ctx.fillText('GEAR: ' + (phase === 'cruise' ? 'UP' : 'DN'), canvas.width - 125, 62);
    ctx.fillText('WIND: ' + Math.round(crosswind) + 'kt X / ' + Math.round(tailwind) + 'kt T', 20, 80);
    
    ctx.restore();
}

// ===== SIMULATION INITIALIZATION =====
canvas = document.getElementById('simCanvas');
ctx = canvas.getContext('2d');

var runSimBtn = document.getElementById('runSimBtn');
if (runSimBtn) {
    runSimBtn.addEventListener('click', function() {
        if (!takeoffData || !landingData) {
            alert('Please analyze both airports first');
            return;
        }
        initAudio();
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
        startSimulation();
    });
}

function startSimulation() {
    if (animationId) { cancelAnimationFrame(animationId); animationId = null; }
    
    var outcomeText = 'Safe Landing';
    var textClass = 'status-pass';
    
    var cw = landingData.risk.factor_details.crosswind_value;
    var tw = landingData.risk.factor_details.tailwind_value;
    var vis = landingData.risk.factor_details.visibility_value;
    
    // Check safety limits
    var cwLimit = landingData.risk.factor_details.crosswind_limit;
    var twLimit = landingData.risk.factor_details.tailwind_limit;
    var visLimit = landingData.risk.factor_details.visibility_limit;
    
    var tRunwayLen = takeoffData.runway.length_ft || 10000;
    var tMinRequired = takeoffData.risk.factor_details.runway_length_limit || 6000;
    var lRunwayLen = landingData.runway.length_ft || 10000;
    var lMinRequired = landingData.risk.factor_details.runway_length_limit || 6000;
    
    if (tRunwayLen < tMinRequired) {
        outcomeText = 'Takeoff Runway Too Short';
        textClass = 'status-fail';
    } else if (lRunwayLen < lMinRequired) {
        outcomeText = 'Landing Runway Too Short';
        textClass = 'status-fail';
    } else if (cw > cwLimit) {
        outcomeText = 'Runway Excursion';
        textClass = 'status-fail';
    } else if (tw > twLimit) {
        outcomeText = 'Runway Overshoot';
        textClass = 'status-fail';
    } else if (vis < visLimit) {
        outcomeText = 'Hard Landing';
        textClass = 'status-fail';
    }
    
    simState = {
        phase: 'takeoff',
        x: 120,
        y: canvas.height * 0.6 - 6,
        angle: 0.0,
        speed: 1.0,
        altitude: 0,
        takeoffRunwayX: 100,
        takeoffRunwayY: canvas.height * 0.6,
        landingRunwayX: 3000,
        landingRunwayY: canvas.height * 0.58,
        visibility: Math.min(1, vis / 1200),
        outcome: outcomeText,
        outcomeClass: textClass,
        frame: 0,
        crosswindDrift: 0,
        takeoffCrosswind: takeoffData.risk.factor_details.crosswind_value,
        landingCrosswind: landingData.risk.factor_details.crosswind_value,
        takeoffTailwind: takeoffData.risk.factor_details.tailwind_value,
        landingTailwind: landingData.risk.factor_details.tailwind_value,
        weatherCodes: (landingData.weather_phenomena || []).concat(takeoffData.weather_phenomena || []),
        weatherString: ((landingData.weather_phenomena || []).join(' ') + ' ' + (takeoffData.weather_phenomena || []).join(' ')).toUpperCase(),
        takeoffHeading: takeoffData.runway ? takeoffData.runway.heading : 90,
        landingHeading: landingData.runway ? landingData.runway.heading : 90,
        takeoffWindDir: takeoffData.risk.factor_details.wind_direction_value,
        landingWindDir: landingData.risk.factor_details.wind_direction_value,
        shake: 0,
        soundBeepTimer: 0,
        contrailTimer: 0,
        papiActive: true
    };
    
    initWeatherFX(simState.weatherCodes, vis);
    
    if (simState.outcome === 'Takeoff Runway Too Short') {
        document.getElementById('simResult').textContent = '🛫 Takeoff roll started... Warnings active!';
    } else {
        document.getElementById('simResult').textContent = '🛫 Starting engines. Takeoff authorized.';
    }
    document.getElementById('simResult').className = 'sim-result-text';
    
    // Update weather class on simulation card for subtle border-glow
    var simCard = document.querySelector('.sim-card');
    if (simCard) {
        simCard.className = 'sim-card'; // reset
        if (simState.weatherString.includes('TS') || simState.weatherString.includes('RA')) {
            simCard.classList.add('weather-storm');
        } else if (simState.weatherString.includes('FG') || simState.weatherString.includes('BR') || simState.weatherString.includes('HZ')) {
            simCard.classList.add('weather-fog');
        } else if (simState.weatherString.includes('SN')) {
            simCard.classList.add('weather-snow');
        } else {
            simCard.classList.add('weather-clear');
        }
    }
    
    animateSimulation();
}

function updateProgressPhase(x, phase) {
    var activeId = 'phase-takeoff';
    if (phase === 'done') {
        activeId = 'phase-rollout';
    } else if (phase === 'cruise') {
        activeId = 'phase-cruise';
    } else if (phase === 'takeoff') {
        if (x < 450) {
            activeId = 'phase-takeoff';
        } else {
            activeId = 'phase-climb';
        }
    } else if (phase === 'landing') {
        if (x < 2400) {
            activeId = 'phase-descent';
        } else if (x < 2850) {
            activeId = 'phase-approach';
        } else {
            activeId = 'phase-flare';
        }
    }
    
    var steps = ['phase-takeoff', 'phase-climb', 'phase-cruise', 'phase-descent', 'phase-approach', 'phase-flare', 'phase-rollout'];
    for (var i = 0; i < steps.length; i++) {
        var el = document.getElementById(steps[i]);
        if (el) {
            if (steps[i] === activeId) {
                el.classList.add('active');
            } else {
                el.classList.remove('active');
            }
        }
    }
}

function drawFarMountains(cameraX) {
    ctx.fillStyle = simState.weatherString.includes('TS') || simState.weatherString.includes('RA') ? '#222230' : '#1b2d42';
    ctx.beginPath();
    var horizonY = canvas.height * 0.55;
    ctx.moveTo(0, horizonY);
    for (var screenX = 0; screenX <= canvas.width; screenX += 10) {
        var worldX = screenX + cameraX * 0.15;
        var height = 28 * Math.sin(worldX * 0.004) + 12 * Math.sin(worldX * 0.012 + 1) + 4 * Math.sin(worldX * 0.035);
        var y = horizonY - 18 - Math.max(0, height);
        ctx.lineTo(screenX, y);
    }
    ctx.lineTo(canvas.width, horizonY);
    ctx.closePath();
    ctx.fill();
}

function drawNearHills(cameraX) {
    ctx.fillStyle = simState.weatherString.includes('TS') || simState.weatherString.includes('RA') ? '#122018' : '#143b2f';
    ctx.beginPath();
    var horizonY = canvas.height * 0.55;
    ctx.moveTo(0, horizonY);
    for (var screenX = 0; screenX <= canvas.width; screenX += 8) {
        var worldX = screenX + cameraX * 0.35;
        var height = 18 * Math.sin(worldX * 0.008) + 8 * Math.sin(worldX * 0.02 + 2);
        var y = horizonY - 6 - Math.max(-6, height);
        ctx.lineTo(screenX, y);
    }
    ctx.lineTo(canvas.width, horizonY);
    ctx.closePath();
    ctx.fill();
}

function animateSimulation() {
    if (!simState) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Screen shake
    ctx.save();
    if (simState.shake > 0) {
        var dx = (Math.random() - 0.5) * simState.shake;
        var dy = (Math.random() - 0.5) * simState.shake;
        ctx.translate(dx, dy);
        simState.shake *= 0.88;
        if (simState.shake < 0.2) simState.shake = 0;
    }
    
    // Calculate Camera Scroll Offset
    var cameraX = simState.x - 250;
    cameraX = Math.max(0, Math.min(cameraX, 3500 - canvas.width));
    
    // Update flight phase progress bar
    updateProgressPhase(simState.x, simState.phase);
    
    // 1. Draw Sky Gradient
    var sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    if (simState.weatherString.includes('TS') || simState.weatherString.includes('RA') || simState.weatherString.includes('SN')) {
        sky.addColorStop(0, '#0f172a');
        sky.addColorStop(0.6, '#1e293b');
        sky.addColorStop(1, '#334155');
    } else if (simState.weatherString.includes('FG') || simState.weatherString.includes('BR') || simState.weatherString.includes('HZ')) {
        sky.addColorStop(0, '#1e293b');
        sky.addColorStop(0.6, '#334155');
        sky.addColorStop(1, '#475569');
    } else {
        sky.addColorStop(0, '#0f172a');
        sky.addColorStop(0.5, '#0284c7');
        sky.addColorStop(1, '#7dd3fc');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // 1.3 Draw Parallax Terrain Silhouettes
    drawFarMountains(cameraX);
    drawNearHills(cameraX);
    
    // 1.5 Draw Ground / Horizon Terrain
    var groundY = canvas.height * 0.55;
    var groundGrad = ctx.createLinearGradient(0, groundY, 0, canvas.height);
    if (simState.weatherString.includes('TS') || simState.weatherString.includes('RA') || simState.weatherString.includes('SN')) {
        groundGrad.addColorStop(0, '#062016'); // Stormy dark grass
        groundGrad.addColorStop(1, '#02100a');
    } else if (simState.weatherString.includes('FG') || simState.weatherString.includes('BR') || simState.weatherString.includes('HZ')) {
        groundGrad.addColorStop(0, '#0c2a1c'); // Misty green
        groundGrad.addColorStop(1, '#05180f');
    } else {
        groundGrad.addColorStop(0, '#165c36'); // Lush grass
        groundGrad.addColorStop(1, '#14532d');
    }
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, groundY, canvas.width, canvas.height - groundY);
    
    // Add horizon division line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(canvas.width, groundY);
    ctx.stroke();
    
    // 2. Draw animated clouds with slow parallax scrolling
    ctx.fillStyle = simState.weatherString.includes('TS') ? 'rgba(70,70,80,0.5)' : 'rgba(255,255,255,0.45)';
    drawCloud((100 + (simState.frame * 0.15) - cameraX * 0.15) % 950 - 100, 50, 0.85);
    drawCloud((320 + (simState.frame * 0.1) - cameraX * 0.1) % 950 - 100, 75, 0.65);
    drawCloud((540 + (simState.frame * 0.2) - cameraX * 0.2) % 950 - 100, 45, 1.15);
    drawCloud((-50 + (simState.frame * 0.12) - cameraX * 0.12) % 950 - 100, 60, 0.75);
    
    // 3. Control Tower & Terminal Buildings
    drawRadarTower(simState.takeoffRunwayX - cameraX + 20, simState.takeoffRunwayY - 40);
    drawRadarTower(simState.landingRunwayX - cameraX + 220, simState.landingRunwayY - 40);
    
    // Windsocks
    drawWindsock(simState.takeoffRunwayX - cameraX - 15, simState.takeoffRunwayY, simState.takeoffCrosswind + simState.takeoffTailwind, simState.takeoffWindDir, simState.takeoffHeading);
    drawWindsock(simState.landingRunwayX - cameraX + 215, simState.landingRunwayY, simState.landingCrosswind + simState.landingTailwind, simState.landingWindDir, simState.landingHeading);
    
    // 4. Runways
    drawRunway(simState.takeoffRunwayX - cameraX, simState.takeoffRunwayY, 300, 'DEP', false);
    drawRunway(simState.landingRunwayX - cameraX, simState.landingRunwayY, 300, 'ARR', true);
    
    // 5. Weather FX
    if (rainDrops.length > 0) {
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
        ctx.lineWidth = 1.2;
        for (var i = 0; i < rainDrops.length; i++) {
            var d = rainDrops[i];
            d.y += d.vy;
            d.x += d.vx;
            if (d.y > canvas.height) { d.y = -15; d.x = Math.random() * canvas.width; }
            if (d.x < -15) { d.x = canvas.width; }
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x + d.vx * 0.4, d.y + d.length);
            ctx.stroke();
        }
    }
    if (snowFlakes.length > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
        for (var i = 0; i < snowFlakes.length; i++) {
            var f = snowFlakes[i];
            f.y += f.vy;
            f.phase += 0.025;
            f.x += f.vx + Math.sin(f.phase) * 0.4;
            if (f.y > canvas.height) { f.y = -10; f.x = Math.random() * canvas.width; }
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    if (simState.weatherString.includes('TS') && Math.random() < 0.006) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        var lX = Math.random() * (canvas.width - 200) + 100;
        ctx.moveTo(lX, 0);
        var curX = lX, curY = 0;
        for (var j = 0; j < 10; j++) {
            curY += canvas.height / 10;
            curX += (Math.random() - 0.5) * 55;
            ctx.lineTo(curX, curY);
        }
        ctx.stroke();
        playWarningBeeps();
    }
    if (mistClouds.length > 0) {
        for (var i = 0; i < mistClouds.length; i++) {
            var m = mistClouds[i];
            m.x += m.vx;
            if (m.x - m.r > canvas.width) { m.x = -m.r; }
            var fogG = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
            fogG.addColorStop(0, 'rgba(226, 232, 240, ' + m.opacity + ')');
            fogG.addColorStop(0.7, 'rgba(226, 232, 240, ' + (m.opacity * 0.2) + ')');
            fogG.addColorStop(1, 'rgba(226, 232, 240, 0)');
            ctx.fillStyle = fogG;
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    
    // PAPI lights color logic
    drawPAPILights(cameraX);
    
    // 6. Flight Simulation Core Logic
    var speedKnots = simState.speed * 40; 
    var vsFpm = 0;
    
    var takeoffY = simState.takeoffRunwayY - 6; // 234
    var landingY = simState.landingRunwayY - 6; // 226
    var cruiseY = canvas.height * 0.24;      // 96
    
    // Lerp helper
    function lerp(a, b, t) {
        return a + (b - a) * t;
    }
    // Hermite smoothstep helper
    function smoothstep(edge0, edge1, val) {
        var t = Math.max(0, Math.min(1, (val - edge0) / (edge1 - edge0)));
        return t * t * (3 - 2 * t);
    }
    
    if (simState.outcome === 'Takeoff Runway Too Short') {
        // Insufficient Runway roll crash
        var overrunLimit = simState.takeoffRunwayX + 300;
        if (simState.x < overrunLimit) {
            simState.phase = 'takeoff';
            simState.speed = Math.min(4.8, simState.speed + 0.04);
            simState.x += simState.speed;
            simState.y = takeoffY;
            simState.angle = 0.0;
            simState.altitude = 0;
            vsFpm = 0;
            setEngineVolume(0.85, 45 + simState.speed * 4);
            if (simState.frame % 3 === 0) addPlaneParticle(simState.x - 12, takeoffY + 4, 'smoke');
        } else {
            // Overrun runway and crash
            simState.phase = 'done';
            simState.speed = 3.5;
            simState.shake = 28;
            simState.y = takeoffY + 8;
            simState.angle = 0.12; // nose down crash
            document.getElementById('simResult').textContent = '❌ TAKEOFF CRASH! Overran runway due to insufficient length!';
            document.getElementById('simResult').className = 'sim-result-text status-fail';
            playWarningBeeps();
            playTouchdownSqueak();
        }
    } else {
        // Normal Flight Path
        if (simState.x < 350) {
            // Takeoff roll
            simState.phase = 'takeoff';
            simState.speed = Math.min(3.6, simState.speed + 0.03);
            simState.x += simState.speed;
            simState.y = takeoffY;
            simState.angle = 0.01;
            simState.altitude = 0;
            vsFpm = 0;
            setEngineVolume(0.8, 48 + simState.speed * 4);
            setWindVolume(0.1);
        } else if (simState.x < 450) {
            // Rotate & Lift-off
            simState.phase = 'takeoff';
            simState.speed = Math.min(3.8, simState.speed + 0.015);
            simState.x += simState.speed;
            var t = smoothstep(350, 450, simState.x);
            simState.y = lerp(takeoffY, takeoffY - 12, t);
            simState.angle = lerp(0.01, -0.12, t); // nose up
            simState.altitude = Math.round(lerp(0, 150, t));
            vsFpm = Math.round(lerp(0, 800, t));
            setEngineVolume(0.9, 65);
            setWindVolume(0.3);
            if (simState.frame % 3 === 0) addPlaneParticle(simState.x - 20, simState.y + 4, 'smoke');
        } else if (simState.x < 1100) {
            // Climb Out
            simState.phase = 'takeoff';
            simState.speed = 3.8;
            simState.x += simState.speed;
            var t = smoothstep(450, 1100, simState.x);
            simState.y = lerp(takeoffY - 12, cruiseY, t);
            simState.angle = lerp(-0.12, 0.0, t);
            simState.altitude = Math.round(lerp(150, 3500, t));
            vsFpm = Math.round(lerp(800, 0, t));
            setEngineVolume(0.85, 70);
            setWindVolume(0.4);
            if (simState.frame % 3 === 0) addPlaneParticle(simState.x - 20, simState.y + 2, 'contrail');
        } else if (simState.x < 2200) {
            // Cruise
            simState.phase = 'cruise';
            simState.speed = 3.8;
            simState.x += simState.speed;
            simState.y = cruiseY + Math.sin(simState.frame / 5) * 0.5; // turbulence
            simState.angle = Math.sin(simState.frame / 5) * 0.005;
            simState.altitude = 3500;
            vsFpm = 0;
            setEngineVolume(0.5, 60);
            setWindVolume(0.45);
            if (simState.frame % 4 === 0) addPlaneParticle(simState.x - 20, simState.y + 2, 'contrail');
            document.getElementById('simResult').textContent = '✈️ Climbed out. Flight at cruise altitude.';
        } else if (simState.x < 2400) {
            // Glide Slope Capture
            simState.phase = 'landing';
            var t = smoothstep(2200, 2400, simState.x);
            simState.speed = lerp(3.8, 2.3, t);
            simState.x += simState.speed;
            simState.y = lerp(cruiseY, cruiseY + 12, t);
            simState.angle = lerp(0.0, 0.04, t); // nose down
            simState.altitude = Math.round(lerp(3500, 3100, t));
            vsFpm = Math.round(lerp(0, -750, t));
            setEngineVolume(0.45, 55);
            setWindVolume(0.5);
            document.getElementById('simResult').textContent = '🛬 Intercepted glide path. On final approach.';
        } else if (simState.x < 2850) {
            // Glideslope Descent
            simState.phase = 'landing';
            simState.speed = 2.3;
            simState.x += simState.speed;
            var t = (simState.x - 2400) / (2850 - 2400);
            simState.y = lerp(cruiseY + 12, landingY - 14, t);
            simState.angle = 0.04;
            simState.altitude = Math.round(lerp(3100, 400, t));
            vsFpm = -800;
            setEngineVolume(0.35, 52);
            setWindVolume(0.55);
            if (simState.landingCrosswind > 12) {
                simState.angle = 0.08; // crab angle
            }
            var drift = (simState.landingCrosswind / 20.0) * 0.45;
            simState.y += drift;
            simState.crosswindDrift += Math.abs(drift);
            if (simState.frame % 5 === 0) addPlaneParticle(simState.x - 20, simState.y + 2, 'contrail');
        } else if (simState.x < 3000) {
            // Flare
            simState.phase = 'landing';
            simState.speed = 2.3;
            simState.x += simState.speed;
            var t = smoothstep(2850, 3000, simState.x);
            simState.y = lerp(landingY - 14, landingY, t);
            var targetFlareAngle = (simState.outcome === 'Hard Landing') ? 0.03 : -0.05;
            simState.angle = lerp(0.04, targetFlareAngle, t);
            simState.altitude = Math.round(lerp(400, 0, t));
            var targetVs = (simState.outcome === 'Hard Landing') ? -600 : -150;
            vsFpm = Math.round(lerp(-800, targetVs, t));
            setEngineVolume(0.3, 50);
            setWindVolume(0.5);
            if (simState.landingCrosswind > 12) {
                simState.angle = lerp(0.08, targetFlareAngle, t);
            }
        } else {
            // Touchdown and Rollout (x >= 3000)
            if (simState.phase !== 'done') {
                simState.phase = 'done';
                playTouchdownSqueak();
                
                if (simState.outcome === 'Landing Runway Too Short') {
                    simState.shake = 25;
                    document.getElementById('simResult').textContent = '❌ LANDING CRASH! Runway length insufficient for safe braking!';
                    document.getElementById('simResult').className = 'sim-result-text status-fail';
                } else if (simState.outcome === 'Runway Excursion') {
                    simState.shake = 18;
                    document.getElementById('simResult').textContent = '❌ EXCURSION! Heavy crosswind caused runway drift.';
                    document.getElementById('simResult').className = 'sim-result-text status-fail';
                } else if (simState.outcome === 'Runway Overshoot') {
                    simState.shake = 12;
                    document.getElementById('simResult').textContent = '❌ OVERSHOOT! Tailwind exceeded brakes capability.';
                    document.getElementById('simResult').className = 'sim-result-text status-fail';
                } else if (simState.outcome === 'Hard Landing') {
                    simState.shake = 30;
                    document.getElementById('simResult').textContent = '⚠️ HARD LANDING! Bad visibility impacted glideslope.';
                    document.getElementById('simResult').className = 'sim-result-text status-fail';
                } else {
                    simState.shake = 3;
                    document.getElementById('simResult').textContent = '✅ SAFE! Flight landing completed safely.';
                    document.getElementById('simResult').className = 'sim-result-text status-pass';
                }
            }
            
            // Decelerating rollout
            simState.altitude = 0;
            vsFpm = 0;
            
            if (simState.speed > 0.05) {
                var landingRunwayEnd = simState.landingRunwayX + 300;
                if (simState.outcome === 'Landing Runway Too Short') {
                    simState.speed = Math.max(0, simState.speed - 0.015);
                    simState.x += simState.speed;
                    if (simState.x > landingRunwayEnd) { // overrun
                        simState.y = landingY + 10;
                        simState.angle = 0.12;
                        simState.shake = 20;
                        if (simState.frame % 2 === 0) {
                            addPlaneParticle(simState.x - 10, simState.y + 4, 'spark');
                            addPlaneParticle(simState.x - 10, simState.y + 4, 'smoke');
                        }
                    } else {
                        simState.y = landingY;
                        simState.angle = 0.0;
                    }
                    setEngineVolume(0, 0);
                } else if (simState.outcome === 'Runway Overshoot') {
                    simState.speed = Math.max(0, simState.speed - 0.015);
                    simState.x += simState.speed;
                    if (simState.x > landingRunwayEnd) { // overrun
                        simState.y = landingY + 8;
                        simState.angle = 0.10;
                        simState.shake = 15;
                        if (simState.frame % 3 === 0) addPlaneParticle(simState.x - 12, simState.y + 4, 'smoke');
                    } else {
                        simState.y = landingY;
                        simState.angle = 0.0;
                    }
                    setEngineVolume(0.1, 40);
                } else if (simState.outcome === 'Runway Excursion') {
                    simState.speed = Math.max(0, simState.speed - 0.035);
                    simState.x += simState.speed;
                    simState.y += 0.8; // veers off
                    simState.angle = 0.06;
                    if (simState.speed > 0.1 && simState.frame % 3 === 0) addPlaneParticle(simState.x - 12, simState.y + 4, 'dust');
                    setEngineVolume(0, 0);
                } else if (simState.outcome === 'Hard Landing') {
                    simState.speed = Math.max(0, simState.speed - 0.045);
                    simState.x += simState.speed;
                    if (simState.speed > 1.2) {
                        simState.y = landingY - Math.abs(Math.sin(simState.speed * Math.PI) * 10);
                        simState.angle = -Math.sin(simState.speed * Math.PI) * 0.05;
                        if (simState.frame % 2 === 0) addPlaneParticle(simState.x - 10, landingY + 4, 'spark');
                    } else {
                        simState.y = landingY;
                        simState.angle = 0.0;
                    }
                    setEngineVolume(0.15, 45);
                } else {
                    // Safe rollout
                    simState.speed = Math.max(0, simState.speed - 0.03);
                    simState.x += simState.speed;
                    simState.y = landingY;
                    simState.angle = 0.0;
                    if (simState.speed > 0.8 && simState.frame % 4 === 0) addPlaneParticle(simState.x - 10, landingY + 2, 'smoke');
                    setEngineVolume(simState.speed * 0.6, 40 + simState.speed * 12);
                }
            } else {
                stopAudio();
                simState.speed = 0;
                vsFpm = 0;
                if (simState.outcome !== 'Safe Landing') {
                    if (simState.soundBeepTimer < 300) {
                        simState.soundBeepTimer++;
                        if (simState.soundBeepTimer % 90 === 0) {
                            playWarningBeeps();
                        }
                    }
                }
            }
        }
    }
    
    // Draw exhaust particles
    updateAndDrawParticles(cameraX);
    
    // 7. Draw Aircraft Shadow on Ground
    var groundYForShadow = 240;
    if (simState.phase === 'landing' || simState.x > 2000) {
        groundYForShadow = landingY;
    } else {
        groundYForShadow = takeoffY;
    }
    var altPx = groundYForShadow - simState.y;
    if (altPx > 0) {
        var maxAltPx = groundYForShadow - cruiseY;
        var scale = Math.max(0, 1 - altPx / maxAltPx);
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, ' + (0.45 * scale) + ')';
        ctx.beginPath();
        ctx.ellipse(simState.x - cameraX, groundYForShadow + 6, 25 * (0.35 + 0.65 * scale), 5 * (0.35 + 0.65 * scale), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    } else {
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        ctx.beginPath();
        ctx.ellipse(simState.x - cameraX, simState.y + 6, 25, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
    
    var drawY = simState.y;
    var finalScale = simState.phase === 'cruise' ? 0.75 : 0.68;
    drawAirplane(simState.x - cameraX, drawY, simState.angle, finalScale);
    
    ctx.restore();
    
    // Draw HUD
    var hudAlt = simState.altitude;
    var hudSpeed = speedKnots;
    var hudVs = vsFpm;
    var currentXwind = simState.phase === 'takeoff' ? simState.takeoffCrosswind : simState.landingCrosswind;
    var currentTwind = simState.phase === 'takeoff' ? simState.takeoffTailwind : simState.landingTailwind;
    
    drawHUD(hudAlt, hudSpeed, simState.angle, simState.phase, hudVs, currentXwind, currentTwind);
    
    simState.frame++;
    animationId = requestAnimationFrame(animateSimulation);
}

function drawPAPILights(cameraX) {
    var papiX = simState.landingRunwayX - cameraX - 35;
    var papiY = simState.landingRunwayY - 14;
    var redCount = 2;
    
    if (simState.phase === 'landing') {
        var dist = simState.landingRunwayX - simState.x;
        if (dist > 0) {
            var targetY = simState.landingRunwayY - dist * 0.5;
            var diffY = simState.y - targetY;
            if (diffY > 15) {
                redCount = 4;
            } else if (diffY > 5) {
                redCount = 3;
            } else if (diffY < -15) {
                redCount = 0;
            } else if (diffY < -5) {
                redCount = 1;
            }
        }
    } else if (simState.phase === 'done') {
        redCount = 4;
    }
    
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    for (var i = 0; i < 4; i++) {
        ctx.fillStyle = (i < redCount) ? '#ef4444' : '#ffffff';
        ctx.beginPath();
        ctx.arc(papiX + i * 8, papiY, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        
        ctx.fillStyle = (i < redCount) ? 'rgba(239, 68, 68, 0.45)' : 'rgba(255, 255, 255, 0.45)';
        ctx.beginPath();
        ctx.arc(papiX + i * 8, papiY, 7, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawRunway(x, y, length, label, isLanding) {
    ctx.fillStyle = isLanding ? '#065f46' : '#1e3a8a';
    ctx.fillRect(x - 20, y + 15, length + 40, 16);
    
    var rwGrad = ctx.createLinearGradient(0, y - 15, 0, y + 15);
    rwGrad.addColorStop(0, '#1e293b');
    rwGrad.addColorStop(0.5, '#334155');
    rwGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = rwGrad;
    ctx.fillRect(x, y - 15, length, 30);
    
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y - 15, length, 30);
    
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 5, y - 12, 12, 2);
    ctx.fillRect(x + 5, y - 8, 12, 2);
    ctx.fillRect(x + 5, y + 6, 12, 2);
    ctx.fillRect(x + 5, y + 10, 12, 2);
    
    ctx.fillRect(x + length - 17, y - 12, 12, 2);
    ctx.fillRect(x + length - 17, y - 8, 12, 2);
    ctx.fillRect(x + length - 17, y + 6, 12, 2);
    ctx.fillRect(x + length - 17, y + 10, 12, 2);
    
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.setLineDash([12, 8]);
    ctx.moveTo(x, y);
    ctx.lineTo(x + length, y);
    ctx.stroke();
    ctx.setLineDash([]);
    
    for (var i = 0; i <= length; i += 30) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x + i, y - 15, 1.2, 0, Math.PI * 2);
        ctx.arc(x + i, y + 15, 1.2, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.beginPath();
        ctx.arc(x + i, y - 15, 3, 0, Math.PI * 2);
        ctx.arc(x + i, y + 15, 3, 0, Math.PI * 2);
        ctx.fill();
    }
    
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(x, y - 10, 2, 0, Math.PI * 2);
    ctx.arc(x, y - 5, 2, 0, Math.PI * 2);
    ctx.arc(x, y + 5, 2, 0, Math.PI * 2);
    ctx.arc(x, y + 10, 2, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(x + length, y - 10, 2, 0, Math.PI * 2);
    ctx.arc(x + length, y - 5, 2, 0, Math.PI * 2);
    ctx.arc(x + length, y + 5, 2, 0, Math.PI * 2);
    ctx.arc(x + length, y + 10, 2, 0, Math.PI * 2);
    ctx.fill();
    
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11px Poppins, sans-serif';
    ctx.fillText(label, x + 20, y - 20);
}

function drawCloud(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.arc(26, -9, 18, 0, Math.PI * 2);
    ctx.arc(48, 0, 22, 0, Math.PI * 2);
    ctx.arc(22, 9, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

// ===== INITIATE GLOBAL EVENT BINDINGS =====
createParticles();
loadCities();
setupCityChange('takeoffCity', 'takeoffAirport');
setupCityChange('landingCity', 'landingAirport');
setupAirportChange('takeoffAirport');
setupAirportChange('landingAirport');
setupSandboxSliders();

console.log('Flight Safety Predictor Script - Loaded Premium Upgrade with Sandbox, TAF, and Plane limits');