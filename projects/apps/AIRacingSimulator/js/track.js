class Track {
    constructor(canvas, trackName = 'oval') {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.currentTrackName = trackName;
        this.width = canvas.clientWidth || canvas.width || 800;
        this.height = canvas.clientHeight || canvas.height || 500;
        this.staticCanvas = document.createElement('canvas');
        this.staticCtx = this.staticCanvas.getContext('2d');
        this.staticDpr = 1;

        this.config = window.AIRacingConfig || {};
        this.loadTrack(trackName);
    }

    resize(width, height) {
        const nextW = Math.max(100, Math.round(width));
        const nextH = Math.max(100, Math.round(height));
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (nextW === this.width && nextH === this.height && nextDpr === this.staticDpr) {
            return;
        }
        this.width = nextW;
        this.height = nextH;
        this.loadTrack(this.currentTrackName);
    }

    loadTrack(trackName) {
        this.trackConfig = this.config.getTrackConfig
            ? this.config.getTrackConfig(trackName)
            : this.config.track || {};

        const minDim = Math.min(this.width, this.height);
        const minLaneWidth = this.trackConfig.minLaneWidth ?? 22;
        const laneFactor = this.trackConfig.laneWidthFactor ?? 0.044;
        this.trackWidth = Math.max(minLaneWidth, minDim * laneFactor);
        this.runoffExtra = this.trackConfig.runOffExtra ?? 16;
        this.curbExtra = this.trackConfig.curbExtra ?? 6;
        this.marginFactor = this.trackConfig.marginFactor ?? 0.11;
        this.subdivisions = Math.max(1, this.trackConfig.subdivisions ?? 20);

        this.checkpoints = [];
        this.trackPoints = this.createRaceTrack();
        this.generateCheckpoints();
        this.buildSpatialIndex();
        this.currentTrackName = trackName;
        this.renderStaticCache();
    }

    createRaceTrack() {
        const basePath = Array.isArray(this.trackConfig.basePath) && this.trackConfig.basePath.length >= 4
            ? this.trackConfig.basePath
            : this.defaultBasePath();

        const scaledPoints = this.mapNormalizedPoints(basePath);
        const smoothedPoints = this.catmullRomSpline(scaledPoints, this.subdivisions);

        return this.repositionStartOnStraight(smoothedPoints);
    }

    defaultBasePath() {
        return [
            { x: 0.24, y: 0.08 }, { x: 0.50, y: 0.06 }, { x: 0.76, y: 0.08 },
            { x: 0.96, y: 0.30 }, { x: 0.96, y: 0.70 },
            { x: 0.76, y: 0.92 }, { x: 0.50, y: 0.94 }, { x: 0.24, y: 0.92 },
            { x: 0.04, y: 0.70 }, { x: 0.04, y: 0.30 }
        ];
    }

    mapNormalizedPoints(points) {
        const width = this.width;
        const height = this.height;
        const minDim = Math.min(width, height);
        const margin = Math.max(this.trackWidth * 1.9, minDim * this.marginFactor);

        return points.map(pt => ({
            x: margin + pt.x * (width - margin * 2),
            y: margin + pt.y * (height - margin * 2)
        }));
    }

    catmullRom(p0, p1, p2, p3, t) {
        const t2 = t * t;
        const t3 = t2 * t;

        return {
            x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
            y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
        };
    }

    catmullRomSpline(points, subdivisions) {
        const count = points.length;
        const samples = [];
        if (!count) return samples;

        samples.push(points[0]);
        for (let i = 0; i < count; i++) {
            const p0 = points[(i - 1 + count) % count];
            const p1 = points[i];
            const p2 = points[(i + 1) % count];
            const p3 = points[(i + 2) % count];

            for (let j = 1; j <= subdivisions; j++) {
                samples.push(this.catmullRom(p0, p1, p2, p3, j / subdivisions));
            }
        }
        return samples;
    }

    repositionStartOnStraight(points) {
        const len = points.length;
        let bestIndex = 0;
        let bestScore = -Infinity;

        for (let i = 0; i < len; i++) {
            const prev = points[(i - 1 + len) % len];
            const current = points[i];
            const next = points[(i + 1) % len];

            const v1x = current.x - prev.x;
            const v1y = current.y - prev.y;
            const v2x = next.x - current.x;
            const v2y = next.y - current.y;

            const len1 = Math.hypot(v1x, v1y);
            const len2 = Math.hypot(v2x, v2y);
            if (len1 < 1e-3 || len2 < 1e-3) continue;

            const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
            const heading = Math.atan2(v2y, v2x);
            const straightness = Math.max(-1, Math.min(1, dot));
            const lengthBonus = (len1 + len2) * 0.0025;
            const horizontalBonus = 1 - Math.min(1, Math.abs(Math.sin(heading)));
            const forwardBonus = Math.cos(heading) > 0 ? 0.2 : 0;
            const score = straightness + lengthBonus + horizontalBonus * 0.6 + forwardBonus;

            if (score > bestScore) {
                bestScore = score;
                bestIndex = i;
            }
        }

        if (bestIndex === 0) return points;
        return points.slice(bestIndex).concat(points.slice(0, bestIndex));
    }

    generateCheckpoints() {
        this.checkpoints = [];
        for (let i = 0; i < this.trackPoints.length; i++) {
            const current = this.trackPoints[i];
            const next = this.trackPoints[(i + 1) % this.trackPoints.length];
            this.checkpoints.push({
                x: (current.x + next.x) / 2,
                y: (current.y + next.y) / 2,
                angle: Math.atan2(next.y - current.y, next.x - current.x)
            });
        }
    }

    buildSpatialIndex() {
        const pts = this.trackPoints;
        const count = pts.length;
        this.segments = new Array(count);
        this.cellSize = Math.max(32, Math.ceil(this.trackWidth * 2));
        this.spatialGrid = new Map();
        const pad = this.trackWidth + 2;

        for (let i = 0; i < count; i++) {
            const a = pts[i];
            const b = pts[(i + 1) % count];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const lenSq = dx * dx + dy * dy;
            this.segments[i] = { x1: a.x, y1: a.y, dx, dy, lenSq };

            const minCx = Math.floor((Math.min(a.x, b.x) - pad) / this.cellSize);
            const maxCx = Math.floor((Math.max(a.x, b.x) + pad) / this.cellSize);
            const minCy = Math.floor((Math.min(a.y, b.y) - pad) / this.cellSize);
            const maxCy = Math.floor((Math.max(a.y, b.y) + pad) / this.cellSize);

            for (let cx = minCx; cx <= maxCx; cx++) {
                for (let cy = minCy; cy <= maxCy; cy++) {
                    const key = `${cx},${cy}`;
                    let bucket = this.spatialGrid.get(key);
                    if (!bucket) {
                        bucket = [];
                        this.spatialGrid.set(key, bucket);
                    }
                    bucket.push(i);
                }
            }
        }
        this.trackWidthSq = this.trackWidth * this.trackWidth;
    }

    seededRand(seed) {
        let s = seed >>> 0;
        return () => {
            s = (s * 1664525 + 1013904223) >>> 0;
            return s / 4294967296;
        };
    }

    traceTrackPath(c) {
        const pts = this.trackPoints;
        if (!pts || pts.length < 3) return;

        c.beginPath();
        const firstMidX = (pts[0].x + pts[1].x) / 2;
        const firstMidY = (pts[0].y + pts[1].y) / 2;
        c.moveTo(firstMidX, firstMidY);

        for (let i = 1; i <= pts.length; i++) {
            const next = pts[i % pts.length];
            const nextNext = pts[(i + 1) % pts.length];
            c.quadraticCurveTo(next.x, next.y, (next.x + nextNext.x) / 2, (next.y + nextNext.y) / 2);
        }
        c.closePath();
    }

    renderStaticCache() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.staticDpr = dpr;
        this.staticCanvas.width = Math.max(1, Math.round(this.width * dpr));
        this.staticCanvas.height = Math.max(1, Math.round(this.height * dpr));
        const c = this.staticCtx;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.clearRect(0, 0, this.width, this.height);

        const rng = this.seededRand(1337 + this.trackPoints.length * 17);

        this.drawBackground(c, rng);
        this.drawTrackShadow(c);
        this.drawRunoffAndBarriers(c, rng);
        this.drawKerbs(c);
        this.drawAsphalt(c, rng);
        this.drawRacingGrooveAndMarkings(c);
        this.drawDirectionArrows(c);
        this.drawCornerChevrons(c);
        this.drawStartFinishComplex(c);
        this.drawVignette(c);
    }

    draw() {
        this.ctx.clearRect(0, 0, this.width, this.height);
        this.ctx.drawImage(this.staticCanvas, 0, 0, this.width, this.height);
    }

    drawBackground(c, rng) {
        // Rich muted motorsport turf (dark enough for UI cohesion, warm enough to frame asphalt)
        const grad = c.createRadialGradient(
            this.width * 0.5, this.height * 0.48, 24,
            this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.78
        );
        grad.addColorStop(0, '#183329');
        grad.addColorStop(0.55, '#122720');
        grad.addColorStop(1, '#0b1815');
        c.fillStyle = grad;
        c.fillRect(0, 0, this.width, this.height);

        // Diagonal mowed turf bands
        c.save();
        c.translate(this.width / 2, this.height / 2);
        c.rotate(-Math.PI / 6);
        const span = Math.hypot(this.width, this.height);
        const stripeW = 34;
        c.fillStyle = 'rgba(255, 255, 255, 0.024)';
        for (let x = -span; x < span; x += stripeW * 2) {
            c.fillRect(x, -span, stripeW, span * 2);
        }
        c.restore();

        // Subtle turf speckle texture
        c.save();
        const bladeCount = Math.min(1800, Math.floor((this.width * this.height) / 280));
        for (let i = 0; i < bladeCount; i++) {
            const x = rng() * this.width;
            const y = rng() * this.height;
            const bright = rng() > 0.5;
            c.fillStyle = bright ? 'rgba(110, 231, 183, 0.04)' : 'rgba(0, 0, 0, 0.14)';
            c.fillRect(x, y, rng() > 0.7 ? 2 : 1.2, 1.2);
        }
        c.restore();
    }

    drawTrackShadow(c) {
        c.save();
        c.shadowColor = 'rgba(0, 0, 0, 0.65)';
        c.shadowBlur = 28;
        c.shadowOffsetX = 0;
        c.shadowOffsetY = 8;
        c.strokeStyle = 'rgba(0, 0, 0, 0.55)';
        c.lineWidth = this.trackWidth * 2 + this.runoffExtra * 2 + 4;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        this.traceTrackPath(c);
        c.stroke();
        c.restore();
    }

    makeNoisePattern(baseHex, lightColor, darkColor, seed, size = 64, density = 260) {
        const tile = document.createElement('canvas');
        tile.width = size;
        tile.height = size;
        const tc = tile.getContext('2d');
        tc.fillStyle = baseHex;
        tc.fillRect(0, 0, size, size);
        const r = this.seededRand(seed);
        for (let i = 0; i < density; i++) {
            const x = r() * size;
            const y = r() * size;
            const s = r() > 0.72 ? 1.6 : 1.0;
            tc.fillStyle = r() > 0.5 ? lightColor : darkColor;
            tc.fillRect(x, y, s, s);
        }
        return this.staticCtx.createPattern(tile, 'repeat');
    }

    drawRunoffAndBarriers(c, rng) {
        const outerWidth = this.trackWidth * 2 + this.runoffExtra * 2;

        // Outer steel guardrail rim
        c.save();
        c.strokeStyle = 'rgba(203, 213, 225, 0.30)';
        c.lineWidth = outerWidth + 4;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        this.traceTrackPath(c);
        c.stroke();

        // Warm gravel apron strictly masked to the runoff stroke via CanvasPattern
        const gravelPattern = this.makeNoisePattern(
            '#474137',
            'rgba(255, 240, 205, 0.11)',
            'rgba(10, 8, 6, 0.22)',
            4201,
            64,
            340
        );
        c.strokeStyle = gravelPattern || '#474137';
        c.lineWidth = outerWidth;
        this.traceTrackPath(c);
        c.stroke();
        c.restore();
    }

    drawKerbs(c) {
        const kerbWidth = this.trackWidth * 2 + this.curbExtra * 2;

        c.save();
        c.lineWidth = kerbWidth;
        c.lineCap = 'butt';
        c.lineJoin = 'round';

        // Crisp off-white base rumble strip
        c.strokeStyle = '#e5e7eb';
        c.setLineDash([]);
        this.traceTrackPath(c);
        c.stroke();

        // Alternating motorsport red rumble blocks
        c.strokeStyle = '#dc2626';
        c.setLineDash([12, 12]);
        this.traceTrackPath(c);
        c.stroke();
        c.setLineDash([]);
        c.restore();
    }

    drawAsphalt(c, rng) {
        const roadWidth = this.trackWidth * 2;

        c.save();
        // Crisp white track-limit edge lines peeking out along both borders
        c.strokeStyle = 'rgba(248, 250, 252, 0.94)';
        c.lineWidth = roadWidth;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.setLineDash([]);
        this.traceTrackPath(c);
        c.stroke();

        // Textured asphalt road surface strictly inside the road stroke via CanvasPattern
        const asphaltPattern = this.makeNoisePattern(
            '#272c36',
            'rgba(255, 255, 255, 0.055)',
            'rgba(5, 7, 10, 0.22)',
            8807,
            64,
            320
        );
        c.strokeStyle = asphaltPattern || '#272c36';
        c.lineWidth = Math.max(8, roadWidth - 4.5);
        this.traceTrackPath(c);
        c.stroke();

        // Subtle dark shoulder bevel right inside the white boundary lines
        c.strokeStyle = 'rgba(0, 0, 0, 0.16)';
        c.lineWidth = Math.max(6, roadWidth - 7);
        this.traceTrackPath(c);
        c.stroke();

        // Re-apply textured core slightly inside for realistic depth
        c.strokeStyle = asphaltPattern || '#2a303b';
        c.lineWidth = Math.max(4, roadWidth - 11);
        this.traceTrackPath(c);
        c.stroke();
        c.restore();
    }

    drawRacingGrooveAndMarkings(c) {
        c.save();
        // Darker rubbered racing groove along center of track
        c.strokeStyle = 'rgba(8, 10, 14, 0.30)';
        c.lineWidth = Math.max(6, this.trackWidth * 0.92);
        c.lineCap = 'round';
        c.lineJoin = 'round';
        this.traceTrackPath(c);
        c.stroke();

        // Crisp subtle dashed centerline
        c.strokeStyle = 'rgba(226, 232, 240, 0.22)';
        c.lineWidth = 1.6;
        const dash = Math.max(10, this.trackWidth * 0.42);
        const gap = Math.max(12, this.trackWidth * 0.45);
        c.setLineDash([dash, gap]);
        this.traceTrackPath(c);
        c.stroke();
        c.setLineDash([]);
        c.restore();
    }

    drawDirectionArrows(c) {
        // Subtle painted forward chevron right after the start line
        const pts = this.trackPoints;
        const stepOffset = Math.min(8, Math.floor(pts.length * 0.03));
        const p = pts[stepOffset % pts.length];
        const next = pts[(stepOffset + 1) % pts.length];
        const angle = Math.atan2(next.y - p.y, next.x - p.x);

        c.save();
        c.translate(p.x, p.y);
        c.rotate(angle);
        c.strokeStyle = 'rgba(248, 250, 252, 0.32)';
        c.lineWidth = 2.4;
        c.lineCap = 'round';
        c.lineJoin = 'round';

        const size = Math.min(10, this.trackWidth * 0.35);
        for (let i = 0; i < 2; i++) {
            const ox = i * (size * 1.15);
            c.beginPath();
            c.moveTo(ox - size * 0.5, -size);
            c.lineTo(ox + size * 0.5, 0);
            c.lineTo(ox - size * 0.5, size);
            c.stroke();
        }
        c.restore();
    }

    drawCornerChevrons(c) {
        // Paint subtle high-visibility yellow turn-marker boards outside the sharpest corners
        const pts = this.trackPoints;
        const len = pts.length;
        const win = Math.max(3, Math.floor(this.subdivisions * 0.35));
        const placed = [];

        c.save();
        for (let i = 0; i < len; i += 3) {
            const a = pts[(i - win + len) % len];
            const b = pts[i];
            const d = pts[(i + win) % len];
            const v1x = b.x - a.x;
            const v1y = b.y - a.y;
            const v2x = d.x - b.x;
            const v2y = d.y - b.y;
            const l1 = Math.hypot(v1x, v1y);
            const l2 = Math.hypot(v2x, v2y);
            if (l1 < 1e-3 || l2 < 1e-3) continue;

            const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
            const bend = Math.acos(dot);
            if (bend < 0.62) continue;

            // Avoid clustering boards too closely
            if (placed.some(q => Math.hypot(q.x - b.x, q.y - b.y) < 38)) continue;

            // Push board onto outer edge of the curve
            const cross = v1x * v2y - v1y * v2x;
            const tangent = Math.atan2(v1y + v2y, v1x + v2x);
            const outerNormal = tangent + (cross >= 0 ? -Math.PI / 2 : Math.PI / 2);
            const dist = this.trackWidth + this.runoffExtra + 5;
            const bx = b.x + Math.cos(outerNormal) * dist;
            const by = b.y + Math.sin(outerNormal) * dist;

            // Keep inside canvas margins
            if (bx < 12 || bx > this.width - 12 || by < 12 || by > this.height - 12) continue;
            placed.push(b);

            c.save();
            c.translate(bx, by);
            c.rotate(tangent);
            c.fillStyle = '#0f172a';
            c.strokeStyle = 'rgba(250, 204, 21, 0.9)';
            c.lineWidth = 1.2;
            c.fillRect(-5.5, -3.5, 11, 7);
            c.strokeRect(-5.5, -3.5, 11, 7);
            c.beginPath();
            c.moveTo(-2, -2);
            c.lineTo(2, 0);
            c.lineTo(-2, 2);
            c.strokeStyle = '#facc15';
            c.stroke();
            c.restore();
        }
        c.restore();
    }

    drawStartFinishComplex(c) {
        const startPoint = this.trackPoints[0];
        const nextPoint = this.trackPoints[1];
        const angle = Math.atan2(nextPoint.y - startPoint.y, nextPoint.x - startPoint.x);
        const span = this.trackWidth * 2 - 4;
        const rows = 2;
        const cols = 10;
        const squareSize = span / cols;
        const stripWidth = squareSize * rows;

        c.save();
        c.translate(startPoint.x, startPoint.y);
        c.rotate(angle);

        // Soft shadow underneath start line
        c.fillStyle = 'rgba(0, 0, 0, 0.38)';
        c.fillRect(-stripWidth / 2 + 2, -span / 2 + 1, stripWidth, span);

        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                const isLight = (row + col) % 2 === 0;
                c.fillStyle = isLight ? '#f8fafc' : '#0f172a';
                c.fillRect(
                    -stripWidth / 2 + row * squareSize,
                    -span / 2 + col * squareSize,
                    squareSize,
                    squareSize
                );
            }
        }

        // Gantry end-posts on outer curbs
        const postOffset = span / 2 + this.curbExtra + 3;
        for (const side of [-1, 1]) {
            c.fillStyle = '#0f172a';
            c.strokeStyle = '#e2e8f0';
            c.lineWidth = 1.4;
            c.beginPath();
            c.arc(0, side * postOffset, 4.5, 0, Math.PI * 2);
            c.fill();
            c.stroke();
        }

        // Subtle crisp gantry wire spanning start line
        c.strokeStyle = 'rgba(248, 250, 252, 0.35)';
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(-stripWidth / 2, -span / 2);
        c.lineTo(-stripWidth / 2, span / 2);
        c.moveTo(stripWidth / 2, -span / 2);
        c.lineTo(stripWidth / 2, span / 2);
        c.stroke();

        c.restore();
    }

    drawVignette(c) {
        const vig = c.createRadialGradient(
            this.width / 2, this.height / 2, Math.min(this.width, this.height) * 0.35,
            this.width / 2, this.height / 2, Math.max(this.width, this.height) * 0.75
        );
        vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
        vig.addColorStop(1, 'rgba(4, 7, 14, 0.42)');
        c.fillStyle = vig;
        c.fillRect(0, 0, this.width, this.height);
    }

    isPointOnTrack(x, y) {
        if (!this.spatialGrid || !this.segments) {
            return false;
        }
        const cx = Math.floor(x / this.cellSize);
        const cy = Math.floor(y / this.cellSize);
        const bucket = this.spatialGrid.get(`${cx},${cy}`);
        if (!bucket) {
            return false;
        }

        const twSq = this.trackWidthSq;
        for (let k = 0; k < bucket.length; k++) {
            const s = this.segments[bucket[k]];
            const px = x - s.x1;
            const py = y - s.y1;
            const t = s.lenSq !== 0
                ? Math.max(0, Math.min(1, (px * s.dx + py * s.dy) / s.lenSq))
                : 0;
            const dx = px - t * s.dx;
            const dy = py - t * s.dy;
            if (dx * dx + dy * dy <= twSq) {
                return true;
            }
        }
        return false;
    }

    updateCarCheckpoint(car) {
        if (!this.checkpoints || this.checkpoints.length === 0) {
            return false;
        }

        const total = this.checkpoints.length;
        const lookAhead = Math.min(12, Math.max(4, Math.floor(total / 8)));
        const radius = Math.max(this.trackWidth * 1.15, 24);
        const radiusSq = radius * radius;
        const prev = car.currentCheckpoint;

        let matchedStep = 0;
        let bestDistSq = radiusSq;
        for (let step = 1; step <= lookAhead; step++) {
            const idx = (prev + step) % total;
            const cp = this.checkpoints[idx];
            const dx = car.x - cp.x;
            const dy = car.y - cp.y;
            const dSq = dx * dx + dy * dy;
            if (dSq <= bestDistSq) {
                bestDistSq = dSq;
                matchedStep = step;
            }
        }

        if (matchedStep > 0) {
            const next = (prev + matchedStep) % total;
            car.currentCheckpoint = next;
            car.checkpointsPassed = (car.checkpointsPassed || 0) + matchedStep;
            if (next < prev) {
                car.lapsCompleted++;
                return true;
            }
        }

        return false;
    }

    getStartPosition() {
        const start = this.trackPoints[0];
        const next = this.trackPoints[1];
        return {
            x: start.x,
            y: start.y,
            angle: Math.atan2(next.y - start.y, next.x - start.x)
        };
    }
}
