# UI/UX & 3D World Design System

This guide translates the principles in [`CHARACTER_DEVELOPMENT_SKILLS.md`](./CHARACTER_DEVELOPMENT_SKILLS.md) into concrete engineering and visual standards for **Dino Simulator**'s interface and 3D world assets.

---

## 1. UI/UX Architecture (Strategic Subtraction & Purpose-Driven Hierarchy)

### 1.1 Viewport First (60-30-10 Allocation)
- **60%+ Unobstructed 3D World**: Keep the center viewport completely clear of floating cards, telemetry tickers, or blurred glass panels (never use `backdrop-filter` / `backdrop-blur` over WebGL).
- **30% Carved Obsidian Surfaces**: Use dark obsidian/basalt plates (`#0E0A09` to `#19120F`) with hairline tarnished-brass borders (`rgba(168, 129, 76, 0.34)`), subtle top specular rim lines, and crisp corner geometry.
- **10% High-Intent Focal Accents**: Reserve crimson (`#B91C1C` / `#DC2626`) and forged gold (`#E5B869` / `#F5C16C`) strictly for active combat states, primary CTAs, cooldown emphasis, and target thresholds.

### 1.2 Strategic Subtraction Rules for Every Screen
- **No Card-in-Card Nesting**: Separate sections inside modals, drawers, and menus using generous spacing and `1px` hairline dividers rather than nested bordered boxes.
- **Zero Static Pill Enclosures**: Display metadata (species tags, DNA counts, level, affixes, biome coordinates) as quiet unboxed text separated by `·`.
- **No Pulsating Decorative Dots**: Reserve animation for real combat telemetry (vitality critical alert, liquid globe waves, floating damage numbers, cooldown sweeps).
- **Purpose-Driven Combat Affordances**:
  - Target health bars feature subtle **25% notched divisions** so players can visually judge Execute range (`< 35% HP`) at a glance.
  - Action bars integrate a razor-thin **Growth & Mastery bar** directly along the top rim of the forged skill console (keeping progression visible without adding a separate panel).
  - Keyboard shortcuts (`[B]`, `[K]`, `[C]`, `[H]`) are surfaced consistently and quietly on every interactive control.

---

## 2. 3D World Props & Environmental Models

Every non-player 3D asset follows the same composite silhouette, sculpting, and baked-material discipline as the dinosaurs, while preserving strict `InstancedMesh` batching and zero per-frame allocations:

| Asset Category | Silhouette & Composite Structure (3–9 Parts) | Sculpting & Smart Material Pass | Biome / Purpose-Driven Logic |
| :--- | :--- | :--- | :--- |
| **Prehistoric Conifers** | Flared buttress-root `LatheGeometry` trunk + 3 staggered ribbed pine bough tiers | Baked underside foliage AO + sunlit upper needle gradient + bark roughness contrast (`0.94` vs `0.78`) | Dense highland & valley canopy anchoring vertical scale |
| **Lagoon & Coastal Palms** | Curved ringed `LatheGeometry` trunk + 7-frond arched radiating crown + coconut cluster | Baked crown-center cavity AO + warm golden-green frond tip highlights | Flexible wind-swept coastal & freshwater shoreline markers |
| **Valley Ferns** | Merged 7-frond curved radiating rosette | Darkened inner rosette cavity AO + bright frond ridges | Low ground-cover depth cues without colliding with combat visibility |
| **Stratified Boulders** | Faceted, slash-eroded layered rock geometry | Baked crevice AO + upward-facing dust/moss mask + beveled edge wear | Basalt slate on volcanic ridge; moss-dusted granite in valley |
| **Volcanic Basalt Monoliths** | Clustered hexagonal stepped basalt spires with glowing magma fissure veins | Sharp artificial/geological facets, dark low-value stone vs. emissive ember core | Iconic landmark silhouette crowning `Basalt Ridge` |
| **Primal Shrines** | 9-part altar: stepped plinth, chamfered brass collar, fluted stone column, 4 capped obelisk buttresses, dual-axis runic gimbal rings, multi-shard crystal, etched ground sigil | Strong roughness/metalness contrast (`0.88` carved basalt vs. `0.26 / 0.85` forged bronze vs. `0.14` elemental crystal) | Unmistakable beacon silhouette readable across the entire island |
| **Nephalem Glory Orbs** | Faceted golden core + 2 counter-rotating filigree bronze rings + ground aura | High-metalness specular glint (`metalness 0.72`, `roughness 0.16`) | Instant visual contrast against earthy terrain |
| **Sanctuary Nest, Eggs & Spoils** | Layered twig bowl, speckled ivory egg, rib-carved meat trophy with baked voxel AO & curvature wear | Shared sprite-stack smart material pipeline | Cohesive art direction matching player and AI dinosaurs |
| **Wild & Elite Dinosaurs** | Full multi-part anatomical rig with species-native ecology preset (`volcanic_ridge`, `arid_dune`, `lagoon_silt`, `highland_moss`) | Baked hemisphere AO + curvature edge wear + VDM plating + slash erosion | Visual unity across the entire prehistoric ecosystem |

---

## 3. Performance & Quality Invariants
1. **Instanced World Geometry**: All repeated trees, palms, ferns, boulders, monoliths, and berry bushes are rendered per biome zone with `THREE.InstancedMesh` and `computeBoundingSphere()`.
2. **Zero-GC Update Loops**: Reusable module-level `Vector3`, `Object3D`, and `Color` instances only—never allocate inside `requestAnimationFrame`.
3. **Grounded Bottom-Center Pivots**: Every prop and actor sits flush on `getTerrainHeight(x, z)` with soft radial contact shadows or grounded plinths.
