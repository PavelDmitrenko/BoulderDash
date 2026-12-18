/* Boulder Dash: Crystal Caverns — deterministic grid engine.
 * Pure logic, no DOM. Runs in the browser (window.BD.Engine) and in Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./level.js'));
  } else {
    root.BD = root.BD || {};
    root.BD.Engine = factory(root.BD.Level);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Level) {
  'use strict';

  const { TILE, OBJ, SCORES } = Level;

  // Clockwise order in screen coordinates: right → down → left → up.
  const DIRS = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1]
  ];

  class Engine {
    constructor(level) {
      this.level = level;
      this.cols = level.map[0].length;
      this.rows = level.map.length;
      this.reset(true);
    }

    /**
     * Rebuild the whole level from the map.
     * full = true  → new game (lives, deaths reset)
     * full = false → retry the attempt, keeping lives and deaths
     */
    reset(full = true) {
      const level = this.level;
      const cols = this.cols;
      const rows = this.rows;

      this.tiles = [];
      this.objAt = [];
      this.enemyAt = [];
      for (let y = 0; y < rows; y++) {
        this.tiles.push(new Array(cols).fill(TILE.EMPTY));
        this.objAt.push(new Array(cols).fill(null));
        this.enemyAt.push(new Array(cols).fill(null));
      }

      this.objects = [];
      this.enemies = [];
      this.exit = { x: 1, y: 1 };
      this.player = {
        x: 1,
        y: 1,
        prevX: 1,
        prevY: 1,
        dirX: -1,
        dirY: 0,
        moving: false,
        dug: false
      };
      this.collectiblesTotal = 0;

      let objId = 0;
      let enemyId = 0;

      for (let y = 0; y < rows; y++) {
        const row = level.map[y];
        for (let x = 0; x < cols; x++) {
          const ch = row[x];
          if (ch === '#') {
            this.tiles[y][x] = TILE.WALL;
          } else if (ch === '.') {
            this.tiles[y][x] = TILE.DIRT;
          } else if (ch === ' ') {
            this.tiles[y][x] = TILE.EMPTY;
          } else if (ch === 'O' || ch === '*' || ch === '$') {
            const type =
              ch === 'O' ? OBJ.BOULDER : ch === '*' ? OBJ.CRYSTAL : OBJ.RELIC;
            const obj = {
              id: 'o' + objId++,
              type,
              x,
              y,
              prevX: x,
              prevY: y,
              moved: false,
              pushed: false,
              rolled: false,
              rollDir: 0,
              falling: false,
              removed: false,
              hitPlayer: false
            };
            this.objects.push(obj);
            this.objAt[y][x] = obj;
            if (type !== OBJ.BOULDER) this.collectiblesTotal++;
          } else if (ch === 'F') {
            const key = x + ',' + y;
            const dir = (level.enemyDirs && level.enemyDirs[key]) || [1, 0];
            const enemy = {
              id: 'e' + enemyId++,
              type: 'firefly',
              x,
              y,
              prevX: x,
              prevY: y,
              dirX: dir[0],
              dirY: dir[1],
              moved: false,
              alive: true
            };
            this.enemies.push(enemy);
            this.enemyAt[y][x] = enemy;
          } else if (ch === 'P') {
            this.player.x = x;
            this.player.y = y;
            this.player.prevX = x;
            this.player.prevY = y;
          } else if (ch === 'X') {
            this.exit.x = x;
            this.exit.y = y;
          }
        }
      }

      this.collected = 0;
      this.score = 0;
      this.exitOpen = false;
      this.exitOpenedAtTick = -1;
      this.status = 'playing'; // playing | dying | won
      this.deathCause = null;
      this.events = [];
      this.tickCount = 0;
      this.input = { dx: 0, dy: 0 };
      this.attempt = (this.attempt || 0) + 1;
      this.lastBonus = null;

      if (full) {
        this.lives = level.lives || 3;
        this.deaths = 0;
      }
    }

    /** Start a brand new run: full lives, score, timer. */
    restart() {
      this.reset(true);
    }

    /** Retry the current attempt after a death or a manual quick restart. */
    retryAttempt() {
      const lives = this.lives;
      const deaths = this.deaths;
      this.reset(false);
      this.lives = lives;
      this.deaths = deaths;
    }

    setInput(dx, dy) {
      // Only one axis at a time, like the original.
      if (dx && dy) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      this.input.dx = dx;
      this.input.dy = dy;
    }

    get remaining() {
      return Math.max(0, this.level.quota - this.collected);
    }

    emit(type, data) {
      this.events.push(Object.assign({}, data || {}, { type }));
    }

    drainEvents() {
      const out = this.events;
      this.events = [];
      return out;
    }

    inside(x, y) {
      return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
    }

    tileAt(x, y) {
      if (!this.inside(x, y)) return TILE.WALL;
      return this.tiles[y][x];
    }

    objectAt(x, y) {
      if (!this.inside(x, y)) return null;
      return this.objAt[y][x];
    }

    enemyAtCell(x, y) {
      if (!this.inside(x, y)) return null;
      return this.enemyAt[y][x];
    }

    isExitAt(x, y) {
      return this.exit.x === x && this.exit.y === y;
    }

    // ------------------------------------------------------------------ tick

    tick() {
      if (this.status !== 'playing') return;

      this.tickCount++;
      const p = this.player;
      p.prevX = p.x;
      p.prevY = p.y;
      p.moving = false;
      p.dug = false;

      for (const o of this.objects) {
        o.prevX = o.x;
        o.prevY = o.y;
        o.moved = false;
        o.pushed = false;
        o.rolled = false;
        o.rollDir = 0;
      }
      for (const e of this.enemies) {
        e.prevX = e.x;
        e.prevY = e.y;
        e.moved = false;
      }

      this._playerAct();
      if (this.status !== 'playing') return;

      // Falling rocks finish before enemies take their step, so a rock can
      // crush a firefly before it escapes.
      this._updateRocks();
      if (this.status !== 'playing') return;

      this._updateEnemies();
    }

    // ---------------------------------------------------------------- player

    _playerAct() {
      const dx = this.input.dx;
      const dy = this.input.dy;
      if (!dx && !dy) return;

      const p = this.player;
      p.dirX = dx;
      p.dirY = dy;

      const nx = p.x + dx;
      const ny = p.y + dy;

      if (!this.inside(nx, ny) || this.tiles[ny][nx] === TILE.WALL) {
        this.emit('bump', { reason: 'wall', dx, dy });
        return;
      }

      const enemy = this.enemyAtCell(nx, ny);
      if (enemy) {
        this.die('enemy', enemy);
        return;
      }

      const obj = this.objectAt(nx, ny);
      if (obj) {
        if (obj.type === OBJ.BOULDER) {
          // Boulders can only be pushed horizontally.
          if (dx !== 0) {
            const tx = nx + dx;
            const ty = ny;
            if (this._canPushTo(tx, ty)) {
              this._moveObject(obj, tx, ty);
              // The push itself takes this tick; gravity acts on the next one,
              // which keeps both movements readable.
              obj.moved = true;
              obj.pushed = true;
              p.x = nx;
              p.y = ny;
              p.moving = true;
              this.emit('push', { x: tx, y: ty, dx, kind: obj.type });
              return;
            }
          }
          this.emit('bump', { reason: 'boulder', dx, dy, x: nx, y: ny });
          return;
        }
        // Crystal or relic: collect and step in.
        this._collect(obj);
        p.x = nx;
        p.y = ny;
        p.moving = true;
        p.dug = false;
        this.emit('step', { x: nx, y: ny, dug: false });
        return;
      }

      if (this.isExitAt(nx, ny)) {
        if (this.exitOpen) {
          p.x = nx;
          p.y = ny;
          p.moving = true;
          this._win();
        } else {
          this.emit('exitLocked', {
            remaining: this.remaining,
            x: nx,
            y: ny
          });
        }
        return;
      }

      let dug = false;
      if (this.tiles[ny][nx] === TILE.DIRT) {
        this.tiles[ny][nx] = TILE.EMPTY;
        dug = true;
        p.dug = true;
        this.score += SCORES.dirt;
        this.emit('dig', { x: nx, y: ny, dx, dy });
      }

      p.x = nx;
      p.y = ny;
      p.moving = true;
      this.emit('step', { x: nx, y: ny, dug });
    }

    _canPushTo(x, y) {
      if (!this.inside(x, y)) return false;
      if (this.tiles[y][x] !== TILE.EMPTY) return false;
      if (this.objAt[y][x]) return false;
      if (this.isExitAt(x, y)) return false;
      if (this.enemyAtCell(x, y)) return false;
      if (this.player.x === x && this.player.y === y) return false;
      return true;
    }

    _collect(obj) {
      const x = obj.x;
      const y = obj.y;
      const type = obj.type;
      this._removeObject(obj);

      const points = type === OBJ.RELIC ? SCORES.relic : SCORES.crystal;
      this.score += points;
      this.collected += 1;

      this.emit('collect', {
        id: obj.id,
        kind: type,
        x,
        y,
        points,
        collected: this.collected
      });

      if (!this.exitOpen && this.collected >= this.level.quota) {
        this.exitOpen = true;
        this.exitOpenedAtTick = this.tickCount;
        this.emit('exitOpen', { x: this.exit.x, y: this.exit.y });
      }
    }

    _win() {
      if (this.status !== 'playing') return;
      this.status = 'won';
      this.emit('win', {
        collected: this.collected,
        total: this.collectiblesTotal,
        score: this.score
      });
    }

    die(cause, source) {
      if (this.status !== 'playing') return;
      this.status = 'dying';
      this.deathCause = cause;
      this.deaths += 1;
      this.lives = Math.max(0, this.lives - 1);
      this.emit('death', {
        cause,
        lives: this.lives,
        x: this.player.x,
        y: this.player.y,
        sourceType: source ? source.type : null
      });
    }

    // ----------------------------------------------------------------- rocks

    _canRockEnter(x, y) {
      // Enemies and the player do not support rocks: a rock entering their
      // cell crushes them.
      if (!this.inside(x, y)) return false;
      if (this.tiles[y][x] !== TILE.EMPTY) return false;
      if (this.objAt[y][x]) return false;
      if (this.isExitAt(x, y)) return false;
      return true;
    }

    _canRockRollInto(x, y) {
      // Side cell for a roll: must be completely free of enemies too.
      if (!this.inside(x, y)) return false;
      if (this.tiles[y][x] !== TILE.EMPTY) return false;
      if (this.objAt[y][x]) return false;
      if (this.isExitAt(x, y)) return false;
      if (this.enemyAt[y][x]) return false;
      return true;
    }

    _moveObject(obj, nx, ny) {
      if (this.objAt[obj.y][obj.x] === obj) this.objAt[obj.y][obj.x] = null;
      obj.x = nx;
      obj.y = ny;
      this.objAt[ny][nx] = obj;
    }

    _removeObject(obj) {
      if (this.objAt[obj.y][obj.x] === obj) this.objAt[obj.y][obj.x] = null;
      obj.removed = true;
      const idx = this.objects.indexOf(obj);
      if (idx >= 0) this.objects.splice(idx, 1);
    }

    _updateRocks() {
      // Bottom-to-top so every rock falls at most one cell per tick and
      // avalanches chain naturally.
      const sorted = this.objects
        .slice()
        .sort((a, b) => b.y - a.y || a.x - b.x);

      for (const obj of sorted) {
        if (obj.removed || obj.moved) continue;

        const wasFalling = !!obj.falling;
        const belowX = obj.x;
        const belowY = obj.y + 1;

        if (this._canRockEnter(belowX, belowY)) {
          this._moveObject(obj, belowX, belowY);
          obj.moved = true;
          obj.falling = true;

          this.emit('rockFall', {
            id: obj.id,
            kind: obj.type,
            x: belowX,
            y: belowY
          });

          const victim = this.enemyAtCell(belowX, belowY);
          if (victim) this._crushEnemy(victim, obj);

          if (this.player.x === belowX && this.player.y === belowY) {
            obj.hitPlayer = true;
            this.die('boulder', obj);
            return;
          }
          continue;
        }

        // Rock came to rest on solid ground.
        const landed = wasFalling;
        if (landed) obj.falling = false;

        // "Round" supports (other rocks and gems) let a boulder roll off.
        const support = this.objectAt(belowX, belowY);
        let rolled = false;
        if (support && support !== obj) {
          for (const dx of [-1, 1]) {
            const sideX = obj.x + dx;
            const sideY = obj.y;
            if (
              this._canRockRollInto(sideX, sideY) &&
              this._canRockEnter(sideX, belowY)
            ) {
              this._moveObject(obj, sideX, sideY);
              obj.moved = true;
              obj.rolled = true;
              obj.rollDir = dx;
              obj.falling = false;
              rolled = true;

              if (this.player.x === sideX && this.player.y === sideY) {
                obj.hitPlayer = true;
                this.die('boulder', obj);
                return;
              }

              this.emit('rockRoll', {
                id: obj.id,
                kind: obj.type,
                x: sideX,
                y: sideY,
                dx
              });
              break;
            }
          }
        }

        if (landed && !rolled) {
          this.emit('land', {
            id: obj.id,
            kind: obj.type,
            x: obj.x,
            y: obj.y,
            heavy: obj.type === OBJ.BOULDER
          });
        }
      }
    }

    _crushEnemy(enemy, rock) {
      if (!enemy.alive) return;
      enemy.alive = false;
      if (this.enemyAt[enemy.y][enemy.x] === enemy) {
        this.enemyAt[enemy.y][enemy.x] = null;
      }
      const idx = this.enemies.indexOf(enemy);
      if (idx >= 0) this.enemies.splice(idx, 1);
      this.score += SCORES.enemy;
      this.emit('crushEnemy', {
        x: enemy.x,
        y: enemy.y,
        points: SCORES.enemy,
        by: rock.type
      });
    }

    // --------------------------------------------------------------- enemies

    _enemyCanEnter(x, y) {
      if (!this.inside(x, y)) return false;
      if (this.tiles[y][x] !== TILE.EMPTY) return false;
      if (this.objAt[y][x]) return false;
      if (this.isExitAt(x, y)) return false;
      if (this.enemyAt[y][x]) return false;
      // The player's cell is allowed: walking into it is an attack.
      return true;
    }

    _updateEnemies() {
      const snapshot = this.enemies.slice();
      for (const enemy of snapshot) {
        if (!enemy.alive) continue;

        let start = DIRS.findIndex(
          (d) => d[0] === enemy.dirX && d[1] === enemy.dirY
        );
        if (start < 0) start = 0;

        for (let k = 0; k < 4; k++) {
          const dir = DIRS[(start + k) % 4];
          const nx = enemy.x + dir[0];
          const ny = enemy.y + dir[1];
          if (!this._enemyCanEnter(nx, ny)) continue;

          this.enemyAt[enemy.y][enemy.x] = null;
          enemy.x = nx;
          enemy.y = ny;
          enemy.dirX = dir[0];
          enemy.dirY = dir[1];
          enemy.moved = true;
          this.enemyAt[ny][nx] = enemy;

          this.emit('enemyStep', {
            id: enemy.id,
            x: nx,
            y: ny,
            dirX: dir[0],
            dirY: dir[1]
          });

          if (this.player.x === nx && this.player.y === ny) {
            this.die('enemy', enemy);
            return;
          }
          break;
        }
      }
    }
  }

  return Engine;
});
