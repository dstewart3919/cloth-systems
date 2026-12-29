// What each technique is, where it comes from, and what it is good for
'use strict';
const METHODS = {
  small: { n: 'XPBD, small steps', g: 'Position based', y: 'Macklin et al. 2019', eq: 'Δλ = −(C + βλ) / (∇C M⁻¹ ∇Cᵀ + β),  β = 1/(k h²)', how: 'Cut the frame into many tiny steps and solve every constraint once in each. The same work spent on smaller steps beats spending it on more iterations.', good: 'Best quality for the cost in most games. Lively motion, little lost energy.', weak: 'Collisions have to be handled in every small step.' },
  xpbd: { n: 'XPBD', g: 'Position based', y: 'Macklin, Müller & Chentanez 2016', eq: 'C(x) + βλ = 0,  β = 1/(k h²)', how: 'Adds a real stiffness to PBD. Each constraint remembers its multiplier λ, so the cloth no longer gets stiffer when you add iterations.', good: 'Materials keep their feel when settings change.', weak: 'With few iterations a fine mesh still sags.' },
  pbd: { n: 'PBD', g: 'Position based', y: 'Müller et al. 2007', eq: 'Δxᵢ = −wᵢ s ∇ᵢC,  s = C / Σⱼ wⱼ|∇ⱼC|²', how: 'Moves points straight to where each constraint is met, then reads the velocity back from the change in position.', good: 'Very hard to break and simple to write. The basis of PhysX and Unreal cloth.', weak: 'Stiffness depends on iterations and frame rate.' },
  verlet: { n: 'Verlet + relaxation', g: 'Position based', y: 'Jakobsen 2001', eq: 'x⁺ = 2x − x⁻ + a h²', how: 'Stores no velocity, only two positions, and nudges each thread back to length a few times a frame.', good: 'Tiny amount of code. The classic Hitman cloth.', weak: 'Bending is only approximate springs here.' },
  hpbd: { n: 'Hierarchical PBD', g: 'Position based', y: 'Müller 2008', eq: 'x_fine += Σ w · Δx_coarse', how: 'Fixes long-range stretch on coarse grids first (every 8th, 4th and 2nd point), then passes the correction down to the fine mesh.', good: 'Removes most rubbery stretch at low cost.', weak: 'Coarse grids must be rebuilt or dropped when cloth tears.' },
  fem: { n: 'Triangle strain (FEM)', g: 'Position based', y: 'Müller et al. 2014, Strain Based Dynamics', eq: 'F = Dₛ Dₘ⁻¹,  |F_warp| = 1, |F_weft| = 1, F_warp·F_weft = 0', how: 'Measures how each triangle is stretched along warp, along weft, and in shear, instead of using springs. Warp and weft get their own stiffness.', good: 'Real fabric directions. Behaves the same on any mesh layout.', weak: 'More maths per element than springs.' },
  euler: { n: 'Mass-spring, explicit', g: 'Force based', y: 'Provot 1995; symplectic Euler', eq: 'v += h M⁻¹ f(x),  x += h v', how: 'Adds up spring forces and steps forward. Stable only while h < 2/ω, so stiff springs need very small steps. Cloth Systems caps stiffness to stay stable.', good: 'Easiest to understand and to run in parallel.', weak: 'Stretchy, because true fabric stiffness would blow it up. Turn off the safety cap to see that.' },
  rk4: { n: 'Mass-spring, RK4', g: 'Force based', y: 'Runge–Kutta, 4th order', eq: 'x⁺ = x + h/6 (k₁ + 2k₂ + 2k₃ + k₄)', how: 'Samples the forces four times per step and blends them. Far more accurate on smooth motion.', good: 'Accurate for soft, springy cloth.', weak: 'Four times the work and still not stable for stiff cloth.' },
  implicit: { n: 'Implicit Euler', g: 'Force based', y: 'Baraff & Witkin 1998; Choi & Ko 2002', eq: '(M − h² ∂f/∂x) Δv = h (f + h ∂f/∂x v)', how: 'Solves for forces at the end of the step with a conjugate-gradient solver, so stiff cloth stays stable at large steps.', good: 'Nearly no stretch. The long-time film standard.', weak: 'Damps out small motion, and contact is fixed after the solve.' },
  newton: { n: 'Projected Newton', g: 'Energy minimising', y: 'Martin et al. 2011; Gast et al. 2015', eq: 'min ½h⁻²‖x − y‖²_M + E(x)', how: 'Treats the time step as an energy to minimise. Repeats a linear solve with a line search until it converges. Use it as the reference answer.', good: 'Most accurate solver here. Same framework as IPC.', weak: 'The slowest one here.' },
  pd: { n: 'Projective Dynamics', g: 'Energy minimising', y: 'Liu et al. 2013; Bouaziz et al. 2014', eq: '(M/h² + Σ kSᵀS) x = M/h² y + Σ kSᵀp', how: 'Each spring picks its ideal shape on its own, then one linear system blends them. The matrix never changes, so it is factored once with Cholesky.', good: 'Fast and calm at fixed topology.', weak: 'Factor again when cloth is cut or grabbed. Looks heavy with few iterations.' },
  cheb: { n: 'Chebyshev Jacobi', g: 'Energy minimising', y: 'Wang 2015', eq: 'x⁺ = ω(γ(x̂ − x) + x − x⁻) + x⁻', how: 'Replaces the matrix solve with simple per-point updates and speeds them up with a momentum-like weight.', good: 'Made for GPUs. No matrix, no factoring.', weak: 'Needs its convergence rate tuned.' },
  vbd: { n: 'Vertex Block Descent', g: 'Energy minimising', y: 'Chen et al. 2024', eq: 'Hᵢ Δxᵢ = fᵢ  (one 3×3 solve per vertex)', how: 'Moves one vertex at a time to the best spot given its neighbours. Vertices are coloured so that each colour could run at once on a GPU.', good: 'Always stable and heads for the implicit Euler answer.', weak: 'Stiff threads need many sweeps.' },
  avbd: { n: 'Augmented VBD', g: 'Energy minimising', y: 'Giles, Diaz & Yuksel 2025', eq: 'f = −(κC + λ)∇C,  λ ← λ + κC', how: 'Adds a multiplier to each thread that builds up until the stretch is gone, so cloth can be almost inextensible without huge stiffness.', good: 'Among the least stretch of the fast solvers.', weak: 'Multipliers can jitter under fast moving contact.' },
  gpu: { n: 'GPU cloth', g: 'GPU and game tricks', y: 'Jacobi XPBD-style solve in shaders', eq: 'Δx = ω · Σ kΔxⱼ / Σ k', how: 'Positions live in a float texture. Every point is solved at once by a fragment shader, so the mesh can be many times denser than on the CPU.', good: 'Tens of thousands of points in real time.', weak: 'Jacobi converges slowly, so it leans on long range attachments. No self collision here.' },
  bones: { n: 'Bone chains', g: 'GPU and game tricks', y: 'Follow-the-leader, Müller et al. 2012', eq: 'xᵢ = xᵢ₋₁ + L·dir(xᵢ − xᵢ₋₁)', how: 'Simulates a handful of joints and bends the whole mesh with them, smoothed by Catmull–Rom curves.', good: 'Cheap enough for crowds, capes and hair.', weak: 'No fine folds.' },
  wave: { n: 'Shader waves', g: 'GPU and game tricks', y: 'Sum of sines', eq: 'z = A uᵖ Σ aᵢ sin(kᵢs − ωᵢt)', how: 'No physics at all. Every vertex is a formula of time, so it can run in a vertex shader for thousands of flags.', good: 'Almost free. Right for distant flags.', weak: 'Cannot be touched, blocked or torn.' },
  vat: { n: 'Baked loop (VAT)', g: 'GPU and game tricks', y: 'Vertex animation texture', eq: 'x(t) = tex[frame, vertex]', how: 'Records a real simulation once, blends the end into the start, then only plays it back.', good: 'Full simulation look for the price of a texture read.', weak: 'Always the same motion, and uses memory.' }
};
const GROUPS = ['Position based', 'Energy minimising', 'Force based', 'GPU and game tricks'];
const OPT = {
  bend: { t: 'Bending', o: { dihedral: ['Dihedral angle', 'Resists the angle between neighbouring triangles. Bridson et al. 2003, Grinspun et al. 2003.'], iso: ['Isometric (quadratic)', 'Assumes threads do not stretch, so bending becomes a constant matrix. Bergou et al. 2006.'], spring: ['Skip-one springs', 'A spring to the point after next. Cheap, but it also resists stretch. Provot 1995.'], none: ['None', 'Paper-thin film with no stiffness against folding.'] } },
  limit: { t: 'Stretch control', o: { none: ['None', 'Only the solver itself fights stretch.'], provot: ['Strain limit', 'After each step, any thread longer than the limit is pulled back. Provot 1995.'], lra: ['Long range attachments', 'A leash from every point to its nearest pin. Kim, Chentanez & Müller 2012.'], geo: ['Geodesic attachments', 'Leashes measured along the cloth instead of straight through the air, so they also suit skirts, holes and tears. An option in Unreal.'], both: ['Both', 'Leashes for the big picture, strain limit for single threads.'] } },
  wind: { t: 'How the air moves', o: { fourier: ['Turbulence (Fourier modes)', 'Random divergence-free waves with a Kolmogorov −5/3 spectrum, carried along by the wind. Kraichnan 1970.'], gusts: ['Gusts', 'The whole wind rises and falls with a natural spectrum and sweeps across the cloth.'], curl: ['Curl noise', 'Swirls made from the curl of a noise field, so air never piles up. Bridson et al. 2007.'], street: ['Vortex street', 'Eddies peel off the pole left and right at a Strouhal number of 0.21. Von Kármán.'], tunnel: ['Two-way wind tunnel', 'A 2D fluid slice (Stam 1999). The cloth blocks the air and the air pushes back. Red and blue show spin.'], uniform: ['Steady', 'The same wind everywhere. Any flapping comes from the cloth itself.'] } },
  aero: { t: 'How the air pushes', o: { liftdrag: ['Lift and drag', 'Each triangle is a small wing with drag, lift and skin friction. Ling, Damodaran & Gay 1996.'], added: ['Lift, drag and added mass', 'Also counts the air that has to move with the cloth, which slows light fabric.'], normal: ['Normal pressure only', 'Pushes along the surface normal. The usual shortcut in games.'] } },
  self: { t: 'Cloth against itself', o: { off: ['Off', 'Layers pass through each other.'], points: ['Point spheres', 'Every vertex is a small ball, found through a spatial hash.'], vt: ['Vertex–triangle', 'Keeps each vertex a set distance from every nearby triangle.'], bound: ['Vertex–triangle with safe steps', 'Also stops a layer from closing more than 45% of a gap in one step. Uses the displacement-bound idea of Offset Geometric Contact, 2025, for vertex–triangle pairs only.'] } }
};
const VIEWS = { shaded: 'Fabric', wire: 'Mesh', springs: 'All springs', strain: 'Stretch', force: 'Wind force', velocity: 'Speed', normals: 'Normals', colors: 'Solve colours' };
const VIEW_NOTE = { strain: 'Red is stretched, blue is squashed. Full colour at 12%.', springs: 'White: warp and weft. Yellow: shear. Blue: bending. Red: seams.', colors: 'Vertex Block Descent can update all vertices of one colour at the same time.', force: 'Brighter means more push from the air for its weight.', velocity: 'Yellow is fast, blue is still.', normals: '', wire: '', shaded: '' };
// Everything in the field: [name, one line, action or null]
const FIELD = [
  ['Making it look right', [
    ['Charlie sheen', 'The soft bright rim of wool and velvet. Estevez & Kulla 2017.', { fabric: 'velvet' }],
    ['Anisotropic highlight', 'Silk shines in a streak across its threads.', { fabric: 'silk' }],
    ['Light through cloth', 'Thin weave glows when the sun is behind it.', { fabric: 'nylon' }],
    ['Phong tessellation', 'Rounds the coarse physics mesh for drawing. Boubekeur & Alexa 2008.', { view: 1 }],
    ['Stretch-driven wrinkles', 'Adds fine creases in the lighting where cloth is squashed.', { view: 1 }]]],
  ['Clothes', [
    ['Sewing', 'Flat pattern pieces pulled together by seams that shrink to nothing, as in clothing design software.', { garment: 'tshirt' }],
    ['Max distance', 'A painted limit on how far each point may leave the body. Used by Unreal and PhysX clothing.', { garment: 'dress' }],
    ['Pills against the threads', 'A thin leg can slip between two cloth points without touching either. Each edge between points is tested against each pill too, and it remembers which side it was on. PhysX and Unity do a lighter version called virtual particles.', { scene: 'wear', garment: 'dress', set: { edges: true }, tab: 'contact' }],
    ['Lift off the skin', 'The drawn cloth is smoother than the simulated one and can dip into the body. The vertex shader lifts it just clear of the pills.', { scene: 'wear', garment: 'dress', tab: 'contact' }],
    ['Backstop', 'A sphere behind the skin that cloth cannot sink into.', { garment: 'dress', backstop: true }],
    ['Tapered capsules', 'The body as 19 rounded cones with friction against the moving surface.', { garment: 'cape' }]]],
  ['Contact and damage', [
    ['Swept contact (CCD)', 'Walks each point along its path so fast objects are not missed. Conservative advancement.', { ccd: true }],
    ['Coulomb friction', 'Slides only when the pull beats the grip of the fabric.', { scene: 'drape' }],
    ['Tearing', 'Overstretched threads split a vertex in two and the mesh is rebuilt.', { tear: true }],
    ['Cutting', 'Swipe across the cloth with the Cut tool.', { cut: true }]]]
];
// Features taken from Unreal's Chaos Cloth. Set applies options after loading a scene.
const UNREAL = [
  ['Pressure', 'Air pushing out along the surface, or sucking in when negative.', { scene: 'drape', over: 'cushion', set: { pressure: 40, fill: 0 }, tab: 'wind' }],
  ['Closed volume', 'A sewn shape keeps its air, so a cushion squashes and springs back.', { scene: 'drape', over: 'cushion', tab: 'wind' }],
  ['Water', 'Drag and buoyancy below a water line, with the cloth’s own density in water.', { scene: 'wear', garment: 'dress', set: { water: true, waterY: 1.05 }, tab: 'wind' }],
  ['Turbulent and laminar drag', 'Blend between drag that grows with speed squared and drag that grows with speed.', { scene: 'flag', set: { turb: .3 }, tab: 'wind' }],
  ['Different drag front and back', 'Lets cloth catch wind on one side, like a sail.', { scene: 'curtain', set: { outer: 4 }, tab: 'wind' }],
  ['Animation drive', 'A soft pull towards the animated clothes, with its own damping.', { scene: 'wear', garment: 'dress', set: { drive: .45, driveD: .3 }, tab: 'contact' }],
  ['Skin weight transfer', 'Ties a free T-shirt to the nearest bones so it can be driven too.', { scene: 'wear', garment: 'tshirt', set: { drive: .4, driveD: .2 }, tab: 'contact' }],
  ['Velocity scale', 'Hide part of the character’s own movement from the cloth, with a speed cap.', { scene: 'wear', garment: 'dress', set: { move: 'dash', vLin: .25 }, tab: 'contact' }],
  ['Extra swing from turning', 'Boosts the outward pull while the body spins.', { scene: 'wear', garment: 'dress', set: { move: 'twirl', vFict: 1.5 }, tab: 'contact' }],
  ['Teleport and reset', 'Move the body in one frame without whipping the cloth.', { scene: 'wear', garment: 'cape', tab: 'contact' }],
  ['Clothing layers', 'A cape over a dress, each knowing which side it belongs on.', { scene: 'wear', garment: 'layers', tab: 'contact' }],
  ['Cloth-to-cloth springs', 'Tacks a point of one garment to a face of another.', { scene: 'wear', garment: 'layers', set: { tack: true }, tab: 'contact' }],
  ['Untangling', 'Shortens the line where cloth crosses itself until it is gone. Volino & Magnenat-Thalmann 2006.', { scene: 'wear', garment: 'cape', set: { self: 'vt', untangle: true }, tab: 'contact' }],
  ['Level set collider', 'Solid shape stored as a distance grid. Handles a knot that no set of capsules fits.', { scene: 'drape', over: 'knot', set: { lsv: 'lsv' }, tab: 'contact' }],
  ['Triangle mesh collider', 'Tests the real triangles of the object, and can move with it.', { scene: 'drape', over: 'knot', set: { lsv: 'tris', knotSpin: true }, tab: 'contact' }],
  ['Buckling', 'Once a fold is sharp enough it becomes easier to fold further, which leaves crisp creases.', { scene: 'drape', over: 'table', set: { buckR: .12, buckK: .05, bendK: 30 }, tab: 'fabric' }],
  ['Warp and weft', 'Separate stretch and bending across the two thread directions.', { scene: 'drape', over: 'table', set: { weftB: 40, bendK: 6 }, tab: 'fabric' }],
  ['Rest angles', 'Cloth remembers its sewn shape, so pleats stay in.', { scene: 'wear', garment: 'dress', set: { flat: 0, bendK: 150 }, tab: 'fabric' }],
  ['Area stiffness', 'Keeps every triangle the same size without fixing its shape.', { scene: 'flag', set: { area: .6 }, tab: 'fabric' }],
  ['Painted weight maps', 'Paint where the cloth is held, stiff, windy, puffy or driven.', { scene: 'drape', over: 'sphere', paint: 'hold' }],
  ['Outfit resizing', 'Change the body size and the dress is recut to fit.', { scene: 'wear', garment: 'dress', set: { girth: 1.25, resize: true }, tab: 'fabric' }],
  ['Shape morph', 'Blend the cut of the skirt between narrow and full while it moves.', { scene: 'wear', garment: 'dress', set: { flare: 1.8 }, tab: 'fabric' }],
  ['Simulation detail by distance', 'Swaps to a coarser cloth as the camera moves away and keeps its motion.', { scene: 'flag', set: { lod: true }, tab: 'view' }],
  ['Rescue for broken threads', 'Any thread stretched past five times its length is put back.', { scene: 'wear', garment: 'dress', set: { rescue: 5 }, tab: 'contact' }]
];
const GUIDEOBJ = [
  ['Washing line', 'Two lines with a T-shirt, jeans, socks, a towel, a sheet, a vest and a skirt, each pegged to a rope that moves.', { scene: 'curtain', hang: 'line', tab: 'fabric' }],
  ['Bunting', 'Eighteen small pennants sewn along two swags of cord.', { scene: 'curtain', hang: 'bunting', tab: 'wind' }],
  ['Windsock', 'Air piles up inside the tube, so it fills and lifts as the wind grows.', { scene: 'curtain', hang: 'sock', tab: 'wind' }],
  ['Sail', 'Cut a little too full, so the wind gives it a curved belly.', { scene: 'curtain', hang: 'sail', tab: 'wind' }],
  ['Hammock', 'Cloth held by eighteen thin cords, carrying a heavy ball.', { scene: 'curtain', hang: 'hammock', tab: 'fabric' }],
  ['Ribbons', 'Narrow strips that twist and stream.', { scene: 'rope', cord: 'ribbons', tab: 'wind' }],
  ['Ribbon wand', 'Over three metres of ribbon following a moving stick, as in rhythmic gymnastics.', { scene: 'rope', cord: 'wand', tab: 'wind' }],
  ['Rope', 'One swings a ball, one hangs over a beam by friction, one falls into a coil.', { scene: 'rope', cord: 'rope', set: { ropeB: .35 }, tab: 'fabric' }],
  ['Net', 'Ropes that cross and share points. Throw the ball at it.', { scene: 'rope', cord: 'net', tab: 'contact' }],
  ['Rope bridge', 'Four ropes, planks and hangers. Pull it and let go.', { scene: 'rope', cord: 'bridge', tab: 'fabric' }],
  ['Laundry pile', 'Five pieces dropped on each other, with cloth touching cloth.', { scene: 'drape', over: 'laundry', tab: 'contact' }]
];
const MORE = [
  ['Trousers', 'Cut like the real thing: one panel for each leg, joined at the front and back rise.', { scene: 'wear', garment: 'trousers', tab: 'contact' }],
  ['Long coat', 'Three pieces sewn round the body and left open down the front.', { scene: 'wear', garment: 'coat', tab: 'contact' }],
  ['Parachute', 'Sixteen lines and a heavy basket. Air opens the canopy and sets the falling speed.', { scene: 'curtain', hang: 'chute', tab: 'wind' }],
  ['Fire', 'Heat climbs from thread to thread, chars the weave and burns through it. Water puts it out.', { scene: 'curtain', hang: 'curtain', fire: true, paint: 'fire' }],
  ['Rain and wet cloth', 'Water soaks in, wicks, drains and dries. Wet cloth is darker, heavier and clings.', { scene: 'wear', garment: 'dress', set: { rain: 1 }, tab: 'wind' }],
  ['Creases that stay', 'Fold cloth far enough and part of the fold becomes permanent.', { scene: 'drape', over: 'table', set: { crease: .8, bendK: 60 }, tab: 'fabric' }],
  ['Live sound', 'Wind, snapping cloth, rain and crackling, made from the motion as it happens.', { scene: 'flag', sound: true, tab: 'view' }]
];
const PAINT = { fire: ['Fire', 'Touch the cloth to light it. Erase puts it out.'], wet: ['Water', 'Soaks the cloth where you paint. Wet cloth will not burn.'], hold: ['Hold', 'Painted cloth stops moving on its own and stays with the body or the air.'], bend: ['Stiff', 'Painted cloth is about 40 times harder to bend.'], drag: ['Wind', 'Painted cloth catches much more wind. The rest catches little.'], press: ['Pressure', 'Pressure acts only where you paint. Turn pressure up under Wind.'], drive: ['Drive', 'The pull towards the animated shape acts only where you paint. Turn it up under Contact.'] };
const READING = [
  ['ML Deformer', 'Unreal can learn cloth from recorded simulations. It needs hours of training data for each garment.'],
  ['Garment file exchange', 'Unreal swaps patterns with Marvelous Designer and USD files. That is an authoring tool, not a simulation method.'],
  ['Incremental Potential Contact (IPC, C-IPC)', 'Li et al. 2020, 2021. Guarantees no overlap with a barrier energy. Takes seconds to minutes a frame at film quality.'],
  ['Full Offset Geometric Contact', 'Chen et al. 2025. The complete method also handles edge–edge contact on the GPU.'],
  ['Adaptive remeshing (ARCSim)', 'Narain et al. 2012. Adds triangles only where folds form.'],
  ['Global intersection analysis', 'Baraff, Witkin & Kass 2003. Finds which regions are on the wrong side. Cloth Systems untangles by contour shortening instead.'],
  ['Yarn-level cloth', 'Kaldor et al. 2008. Simulates every loop of a knit.'],
  ['Homogenised yarn materials', 'Sperl et al. 2020. Triangle cloth that behaves like measured yarn.'],
  ['Material point cloth', 'Jiang et al. 2017. Suits huge numbers of contacts with sand or snow.'],
  ['Learned cloth', 'Holden et al. 2019, HOOD 2023. Neural networks trained on simulations. Needs trained weights.'],
  ['Differentiable cloth', 'DiffCloth, Li et al. 2022. Runs the simulation backwards to find fabric settings from video.']
];
