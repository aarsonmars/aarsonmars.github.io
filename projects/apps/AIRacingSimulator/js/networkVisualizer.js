/**
 * Neural Network Visualizer
 * Displays live network topology, connection weights, and neuron activations.
 */
class NetworkVisualizer {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        if (!this.canvas) {
            console.error(`Canvas with id "${canvasId}" not found`);
            return;
        }
        this.ctx = this.canvas.getContext('2d');
        this.brain = null;
        this.inputs = [];
        this.outputs = [];
        this.activations = [];
        this.enabled = false;
        this.showWeights = true;
        this.width = 0;
        this.height = 0;

        this.colors = {
            positive: '#34d399',
            negative: '#f87171',
            neutral: '#475569',
            background: '#0f1220',
            neuronInactive: '#1e2438',
            text: '#f1f5f9',
            textMuted: '#94a3b8',
            inputLabel: '#60a5fa',
            outputLabel: '#fbbf24'
        };

        // Matches Car.#decideAutonomousControls(): outputs[0] = throttle, outputs[1] = steering
        this.inputLabels = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'Speed'];
        this.outputLabels = ['Throttle', 'Steer'];

        this.resize();
        window.addEventListener('resize', () => this.resize());

        if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
            this.resizeObserver = new ResizeObserver(() => this.resize());
            this.resizeObserver.observe(this.canvas.parentElement);
        }
    }

    resize() {
        if (!this.canvas) return;
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            return;
        }
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.width = rect.width;
        this.height = rect.height;
        this.canvas.width = Math.round(rect.width * dpr);
        this.canvas.height = Math.round(rect.height * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (this.enabled && this.brain && this.inputs.length > 0) {
            this.render();
        } else {
            this.clear();
        }
    }

    setBrain(brain) {
        this.brain = brain;
        if (brain) {
            this.activations = new Array(brain.layers.length + 1).fill(null).map(() => []);
        }
    }

    setEnabled(enabled) {
        this.enabled = enabled;
        if (enabled) {
            this.resize();
        } else {
            this.clear();
        }
    }

    toggle() {
        this.setEnabled(!this.enabled);
        return this.enabled;
    }

    clear() {
        if (!this.ctx || !this.width || !this.height) return;
        this.ctx.fillStyle = this.colors.background;
        this.ctx.fillRect(0, 0, this.width, this.height);
    }

    update(brain, inputs, outputs) {
        if (!this.enabled || !this.canvas || !brain || !inputs || !inputs.length) return;
        if (!this.width || !this.height) {
            this.resize();
            if (!this.width || !this.height) return;
        }

        this.brain = brain;
        this.inputs = inputs;
        this.outputs = outputs || [];

        this.computeActivations();
        this.render();
    }

    computeActivations() {
        if (!this.brain || !this.inputs.length) return;

        this.activations[0] = this.inputs.slice();
        let current = this.inputs.slice();

        this.brain.layers.forEach((layer, layerIndex) => {
            const next = new Array(layer.biases.length);
            for (let neuron = 0; neuron < layer.biases.length; neuron++) {
                let sum = layer.biases[neuron];
                const weights = layer.weights[neuron];
                for (let w = 0; w < weights.length; w++) {
                    sum += weights[w] * (current[w] ?? 0);
                }
                next[neuron] = Math.tanh(sum);
            }
            this.activations[layerIndex + 1] = next;
            current = next;
        });
    }

    render() {
        if (!this.ctx || !this.brain || !this.width || !this.height) return;

        this.ctx.fillStyle = this.colors.background;
        this.ctx.fillRect(0, 0, this.width, this.height);

        const layers = [this.inputs.length, ...this.brain.layerSizes.slice(1)];
        const totalLayers = layers.length;
        const maxNeuronsInLayer = Math.max(...layers);

        const leftMargin = 78;
        const rightMargin = 92;
        const topMargin = 34;
        const bottomMargin = 30;

        const availableWidth = Math.max(80, this.width - leftMargin - rightMargin);
        const availableHeight = Math.max(60, this.height - topMargin - bottomMargin);

        const layerSpacing = totalLayers > 1 ? availableWidth / (totalLayers - 1) : 0;
        const minGapRatio = availableHeight / Math.max(1, maxNeuronsInLayer - 1);
        const neuronRadius = Math.max(3.5, Math.min(10, minGapRatio * 0.36));

        const neuronPositions = layers.map((neuronCount, layerIndex) => {
            const layerX = leftMargin + layerIndex * layerSpacing;
            const maxStep = neuronCount > 1 ? availableHeight / (neuronCount - 1) : 0;
            const step = Math.min(maxStep, Math.max(neuronRadius * 2.5, 22));
            const totalLayerHeight = step * Math.max(0, neuronCount - 1);
            const startY = topMargin + (availableHeight - totalLayerHeight) / 2;

            const positions = [];
            for (let i = 0; i < neuronCount; i++) {
                positions.push({
                    x: layerX,
                    y: neuronCount === 1 ? topMargin + availableHeight / 2 : startY + i * step
                });
            }
            return positions;
        });

        if (this.showWeights) {
            this.drawConnections(neuronPositions);
        }
        this.drawNeurons(neuronPositions, neuronRadius);
        this.drawLabels(neuronPositions, layers, neuronRadius);
        this.drawLegend();
    }

    drawConnections(neuronPositions) {
        this.brain.layers.forEach((layer, layerIndex) => {
            const fromLayer = neuronPositions[layerIndex];
            const toLayer = neuronPositions[layerIndex + 1];

            layer.weights.forEach((weights, toNeuron) => {
                const to = toLayer[toNeuron];
                const toActivation = this.activations[layerIndex + 1]?.[toNeuron] || 0;

                weights.forEach((weight, fromNeuron) => {
                    const from = fromLayer[fromNeuron];
                    const fromActivation = this.activations[layerIndex]?.[fromNeuron] || 0;
                    const strength = Math.min(1, Math.abs(weight) / 2);
                    const signal = Math.abs(fromActivation * toActivation);
                    const color = weight >= 0 ? this.colors.positive : this.colors.negative;
                    const alpha = Math.max(0.04, Math.min(0.45, strength * 0.25 + signal * 0.35));

                    this.ctx.beginPath();
                    this.ctx.moveTo(from.x, from.y);
                    this.ctx.lineTo(to.x, to.y);
                    this.ctx.strokeStyle = this.hexToRGBA(color, alpha);
                    this.ctx.lineWidth = 0.5 + strength * 1.1;
                    this.ctx.stroke();
                });
            });
        });
    }

    drawNeurons(neuronPositions, radius) {
        const showInnerValue = radius >= 8.5;

        neuronPositions.forEach((layerPositions, layerIndex) => {
            layerPositions.forEach((pos, neuronIndex) => {
                const activation = this.activations[layerIndex]?.[neuronIndex] || 0;
                const absVal = Math.abs(activation);
                const color = activation >= 0 ? this.colors.positive : this.colors.negative;

                this.ctx.beginPath();
                this.ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);

                if (absVal > 0.02) {
                    this.ctx.fillStyle = this.hexToRGBA(color, 0.22 + Math.min(1, absVal) * 0.58);
                } else {
                    this.ctx.fillStyle = this.colors.neuronInactive;
                }
                this.ctx.fill();

                this.ctx.strokeStyle = absVal > 0.1
                    ? this.hexToRGBA(color, 0.9)
                    : this.colors.neutral;
                this.ctx.lineWidth = absVal > 0.5 ? 1.5 : 1;
                this.ctx.stroke();

                if (showInnerValue && absVal > 0.05) {
                    this.ctx.fillStyle = this.colors.text;
                    this.ctx.font = '8px ui-monospace, SFMono-Regular, Consolas, monospace';
                    this.ctx.textAlign = 'center';
                    this.ctx.textBaseline = 'middle';
                    this.ctx.fillText(activation.toFixed(1), pos.x, pos.y + 0.5);
                }
            });
        });
    }

    drawLabels(neuronPositions, layers, radius) {
        const mono = '10px ui-monospace, SFMono-Regular, Consolas, monospace';
        const sans = '600 10px "Segoe UI", system-ui, -apple-system, sans-serif';

        this.ctx.textBaseline = 'middle';

        // Input labels + values aligned neatly to the left
        neuronPositions[0].forEach((pos, i) => {
            const label = this.inputLabels[i] || `I${i}`;
            const val = this.inputs[i] ?? 0;

            this.ctx.font = mono;
            this.ctx.fillStyle = this.colors.textMuted;
            this.ctx.textAlign = 'right';
            this.ctx.fillText(val.toFixed(2), pos.x - radius - 8, pos.y);

            this.ctx.font = sans;
            this.ctx.fillStyle = this.colors.inputLabel;
            this.ctx.fillText(label, pos.x - radius - 36, pos.y);
        });

        // Output labels + values aligned neatly to the right
        const outputLayer = neuronPositions[neuronPositions.length - 1];
        const outputActivations = this.activations[this.activations.length - 1] || [];
        outputLayer.forEach((pos, i) => {
            const label = this.outputLabels[i] || `O${i}`;
            const val = this.outputs[i] ?? outputActivations[i] ?? 0;

            this.ctx.font = sans;
            this.ctx.fillStyle = this.colors.outputLabel;
            this.ctx.textAlign = 'left';
            this.ctx.fillText(label, pos.x + radius + 8, pos.y - 6);

            this.ctx.font = mono;
            this.ctx.fillStyle = this.colors.text;
            this.ctx.fillText((val >= 0 ? '+' : '') + val.toFixed(2), pos.x + radius + 8, pos.y + 7);
        });

        // Layer headings across the top
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        neuronPositions.forEach((layerPos, i) => {
            if (!layerPos.length) return;
            const title = i === 0
                ? `Input (${layers[i]})`
                : i === neuronPositions.length - 1
                    ? `Output (${layers[i]})`
                    : `Hidden ${i} (${layers[i]})`;

            this.ctx.font = '600 10px "Segoe UI", system-ui, -apple-system, sans-serif';
            this.ctx.fillStyle = this.colors.textMuted;
            this.ctx.fillText(title, layerPos[0].x, 14);
        });
    }

    drawLegend() {
        const y = this.height - 13;
        const items = [
            { color: this.colors.positive, label: 'Positive weight / activation', type: 'line' },
            { color: this.colors.negative, label: 'Negative weight / activation', type: 'line' }
        ];

        this.ctx.font = '10px "Segoe UI", system-ui, -apple-system, sans-serif';
        this.ctx.textBaseline = 'middle';
        this.ctx.textAlign = 'left';

        const totalWidth = 310;
        let x = Math.max(12, (this.width - totalWidth) / 2);

        items.forEach(item => {
            this.ctx.fillStyle = item.color;
            this.ctx.fillRect(x, y - 1.5, 14, 3);
            this.ctx.fillStyle = this.colors.textMuted;
            this.ctx.fillText(item.label, x + 20, y);
            x += 162;
        });
    }

    hexToRGBA(hex, alpha) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
}
