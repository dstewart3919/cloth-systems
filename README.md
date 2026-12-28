# Cloth Systems

An interactive 3D cloth physics app that runs in the browser. It needs WebGL 2 and has no build step or dependencies.

Open `index.html` through any web server, or serve the folder with GitHub Pages.

## What is in it

- **Flag, Compare, Clothes, Drape, Hang, Ropes:** flags, garments on a walking mannequin, draped cloth, washing on a line, sails, ribbons, ropes, nets and a rope bridge.
- **18 methods:** 14 CPU solvers from mass-spring to XPBD, Projective Dynamics and Vertex Block Descent, plus GPU cloth, waves, bones and baked loops.
- **18 fabrics,** wind, tearing, cutting, fire, rain and cheap flags for the distance.
- **Guide tab:** explains each technique, with a Try button.

## Files

| File | What it does |
| --- | --- |
| `cloth.js` | Cloth mesh, constraints and CPU solvers |
| `extras.js`, `effects.js` | Extra constraints, creases, wet cloth, fire, sound |
| `wind.js` | Wind and air forces |
| `scenes.js`, `garments.js`, `objects.js` | Scenes, mannequin, clothes, ropes and other objects |
| `render.js`, `crowd.js`, `gpu.js` | Drawing, distant flags, GPU cloth |
| `guide.js`, `art.js`, `main.js` | Guide text, textures, controls |
