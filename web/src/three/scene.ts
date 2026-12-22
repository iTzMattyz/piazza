import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { GameConfig } from '../../../src/config/load.ts';
import type { RoomView } from '../../../src/server/protocol.ts';
import {
  BOARD, BOARD_TOP, CORNER, DIE, HALF, INNER, SLAB,
  DIST_MAX, DIST_MIN, POLAR_MAX, POLAR_MIN,
  fanOffset, homeAzimuth, houseSlots, jailSpot, spaceAtPoint, tileTransform,
} from './layout.ts';
import { buildAtlas, centreTexture, disposeAtlas, type Atlas } from './atlas.ts';
import { disposeMaterials, makeMaterials, seatMetal, type SceneMaterials } from './materials.ts';
import { disposeTokens, tokenGeometry } from './pieces.ts';

/**
 * The board, drawn.
 *
 * A pure view: given the same room and the same animation overrides it draws
 * the same frame. It reads no rule, decides no outcome and never touches the
 * socket — which is what lets it be swapped for the flat board at any moment and
 * what keeps all the geometry it relies on testable in `layout.ts` without a GPU.
 */

export type SceneDeps = {
  canvas: HTMLCanvasElement;
  config: GameConfig;
  translate: (s: string) => string;
  reducedMotion: boolean;
  onPick: (space: number) => void;
};

export type SceneView = {
  room: RoomView;
  /** Board index per player while a move is animating; falls back to state. */
  tokenAt: Record<number, number>;
  /** The viewer's seat, which decides which way round the table starts. */
  seat: number | null;
};

/** One running animation. `step` is called with 0..1 and then exactly once at 1. */
type Anim = { t0: number; ms: number; step: (k: number) => void; done?: () => void };

const FACE_Y = BOARD_TOP + 0.003;
const HOUSE_W = 0.3;
/**
 * Where the camera sits when the board is framed whole. The board's diagonal is
 * about 11 units from the middle, which at a 45-degree field needs the thick end
 * of 27 units of distance before the corners come inside the frame.
 */
const HOME_D = 14.5;
const HOME_Y = 16.5;
/**
 * What the camera rests on. Not the middle of the board: seen in perspective
 * from above and in front, the near half of the board covers more of the screen
 * than the far half, so aiming at the origin leaves the board sitting low with a
 * bank of empty table beneath it. Looking slightly nearer the viewer lifts it
 * back to the middle of the frame.
 */
const REST_Z = 1.15;
/** How long a new house takes to spring up out of the board. */
const POP_MS = 300;
const UP = new THREE.Vector3(0, 1, 0);

export class BoardScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly mats: SceneMaterials;
  private readonly atlas: Atlas;
  private readonly deps: SceneDeps;

  private readonly table = new THREE.Group();
  private readonly tokens = new Map<number, THREE.Mesh>();
  private readonly marks = new THREE.Group();
  private houses!: THREE.InstancedMesh;
  private hotels!: THREE.InstancedMesh;
  private dice: THREE.Mesh[] = [];
  private centreTex: THREE.CanvasTexture;

  private anims: Anim[] = [];
  private frame = 0;
  private raf: number | null = null;
  private disposed = false;

  /** Tokens the animation owns this instant; `update` leaves them where they are. */
  private held = new Set<number>();
  /** Last drawn ownership signature, so decals are rebuilt only when they change. */
  private marksKey = '';
  /** Spaces whose newest building is still rising, and when it started. */
  private readonly pops = new Map<number, number>();
  /** The last view drawn, so the loop can re-place buildings mid-pop. */
  private lastView: SceneView | null = null;
  /** Where the camera is looking, eased toward `focus`. */
  private readonly lookAt = new THREE.Vector3(0, 0, REST_Z);
  private readonly focus = new THREE.Vector3(0, 0, REST_Z);
  private homed = false;

  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP);
  private down: { x: number; y: number } | null = null;

  constructor(deps: SceneDeps) {
    this.deps = deps;
    const { canvas, config } = deps;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.background = new THREE.Color(0x120d09);
    this.scene.fog = new THREE.Fog(0x120d09, 44, 96);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
    this.camera.position.set(0, HOME_Y, HOME_D);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minPolarAngle = POLAR_MIN;
    this.controls.maxPolarAngle = POLAR_MAX;
    this.controls.minDistance = DIST_MIN;
    this.controls.maxDistance = DIST_MAX;
    this.controls.rotateSpeed = 0.6;
    this.controls.zoomSpeed = 0.7;

    this.mats = makeMaterials(
      (config.rules.theme_colors as Record<string, string>).board,
    );
    this.atlas = buildAtlas(config, deps.translate);
    this.centreTex = centreTexture(deps.translate(config.rules.board_title));

    this.buildLights();
    this.buildTable();
    this.buildBoard();
    this.buildBuildings();
    this.buildDice();
    this.scene.add(this.table, this.marks);

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('dblclick', this.home);
    document.addEventListener('visibilitychange', this.onVisibility);

    this.loop();
  }

  // ---------------------------------------------------------------- building

  private buildLights() {
    const key = new THREE.DirectionalLight(0xfff3e0, 2.6);
    key.position.set(9, 19, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const cam = key.shadow.camera;
    cam.left = -(HALF + 2); cam.right = HALF + 2;
    cam.top = HALF + 2; cam.bottom = -(HALF + 2);
    cam.near = 1; cam.far = 48;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;

    const rim = new THREE.DirectionalLight(0x9fc4ff, 0.5);
    rim.position.set(-11, 8, -12);

    this.scene.add(key, rim, new THREE.HemisphereLight(0xbfd8ff, 0x2a1c12, 0.6));
  }

  private buildTable() {
    const top = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), this.mats.table);
    top.rotation.x = -Math.PI / 2;
    top.position.y = -0.02;
    top.receiveShadow = true;
    this.table.add(top);
  }

  private buildBoard() {
    // Felt lip, then the slab, then the printed faces and the brass trim.
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD + 1.5, 0.12, BOARD + 1.5), this.mats.boardFelt,
    );
    lip.position.y = 0.06;
    lip.receiveShadow = true;

    const slab = new THREE.Mesh(new THREE.BoxGeometry(BOARD, SLAB, BOARD), this.mats.boardEdge);
    slab.position.y = SLAB / 2;
    slab.castShadow = true;
    slab.receiveShadow = true;

    // The middle of the board: one quad carrying the title.
    const field = new THREE.Mesh(
      new THREE.PlaneGeometry(INNER * 2, INNER * 2),
      new THREE.MeshStandardMaterial({ map: this.centreTex, roughness: 0.9 }),
    );
    field.rotation.x = -Math.PI / 2;
    field.position.y = FACE_Y - 0.001;
    field.receiveShadow = true;

    this.table.add(lip, slab, field, this.printedFaces(), this.trim());
  }

  /**
   * All forty printed faces as one geometry. Each is a quad UV-mapped into the
   * atlas and rotated to its edge, merged by hand into a single buffer so the
   * whole board costs one draw call rather than forty.
   */
  private printedFaces(): THREE.Mesh {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], nor: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t = tileTransform(i);
      const cell = this.atlas.uv(i);
      const hw = t.w / 2, hd = t.d / 2;
      // Corners of the tile, then the same corners in the atlas. `rotY` decides
      // which way up the printing reads, so the UVs are rotated, not the quad.
      const quad: [number, number][] = [
        [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd],
      ];
      // UV corners in reading order for an unrotated (bottom-edge) tile: the
      // top of the print faces the middle of the board, which is -Z.
      const uvs: [number, number][] = [
        [cell.u, cell.v + cell.h], [cell.u + cell.w, cell.v + cell.h],
        [cell.u + cell.w, cell.v], [cell.u, cell.v],
      ];
      // Turn the printing, not the quad — and turn it *against* the tile's own
      // rotation, so the top of the print always faces the middle of the board.
      // Adding the turns instead lands the colour band on the outer rim for the
      // two side columns, which is the wrong edge of a real board.
      const turns = Math.round(t.rotY / (Math.PI / 2)) & 3;
      const base = pos.length / 3;
      quad.forEach(([x, z], n) => {
        pos.push(t.x + x, FACE_Y, t.z + z);
        nor.push(0, 1, 0);
        const [u, v] = uvs[(n - turns + 4) % 4]!;
        uv.push(u, v);
      });
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);

    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: this.atlas.texture, roughness: 0.86, metalness: 0,
    }));
    mesh.receiveShadow = true;
    return mesh;
  }

  /** A brass rail around the board's rim. */
  private trim(): THREE.Group {
    const g = new THREE.Group();
    const t = 0.16, h = 0.1;
    const long = new THREE.BoxGeometry(BOARD + t * 2, h, t);
    const side = new THREE.BoxGeometry(t, h, BOARD + t * 2);
    const at = (geo: THREE.BufferGeometry, x: number, z: number) => {
      const m = new THREE.Mesh(geo, this.mats.brass);
      m.position.set(x, SLAB + h / 2 - 0.02, z);
      m.castShadow = true;
      g.add(m);
    };
    at(long, 0, HALF + t / 2);
    at(long, 0, -(HALF + t / 2));
    at(side, HALF + t / 2, 0);
    at(side, -(HALF + t / 2), 0);
    return g;
  }

  private buildBuildings() {
    // A house is a block with a pitched roof; a hotel is the same, longer.
    const house = houseGeometry(HOUSE_W, 0.2, 0.26, 0.14);
    const hotel = houseGeometry(HOUSE_W * 2.1, 0.24, 0.3, 0.16);

    this.houses = new THREE.InstancedMesh(house, this.mats.house, 40 * 4);
    this.hotels = new THREE.InstancedMesh(hotel, this.mats.hotel, 40);
    for (const m of [this.houses, this.hotels]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      this.table.add(m);
    }
  }

  private buildDice() {
    const geo = new THREE.BoxGeometry(DIE, DIE, DIE);
    this.dice = [0, 1].map(() => {
      const m = new THREE.Mesh(geo, this.mats.die);
      m.castShadow = true;
      m.visible = false;
      this.table.add(m);
      return m;
    });
  }

  // ------------------------------------------------------------------ update

  /** Idempotent, and cheap enough to call on every React render. */
  update(view: SceneView): void {
    if (this.disposed) return;
    const state = view.room.state;
    if (!state) return;

    if (!this.homed) {
      this.homed = true;
      this.controls.minAzimuthAngle = -Infinity;
      this.controls.maxAzimuthAngle = Infinity;
      const a = homeAzimuth(view.seat, view.room.seats.length);
      this.camera.position.set(Math.sin(a) * HOME_D, HOME_Y, Math.cos(a) * HOME_D);
      this.controls.update();
    }

    this.lastView = view;
    this.syncTokens(view);
    this.syncBuildings(view);
    this.syncMarks(view);

    // The camera frames whatever the game is currently about.
    const phase = state.phase;
    if (phase.kind === 'auction') {
      const t = tileTransform(phase.space);
      this.focus.set(t.x * 0.55, 0, t.z * 0.55);
    } else if (!this.anims.length) {
      this.focus.set(0, 0, REST_Z);
    }
  }

  private syncTokens(view: SceneView) {
    const state = view.room.state!;
    const alive = state.players.filter(p => !p.bankrupt);
    const live = new Set(alive.map(p => p.id));

    for (const [id, mesh] of this.tokens) {
      if (!live.has(id)) {
        this.table.remove(mesh);
        this.tokens.delete(id);
      }
    }

    // On jail, prisoners and visitors fan out separately: one inside the cell,
    // the other along the outer strip.
    const board = view.room.config.board;
    const where = (p: (typeof alive)[number]) => {
      const at = view.tokenAt[p.id] ?? p.pos;
      const jail = board[at]?.type === 'jail' ? p.inJail : null;
      return { at, jail, key: `${at}:${jail}` };
    };
    const perSpace = new Map<string, number[]>();
    for (const p of alive) {
      const { key } = where(p);
      perSpace.set(key, [...(perSpace.get(key) ?? []), p.id]);
    }

    for (const p of alive) {
      let mesh = this.tokens.get(p.id);
      const color = view.room.seats[p.id]?.color ?? '#888888';
      if (!mesh) {
        mesh = new THREE.Mesh(tokenGeometry(p.token), seatMetal(color));
        mesh.castShadow = true;
        this.tokens.set(p.id, mesh);
        this.table.add(mesh);
      } else if (mesh.material !== seatMetal(color)) {
        mesh.material = seatMetal(color);
      }
      // A hop owns the token until it lands; snapping it here would undo it.
      if (this.held.has(p.id)) continue;

      const { at, jail, key } = where(p);
      const mates = perSpace.get(key) ?? [p.id];
      const spot = jail === null
        ? this.tokenSpot(at, mates.indexOf(p.id), mates.length)
        : jailSpot(at, mates.indexOf(p.id), jail);
      mesh.position.set(spot.x, BOARD_TOP, spot.z);
      mesh.rotation.y = tileTransform(at).rotY;
      mesh.scale.setScalar(1);
    }
  }

  /** Where a token stands: its space, fanned out if it is sharing. */
  tokenSpot(space: number, nth: number, of: number): { x: number; z: number } {
    const t = tileTransform(space);
    const f = fanOffset(nth, of);
    // The fan is in tile-local terms, so it turns with the tile.
    const c = Math.cos(t.rotY), s = Math.sin(t.rotY);
    return { x: t.x + f.x * c + f.z * s, z: t.z - f.x * s + f.z * c };
  }

  private syncBuildings(view: SceneView) {
    const state = view.room.state;
    if (!state) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const now = performance.now();
    let h = 0, ho = 0;

    for (const [key, prop] of Object.entries(state.properties)) {
      const i = Number(key);
      if (!prop.houses) continue;
      const slots = houseSlots(i, prop.houses);
      const rotY = tileTransform(i).rotY;
      q.setFromAxisAngle(UP, rotY);
      // Only the building that just went up springs; the rest of the street
      // stays put, which is what makes the new one read as new.
      const grow = this.popScale(i, now);
      slots.forEach((slot, n) => {
        const last = n === slots.length - 1;
        const s = last ? grow : 1;
        pos.set(slot.x, BOARD_TOP, slot.z);
        scale.set(s, s, s);
        m.compose(pos, q, scale);
        if (prop.houses >= 5) this.hotels.setMatrixAt(ho++, m);
        else this.houses.setMatrixAt(h++, m);
      });
    }

    this.houses.count = h;
    this.hotels.count = ho;
    this.houses.instanceMatrix.needsUpdate = true;
    this.hotels.instanceMatrix.needsUpdate = true;
  }

  /**
   * How far up a just-built house has sprung, overshooting a little before it
   * settles. Reduced motion skips the spring and puts the house straight up.
   */
  private popScale(space: number, now: number): number {
    const t0 = this.pops.get(space);
    if (t0 === undefined) return 1;
    const k = (now - t0) / POP_MS;
    if (k >= 1) {
      this.pops.delete(space);
      return 1;
    }
    const b = k - 1;
    return 1 + 2.70158 * b * b * b + 1.70158 * b * b;
  }

  /** Spring the newest building on a space up out of the board. */
  popBuilding(space: number): void {
    if (this.deps.reducedMotion) return;
    this.pops.set(space, performance.now());
  }

  /**
   * Owner stripes and mortgage marks. Rebuilt only when the ownership of the
   * board actually changes — a purchase, a mortgage, a bankruptcy — rather than
   * on every frame of a move.
   */
  private syncMarks(view: SceneView) {
    const state = view.room.state!;
    const key = Object.entries(state.properties)
      .map(([i, p]) => `${i}:${p.owner ?? '-'}:${p.mortgaged ? 'm' : ''}`)
      .join('|');
    if (key === this.marksKey) return;
    this.marksKey = key;

    for (const child of this.marks.children.splice(0)) {
      (child as THREE.Mesh).geometry.dispose();
      const mat = (child as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach(x => x.dispose()); else mat.dispose();
    }

    for (const [k, prop] of Object.entries(state.properties)) {
      const i = Number(k);
      const t = tileTransform(i);
      if (prop.owner !== null) {
        const color = view.room.seats[prop.owner]?.color ?? '#888888';
        // A stripe along the tile's outer edge, so it reads without hiding the print.
        const thin = 0.1;
        const horizontal = Math.abs(t.z) > INNER;
        const w = horizontal ? t.w : thin;
        const d = horizontal ? thin : t.d;
        const stripe = new THREE.Mesh(
          new THREE.PlaneGeometry(w, d),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(color) }),
        );
        stripe.rotation.x = -Math.PI / 2;
        const push = (horizontal ? t.d : t.w) / 2 - thin / 2;
        stripe.position.set(
          t.x + (horizontal ? 0 : Math.sign(t.x) * push),
          FACE_Y + 0.002,
          t.z + (horizontal ? Math.sign(t.z) * push : 0),
        );
        this.marks.add(stripe);
      }
      if (prop.mortgaged) {
        const veil = new THREE.Mesh(
          new THREE.PlaneGeometry(t.w * 0.96, t.d * 0.96),
          new THREE.MeshBasicMaterial({ color: 0x1b1207, transparent: true, opacity: 0.45 }),
        );
        veil.rotation.x = -Math.PI / 2;
        veil.position.set(t.x, FACE_Y + 0.003, t.z);
        this.marks.add(veil);
      }
    }
  }

  // -------------------------------------------------------------- animations

  /** Queue an animation. Returns the object so a caller can chain from `done`. */
  animate(ms: number, step: (k: number) => void, done?: () => void): void {
    if (this.deps.reducedMotion) {
      step(1);
      done?.();
      return;
    }
    this.anims.push({ t0: performance.now(), ms: Math.max(1, ms), step, done });
  }

  /** Hold a token so `update` stops placing it, until `release` is called. */
  hold(player: number) { this.held.add(player); }
  release(player: number) { this.held.delete(player); }

  tokenMesh(player: number): THREE.Mesh | undefined { return this.tokens.get(player); }
  diceMeshes(): THREE.Mesh[] { return this.dice; }
  get reducedMotion(): boolean { return this.deps.reducedMotion; }

  /** Point the camera at a space for a beat, then let it drift back. */
  lookAtSpace(space: number | null) {
    if (space === null) { this.focus.set(0, 0, REST_Z); return; }
    const t = tileTransform(space);
    this.focus.set(t.x * 0.55, 0, t.z * 0.55);
  }

  home = () => {
    this.focus.set(0, 0, REST_Z);
    this.controls.target.set(0, 0, REST_Z);
    const a = this.controls.getAzimuthalAngle();
    this.camera.position.set(Math.sin(a) * HOME_D, HOME_Y, Math.cos(a) * HOME_D);
    this.controls.update();
  };

  // -------------------------------------------------------------------- loop

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);

    const now = performance.now();
    if (this.anims.length) {
      const still: Anim[] = [];
      for (const a of this.anims) {
        const k = Math.min(1, (now - a.t0) / a.ms);
        a.step(k);
        if (k < 1) still.push(a);
        else a.done?.();
      }
      this.anims = still;
    }

    // A building that is still springing needs re-placing every frame, not only
    // when React happens to re-render.
    if (this.pops.size && this.lastView) this.syncBuildings(this.lastView);

    // Ease what the camera is pointed at rather than cutting to it.
    this.lookAt.lerp(this.focus, this.deps.reducedMotion ? 1 : 0.06);
    this.controls.target.copy(this.lookAt);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.frame++;
  };

  private onVisibility = () => {
    if (document.hidden) {
      if (this.raf !== null) cancelAnimationFrame(this.raf);
      this.raf = null;
    } else if (this.raf === null && !this.disposed) {
      this.loop();
    }
  };

  resize(w: number, h: number): void {
    if (this.disposed || w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    // On an upright phone, zoom out until the board's width fits.
    const fit = Math.max(1, 1.12 / this.camera.aspect);
    this.camera.fov = 2 * Math.atan(Math.tan(Math.PI / 8) * fit) * 180 / Math.PI;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  // ----------------------------------------------------------------- picking

  private onPointerDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY };
  };

  /**
   * A click counts only if the pointer barely moved, so dragging the board
   * around never opens a deed. The hit point goes through `spaceAtPoint`, which
   * is arithmetic on one plane rather than forty collision meshes.
   */
  private onPointerUp = (e: PointerEvent) => {
    const from = this.down;
    this.down = null;
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 5) return;

    const rect = this.deps.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(this.plane, hit)) return;
    const space = spaceAtPoint(hit.x, hit.z);
    if (space !== null) this.deps.onPick(space);
  };

  // ----------------------------------------------------------------- teardown

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;

    const { canvas } = this.deps;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('dblclick', this.home);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.controls.dispose();

    this.scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach(x => x?.dispose());
      else mat?.dispose();
    });
    this.centreTex.dispose();
    disposeAtlas(this.atlas);
    disposeMaterials();
    disposeTokens();
    this.renderer.dispose();
  }
}

/** A little building: a block with a pitched roof, built as one geometry. */
function houseGeometry(w: number, h: number, d: number, roof: number): THREE.BufferGeometry {
  const hw = w / 2, hd = d / 2;
  const pos: number[] = [];
  const tri = (
    a: [number, number, number], b: [number, number, number], c: [number, number, number],
  ) => { pos.push(...a, ...b, ...c); };
  const quad = (
    a: [number, number, number], b: [number, number, number],
    c: [number, number, number], d2: [number, number, number],
  ) => { tri(a, b, c); tri(a, c, d2); };

  // Walls.
  quad([-hw, 0, hd], [hw, 0, hd], [hw, h, hd], [-hw, h, hd]);
  quad([hw, 0, -hd], [-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd]);
  quad([hw, 0, hd], [hw, 0, -hd], [hw, h, -hd], [hw, h, hd]);
  quad([-hw, 0, -hd], [-hw, 0, hd], [-hw, h, hd], [-hw, h, -hd]);
  // Roof: two slopes meeting at a ridge, and a gable each end.
  const top = h + roof;
  quad([-hw, h, hd], [hw, h, hd], [hw, top, 0], [-hw, top, 0]);
  quad([hw, h, -hd], [-hw, h, -hd], [-hw, top, 0], [hw, top, 0]);
  tri([hw, h, hd], [hw, h, -hd], [hw, top, 0]);
  tri([-hw, h, -hd], [-hw, h, hd], [-hw, top, 0]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}
