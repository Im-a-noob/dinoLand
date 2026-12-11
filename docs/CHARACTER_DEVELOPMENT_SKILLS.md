# Character Development & Technical Execution Skills Handbook

This document codifies the core AAA character, prop, and environment craft principles governing **Dino Simulator**. Every creature rig, world landmark, material pass, and UI surface in this project should be evaluated against these three pillars.

---

## 1. Character Development Framework

### 1.1 Structured Iteration
Progress every asset intentionally through three distinct, verifiable stages rather than jumping straight into micro-detail:
1. **Stage 01 — Blockout (Ideation & Rough Sculpture)**
   - Establish macro silhouette, mass distribution, center of gravity, and anatomical proportions.
   - Verify scale relationships against the player camera and surrounding terrain before carving detail.
2. **Stage 02 — Silhouette & Ecology Refinement**
   - Refine anatomical rhythm, posture, limb taper, and silhouette breaks (e.g., dorsal sails, brow ridges, crest profiles).
   - Validate readability at gameplay distance using a flat unlit **Silhouette Check**.
3. **Stage 03 — Final Fixation**
   - Lock the base sculpture, apply structural plating and weathering passes, bake mesh maps, and calibrate PBR roughness/metalness.

### 1.2 Strategic Subtraction
Prioritize **subtraction over addition**. Adding surface noise weakens readability; removing unnecessary clutter produces iconic, memorable forms:
- Strip stray edge voxels, redundant ornamental shapes, and visual noise from silhouettes.
- In UI/UX, remove nested boxes, redundant badges, decorative status dots, and competing visual accents so the primary focal point reads instantly.
- Test every design element with one question: *If we remove this, does the silhouette or interaction become clearer?*

### 1.3 Purpose-Driven Logic
Ground every visual and mechanical decision in the subject's **environment, ecology, or narrative function**:
- **Arid / Desert Hunters** (`raptor`, `arid_dune`): Lean athletic proportions, sun-bleached dust gradients, high-roughness dry scales.
- **Volcanic / Ridge Predators** (`trex`, `volcanic_ridge`): Heavy basalt armor plating, char-darkened cavities, high-impact jaw mass.
- **Aquatic / Lagoon Stalkers** (`spino`, `lagoon_silt`): Low-roughness damp sheen, silt-stained underbellies, streamlined dorsal sail and paddle tail.
- **Highland Grazers / Tanks** (`triceratops`, `highland_moss`): Thick defensive frill and horns, mossy lichen accumulation on upper plates.
- **Artificial / Mechanical Constructs** (`obsidian_construct`): Cold, sharp, faceted metallic surfaces (`roughness < 0.35`, elevated `metalness`) with stark geometric wear that deliberately contrasts organic fauna.

---

## 2. Technical Execution & Workflow

### 2.1 Efficiency in Sculpting
Use repeatable procedural sculpting brushes to achieve high-craft detail without ballooning draw calls or geometry cost:
- **VDM Structural Plating (`stampVdmPlate`)**: Stamp directional osteoderms, brow plates, rib flanges, and stone/bronze trim consistently across meshes.
- **Slash Erosion (`carveSlashErosion`)**: Carve directional wear grooves, battle scars, strata fractures, and natural wind/water weathering across flanks and rock faces.

### 2.2 Prototyping Simulations
Test dynamic movement and deformation early on a live turntable before locking final meshes:
- Preview core action loops (**Idle, Sprint, 3-Hit Combo, Heavy Slam, Roar, Cataclysm Leap**) while inspecting secondary motion.
- Validate how muscle volume, ribcage breathing, neck follow-through, and tail momentum behave under real combat transitions.

### 2.3 Smart Procedural Materials
Bake high-detail sculptural geometry data into reusable mesh maps so materials adapt automatically across species, skins, and props:
- **Baked Ambient Occlusion (AO)**: Hemisphere neighbor occlusion darkening deep cavities, undersides, and joint creases.
- **Curvature Mask**: Highlights protruding convex edges for procedural edge wear, chipped bone, and material peeling.
- **World-Up / Height Mask**: Drives biome dust, lagoon silt, highland lichen, or ash settling naturally on upward-facing and ground-contact surfaces.
- **Micro-Erosion Bump Maps**: Procedural grain textures paired with calibrated PBR roughness/metalness contrast (`>= 0.25` roughness separation between adjacent materials like stone vs. bronze or matte hide vs. glossy claws).

### 2.4 Bio-Mechanical Realism
Anchor animations in real anatomical structure and spring kinematics optimized for 60 FPS real-time play:
- Articulated skeletal hierarchy: **spine → ribcage → cervical/cranium → jaw**, **caudal tail chain**, and **femur-knee-tibia-ankle** limb pivots.
- Live second-order spring physics: cervical inertial lag, propagating caudal counter-torque, landing squash-and-stretch impact recovery, ribcage breathing expansion, and stride thigh flex.
- Inspectable via **Bio-Mech X-Ray** mode and **3D Skeletal & Tendon Overlay**.

---

## 3. Team Mindset & Collaboration

### 3.1 Interdisciplinary Brainstorming
Evaluate every character, prop, and HUD change through four complementary studio lenses:
- **Art Direction**: Silhouette clarity, value contrast, Strategic Subtraction, and clay/AO volume balance.
- **Combat Design**: Attack-axis readability under isometric/orbit cameras, telegraphing, and kinetic follow-through.
- **Tech Art**: Zero-GC buffer pooling, instanced rendering, baked mesh maps, and joint pivot alignment.
- **Ecology & Lore**: Habitat cohesion, weathering logic, and organic vs. artificial material contrast.

### 3.2 Objective Review Cycles
Detach personal attachment from individual elements during review:
- Ground critiques in measurable telemetry (active vs. subtracted voxels, baked AO/curvature averages, silhouette aspect ratio, draw calls, frame time) rather than subjective opinion.
- Pair every critique with a direct, non-destructive iterative action so improvements can be tested live and rolled back cleanly.
