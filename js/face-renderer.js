/**
 * Face Renderer - Canvas-based robot face animation
 * Precisely replicates the visual style from reference images
 * Based on Pygame reference code translated to JavaScript Canvas
 */

class FaceRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');

        // Animation state
        this.state = 'idle'; // 'idle', 'speaking'
        this.speakingPhase = 0;
        this.speakingSpeed = 4; // Oscillations per second

        // Blink animation
        this.blinkProgress = 0;
        this.blinkState = 'idle'; // 'idle', 'closing', 'opening'
        this.lastBlinkTime = 0;
        this.nextBlinkDelay = this.getRandomBlinkDelay();

        // Colors (matching reference exactly)
        this.colors = {
            background: 'rgb(205, 215, 225)',   // BG_COLOR
            black: 'rgb(0, 0, 0)',
            eyeColor: 'rgb(45, 40, 90)',         // EYE_COLOR
            highlight: 'rgb(240, 245, 255)',     // HIGHLIGHT
            mouthDark: 'rgb(40, 40, 40)',        // MOUTH_DARK
            tongue: 'rgb(230, 130, 100)',        // TONGUE
            eyeTop: 'rgb(80, 70, 150)',          // EYE_TOP
            eyeBottom: 'rgb(0, 0, 0)',           // EYE_BOTTOM
        };

        // Setup canvas size
        this.resize();
        window.addEventListener('resize', () => this.resize());

        // Start animation loop
        this.lastTime = performance.now();
        this.animate();
    }

    resize() {
        this.canvas.width = window.innerWidth;
        this.canvas.height = window.innerHeight;

        // Calculate scale based on reference 800x600
        const scaleX = this.canvas.width / 800;
        const scaleY = this.canvas.height / 600;
        this.scale = Math.min(scaleX, scaleY);

        // Center offset
        this.offsetX = (this.canvas.width - 800 * this.scale) / 2;
        this.offsetY = (this.canvas.height - 600 * this.scale) / 2;
    }

    getRandomBlinkDelay() {
        return 2000 + Math.random() * 4000;
    }

    animate(currentTime = performance.now()) {
        const deltaTime = (currentTime - this.lastTime) / 1000;
        this.lastTime = currentTime;

        // Update animations
        this.updateBlink(currentTime);
        this.updateSpeaking(deltaTime);

        // Clear and draw
        this.clear();
        this.drawFace();

        requestAnimationFrame((time) => this.animate(time));
    }

    updateBlink(currentTime) {
        const blinkSpeed = 0.08;

        if (this.blinkState === 'idle') {
            if (currentTime - this.lastBlinkTime > this.nextBlinkDelay) {
                this.blinkState = 'closing';
                this.blinkProgress = 0;
            }
        } else if (this.blinkState === 'closing') {
            this.blinkProgress += blinkSpeed;
            if (this.blinkProgress >= 1.0) {
                this.blinkProgress = 1.0;
                this.blinkState = 'opening';
            }
        } else if (this.blinkState === 'opening') {
            this.blinkProgress -= blinkSpeed;
            if (this.blinkProgress <= 0) {
                this.blinkProgress = 0;
                this.blinkState = 'idle';
                this.lastBlinkTime = currentTime;
                this.nextBlinkDelay = this.getRandomBlinkDelay();
            }
        }
    }

    updateSpeaking(deltaTime) {
        if (this.state === 'speaking') {
            this.speakingPhase += deltaTime * this.speakingSpeed * Math.PI * 2;
        }
    }

    clear() {
        this.ctx.fillStyle = this.colors.background;
        this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    // Transform coordinates from 800x600 reference to actual canvas
    tx(x) { return this.offsetX + x * this.scale; }
    ty(y) { return this.offsetY + y * this.scale; }
    ts(size) { return size * this.scale; }

    drawFace() {
        const ctx = this.ctx;
        const centerX = 400; // Reference center
        const eyeY = 220;
        const eyeWidth = 110;
        const eyeHeight = 150;
        const distFromCenter = 140;

        // Eye rectangles (reference coordinates)
        const leftEye = {
            x: centerX - distFromCenter - eyeWidth,
            y: eyeY,
            width: eyeWidth,
            height: eyeHeight,
            centerX: centerX - distFromCenter - eyeWidth / 2,
            centerY: eyeY + eyeHeight / 2
        };

        const rightEye = {
            x: centerX + distFromCenter,
            y: eyeY,
            width: eyeWidth,
            height: eyeHeight,
            centerX: centerX + distFromCenter + eyeWidth / 2,
            centerY: eyeY + eyeHeight / 2
        };

        // Draw cables/wires
        this.drawCables(leftEye, rightEye, centerX);

        // Draw eyes
        this.drawEyeGradient(leftEye);
        this.drawEyeGradient(rightEye);

        // Draw eyelids for blink
        this.drawEyelid(leftEye);
        this.drawEyelid(rightEye);

        // Draw mouth based on state
        if (this.state === 'speaking') {
            this.drawSpeakingMouth(centerX);
        } else {
            this.drawHappyMouth(centerX);
        }
    }

    drawCables(leftEye, rightEye, centerX) {
        const ctx = this.ctx;
        const elbowY = leftEye.y - 50;

        ctx.strokeStyle = this.colors.black;
        ctx.lineWidth = this.ts(4);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Left cable (from top-left corner)
        ctx.beginPath();
        ctx.moveTo(this.tx(-20), this.ty(60));
        ctx.lineTo(this.tx(leftEye.centerX), this.ty(elbowY));
        ctx.lineTo(this.tx(leftEye.centerX), this.ty(leftEye.y));
        ctx.stroke();

        // Right cable (from top-right corner)
        ctx.beginPath();
        ctx.moveTo(this.tx(820), this.ty(60));
        ctx.lineTo(this.tx(rightEye.centerX), this.ty(elbowY));
        ctx.lineTo(this.tx(rightEye.centerX), this.ty(rightEye.y));
        ctx.stroke();

        // Center V-shape cable connecting eyes
        ctx.beginPath();
        ctx.moveTo(this.tx(leftEye.x + leftEye.width - 10), this.ty(leftEye.centerY));
        ctx.lineTo(this.tx(centerX), this.ty(leftEye.centerY + 40));
        ctx.lineTo(this.tx(rightEye.x + 10), this.ty(rightEye.centerY));
        ctx.stroke();
    }

    drawEyeGradient(eye) {
        const ctx = this.ctx;

        // Black outline
        ctx.fillStyle = this.colors.black;
        ctx.beginPath();
        ctx.ellipse(
            this.tx(eye.centerX),
            this.ty(eye.centerY),
            this.ts(eye.width / 2 + 4),
            this.ts(eye.height / 2 + 4),
            0, 0, Math.PI * 2
        );
        ctx.fill();

        // Create gradient for eye
        const gradient = ctx.createLinearGradient(
            this.tx(eye.x),
            this.ty(eye.y),
            this.tx(eye.x),
            this.ty(eye.y + eye.height)
        );
        gradient.addColorStop(0, this.colors.eyeTop);
        gradient.addColorStop(1, this.colors.eyeBottom);

        // Eye fill with gradient
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.ellipse(
            this.tx(eye.centerX),
            this.ty(eye.centerY),
            this.ts(eye.width / 2),
            this.ts(eye.height / 2),
            0, 0, Math.PI * 2
        );
        ctx.fill();

        // Large highlight (crescent shape)
        const glintX = eye.x + 35;
        const glintY = eye.y + 40;

        ctx.fillStyle = this.colors.highlight;
        ctx.beginPath();
        ctx.arc(this.tx(glintX), this.ty(glintY), this.ts(22), 0, Math.PI * 2);
        ctx.fill();

        // Inner shadow of highlight
        ctx.fillStyle = this.colors.eyeTop;
        ctx.beginPath();
        ctx.arc(this.tx(glintX + 10), this.ty(glintY + 10), this.ts(10), 0, Math.PI * 2);
        ctx.fill();

        // Small highlight dot
        ctx.fillStyle = this.colors.highlight;
        ctx.beginPath();
        ctx.arc(this.tx(glintX - 5), this.ty(glintY + 45), this.ts(6), 0, Math.PI * 2);
        ctx.fill();
    }

    drawEyelid(eye) {
        if (this.blinkProgress <= 0) return;

        const ctx = this.ctx;
        const lidHeight = eye.height * this.blinkProgress;

        // Cover with background color
        ctx.fillStyle = this.colors.background;
        ctx.fillRect(
            this.tx(eye.x - 5),
            this.ty(eye.y - 5),
            this.ts(eye.width + 10),
            this.ts(lidHeight + 5)
        );

        // Eyelid line
        const lineY = eye.y + lidHeight;
        ctx.strokeStyle = this.colors.black;
        ctx.lineWidth = this.ts(6);
        ctx.beginPath();
        ctx.moveTo(this.tx(eye.x - 5), this.ty(Math.min(lineY, eye.y + eye.height)));
        ctx.lineTo(this.tx(eye.x + eye.width + 5), this.ty(Math.min(lineY, eye.y + eye.height)));
        ctx.stroke();
    }

    drawHappyMouth(centerX) {
        const ctx = this.ctx;

        // Mouth configuration
        const mouthW = 220;
        const mouthTopY = 420;
        const curveTopSag = 20;
        const curveBottomDepth = 100;
        const steps = 60;

        // Generate mouth points
        const mouthPoints = [];

        // Top curve
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const px = (centerX - mouthW / 2) + (t * mouthW);
            const py = mouthTopY + (curveTopSag * 4 * t * (1 - t));
            mouthPoints.push({ x: px, y: py });
        }

        // Bottom curve (ellipse formula for rounder shape)
        const bottomPoints = [];
        const a = mouthW / 2;
        const b = curveBottomDepth;

        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const px = (centerX - mouthW / 2) + (t * mouthW);
            const dx = px - centerX;
            const insideSqrt = Math.max(0, 1 - Math.pow(dx / a, 2));
            const offsetY = b * Math.sqrt(insideSqrt);
            const py = mouthTopY + offsetY;
            bottomPoints.push({ x: px, y: py });
        }

        bottomPoints.reverse();
        mouthPoints.push(...bottomPoints);

        // Draw mouth fill
        ctx.fillStyle = this.colors.mouthDark;
        ctx.beginPath();
        ctx.moveTo(this.tx(mouthPoints[0].x), this.ty(mouthPoints[0].y));
        for (let i = 1; i < mouthPoints.length; i++) {
            ctx.lineTo(this.tx(mouthPoints[i].x), this.ty(mouthPoints[i].y));
        }
        ctx.closePath();
        ctx.fill();

        // Draw tongue (ellipse inside mouth) - smaller to stay inside
        ctx.fillStyle = this.colors.tongue;
        const tongueX = centerX;
        const tongueY = mouthTopY + 60;  // Moved up slightly
        const tongueW = (mouthW - 80) / 2;  // Smaller width
        const tongueH = 40;  // Smaller height

        ctx.beginPath();
        ctx.ellipse(
            this.tx(tongueX),
            this.ty(tongueY),
            this.ts(tongueW),
            this.ts(tongueH),
            0, 0, Math.PI * 2
        );
        ctx.fill();

        // Draw mouth outline
        ctx.strokeStyle = this.colors.black;
        ctx.lineWidth = this.ts(8);
        ctx.beginPath();
        ctx.moveTo(this.tx(mouthPoints[0].x), this.ty(mouthPoints[0].y));
        for (let i = 1; i < mouthPoints.length; i++) {
            ctx.lineTo(this.tx(mouthPoints[i].x), this.ty(mouthPoints[i].y));
        }
        ctx.closePath();
        ctx.stroke();
    }

    drawSpeakingMouth(centerX) {
        const ctx = this.ctx;

        // Calculate mouth openness based on speaking phase
        const openness = 0.5 + 0.5 * Math.sin(this.speakingPhase);

        // Mouth dimensions - interpolate between open and closed
        // Position matches idle mouth (around 450-470 center)
        const mouthTopY = 460;
        const mouthW = 120 + openness * 30; // 120-150 (smaller)
        const mouthH = 50 + openness * 60;   // 50-110 (smaller)

        // Draw mouth (oval shape)
        // Black outline
        ctx.fillStyle = this.colors.black;
        ctx.beginPath();
        ctx.ellipse(
            this.tx(centerX),
            this.ty(mouthTopY),
            this.ts(mouthW / 2 + 4),
            this.ts(mouthH / 2 + 4),
            0, 0, Math.PI * 2
        );
        ctx.fill();

        // Dark mouth fill
        ctx.fillStyle = this.colors.mouthDark;
        ctx.beginPath();
        ctx.ellipse(
            this.tx(centerX),
            this.ty(mouthTopY),
            this.ts(mouthW / 2),
            this.ts(mouthH / 2),
            0, 0, Math.PI * 2
        );
        ctx.fill();

        // Tongue (bottom half of mouth)
        ctx.fillStyle = this.colors.tongue;
        ctx.beginPath();
        ctx.ellipse(
            this.tx(centerX),
            this.ty(mouthTopY + mouthH * 0.15),
            this.ts(mouthW * 0.4),
            this.ts(mouthH * 0.35),
            0, 0, Math.PI  // Only bottom half
        );
        ctx.fill();
    }

    // Public methods
    startSpeaking() {
        this.state = 'speaking';
        this.speakingPhase = 0;
        console.log('Started speaking animation');
    }

    stopSpeaking() {
        this.state = 'idle';
        console.log('Stopped speaking, returning to idle');
    }

    setState(state) {
        if (state === 'speaking') {
            this.startSpeaking();
        } else {
            this.stopSpeaking();
        }
    }
}

window.FaceRenderer = FaceRenderer;
