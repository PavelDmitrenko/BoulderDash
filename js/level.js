/* Boulder Dash: Crystal Caverns — level data and shared constants.
 * UMD wrapper: works both in the browser (window.BD.Level) and in Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BD = root.BD || {};
    root.BD.Level = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TILE_SIZE = 64;
  const COLS = 24;
  const ROWS = 14;

  const TILE = Object.freeze({ EMPTY: 0, WALL: 1, DIRT: 2 });
  const OBJ = Object.freeze({ BOULDER: 'boulder', CRYSTAL: 'crystal', RELIC: 'relic' });
  const SCORES = Object.freeze({ dirt: 5, crystal: 100, relic: 500, enemy: 250 });

  // Map legend:
  //   # wall   . dirt   (space) empty   O boulder   * crystal   $ relic
  //   F firefly   P player start   X exit portal
  //
  // "Кристальные пещеры" — a single handcrafted level in four acts:
  //   1. the starting gallery and the lush crystal grotto (north-west)
  //   2. the central shaft with its precarious boulder stacks
  //   3. the firefly gallery (north-east) patrolled in a clockwise loop
  //   4. the amber vault (south-east) with the exit portal
  const LEVEL = Object.freeze({
    id: 1,
    name: 'Кристальные пещеры',
    tagline: 'Спуск к Изумрудной жиле',
    depth: '−40 м',
    quota: 14,
    lives: 3,
    tickMs: 125,
    map: [
      '########################',
      '# *..*..#..O.*.#       #',
      '#.*...*.#.*....# .**F  #',
      '#...O...#.. ...# *.$.* #',
      '#..*..*.   . * . ..... #',
      '###.. ##  O... #       #',
      '#.. . ..#.O ##.#########',
      '#..O....#....O.#..*.O..#',
      '#...* .  ..*...#.......#',
      '# . . .   .. .  O *....#',
      '#...  ..#      #. ...*.#',
      '# P * ..#      #. ..X..#',
      '# ..*.. #      #.*... .#',
      '########################'
    ],
    // Initial patrol directions keyed by "x,y". Default is right (clockwise loop).
    enemyDirs: {
      '20,2': [1, 0]
    }
  });

  return { TILE_SIZE, COLS, ROWS, TILE, OBJ, SCORES, LEVEL };
});
