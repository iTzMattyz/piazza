import type { EventFx } from '../../../src/engine/state.ts';
import { BOARD_TOP, DIE, diceEuler, hopArc, restY, tileTransform } from './layout.ts';
import type { BoardScene } from './scene.ts';
import { sound } from './sound.ts';

/**
 * The fx queue, in three dimensions.
 *
 * The beats and their timings are the ones `net.ts` already plays for the flat
 * board — this only decides what the scene does during each one, so the two
 * views stay in step and there is one place where pacing lives.
 */

/** Milliseconds a token spends on each space of a move; matches net.ts's HOP_MS. */
const HOP_MS = 55;

export type FxOpts = {
  /** How many spaces the move covers, so a long run is not a machine-gun. */
  boardLength: number;
};

export function applyFx(scene: BoardScene | null, fx: EventFx, opts: FxOpts): void {
  if (!scene) {
    // The flat board is showing; the sounds still belong to the game, not the view.
    ambientSound(fx);
    return;
  }
  switch (fx.kind) {
    case 'dice': return throwDice(scene, fx.d1, fx.d2);
    case 'move': return hop(scene, fx, opts);
    case 'build': return raise(scene, fx.space, fx.houses);
    case 'jail': {
      sound.play('jail');
      return;
    }
    case 'cash': {
      sound.play(fx.delta >= 0 ? 'gain' : 'loss');
      return;
    }
    case 'card': {
      sound.play('card');
      return;
    }
    case 'pay':
      return;
  }
}

function ambientSound(fx: EventFx): void {
  switch (fx.kind) {
    case 'dice': sound.play('dice'); break;
    case 'build': sound.play('build'); break;
    case 'jail': sound.play('jail'); break;
    case 'card': sound.play('card'); break;
    case 'cash': sound.play(fx.delta >= 0 ? 'gain' : 'loss'); break;
    default: break;
  }
}

/**
 * The token jumps space by space rather than sliding, which is how a hand moves
 * a piece and what makes a seven readable as a seven.
 */
function hop(scene: BoardScene, fx: Extract<EventFx, { kind: 'move' }>, opts: FxOpts): void {
  const mesh = scene.tokenMesh(fx.player);
  if (!mesh) return;

  const n = opts.boardLength;
  const back = fx.to < fx.from && !fx.passedGo;
  const steps: number[] = [];
  let at = fx.from;
  while (at !== fx.to && steps.length <= n) {
    at = back ? (at - 1 + n) % n : (at + 1) % n;
    steps.push(at);
  }
  if (steps.length === 0) return;

  scene.hold(fx.player);
  const start = mesh.position.clone();

  const walk = (k: number) => {
    if (k >= steps.length) {
      scene.release(fx.player);
      scene.lookAtSpace(null);
      return;
    }
    const space = steps[k]!;
    const from = k === 0
      ? { x: start.x, z: start.z }
      : { x: mesh.position.x, z: mesh.position.z };
    const t = tileTransform(space);
    const to = { x: t.x, z: t.z };

    // Turn to face the travel, so a piece never walks backwards up the board.
    const heading = Math.atan2(to.x - from.x, to.z - from.z);
    mesh.rotation.y = heading;

    // A long move gets a quieter footfall, or ten spaces is a drum roll.
    if (steps.length < 5 || k % 2 === 0) sound.play('hop');

    scene.animate(HOP_MS, p => {
      const a = hopArc(from, to, p);
      mesh.position.set(a.x, BOARD_TOP + a.y, a.z);
      // Squash on the way down, so the landing has some weight to it.
      const squash = p > 0.82 ? 1 - (p - 0.82) * 0.7 : 1;
      mesh.scale.set(1 / squash, squash, 1 / squash);
    }, () => {
      mesh.scale.setScalar(1);
      scene.lookAtSpace(space);
      walk(k + 1);
    });
  };

  walk(0);
}

/**
 * Both dice thrown across the board, tumbling onto the value the server rolled.
 * The landing orientation is computed, never simulated, so a die cannot come to
 * rest showing a number the board disagrees with.
 */
function throwDice(scene: BoardScene, d1: number, d2: number): void {
  sound.play('dice');
  const dice = scene.diceMeshes();
  [d1, d2].forEach((value, n) => {
    const die = dice[n];
    if (!die) return;
    die.visible = true;

    const land = { x: n === 0 ? -1.1 : 1.1, y: restY(DIE), z: 1.6 };
    const from = { x: land.x * 2.4 - 1, y: BOARD_TOP + 4.2, z: 7.4 };
    const [ex, ey, ez] = diceEuler(value);
    // Whole extra turns cancel at the end, so however the timing falls the die
    // settles square on its face rather than stranded mid-tumble on the wrong one.
    const spin = 3 + n;

    const settle = () => {
      die.position.set(land.x, land.y, land.z);
      die.rotation.set(ex, ey, ez);
    };
    if (scene.reducedMotion) return settle();

    scene.animate(620, p => {
      const e = 1 - Math.pow(1 - p, 2.2);
      // Two bounces on the way down, fading out as the die loses its energy.
      const bounce = Math.abs(Math.sin(p * Math.PI * 2.2)) * (1 - p) * 1.7;
      die.position.set(
        from.x + (land.x - from.x) * e,
        from.y + (land.y - from.y) * e + bounce,
        from.z + (land.z - from.z) * e,
      );
      const left = (1 - p) * spin * Math.PI * 2;
      die.rotation.set(ex + left, ey + left, ez + left);
    }, settle);
  });
}

/** A building going up, or coming down. */
function raise(scene: BoardScene, space: number, houses: number): void {
  sound.play('build');
  scene.lookAtSpace(space);
  scene.popBuilding(space);
  // The buildings themselves are placed by `update` from the room snapshot, so
  // this beat only paces the queue and lets the camera hold on the street. A
  // hotel is worth a moment longer on screen than a house.
  scene.animate(houses >= 5 ? 320 : 220, () => { /* held */ }, () => scene.lookAtSpace(null));
}
