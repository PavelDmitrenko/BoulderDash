/* Engine smoke & rules tests. Run: node tests/engine.test.js */
'use strict';

const assert = require('assert');
const path = require('path');
const Level = require(path.join(__dirname, '..', 'js', 'level.js'));
const Engine = require(path.join(__dirname, '..', 'js', 'engine.js'));
const { solve } = require(path.join(__dirname, 'autoplay.js'));

const { OBJ, TILE } = Level;

function makeLevel(map, opts = {}) {
  return {
    quota: opts.quota !== undefined ? opts.quota : 1,
    lives: opts.lives !== undefined ? opts.lives : 3,
    tickMs: 125,
    map,
    enemyDirs: opts.enemyDirs || {}
  };
}

function press(engine, dx, dy) {
  engine.setInput(dx, dy);
  engine.tick();
  return engine.drainEvents();
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (err) {
    console.error('FAIL  ' + name);
    console.error(err.stack || err);
    process.exitCode = 1;
  }
}

// ---------------------------------------------------------------------------

test('real level: stable at rest, 22 collectibles, 14 quota', () => {
  const e = new Engine(Level.LEVEL);
  assert.strictEqual(e.collectiblesTotal, 22);
  assert.strictEqual(Level.LEVEL.quota, 14);
  const busy = [];
  for (let i = 0; i < 25; i++) {
    e.tick();
    busy.push(...e.drainEvents().filter((ev) => ev.type !== 'enemyStep'));
  }
  assert.strictEqual(e.status, 'playing');
  assert.deepStrictEqual(busy, [], 'rocks must not move while nobody touches the level');
  assert.strictEqual(e.enemies.length, 1);
});

test('real level: autoplay completes it with real inputs (no cheats)', () => {
  const { engine, ticks } = solve(Level.LEVEL, 5000, true);
  assert.strictEqual(engine.status, 'won');
  assert.ok(engine.collected >= Level.LEVEL.quota);
  assert.ok(engine.lives >= 1);
  assert.ok(ticks < 400, 'bot should finish comfortably, took ' + ticks);
});

test('walking, digging, collecting, locked exit and winning', () => {
  const e = new Engine(
    makeLevel(
      [
        '##########',
        '#        #',
        '# P .*  X#',
        '#    .*  #',
        '##########'
      ],
      { quota: 2 }
    )
  );
  const events = [];
  const go = (dx, dy) => events.push(...press(e, dx, dy));

  go(1, 0); // 2,2 -> 3,2
  go(1, 0); // 3,2 -> 4,2 (dirt)
  assert.strictEqual(e.tiles[2][4], TILE.EMPTY);
  assert.strictEqual(e.score, 5);

  go(1, 0); // collect crystal at 5,2
  assert.strictEqual(e.collected, 1);
  assert.strictEqual(e.exitOpen, false);
  assert.strictEqual(e.score, 105);

  go(1, 0); // 6,2
  go(1, 0); // 7,2
  go(1, 0); // locked exit at 8,2
  assert.deepStrictEqual({ x: e.player.x, y: e.player.y }, { x: 7, y: 2 });
  assert.ok(events.some((ev) => ev.type === 'exitLocked' && ev.remaining === 1));

  go(0, 1); // 7,3
  go(-1, 0); // collect second crystal at 6,3
  assert.strictEqual(e.collected, 2);
  assert.strictEqual(e.exitOpen, true);
  assert.ok(events.some((ev) => ev.type === 'exitOpen'));

  go(1, 0); // 7,3
  go(0, -1); // 7,2
  go(1, 0); // step into the open portal
  assert.strictEqual(e.status, 'won');
  assert.ok(events.some((ev) => ev.type === 'win'));
  assert.strictEqual(events.filter((ev) => ev.type === 'collect').length, 2);
});

test('relic counts toward quota and scores 500', () => {
  const e = new Engine(
    makeLevel(
      [
        '#######',
        '#     #',
        '# P$ X#',
        '#     #',
        '#######'
      ],
      { quota: 1 }
    )
  );
  press(e, 1, 0);
  assert.strictEqual(e.collected, 1);
  assert.strictEqual(e.score, 500);
  assert.strictEqual(e.exitOpen, true);
  press(e, 1, 0);
  press(e, 1, 0);
  assert.strictEqual(e.status, 'won');
});

test('pushing a boulder horizontally and bumping at walls', () => {
  const e = new Engine(
    makeLevel(
      [
        '########',
        '#      #',
        '# PO   #',
        '#  ....#',
        '########'
      ],
      { quota: 0 }
    )
  );
  let ev = press(e, 1, 0);
  assert.ok(ev.some((x) => x.type === 'push'));
  assert.deepStrictEqual(
    { x: e.player.x, boulder: e.objectAt(4, 2) && e.objectAt(4, 2).type },
    { x: 3, boulder: OBJ.BOULDER }
  );

  ev = press(e, 1, 0);
  assert.ok(ev.some((x) => x.type === 'push'));
  assert.strictEqual(e.player.x, 4);
  assert.ok(e.objectAt(5, 2));

  ev = press(e, 1, 0);
  assert.ok(ev.some((x) => x.type === 'push'));
  assert.strictEqual(e.player.x, 5);
  assert.ok(e.objectAt(6, 2));

  ev = press(e, 1, 0); // boulder is against the wall
  assert.ok(ev.some((x) => x.type === 'bump' && x.reason === 'boulder'));
  assert.strictEqual(e.player.x, 5);
  assert.ok(e.objectAt(6, 2));

  ev = press(e, 1, 0); // bumping again is still blocked
  assert.ok(ev.some((x) => x.type === 'bump' && x.reason === 'boulder'));
  assert.strictEqual(e.player.x, 5);
});

test('boulder cannot be pushed into dirt or vertically', () => {
  const e = new Engine(
    makeLevel(
      [
        '########',
        '#      #',
        '# P O. #',
        '#   #  #',
        '########'
      ],
      { quota: 0 }
    )
  );
  let ev = press(e, 1, 0); // step next to the boulder
  assert.strictEqual(e.player.x, 3);
  ev = press(e, 1, 0); // the cell beyond the boulder is dirt
  assert.ok(ev.some((x) => x.type === 'bump' && x.reason === 'boulder'));
  assert.strictEqual(e.player.x, 3);
  assert.ok(e.objectAt(4, 2));
  assert.strictEqual(e.tiles[2][5], TILE.DIRT);

  const e2 = new Engine(
    makeLevel(
      [
        '########',
        '#      #',
        '#   P  #',
        '#   O  #',
        '#   #  #',
        '########'
      ],
      { quota: 0 }
    )
  );
  const ev2 = press(e2, 0, 1);
  assert.ok(ev2.some((x) => x.type === 'bump' && x.reason === 'boulder'));
  assert.deepStrictEqual({ x: e2.player.x, y: e2.player.y }, { x: 4, y: 2 });
  assert.ok(e2.objectAt(4, 3));
});

test('digging under a boulder is fatal; retry keeps lives and restores the room', () => {
  const e = new Engine(
    makeLevel(
      [
        '#######',
        '#     #',
        '#  O  #',
        '#  .  #',
        '#  P  #',
        '#######'
      ],
      { quota: 1, lives: 3 }
    )
  );
  const ev = press(e, 0, -1);
  assert.ok(ev.some((x) => x.type === 'dig'));
  assert.ok(ev.some((x) => x.type === 'death' && x.cause === 'boulder'));
  assert.strictEqual(e.status, 'dying');
  assert.strictEqual(e.lives, 2);
  assert.strictEqual(e.deaths, 1);
  assert.strictEqual(e.deathCause, 'boulder');

  e.retryAttempt();
  assert.strictEqual(e.status, 'playing');
  assert.strictEqual(e.lives, 2);
  assert.strictEqual(e.deaths, 1);
  assert.deepStrictEqual({ x: e.player.x, y: e.player.y }, { x: 3, y: 4 });
  assert.strictEqual(e.tiles[3][3], TILE.DIRT);
  assert.ok(e.objectAt(3, 2));
  assert.strictEqual(e.score, 0);
});

test('falling boulder crushes a firefly, then lands', () => {
  const e = new Engine(
    makeLevel(
      [
        '#######',
        '#     #',
        '#     #',
        '#  O  #',
        '#  F  #',
        '#     #',
        '#######'
      ],
      { quota: 1, enemyDirs: { '3,4': [1, 0] } }
    )
  );
  let ev = press(e, 0, 0);
  assert.ok(ev.some((x) => x.type === 'crushEnemy' && x.x === 3 && x.y === 4));
  assert.strictEqual(e.enemies.length, 0);
  assert.strictEqual(e.score, 250);
  assert.ok(e.objectAt(3, 4));

  ev = press(e, 0, 0);
  assert.ok(e.objectAt(3, 5));
  ev = press(e, 0, 0);
  assert.ok(ev.some((x) => x.type === 'land' && x.heavy === true && x.x === 3 && x.y === 5));
  assert.strictEqual(e.status, 'playing');
});

test('boulder rolls off another boulder when the side is free', () => {
  const e = new Engine(
    makeLevel(
      [
        '########',
        '#      #',
        '#  O   #',
        '#  O   #',
        '#  #   #',
        '#      #',
        '########'
      ],
      { quota: 0 }
    )
  );
  const ev = press(e, 0, 0);
  const roll = ev.find((x) => x.type === 'rockRoll');
  assert.ok(roll, 'expected a roll event');
  assert.strictEqual(roll.dx, -1);
  assert.ok(e.objectAt(2, 2), 'top boulder rolled left');
  assert.ok(!e.objectAt(3, 2));
  assert.ok(e.objectAt(3, 3), 'supporting boulder stays in place');
});

test('firefly moves clockwise and turns when blocked', () => {
  const e = new Engine(
    makeLevel(
      [
        '######',
        '# F  #',
        '#    #',
        '#    #',
        '#    #',
        '######'
      ],
      { quota: 0, enemyDirs: { '2,1': [1, 0] } }
    )
  );
  const enemy = e.enemies[0];
  press(e, 0, 0);
  assert.deepStrictEqual({ x: enemy.x, y: enemy.y }, { x: 3, y: 1 });
  press(e, 0, 0);
  assert.deepStrictEqual({ x: enemy.x, y: enemy.y }, { x: 4, y: 1 });
  press(e, 0, 0); // right is the wall → turns clockwise (down)
  assert.deepStrictEqual({ x: enemy.x, y: enemy.y, dx: enemy.dirX, dy: enemy.dirY }, { x: 4, y: 2, dx: 0, dy: 1 });
});

test('firefly kills the player on contact', () => {
  const e = new Engine(
    makeLevel(
      [
        '######',
        '# F P#',
        '#    #',
        '#    #',
        '######'
      ],
      { quota: 0, enemyDirs: { '2,1': [1, 0] } }
    )
  );
  press(e, 0, 0);
  assert.strictEqual(e.status, 'playing');
  const ev = press(e, 0, 0);
  assert.ok(ev.some((x) => x.type === 'death' && x.cause === 'enemy'));
  assert.strictEqual(e.status, 'dying');
  assert.strictEqual(e.lives, 2);
});

test('full restart resets lives and deaths', () => {
  const e = new Engine(Level.LEVEL);
  e.die('enemy', null);
  e.drainEvents();
  assert.strictEqual(e.lives, 2);
  e.restart();
  assert.strictEqual(e.lives, 3);
  assert.strictEqual(e.deaths, 0);
  assert.strictEqual(e.status, 'playing');
  assert.strictEqual(e.collected, 0);
});

// ---------------------------------------------------------------------------

if (process.exitCode) {
  console.error('\nSome tests failed.');
} else {
  console.log('\nAll ' + passed + ' engine tests passed.');
}
