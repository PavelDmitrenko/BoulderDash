/* Headless autoplay check: proves the level is beatable using only real inputs.
 * Run: node tests/autoplay.js  (optional level path arg for experiments) */
const path = require('path');
const Level = require(path.join(__dirname, '..', 'js', 'level.js'));
const Engine = require(path.join(__dirname, '..', 'js', 'engine.js'));

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1]
];

function enemyNext(engine, enemy) {
  if (!enemy) return null;
  let start = DIRS.findIndex((d) => d[0] === enemy.dirX && d[1] === enemy.dirY);
  if (start < 0) start = 0;
  for (let k = 0; k < 4; k++) {
    const [dx, dy] = DIRS[(start + k) % 4];
    const nx = enemy.x + dx;
    const ny = enemy.y + dy;
    if (!engine.inside(nx, ny)) continue;
    if (engine.tiles[ny][nx] !== Level.TILE.EMPTY) continue;
    if (engine.objAt[ny][nx]) continue;
    if (engine.isExitAt(nx, ny)) continue;
    if (engine.enemyAt[ny][nx]) continue;
    return { x: nx, y: ny };
  }
  return { x: enemy.x, y: enemy.y };
}

function collectibles(engine) {
  return engine.objects.filter((o) => o.type !== Level.OBJ.BOULDER);
}

function isSafeTarget(engine, x, y, forPush) {
  if (!engine.inside(x, y)) return false;
  if (engine.tiles[y][x] === Level.TILE.WALL) return false;
  const e = engine.enemyAtCell(x, y);
  if (e) return false;
  const next = enemyNext(engine, engine.enemies[0]);
  if (next && next.x === x && next.y === y) return false;
  const obj = engine.objectAt(x, y);
  if (obj) {
    if (obj.type === Level.OBJ.BOULDER) {
      if (forPush) return true;
      return false;
    }
  }
  // A rock directly above will fall if we dig/collect the support here.
  const above = engine.objectAt(x, y - 1);
  if (above) return false;
  return true;
}

function bfs(engine, start, goalFn, opts = {}) {
  const key = (x, y) => y * engine.cols + x;
  const q = [[start.x, start.y]];
  const prev = new Map();
  prev.set(key(start.x, start.y), null);
  while (q.length) {
    const [x, y] = q.shift();
    if (!(x === start.x && y === start.y) && goalFn(x, y, engine)) {
      const path = [];
      let cur = key(x, y);
      let cx = x;
      let cy = y;
      while (cur !== null) {
        path.push([cx, cy]);
        const p = prev.get(cur);
        if (!p) break;
        cx = p[0];
        cy = p[1];
        cur = key(cx, cy);
      }
      path.reverse();
      return path;
    }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      const k = key(nx, ny);
      if (prev.has(k)) continue;
      if (!engine.inside(nx, ny)) continue;
      const tile = engine.tiles[ny][nx];
      if (tile === Level.TILE.WALL) continue;
      const enemy = engine.enemyAtCell(nx, ny);
      if (enemy) continue;
      const obj = engine.objectAt(nx, ny);
      if (obj) {
        if (obj.type === Level.OBJ.BOULDER) {
          // Allow pushing boulders horizontally if destination is empty.
          if (dx === 0) continue;
          const bx = nx + dx;
          if (!engine.inside(bx, ny)) continue;
          if (engine.tiles[ny][bx] !== Level.TILE.EMPTY) continue;
          if (engine.objAt[ny][bx]) continue;
          if (engine.isExitAt(bx, ny)) continue;
          if (engine.enemyAt[ny][bx]) continue;
        }
      }
      if (engine.isExitAt(nx, ny) && !engine.exitOpen) continue;
      if (engine.objectAt(nx, ny - 1)) continue; // never walk under a rock
      prev.set(k, [x, y]);
      q.push([nx, ny]);
    }
  }
  return null;
}

function solve(level, maxTicks = 5000, quiet = false) {
  const out = quiet ? () => {} : (...args) => console.log(...args);
  const engine = new Engine(level);
  let ticks = 0;
  let stuck = 0;
  let waited = 0;
  let path = null;
  let mode = '';
  let log = [];

  function press(dx, dy) {
    engine.setInput(dx, dy);
    engine.tick();
    ticks++;
    const events = engine.drainEvents();
    if (engine.status !== 'playing') return events;
    return events;
  }

  while (ticks < maxTicks && engine.status === 'playing') {
    const p = engine.player;
    const needCollect = engine.collected < level.quota || !engine.exitOpen;
    if (!needCollect) mode = 'exit';
    else mode = 'collect';

    // Plan: exit if open, otherwise nearest reachable collectible.
    if (!path || path.length === 0) {
      if (mode === 'exit') {
        path = bfs(engine, p, (x, y) => engine.isExitAt(x, y) && engine.exitOpen);
        if (!path) {
          out('NO PATH TO EXIT');
          break;
        }
        log.push(`exit path len=${path.length}`);
      } else {
        path = bfs(engine, p, (x, y) => {
          const o = engine.objectAt(x, y);
          return o && o.type !== Level.OBJ.BOULDER;
        });
        if (!path) {
          // Maybe finish with quota already met (exit open handles; otherwise impossible)
          path = bfs(engine, p, (x, y) => engine.isExitAt(x, y) && engine.exitOpen);
          if (!path) {
            out('NO PATH TO COLLECTIBLE, collected=', engine.collected, 'pos', p.x, p.y);
            break;
          }
          mode = 'exit';
        }
      }
    }

    const next = path[0];
    const dx = next[0] - p.x;
    const dy = next[1] - p.y;

    // Firefly safety: don't step into or wait in the firefly's next cell.
    const e = engine.enemies[0];
    const eNext = enemyNext(engine, e);
    const dangerNow = e && e.x === p.x && e.y === p.y;
    const dangerNext = eNext && eNext.x === p.x && eNext.y === p.y;
    const targetDangerNext = eNext && eNext.x === next[0] && eNext.y === next[1];
    const targetHasEnemy = engine.enemyAtCell(next[0], next[1]);

    if (targetHasEnemy || targetDangerNext) {
      // Wait if current cell is safe, else retreat to the nearest safe cell.
      if (!dangerNext) {
        press(0, 0);
        path = null;
        waited++;
        log.push(`wait at ${p.x},${p.y} (enemy ${eNext.x},${eNext.y})`);
        continue;
      }
      // Run away: BFS to a cell not in enemy path for next two steps.
      const safe = bfs(engine, p, (x, y) => {
        if (x === p.x && y === p.y) return false;
        const en = engine.enemies[0];
        const n1 = enemyNext(engine, en);
        if (n1 && n1.x === x && n1.y === y) return false;
        return true;
      });
      if (safe && safe.length) {
        path = safe;
        const [sx, sy] = path.shift();
        press(sx - p.x, sy - p.y);
        path = null;
        log.push(`evade to ${sx},${sy}`);
        continue;
      }
      // last resort wait
      press(0, 0);
      path = null;
      continue;
    }

    const before = { x: p.x, y: p.y, obj: engine.objects.length };
    const events = press(dx, dy);
    const after = { x: p.x, y: p.y, obj: engine.objects.length };
    const moved = after.x === next[0] && after.y === next[1];
    if (!moved) {
      stuck++;
      path = null;
      log.push(`bump? wanted ${next} from ${before.x},${before.y} events=${events.map((q) => q.type).join(',')}`);
      if (stuck > 20) {
        out('STUCK');
        break;
      }
    } else {
      stuck = 0;
      path.shift();
      if (events.some((ev) => ev.type === 'collect')) {
        path = null;
        log.push(`collected at ${after.x},${after.y} total=${engine.collected}`);
      } else if (events.some((ev) => ev.type === 'push')) {
        path = null;
        log.push(`pushed at ${before.x},${before.y}->${after.x},${after.y}`);
      } else if (events.some((ev) => ev.type === 'exitOpen')) {
        path = null;
        log.push(`EXIT OPEN at tick ${ticks}`);
      }
    }
  }

  out(log.join('\n'));
  out('RESULT status=' + engine.status + ' ticks=' + ticks + ' collected=' + engine.collected + ' score=' + engine.score + ' lives=' + engine.lives + ' pos=' + engine.player.x + ',' + engine.player.y);
  return { engine, ticks };
}

if (require.main === module) {
  const level = Level.LEVEL;
  solve(level);
}

module.exports = { solve, enemyNext };
