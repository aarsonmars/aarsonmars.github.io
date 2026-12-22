class Car {
    constructor(x, y, angle, options = {}) {
        this.x = x;
        this.y = y;
        this.angle = angle;
        const carDefaults = (window.AIRacingConfig && window.AIRacingConfig.car) || {};

        this.length = options.length ?? carDefaults.length ?? 30;
        this.width = options.width ?? carDefaults.width ?? 15;

        // Physics properties
        this.speed = 0;
        this.acceleration = 0;
        this.accelerationRate = carDefaults.acceleration ?? 0.16;
        this.maxSpeed = carDefaults.maxSpeed ?? 4.0;
        this.friction = carDefaults.friction ?? 0.96;
        this.turnSpeed = carDefaults.turnSpeed ?? 0.075;
        this.speedToKmhFactor = carDefaults.speedToKmhFactor ?? 19;

        // Visual feedback state
        this.lastSteering = 0;
        this.lastThrottle = 0;
        this.trail = [];
        this.exhaustParticles = [];

        // Car state
        this.crashed = false;
        this.currentCheckpoint = 0;
        this.checkpointsPassed = 0;
        this.lapsCompleted = 0;
        this.lapTime = 0;
        this.bestLapTime = null;
        this.lapStartTime = Date.now();
        this.isGhost = options.isGhost ?? false;

        this.sensor = new Sensor(this);

        // AI state
        this.isAutonomous = options.autonomous ?? false;
        this.brain = options.brain || null;
        this.aiControl = { forward: false, backward: false, left: false, right: false };
        this.lastSensorInputs = [];
        this.lastOutputs = [];

        // Metrics
        this.distanceTravelled = 0;
        this.framesAlive = 0;
        this.fitness = 0;
    }

    update(controls, track) {
        if (this.crashed) return;

        // Reuse sensors computed at end of previous step (sample once before moving if empty)
        if (!this.sensor.readings || this.sensor.readings.length === 0) {
            this.sensor.update(track);
        }
        const sensorInputs = this.sensor.getInputs();
        this.lastSensorInputs = sensorInputs.slice();

        const prevX = this.x;
        const prevY = this.y;

        let controlState = controls;
        if (this.isAutonomous && this.#hasUsableBrain()) {
            controlState = this.#decideAutonomousControls(sensorInputs);
        }
        controlState = controlState || { forward: false, backward: false, left: false, right: false };

        const throttleInput = controlState.throttle ?? (controlState.forward ? 1 : controlState.backward ? -1 : 0);
        const steeringInput = controlState.steering ?? ((controlState.right ? 1 : 0) - (controlState.left ? 1 : 0));

        const clampedThrottle = Math.max(-1, Math.min(1, throttleInput));
        const clampedSteering = Math.max(-1, Math.min(1, steeringInput));
        this.lastThrottle = clampedThrottle;
        this.lastSteering = clampedSteering;

        this.acceleration = clampedThrottle * this.accelerationRate;
        if (Math.abs(this.acceleration) < 0.01) {
            this.acceleration = 0;
        }

        this.speed += this.acceleration;
        this.speed *= this.friction;
        if (Math.abs(this.speed) < 0.02) {
            this.speed = 0;
        }
        this.speed = Math.max(-this.maxSpeed / 2, Math.min(this.maxSpeed, this.speed));

        // Realistic speed-dependent steering
        if (Math.abs(this.speed) > 0.1 && Math.abs(clampedSteering) > 0.01) {
            const steerScale = Math.min(1, Math.abs(this.speed) / (this.maxSpeed * 0.45));
            const dir = this.speed >= 0 ? 1 : -1;
            this.angle += this.turnSpeed * clampedSteering * steerScale * dir;
        }

        this.x += Math.cos(this.angle) * this.speed;
        this.y += Math.sin(this.angle) * this.speed;
        this.distanceTravelled += Math.hypot(this.x - prevX, this.y - prevY);
        this.framesAlive += 1;

        // Compact fading racing-line trail
        if (Math.abs(this.speed) > 0.5 && (this.framesAlive % 2 === 0)) {
            this.trail.push({ x: this.x, y: this.y });
            if (this.trail.length > 34) {
                this.trail.shift();
            }
        }

        if (clampedThrottle > 0.2 && Math.abs(this.speed) > 2.2) {
            this.addExhaustParticle();
        }
        this.updateParticles();

        if (!this.isOnTrack(track)) {
            this.crashed = true;
            this.speed = 0;
            this.sensor.enabled = false;
            this.sensor.rays = [];
            this.sensor.readings = [];
        } else {
            this.sensor.enabled = true;
            this.sensor.update(track);
        }

        const isActive = Math.abs(this.speed) > 0.01 ||
            (controls && (controls.forward || controls.backward || controls.left || controls.right));
        if (isActive) {
            this.lapTime = (Date.now() - this.lapStartTime) / 1000;
        }
    }

    isOnTrack(track) {
        if (!track.isPointOnTrack(this.x, this.y)) return false;
        const cos = Math.cos(this.angle);
        const sin = Math.sin(this.angle);
        const hx = this.length * 0.40;
        const hy = this.width * 0.36;
        const offsets = [[hx, hy], [hx, -hy], [-hx, hy], [-hx, -hy]];
        for (let i = 0; i < offsets.length; i++) {
            const ox = offsets[i][0];
            const oy = offsets[i][1];
            if (!track.isPointOnTrack(this.x + ox * cos - oy * sin, this.y + ox * sin + oy * cos)) {
                return false;
            }
        }
        return true;
    }

    addExhaustParticle() {
        const rearOffset = -this.length / 2;
        const exhaustAngle = this.angle + Math.PI;
        const perpAngle = this.angle + Math.PI / 2;

        for (const side of [-1, 1]) {
            const lateral = side * (this.width * 0.26);
            this.exhaustParticles.push({
                x: this.x + Math.cos(this.angle) * rearOffset + Math.cos(perpAngle) * lateral,
                y: this.y + Math.sin(this.angle) * rearOffset + Math.sin(perpAngle) * lateral,
                vx: Math.cos(exhaustAngle) * (1.4 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.5,
                vy: Math.sin(exhaustAngle) * (1.4 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.5,
                life: 14,
                maxLife: 14
            });
        }

        while (this.exhaustParticles.length > 36) {
            this.exhaustParticles.shift();
        }
    }

    updateParticles() {
        for (let i = this.exhaustParticles.length - 1; i >= 0; i--) {
            const p = this.exhaustParticles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.life--;
            if (p.life <= 0) {
                this.exhaustParticles.splice(i, 1);
            }
        }
    }

    drawTrail(ctx, colorRgb) {
        if (this.trail.length < 2) return;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 1; i < this.trail.length; i++) {
            const alpha = (i / this.trail.length) * 0.42;
            ctx.strokeStyle = `rgba(${colorRgb}, ${alpha})`;
            ctx.lineWidth = 1.5 + (i / this.trail.length) * 2.2;
            ctx.beginPath();
            ctx.moveTo(this.trail[i - 1].x, this.trail[i - 1].y);
            ctx.lineTo(this.trail[i].x, this.trail[i].y);
            ctx.stroke();
        }
        ctx.restore();
    }

    draw(ctx, options = {}) {
        const {
            mode = options.isGhost ? 'ghost' : options.isLeader ? 'leader' : 'full',
            fitness = 0,
            showTrail = (mode === 'full' || mode === 'leader')
        } = options;

        if (!this.crashed && showTrail) {
            if (mode === 'leader') {
                this.drawTrail(ctx, '250, 204, 21');
            } else if (mode === 'full') {
                this.drawTrail(ctx, '255, 107, 53');
            }
        }

        if (!this.crashed && mode !== 'ghost' && mode !== 'contender' && this.exhaustParticles.length > 0) {
            this.drawParticles(ctx);
        }

        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);

        if (!this.crashed) {
            switch (mode) {
                case 'leader':
                    this.#drawCarBody(ctx, { variant: 'leader' });
                    break;
                case 'contender':
                    this.#drawCarBody(ctx, { variant: 'contender' });
                    break;
                case 'ghost':
                    this.#drawCarBody(ctx, { variant: 'ghost' });
                    break;
                case 'triangle':
                    this.#drawAsTriangle(ctx, fitness);
                    break;
                case 'full':
                default:
                    this.#drawCarBody(ctx, { variant: 'player' });
                    break;
            }
        }

        ctx.restore();
    }

    #drawAsTriangle(ctx, fitness) {
        const hl = this.length * 0.34;
        const hw = this.width * 0.42;
        const hue = 12 + Math.max(0, Math.min(1, fitness)) * 128; // coral -> amber -> emerald
        ctx.fillStyle = `hsla(${hue}, 82%, 56%, 0.85)`;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
        ctx.lineWidth = 1;

        ctx.beginPath();
        ctx.moveTo(hl, 0);
        ctx.lineTo(-hl, -hw);
        ctx.lineTo(-hl * 0.55, 0);
        ctx.lineTo(-hl, hw);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    }

    #drawCarBody(ctx, { variant = 'player' }) {
        const hl = this.length / 2;
        const hw = this.width / 2;
        const isGhost = variant === 'ghost';
        const isLeader = variant === 'leader';
        const isContender = variant === 'contender';

        // Distinct, high-contrast color schemes against dark slate asphalt
        const palette = {
            player:    { body1: '#e11d48', body2: '#ff5a36', body3: '#ff9248', stroke: '#fff7ed', wing: '#111827', stripe: '#ffffff', halo: null },
            leader:    { body1: '#ca8a04', body2: '#facc15', body3: '#fef08a', stroke: '#fefce8', wing: '#18181b', stripe: '#0f172a', halo: 'rgba(250, 204, 21, 0.34)' },
            contender: { body1: '#0284c7', body2: '#38bdf8', body3: '#bae6fd', stroke: '#e0f2fe', wing: '#0f172a', stripe: '#f8fafc', halo: null },
            ghost:     { body1: '#cbd5e1', body2: '#e2e8f0', body3: '#f8fafc', stroke: '#ffffff', wing: '#94a3b8', stripe: '#94a3b8', halo: null }
        }[variant];

        if (isGhost) {
            ctx.globalAlpha = 0.36;
        }

        // Leader target halo ring so eyes lock on instantly among the population
        if (palette.halo) {
            ctx.save();
            ctx.strokeStyle = palette.halo;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.ellipse(0, 0, hl + 9, hw + 7, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        // Soft headlight cones projecting ahead (player & leader only)
        if (!isGhost && !isContender && this.speed > 0.2) {
            const beam = ctx.createLinearGradient(hl, 0, hl + 48, 0);
            beam.addColorStop(0, isLeader ? 'rgba(254, 240, 138, 0.30)' : 'rgba(255, 247, 237, 0.26)');
            beam.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = beam;
            ctx.beginPath();
            ctx.moveTo(hl - 2, -hw + 2);
            ctx.lineTo(hl + 48, -hw - 12);
            ctx.lineTo(hl + 48, hw + 12);
            ctx.lineTo(hl - 2, hw - 2);
            ctx.closePath();
            ctx.fill();
        }

        // Contact drop shadow beneath car
        if (!isGhost) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
            ctx.beginPath();
            ctx.roundRect(-hl - 1, -hw + 1, this.length + 2, this.width + 1, 4);
            ctx.fill();
        }

        // Four open-wheel / wide motorsport slick tires (front pair subtly pivots with steering)
        const wheelColor = isGhost ? '#64748b' : '#090b10';
        const wheelHighlight = isGhost ? '#94a3b8' : '#334155';
        const steerAngle = this.lastSteering * 0.35;

        // Rear slicks
        for (const side of [-1, 1]) {
            const wy = side * (hw - 0.5);
            ctx.fillStyle = wheelColor;
            ctx.fillRect(-hl + 2, wy - 2.3, 8, 4.6);
            ctx.fillStyle = wheelHighlight;
            ctx.fillRect(-hl + 4, wy - 1.2, 4, 1.4);
        }
        // Front steerable wheels
        for (const side of [-1, 1]) {
            ctx.save();
            ctx.translate(hl - 6.5, side * (hw - 0.8));
            ctx.rotate(steerAngle);
            ctx.fillStyle = wheelColor;
            ctx.fillRect(-3.6, -2.0, 7.2, 4.0);
            ctx.fillStyle = wheelHighlight;
            ctx.fillRect(-1.5, -1.0, 3.0, 1.2);
            ctx.restore();
        }

        // Rear aerodynamic wing
        ctx.fillStyle = palette.wing;
        ctx.fillRect(-hl - 2, -hw - 0.5, 4.5, this.width + 1);
        ctx.fillStyle = palette.body2;
        ctx.fillRect(-hl - 2, -hw - 1.2, 4.5, 1.6);
        ctx.fillRect(-hl - 2, hw - 0.4, 4.5, 1.6);

        // Front aerodynamic wing
        ctx.fillStyle = palette.wing;
        ctx.fillRect(hl - 3.5, -hw - 0.5, 3.5, this.width + 1);
        ctx.fillStyle = palette.body3;
        ctx.fillRect(hl - 1.5, -hw - 0.5, 1.5, this.width + 1);

        // Sculpted formula/GT chassis body
        const grad = ctx.createLinearGradient(-hl, 0, hl, 0);
        grad.addColorStop(0, palette.body1);
        grad.addColorStop(0.55, palette.body2);
        grad.addColorStop(1, palette.body3);
        ctx.fillStyle = grad;

        ctx.beginPath();
        ctx.moveTo(hl, 0);
        ctx.lineTo(hl - 5, -hw * 0.46);
        ctx.lineTo(hl - 11, -hw * 0.72);
        ctx.lineTo(-hl + 7, -hw * 0.80);
        ctx.lineTo(-hl + 1, -hw * 0.56);
        ctx.lineTo(-hl + 1, hw * 0.56);
        ctx.lineTo(-hl + 7, hw * 0.80);
        ctx.lineTo(hl - 11, hw * 0.72);
        ctx.lineTo(hl - 5, hw * 0.46);
        ctx.closePath();
        ctx.fill();

        // Crisp high-visibility rim outline (makes car unmistakable at speed!)
        ctx.strokeStyle = palette.stroke;
        ctx.lineWidth = isGhost ? 1.1 : 1.0;
        if (isGhost) {
            ctx.setLineDash([3, 2]);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Center racing stripe
        ctx.fillStyle = palette.stripe;
        ctx.fillRect(-hl + 5, -1.2, this.length - 12, 2.4);

        // Glossy dark cockpit canopy
        ctx.fillStyle = isGhost ? '#475569' : '#090d16';
        ctx.beginPath();
        ctx.ellipse(-1, 0, this.length * 0.19, this.width * 0.25, 0, 0, Math.PI * 2);
        ctx.fill();

        // Canopy specular reflection
        if (!isGhost) {
            ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
            ctx.beginPath();
            ctx.ellipse(0.5, -1.1, this.length * 0.10, this.width * 0.08, -0.2, 0, Math.PI * 2);
            ctx.fill();
        }

        // Headlights
        ctx.fillStyle = isGhost ? '#f1f5f9' : '#fef9c3';
        ctx.beginPath();
        ctx.arc(hl - 4.2, -hw * 0.34, 1.4, 0, Math.PI * 2);
        ctx.arc(hl - 4.2, hw * 0.34, 1.4, 0, Math.PI * 2);
        ctx.fill();

        // Taillights / active brake glow
        const braking = this.lastThrottle < -0.1;
        ctx.fillStyle = braking ? '#ff2a55' : (isGhost ? '#cbd5e1' : '#991b1b');
        if (braking && !isGhost) {
            ctx.shadowColor = '#ff2a55';
            ctx.shadowBlur = 8;
        }
        ctx.fillRect(-hl + 1.2, -hw * 0.45, 1.8, 2.4);
        ctx.fillRect(-hl + 1.2, hw * 0.45 - 2.4, 1.8, 2.4);
        ctx.shadowBlur = 0;
    }

    drawParticles(ctx) {
        ctx.save();
        for (let i = 0; i < this.exhaustParticles.length; i++) {
            const p = this.exhaustParticles[i];
            const alpha = p.life / p.maxLife;
            const size = 1.4 + (1 - alpha) * 2.6;
            ctx.fillStyle = alpha > 0.65
                ? `rgba(251, 146, 60, ${alpha * 0.48})`
                : `rgba(148, 163, 184, ${alpha * 0.25})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    reset(x, y, angle) {
        this.x = x;
        this.y = y;
        this.angle = angle;
        this.speed = 0;
        this.acceleration = 0;
        this.lastSteering = 0;
        this.lastThrottle = 0;
        this.crashed = false;
        this.currentCheckpoint = 0;
        this.checkpointsPassed = 0;
        this.lapsCompleted = 0;
        this.lapTime = 0;
        this.lapStartTime = Date.now();
        this.exhaustParticles = [];
        this.trail = [];
        this.sensor.enabled = true;
        this.sensor.rays = [];
        this.sensor.readings = [];
        this.aiControl = { forward: false, backward: false, left: false, right: false };
        this.lastSensorInputs = [];
        this.lastOutputs = [];
        this.distanceTravelled = 0;
        this.framesAlive = 0;
        this.fitness = 0;
    }

    getSpeed() {
        return Math.abs(this.speed);
    }

    getSpeedKmh() {
        return Math.round(Math.abs(this.speed) * this.speedToKmhFactor);
    }

    getNormalizedSpeed() {
        if (!this.maxSpeed) return 0;
        return Math.max(-1, Math.min(1, this.speed / this.maxSpeed));
    }

    enableAutonomous(brain) {
        if (brain && typeof brain.feedForward === 'function') {
            this.brain = brain;
        }
        this.isAutonomous = true;
    }

    disableAutonomous() {
        this.isAutonomous = false;
        this.aiControl = { forward: false, backward: false, left: false, right: false };
    }

    #decideAutonomousControls(sensorInputs) {
        const inputs = sensorInputs.slice();
        inputs.push(this.getNormalizedSpeed());

        const outputs = this.brain.feedForward(inputs) || [];
        const throttle = outputs[0] ?? 0;
        const steering = outputs[1] ?? 0;

        this.lastOutputs = outputs.slice();

        const control = {
            forward: throttle > 0.1,
            backward: throttle < -0.15,
            left: steering < -0.12,
            right: steering > 0.12,
            throttle,
            steering
        };

        this.aiControl = control;
        return control;
    }

    #hasUsableBrain() {
        return !!(this.brain && typeof this.brain.feedForward === 'function');
    }

    getSensorInputs() {
        return this.lastSensorInputs.slice();
    }
}
