/**
 * Main Application - Integrates MQTT client with Face Renderer
 * Handles expression state management and timing
 */

class ExpressionApp {
    constructor() {
        // Initialize face renderer
        this.canvas = document.getElementById('faceCanvas');
        this.faceRenderer = new FaceRenderer(this.canvas);

        // Speaking timer
        this.speakingTimer = null;
        this.speakingEndTime = null;

        // Get MQTT configuration from URL params or use defaults
        const urlParams = new URLSearchParams(window.location.search);

        // Initialize MQTT client
        this.mqttClient = new MQTTClient({
            host: urlParams.get('mqtt_host') || 'localhost',
            port: parseInt(urlParams.get('mqtt_port')) || 9001,
            topic: urlParams.get('mqtt_topic') || 'robot/expression'
        });

        // Setup event handlers
        this.setupEventHandlers();

        // Connect to MQTT
        this.mqttClient.connect();

        // Show status indicator briefly on load
        this.showStatusBriefly();

        console.log('Expression App initialized');
    }

    setupEventHandlers() {
        // Handle incoming MQTT messages
        this.mqttClient.on('onMessage', (message) => {
            this.handleExpressionMessage(message.data);
        });

        // Handle connection events
        this.mqttClient.on('onConnect', () => {
            console.log('Connected to MQTT broker');
        });

        this.mqttClient.on('onDisconnect', () => {
            console.log('Disconnected from MQTT broker');
        });

        this.mqttClient.on('onError', (error) => {
            console.error('MQTT Error:', error);
        });

        // Keyboard shortcuts for testing
        document.addEventListener('keydown', (e) => {
            if (e.key === 's') {
                // Test speaking for 3 seconds
                this.handleExpressionMessage({ expression: 'speaking', duration: 3 });
            } else if (e.key === 'i') {
                // Switch to idle
                this.handleExpressionMessage({ expression: 'idle', duration: 0 });
            } else if (e.key === 'd') {
                // Toggle debug status visibility
                const status = document.getElementById('statusIndicator');
                status.classList.toggle('visible');
            }
        });
    }

    handleExpressionMessage(data) {
        console.log('Processing expression:', data);

        const expression = data.expression || 'idle';
        const duration = parseFloat(data.duration) || 0;

        if (expression === 'speaking' && duration > 0) {
            this.startSpeaking(duration);
        } else if (expression === 'idle' || expression === 'smile') {
            this.stopSpeaking();
        }
    }

    startSpeaking(duration) {
        console.log(`Starting speaking animation for ${duration} seconds`);

        // Clear any existing timer
        if (this.speakingTimer) {
            clearTimeout(this.speakingTimer);
        }

        // Start speaking animation
        this.faceRenderer.startSpeaking();

        // Set timer to stop speaking
        this.speakingEndTime = Date.now() + (duration * 1000);
        this.speakingTimer = setTimeout(() => {
            this.stopSpeaking();
        }, duration * 1000);
    }

    stopSpeaking() {
        console.log('Stopping speaking animation');

        // Clear timer
        if (this.speakingTimer) {
            clearTimeout(this.speakingTimer);
            this.speakingTimer = null;
        }

        // Stop speaking animation
        this.faceRenderer.stopSpeaking();
    }

    showStatusBriefly() {
        const status = document.getElementById('statusIndicator');
        status.classList.add('visible');

        setTimeout(() => {
            status.classList.remove('visible');
        }, 3000);
    }

    // Get remaining speaking time
    getRemainingTime() {
        if (this.speakingEndTime) {
            const remaining = (this.speakingEndTime - Date.now()) / 1000;
            return Math.max(0, remaining);
        }
        return 0;
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new ExpressionApp();
});
