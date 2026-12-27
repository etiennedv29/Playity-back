const {
  ROWS,
  COLS_PER_PLAYER,
  createGame,
  buildGrid,
  buildGameState,
  checkCollision,
  spawnPiece,
  movePiece,
  rotatePiece,
  tickGame,
  getTickInterval,
} = require("../services/multitris");

// Pièce I horizontale, pratique pour les tests (4 cases de large)
const I_SHAPE = [[1, 1, 1, 1]];

// Compte le nombre de cases occupées dans une grille
const countCells = (grid) =>
  grid.reduce((total, row) => total + row.filter((cell) => cell !== 0).length, 0);

describe("Moteur Multitris", () => {
  it("crée une grille de 9 colonnes par joueur et 20 lignes", () => {
    const game = createGame("ABCD", "part1", ["u1", "u2"]);
    expect(game.fixedGrid.length).toBe(ROWS);
    expect(game.fixedGrid[0].length).toBe(2 * COLS_PER_PLAYER);
  });

  it("donne une pièce à chaque joueur au premier tick, dans ses colonnes", () => {
    const game = createGame("ABCD", "part1", ["u1", "u2"]);
    tickGame(game);

    expect(game.players[0].piece).not.toBeNull();
    expect(game.players[1].piece).not.toBeNull();
    expect(game.players[0].piece.col).toBeLessThan(COLS_PER_PLAYER);
    expect(game.players[1].piece.col).toBeGreaterThanOrEqual(COLS_PER_PLAYER);
    expect(game.stats.numberOfPieces).toBe(2);
  });

  it("empêche les déplacements hors de la grille", () => {
    const game = createGame("ABCD", "part1", ["u1"]);
    game.players[0].piece = { shape: I_SHAPE, row: 0, col: 0 };

    expect(movePiece(game, 0, -1, 0)).toBe(false); // mur de gauche
    expect(movePiece(game, 0, 1, 0)).toBe(true);
    expect(game.players[0].piece.col).toBe(1);
  });

  it("fait pivoter une pièce seulement si la place est libre", () => {
    const game = createGame("ABCD", "part1", ["u1"]);
    game.players[0].piece = { shape: I_SHAPE, row: 0, col: 0 };
    expect(rotatePiece(game, 0)).toBe(true);
    expect(game.players[0].piece.shape.length).toBe(4); // devenue verticale

    // Collée au sol, une pièce verticale ne peut pas pivoter en dépassant la grille à droite
    game.players[0].piece = { shape: [[1], [1], [1], [1]], row: 0, col: COLS_PER_PLAYER - 1 };
    expect(rotatePiece(game, 0)).toBe(false);
  });

  it("détecte la collision avec la pièce en mouvement d'un autre joueur", () => {
    const game = createGame("ABCD", "part1", ["u1", "u2"]);
    game.players[1].piece = { shape: I_SHAPE, row: 5, col: 4 };

    const collision = checkCollision(game, 0, I_SHAPE, 5, 2);
    expect(collision.isCollision).toBe(true);
    expect(collision.gridName).toBe("movingGrid");
  });

  // Cas du bug d'origine : une pièce arrivée en bas ne doit être fixée qu'UNE fois et donner UNE seule nouvelle pièce
  it("ne crée qu'une seule nouvelle pièce quand une pièce arrive en bas", () => {
    const game = createGame("ABCD", "part1", ["u1"]);
    game.players[0].piece = { shape: I_SHAPE, row: ROWS - 1, col: 0 };
    game.stats.numberOfPieces = 1;

    tickGame(game);

    expect(game.stats.numberOfPieces).toBe(2); // 1 pièce fixée + 1 seule nouvelle pièce
    expect(countCells(game.fixedGrid)).toBe(4);
    expect(game.players[0].piece.row).toBe(0);
  });

  it("n'a jamais plus de 4 cases par joueur en mouvement, même après beaucoup de ticks", () => {
    const game = createGame("ABCD", "part1", ["u1", "u2", "u3"]);
    for (let i = 0; i < 40; i++) {
      const result = tickGame(game);
      if (result.gameOver) break;
      const movingCells = countCells(buildGrid(game)) - countCells(game.fixedGrid);
      expect(movingCells).toBeLessThanOrEqual(3 * 4);
    }
  });

  it("supprime les lignes complètes, les compte et donne les points au joueur", () => {
    const game = createGame("ABCD", "part1", ["u1"]);
    // Ligne du bas pleine sauf les 4 premières cases, que la pièce I va combler
    game.fixedGrid[ROWS - 1] = Array(COLS_PER_PLAYER).fill(1).map((_, i) => (i < 4 ? 0 : 1));
    game.players[0].piece = { shape: I_SHAPE, row: ROWS - 1, col: 0 };

    const result = tickGame(game);

    expect(result.clearedLines).toEqual([{ playerIndex: 0, rows: [ROWS - 1] }]);
    expect(game.stats.completedLines).toBe(1);
    expect(game.stats.teamScore).toBe(100);
    expect(game.stats.playersStats[0].score).toBe(100);
    expect(countCells(game.fixedGrid)).toBe(0);
  });

  it("termine la partie quand une pièce ne peut plus apparaître", () => {
    const game = createGame("ABCD", "part1", ["u1"]);
    game.fixedGrid[0] = Array(COLS_PER_PLAYER).fill(1);

    expect(spawnPiece(game, 0)).toBe("gameOver");
    expect(tickGame(game).gameOver).toBe(true);
  });

  it("accélère toutes les 10 lignes sans passer sous 150 ms", () => {
    expect(getTickInterval(0)).toBe(500);
    expect(getTickInterval(10)).toBe(450);
    expect(getTickInterval(1000)).toBe(150);
  });

  it("envoie dans l'état du jeu la grille fixe, la pièce de chaque joueur et son dernier numéro d'action", () => {
    const game = createGame("ABCD", "part1", ["u1", "u2"]);
    tickGame(game);
    game.players[1].lastSeq = 7;

    const state = buildGameState(game);
    expect(state.grid).toEqual(buildGrid(game));
    expect(state.fixedGrid).toEqual(game.fixedGrid);
    expect(state.players.map((p) => p.id)).toEqual(["u1", "u2"]);
    expect(state.players[0].piece).toEqual(game.players[0].piece);
    expect(state.players[0].lastSeq).toBe(0);
    expect(state.players[1].lastSeq).toBe(7);
  });
});
