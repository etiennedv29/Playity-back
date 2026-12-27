const {
  ROWS,
  COLS_PER_PLAYER,
  NEXT_PIECES_COUNT,
  TETROMINOES,
  createGame,
  buildGrid,
  buildGameState,
  checkCollision,
  spawnPiece,
  movePiece,
  rotatePiece,
  dropPiece,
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

  it("donne 5 prochaines pièces à chaque joueur, et la première apparait quand il reçoit sa pièce", () => {
    const game = createGame("ABCD", "part1", ["u1"]);
    const queueBefore = [...game.players[0].nextPieces];
    expect(queueBefore.length).toBe(NEXT_PIECES_COUNT);

    spawnPiece(game, 0);

    expect(game.players[0].piece.shape).toEqual(TETROMINOES[queueBefore[0]]);
    // La file avance d'un cran et une nouvelle pièce est ajoutée à la fin
    expect(game.players[0].nextPieces.slice(0, 4)).toEqual(queueBefore.slice(1));
    expect(game.players[0].nextPieces.length).toBe(NEXT_PIECES_COUNT);
  });

  it("ne fait pas avancer la file quand la pièce ne peut pas apparaitre (place occupée par un autre joueur)", () => {
    const game = createGame("ABCD", "part1", ["u1", "u2"]);
    game.players[1].nextPieces[0] = "O"; // le carré apparait en colonnes 12 et 13 du joueur 2
    game.players[0].piece = { shape: I_SHAPE, row: 0, col: 9 }; // pièce du joueur 1 qui déborde en colonne 12
    const queueBefore = [...game.players[1].nextPieces];

    expect(spawnPiece(game, 1)).toBe("waiting");

    expect(game.players[1].piece).toBe(null);
    expect(game.players[1].nextPieces).toEqual(queueBefore);
  });

  it("envoie dans l'état du jeu les formes des prochaines pièces", () => {
    const game = createGame("ABCD", "part1", ["u1", "u2"]);
    const state = buildGameState(game);
    expect(state.players[0].nextPieces).toEqual(
      game.players[0].nextPieces.map((name) => TETROMINOES[name])
    );
    expect(state.players[1].nextPieces.length).toBe(NEXT_PIECES_COUNT);
  });

  it("chute immédiate : la pièce descend d'un coup, est fixée en bas, et le joueur reçoit sa pièce suivante", () => {
    const game = createGame("ABCD", "part1", ["u1"]);
    spawnPiece(game, 0);
    const nextAfterSpawn = game.players[0].nextPieces[0];

    const result = dropPiece(game, 0);

    expect(result.changed).toBe(true);
    expect(result.gameOver).toBe(false);
    expect(countCells(game.fixedGrid)).toBe(4);
    expect(game.fixedGrid[ROWS - 1].some((cell) => cell !== 0)).toBe(true);
    // Nouvelle pièce en haut : c'était la première de la file
    expect(game.players[0].piece.row).toBe(0);
    expect(game.players[0].piece.shape).toEqual(TETROMINOES[nextAfterSpawn]);
  });

  it("chute immédiate : une ligne complétée est supprimée et comptée pour le joueur", () => {
    const game = createGame("ABCD", "part1", ["u1"]);
    game.fixedGrid[ROWS - 1] = [1, 1, 1, 1, 1, 0, 0, 0, 0];
    game.players[0].piece = { shape: I_SHAPE, row: 0, col: 5 };

    const result = dropPiece(game, 0);

    expect(result.clearedLines).toEqual([{ playerIndex: 0, rows: [ROWS - 1] }]);
    expect(game.stats.completedLines).toBe(1);
    expect(game.stats.playersStats[0].score).toBe(100);
    expect(countCells(game.fixedGrid)).toBe(0);
  });

  it("chute immédiate : la pièce s'arrête sur la pièce d'un autre joueur sans être fixée", () => {
    const game = createGame("ABCD", "part1", ["u1", "u2"]);
    game.players[0].piece = { shape: I_SHAPE, row: 0, col: 6 }; // colonnes 6 à 9
    game.players[1].piece = { shape: [[1, 1], [1, 1]], row: 10, col: 9 }; // carré en colonnes 9 et 10

    const result = dropPiece(game, 0);

    expect(result.changed).toBe(true);
    expect(game.players[0].piece.row).toBe(9); // juste au dessus du carré
    expect(game.players[0].piece.shape).toEqual(I_SHAPE);
    expect(countCells(game.fixedGrid)).toBe(0);
  });

  it("chute immédiate : sans pièce, il ne se passe rien", () => {
    const game = createGame("ABCD", "part1", ["u1"]);
    expect(dropPiece(game, 0).changed).toBe(false);
  });
});
