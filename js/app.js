/**
 * Main Application - Integrates MQTT client with Face Renderer
 * Handles expression state management, face tracking (MediaPipe), and
 * robot head pan control via MQTT for hardware integration.
 *
 * === Head Pan Control Logic ===
 * When pupil offset exceeds PUPIL_EDGE_THRESHOLD AND stays there for
 * EDGE_HOLD_REQUIRED ms (hysteresis), a head pan command is sent to the
 * robot controller via MQTT topic `robot/head_control`.
 * After panning, the virtual head angle is updated so that the pupil
 * appears to return toward center, mimicking natural human gaze behavior.
 *
 * === Anti-Shake Design ===
 * - Hysteresis hold  : gaze must stay beyond threshold for ≥ EDGE_HOLD_REQUIRED ms
 * - Rate limiting    : at least HEAD_COMMAND_INTERVAL ms between commands
 * - Both conditions must be met before a head pan command fires.
 *
 * === MQTT Topics ===
 * Subscribe : robot/expression      → incoming expression commands
 * Publish   : robot/head_control    → outgoing head servo commands
 * Publish   : robot/tracking_state  → full tracking telemetry (debug)
 */

class ExpressionApp {
    constructor() {
        // Initialize face renderer
        this.canvas = document.getElementById('faceCanvas');
        this.faceRenderer = new FaceRenderer(this.canvas);

        // Speaking timer
        this.speakingTimer = null;
        this.speakingEndTime = null;

        // Face tracker for pupil movement
        this.faceTracker = null;
        this.trackingEnabled = true;

        // === Head Pan Control ===
        this.headAngle = 0;                 // current virtual pan (degrees)
        this.HEAD_MAX_ANGLE = 45;
        this.HEAD_MIN_ANGLE = -45;
        this.HEAD_PAN_STEP = 15;          // degrees per trigger event

        // Pupil X threshold (0–1) before considering "at edge"
        this.PUPIL_EDGE_THRESHOLD = 0.65;

        // ── Anti-shake: hysteresis hold ──
        // Gaze must stay beyond threshold for this long before a command fires
        this.EDGE_HOLD_REQUIRED = 400;    // ms
        this.edgeHoldStart = null;   // timestamp when edge hold began

        // Rate limiting — minimum gap between head commands
        this.lastHeadCommandTime = 0;
        this.HEAD_COMMAND_INTERVAL = 600;   // ms (generous gap for smooth motion)

        // MQTT topics
        this.HEAD_CONTROL_TOPIC = 'robot/head_control';
        this.TRACKING_STATE_TOPIC = 'robot/tracking_state';

        // Telemetry publish rate
        this.lastTelemetryTime = 0;
        this.TELEMETRY_INTERVAL = 150;      // ms (~6.7 Hz, no need faster)

        // Get MQTT configuration from URL params or use defaults
        const urlParams = new URLSearchParams(window.location.search);
        this.mqttClient = new MQTTClient({
            host: urlParams.get('mqtt_host') || 'localhost',
            port: parseInt(urlParams.get('mqtt_port')) || 9001,
            topic: urlParams.get('mqtt_topic') || 'robot/expression'
        });

        this.setupEventHandlers();
        this.mqttClient.connect();
        this.initFaceTracker();
        this.showStatusBriefly();

        console.log('Expression App initialized');
    }

    // ──────────────────────────────────────────────────────────────
    // Event handlers
    // ──────────────────────────────────────────────────────────────
    setupEventHandlers() {
        this.mqttClient.on('onMessage', (msg) => this.handleExpressionMessage(msg.data));
        this.mqttClient.on('onConnect', () => console.log('MQTT connected'));
        this.mqttClient.on('onDisconnect', () => console.log('MQTT disconnected'));
        this.mqttClient.on('onError', (err) => console.error('MQTT Error:', err));

        document.addEventListener('keydown', (e) => {
            if (e.key === 's') this.handleExpressionMessage({ expression: 'speaking', duration: 3 });
            else if (e.key === 'i' || e.key === '0') this.handleExpressionMessage({ expression: 'idle', duration: 0 });
            else if (e.key === '1') this.handleExpressionMessage({ expression: 'sad', duration: 0 });
            else if (e.key === '2') this.handleExpressionMessage({ expression: 'shock', duration: 0 });
            else if (e.key === '3') this.handleExpressionMessage({ expression: 'cry', duration: 0 });
            else if (e.key === '4') this.handleExpressionMessage({ expression: 'shy', duration: 0 });
            else if (e.key === '5') this.handleExpressionMessage({ expression: 'happier', duration: 0 });
            else if (e.key === 'd') {
                const panel = document.getElementById('debugPanel');
                if (panel) panel.classList.toggle('hidden');
            }
            else if (e.key === 't') this.toggleTracking();
            else if (e.key === 'r') this.resetHeadAngle();
            else if (e.key === 'ArrowLeft') this.panHead(-this.HEAD_PAN_STEP, 'manual_key');
            else if (e.key === 'ArrowRight') this.panHead(this.HEAD_PAN_STEP, 'manual_key');
        });
    }

    // ──────────────────────────────────────────────────────────────
    // Expression handling
    // ──────────────────────────────────────────────────────────────
    handleExpressionMessage(data) {
        const expression = data.expression || 'idle';
        const duration = parseFloat(data.duration) || 0;
        if (expression === 'speaking' && duration > 0) {
            this.startSpeaking(duration);
        } else if (expression === 'idle' || expression === 'smile') {
            this.stopSpeaking();
            this.faceRenderer.setState('idle');
        } else {
            this.stopSpeaking();
            this.faceRenderer.setState(expression);
        }
    }

    startSpeaking(duration) {
        if (this.speakingTimer) clearTimeout(this.speakingTimer);
        this.faceRenderer.startSpeaking();
        this.speakingEndTime = Date.now() + duration * 1000;
        this.speakingTimer = setTimeout(() => this.stopSpeaking(), duration * 1000);
    }

    stopSpeaking() {
        if (this.speakingTimer) { clearTimeout(this.speakingTimer); this.speakingTimer = null; }
        this.faceRenderer.stopSpeaking();
    }

    showStatusBriefly() {
        const status = document.getElementById('statusIndicator');
        status.classList.add('visible');
        setTimeout(() => status.classList.remove('visible'), 3000);
    }

    getRemainingTime() {
        return this.speakingEndTime ? Math.max(0, (this.speakingEndTime - Date.now()) / 1000) : 0;
    }

    // ──────────────────────────────────────────────────────────────
    // Face Tracking
    // ──────────────────────────────────────────────────────────────
    async initFaceTracker() {
        const videoEl = document.getElementById('webcamVideo');
        if (!videoEl) { console.warn('No webcamVideo element, face tracking disabled'); return; }

        this.faceTracker = new FaceTracker(videoEl);
        const success = await this.faceTracker.init();

        if (success) {
            console.log('Face tracking initialized');
            this.startTrackingLoop();
        } else {
            // Mouse fallback is activated inside FaceTracker; still start loop
            console.warn('Camera failed — using mouse/touch fallback');
            this.startTrackingLoop();
        }
    }

    startTrackingLoop() {
        const loop = () => {
            if (this.faceTracker && this.faceTracker.isRunning && this.trackingEnabled) {
                const gaze = this.faceTracker.getGaze();
                const now = Date.now();

                // ─── Head Pan Logic (anti-shake hysteresis) ───────────────
                const atEdge = Math.abs(gaze.x) > this.PUPIL_EDGE_THRESHOLD;

                if (atEdge) {
                    // Start or continue the hold timer
                    if (this.edgeHoldStart === null) this.edgeHoldStart = now;

                    const holdDuration = now - this.edgeHoldStart;
                    if (holdDuration >= this.EDGE_HOLD_REQUIRED &&
                        now - this.lastHeadCommandTime > this.HEAD_COMMAND_INTERVAL) {

                        const direction = gaze.x > 0 ? 1 : -1;
                        this.panHead(direction * this.HEAD_PAN_STEP, 'pupil_edge');
                        this.lastHeadCommandTime = now;
                        this.edgeHoldStart = null;  // reset after command fires
                    }
                } else {
                    this.edgeHoldStart = null;      // reset if gaze returns to safe zone
                }

                // ─── Pupil = raw gaze (no auto-compensation) ──────────────
                this.faceRenderer.setPupilOffset(gaze.x, gaze.y);

                // ─── Update debug overlay ─────────────────────────────────
                this.updateHeadControlDebug(gaze, gaze.x, atEdge, now);

                // ─── MQTT telemetry ───────────────────────────────────────
                if (now - this.lastTelemetryTime > this.TELEMETRY_INTERVAL) {
                    this.publishTrackingState(gaze);
                    this.lastTelemetryTime = now;
                }
            }
            requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
    }

    // ──────────────────────────────────────────────────────────────
    // Head Control Debug Overlay
    // ──────────────────────────────────────────────────────────────
    updateHeadControlDebug(rawGaze, compensatedX, atEdge, now) {
        // Helpers
        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

        // ── Head angle text + bar ──
        setTxt('hcHeadAngle', this.headAngle.toFixed(1) + '°');
        const barFill = document.getElementById('hcBarFill');
        if (barFill) {
            // Convert headAngle (-45..+45) → fill from center
            const pct = (this.headAngle / this.HEAD_MAX_ANGLE) * 50; // -50%..+50%
            if (pct >= 0) {
                barFill.style.left = '50%';
                barFill.style.width = pct + '%';
            } else {
                barFill.style.left = (50 + pct) + '%';
                barFill.style.width = (-pct) + '%';
            }
        }

        // ── Gaze readings ──
        setTxt('hcRawGaze', `x:${rawGaze.x.toFixed(2)} y:${rawGaze.y.toFixed(2)}`);
        setTxt('hcCompGaze', compensatedX.toFixed(2));

        // ── Edge / hold timer ──
        const edgeDot = document.getElementById('hcEdgeDot');
        if (edgeDot) edgeDot.className = 'hc-dot' + (atEdge ? ' edge' : '');

        const holdPct = this.edgeHoldStart !== null
            ? Math.min(100, ((now - this.edgeHoldStart) / this.EDGE_HOLD_REQUIRED) * 100)
            : 0;
        const holdBar = document.getElementById('hcHoldBar');
        if (holdBar) holdBar.style.width = holdPct + '%';
        setTxt('hcHoldPct', Math.round(holdPct) + '%');

        // ── Payload preview (dummy - shows what would be sent) ──
        const payload = {
            pan_deg: parseFloat(this.headAngle.toFixed(1)),
            tilt_deg: 0,
            pan_norm: parseFloat((this.headAngle / this.HEAD_MAX_ANGLE).toFixed(2)),
            trigger: atEdge && holdPct >= 100 ? 'pupil_edge' : 'idle',
            at_limit: Math.abs(this.headAngle) >= this.HEAD_MAX_ANGLE,
            timestamp_ms: Date.now()
        };
        const payloadEl = document.getElementById('hcPayload');
        if (payloadEl) payloadEl.textContent = JSON.stringify(payload, null, 2);
    }

    // ──────────────────────────────────────────────────────────────
    // Head Pan Control
    // ──────────────────────────────────────────────────────────────
    panHead(deltaDegrees, trigger = 'auto') {
        const prev = this.headAngle;
        this.headAngle = Math.max(this.HEAD_MIN_ANGLE,
            Math.min(this.HEAD_MAX_ANGLE, this.headAngle + deltaDegrees));

        if (this.headAngle === prev && deltaDegrees !== 0)
            console.log(`Head at limit (${this.headAngle}°)`);

        console.log(`Head pan: ${prev.toFixed(1)}° → ${this.headAngle.toFixed(1)}° [${trigger}]`);
        this.publishHeadControl(trigger);
    }

    resetHeadAngle() {
        this.headAngle = 0;
        this.edgeHoldStart = null;
        console.log('Head reset to center');
        this.publishHeadControl('reset');
    }

    // ──────────────────────────────────────────────────────────────
    // MQTT Publishing
    // ──────────────────────────────────────────────────────────────
    publishHeadControl(trigger = 'auto') {
        const payload = {
            pan_deg: parseFloat(this.headAngle.toFixed(2)),
            tilt_deg: 0,
            pan_norm: parseFloat((this.headAngle / this.HEAD_MAX_ANGLE).toFixed(3)),
            trigger: trigger,
            at_limit: Math.abs(this.headAngle) >= this.HEAD_MAX_ANGLE,
            timestamp_ms: Date.now()
        };
        this.mqttClient.publish(this.HEAD_CONTROL_TOPIC, payload);
        console.log('→ robot/head_control:', JSON.stringify(payload));
    }

    publishTrackingState(rawGaze) {
        const payload = {
            face_detected: this.faceTracker ? this.faceTracker.faceDetected : false,
            raw_gaze_x: parseFloat(rawGaze.x.toFixed(3)),
            raw_gaze_y: parseFloat(rawGaze.y.toFixed(3)),
            head_pan_deg: parseFloat(this.headAngle.toFixed(2)),
            head_pan_norm: parseFloat((this.headAngle / this.HEAD_MAX_ANGLE).toFixed(3)),
            pupil_at_edge: Math.abs(rawGaze.x) >= this.PUPIL_EDGE_THRESHOLD,
            edge_hold_pct: this.edgeHoldStart
                ? Math.min(100, ((Date.now() - this.edgeHoldStart) / this.EDGE_HOLD_REQUIRED) * 100)
                : 0,
            tracking_enabled: this.trackingEnabled,
            timestamp_ms: Date.now()
        };
        this.mqttClient.publish(this.TRACKING_STATE_TOPIC, payload);
    }

    // ──────────────────────────────────────────────────────────────
    // Toggle
    // ──────────────────────────────────────────────────────────────
    toggleTracking() {
        if (!this.faceTracker) { console.log('Face tracker not available'); return; }
        this.trackingEnabled = !this.trackingEnabled;
        if (this.trackingEnabled) {
            this.faceTracker.start();
            console.log('Face tracking ON');
        } else {
            this.faceTracker.stop();
            this.faceRenderer.setPupilOffset(0, 0);
            this.edgeHoldStart = null;
            console.log('Face tracking OFF');
        }
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new ExpressionApp();
});
