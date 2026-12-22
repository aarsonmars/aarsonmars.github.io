window.AIRacingConfig = Object.freeze({
    simulation: {
        fastForwardSteps: 3,  // Default simulation steps per training tick
        renderInterval: 1     // Render every generation by default
    },
    defaultTrack: 'oval',
    tracks: {
        // Track 1: Wide Super-Oval (very forgiving, smooth corners)
        oval: {
            name: "Oval Circuit",
            difficulty: "Beginner",
            laneWidthFactor: 0.064,
            minLaneWidth: 30,
            marginFactor: 0.14,
            subdivisions: 20,
            basePath: [
                { x: 0.24, y: 0.08 }, { x: 0.50, y: 0.06 }, { x: 0.76, y: 0.08 },
                { x: 0.96, y: 0.30 }, { x: 0.96, y: 0.70 },
                { x: 0.76, y: 0.92 }, { x: 0.50, y: 0.94 }, { x: 0.24, y: 0.92 },
                { x: 0.04, y: 0.70 }, { x: 0.04, y: 0.30 }
            ]
        },

        // Track 2: Flowing Kidney Circuit (introduces left + right steering)
        beginner: {
            name: "Beginner Track",
            difficulty: "Easy",
            laneWidthFactor: 0.056,
            minLaneWidth: 26,
            marginFactor: 0.13,
            subdivisions: 20,
            basePath: [
                { x: 0.18, y: 0.10 }, { x: 0.50, y: 0.06 }, { x: 0.82, y: 0.10 },
                { x: 0.96, y: 0.36 }, { x: 0.90, y: 0.76 }, { x: 0.68, y: 0.90 },
                { x: 0.50, y: 0.68 }, { x: 0.32, y: 0.90 }, { x: 0.10, y: 0.76 },
                { x: 0.04, y: 0.36 }
            ]
        },

        // Track 3: Club Circuit (sweeping chicane + wide corners)
        intermediate: {
            name: "Intermediate Circuit",
            difficulty: "Medium",
            laneWidthFactor: 0.052,
            minLaneWidth: 24,
            marginFactor: 0.12,
            subdivisions: 22,
            basePath: [
                { x: 0.18, y: 0.08 }, { x: 0.52, y: 0.06 }, { x: 0.84, y: 0.10 },
                { x: 0.96, y: 0.36 }, { x: 0.92, y: 0.74 }, { x: 0.74, y: 0.92 },
                { x: 0.58, y: 0.62 }, { x: 0.44, y: 0.44 }, { x: 0.28, y: 0.70 },
                { x: 0.18, y: 0.92 }, { x: 0.04, y: 0.70 }, { x: 0.04, y: 0.32 }
            ]
        },

        // Track 4: Grand Prix Circuit (faster straight + sharper infield apex)
        advanced: {
            name: "Advanced Circuit",
            difficulty: "Hard",
            laneWidthFactor: 0.048,
            minLaneWidth: 22,
            marginFactor: 0.12,
            subdivisions: 22,
            basePath: [
                { x: 0.14, y: 0.08 }, { x: 0.48, y: 0.06 }, { x: 0.82, y: 0.08 },
                { x: 0.96, y: 0.30 }, { x: 0.92, y: 0.68 }, { x: 0.76, y: 0.90 },
                { x: 0.60, y: 0.70 }, { x: 0.52, y: 0.42 }, { x: 0.38, y: 0.62 },
                { x: 0.28, y: 0.90 }, { x: 0.10, y: 0.86 }, { x: 0.04, y: 0.54 },
                { x: 0.06, y: 0.24 }
            ]
        },

        // Track 5: Technical Circuit (narrowest road + double-S chicane)
        expert: {
            name: "Expert Circuit",
            difficulty: "Expert",
            laneWidthFactor: 0.044,
            minLaneWidth: 20,
            marginFactor: 0.11,
            subdivisions: 24,
            basePath: [
                { x: 0.14, y: 0.10 }, { x: 0.36, y: 0.05 }, { x: 0.54, y: 0.24 },
                { x: 0.72, y: 0.05 }, { x: 0.92, y: 0.14 }, { x: 0.96, y: 0.48 },
                { x: 0.84, y: 0.86 }, { x: 0.66, y: 0.92 }, { x: 0.56, y: 0.62 },
                { x: 0.44, y: 0.44 }, { x: 0.32, y: 0.68 }, { x: 0.24, y: 0.92 },
                { x: 0.08, y: 0.84 }, { x: 0.04, y: 0.46 }
            ]
        }
    },
    track: {
        currentTrack: 'oval',
        laneWidthFactor: 0.052,
        minLaneWidth: 24,
        marginFactor: 0.12,
        subdivisions: 22,
        runOffExtra: 14,
        curbExtra: 5,
        basePath: []
    },
    car: {
        length: 30,
        width: 15,
        maxSpeed: 4.0,
        acceleration: 0.16,
        friction: 0.96,
        turnSpeed: 0.075,
        speedToKmhFactor: 19
    },
    sensors: {
        rayCount: 7,
        rayLength: 185,
        raySpread: Math.PI * 0.9,
        step: 8
    },
    training: {
        populationSize: 30,
        hiddenLayers: [16, 12],
        mutationRate: 0.12,        // Recommended range: 0.05 - 0.20
        mutationAmount: 0.30,      // Max uniform perturbation per mutated weight/bias
        frameLimit: 2400,
        idleFrameLimit: 90,
        minProgress: 0.18,
        simulationSteps: 1,
        renderInterval: 1,
        autoStopEnabled: true,
        autoStopLaps: 2,
        autoStopCars: 5
    },

    getTrackConfig: function(trackName) {
        const trackData = this.tracks[trackName] || this.tracks.oval;
        return {
            ...this.track,
            laneWidthFactor: trackData.laneWidthFactor,
            minLaneWidth: trackData.minLaneWidth,
            marginFactor: trackData.marginFactor,
            subdivisions: trackData.subdivisions,
            basePath: trackData.basePath
        };
    },

    getTrackList: function() {
        return Object.keys(this.tracks).map(key => ({
            id: key,
            name: this.tracks[key].name,
            difficulty: this.tracks[key].difficulty
        }));
    }
});
