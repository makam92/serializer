'use strict';

// TV / second-display window: runs the same generative "ride" visualizer, but with
// no local audio — the host (main) window captures the audio spectrum and pushes
// frequency bytes over IPC (main → this window), which we feed via pushFreq().
import { Visualizer } from './visualizer.js';

const canvas = document.getElementById('c');
const viz = new Visualizer(canvas, { ride: true, remote: true });
viz.start(null); // no analyser — driven entirely by pushed frames

// Receive spectrum frames from the host window (via preload bridge).
let unsub = null;
if (window.api && window.api.onVizFrame) {
  unsub = window.api.onVizFrame((bytes) => viz.pushFreq(bytes));
}

// Fade the hint out.
const hint = document.getElementById('hint');
if (hint) requestAnimationFrame(() => hint.classList.add('gone'));

window.addEventListener('beforeunload', () => { if (unsub) unsub(); viz.stop(); });
