# AI Racing Simulator

An interactive browser-based neuroevolution racing simulator built with vanilla JavaScript and HTML5 Canvas. Cars learn to navigate tracks autonomously using a population of feed-forward neural networks evolved with a genetic algorithm—no external libraries or build step required.

## Live Demo

[Try it on GitHub Pages](https://aarsonmars.github.io/projects/apps/AIRacingSimulator/)

## Features

- **Neuroevolution Training:** Population-based genetic algorithm with elitism, fitness-proportionate selection, uniform per-weight crossover, and uniform random mutation.
- **Built-in Demo AI:** Watch a pre-trained `Oval Circuit` agent drive multi-lap runs immediately from the **Run Model** menu.
- **Live Neural Network & Fitness History:** Inspect real-time input activations, hidden layer states, outputs (`Throttle`, `Steer`), connection weights, and a live Best vs. Average fitness curve per generation.
- **5 Smooth Tracks:** Progressive layouts from `Oval Circuit` (Beginner) through `Expert Circuit` (Expert), generated from non-overlapping Catmull-Rom splines with spatial-grid collision indexing and look-ahead checkpoint lap tracking.
- **Manual, Touch & Autopilot Modes:** Drive with Arrow keys, `WASD`, or on-screen touch controls on mobile/tablet devices, or run the best trained agent autonomously.
- **Model Persistence & Export:** Best models are automatically saved per track in `localStorage`, can be exported/imported as JSON with topology validation, and restored across sessions.

## Controls & Toolbar

- **Train AI / Stop:** Start or stop neuroevolution training.
- **Run Model / Stop Run:** Launch your saved best agent, try the **Built-in Demo AI (Oval)**, or import a JSON model file.
- **Sensors Toggle:** Show or hide ray-cast distance sensors and slow training to `1×` steps for inspection.
- **Neural Network Toggle:** Enable or disable the live network visualizer panel.
- **Reset:** Return the car to the start line in manual or autopilot mode.
- **Download:** Export the current best network and metadata as JSON.
- **Settings:** Adjust evolution parameters, simulation speed, and auto-stop thresholds.
- **Info:** Open the in-app guide covering controls and network architecture.

Manual driving uses **Arrow keys**, **WASD**, or touch controls on touch screens. Going off track ends the run and automatically resets after a brief pause.

## Technical Details

### Neural Network
- **Architecture:** `8 → 16 → 12 → 2` feed-forward network (configurable hidden layers in `js/config.js`).
- **Inputs (8):** 7 normalized ray-cast wall-distance readings (`0` = far, `1` = close) + normalized car speed (`speed / maxSpeed`).
- **Outputs (2):** `outputs[0]` = throttle, `outputs[1]` = steering (both continuous in `[-1, 1]`).
- **Activation:** `tanh` on all hidden and output layers.

### Genetic Algorithm & Physics
- **Training Method:** Neuroevolution (no backpropagation / gradient descent).
- **Selection:** Elitism (top fraction preserved) plus fitness-proportionate parent selection.
- **Crossover & Mutation:** Uniform per-weight/bias crossover and uniform random perturbation (`mutationRate` default `0.12`, `mutationAmount` default `0.30`).
- **Fitness:** Rewards forward checkpoint progress and full-lap completion bonuses (preventing reverse/spin exploits), with small speed/survival tie-breakers and a crash penalty.
- **Collision & Steering:** Checks center plus 4 inset car corners against a spatial-grid index of spline track segments. Steering scales smoothly with speed so slowing down helps tighten cornering radius.
- **Persistence:** Training settings, default track, and per-track best models are stored in `localStorage`.

## Project Structure

```text
AIRacingSimulator/
├── index.html              # App layout, toolbar, touch controls, and modals
├── styles.css              # Dark UI theme, responsive layout, and touch styling
├── models/
│   ├── oval-demo.json      # Exported pre-trained Oval Circuit demo weights
│   └── oval-demo.js        # file://-safe wrapper exposing the demo model
├── js/
│   ├── config.js           # Verified track definitions, physics, sensors, defaults
│   ├── track.js            # Spline track generation, spatial grid, rendering
│   ├── sensors.js          # Ray-cast distance sensors
│   ├── neuralNetwork.js    # Feed-forward network, crossover, mutation, serialization
│   ├── networkVisualizer.js# HiDPI canvas visualizer for live activations and weights
│   ├── car.js              # Car kinematics, corner collision, particles, AI control
│   ├── controls.js         # Keyboard (Arrows/WASD) and touch input handling
│   ├── trainingManager.js  # Evolution loop, checkpoint fitness, history, validation
│   └── main.js             # Game loop, UI wiring, fitness chart, model persistence
└── README.md               # This file
```

## Running Locally

Open `index.html` directly in a modern browser, or serve the portfolio root with any static HTTP server. No build step or external dependencies are needed.

## Author

**Sagar Bhandari** · [Portfolio](https://aarsonmars.github.io/) · [GitHub](https://github.com/aarsonmars) · [LinkedIn](https://www.linkedin.com/in/aarsonmars/)
