// Moteur du jeu Multitris : toute la logique de la partie est ici, côté back (source unique de vérité).
// Les fonctions de ce fichier ne connaissent ni socket, ni base de données : elles modifient seulement l'objet "game".
// Les sockets (sockets/multitris.js) se contentent de les appeler puis de diffuser le résultat aux joueurs.

const COLS_PER_PLAYER = 9; // 9 colonnes par joueur
const ROWS = 20; // 20 lignes fixes = Tetris classique

const BASE_TICK_INTERVAL = 500; // 500 ms par intervalle de descente des pièces
const MIN_TICK_INTERVAL = 150; // vitesse maximale
const LINES_FOR_ACCELERATION = 10; // toutes les 10 lignes, le jeu accélère

const FIXED_GRID_NAME = "fixedGrid";
const MOVING_GRID_NAME = "movingGrid";

const NEXT_PIECES_COUNT = 5; // chaque joueur connait à l'avance ses 5 prochaines pièces

const SCORE_TAB = { 1: 100, 2: 300, 3: 500, 4: 800 };

const TETROMINOES = {
  I: [[1, 1, 1, 1]],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
  ],
};

/**
 * Tirage au hasard du nom d'une pièce ("I", "O", "T", "S", "Z", "J" ou "L")
 *
 * @returns
 */
const getRandomPieceName = () => {
  const piecesNames = Object.keys(TETROMINOES);
  return piecesNames[Math.floor(Math.random() * piecesNames.length)];
};

/**
 * Création d'une partie. Chaque joueur a une seule pièce en mouvement à la fois (player.piece), qui vaut null s'il n'en a pas
 * Il a aussi la liste de ses prochaines pièces (player.nextPieces) : la première de la liste est celle qu'il recevra
 * Le joueur d'index i colorie ses cases avec la valeur i + 1 dans la grille
 *
 * @param {*} code
 * @param {*} partId
 * @param {*} playersIds
 * @returns
 */
const createGame = (code, partId, playersIds) => {
  const numberOfCols = playersIds.length * COLS_PER_PLAYER;

  return {
    code,
    partId,
    status: "waiting", // waiting => running => finished
    numberOfCols,
    fixedGrid: createEmptyGrid(numberOfCols),
    players: playersIds.map((playerId) => ({
      id: playerId,
      piece: null, // { shape, row, col }
      connected: true,
      ready: false,
      lastSeq: 0, // numéro de la dernière action de ce joueur traitée par le back (sert à la prédiction côté front)
      nextPieces: Array.from({ length: NEXT_PIECES_COUNT }, () => getRandomPieceName()),
    })),
    // Même structure que celle envoyée aux joueurs dans l'événement part_scores
    stats: {
      playersStats: playersIds.map((playerId) => ({
        player: playerId,
        completedLines: 0,
        score: 0,
      })),
      numberOfPieces: 0,
      completedLines: 0,
      teamScore: 0,
    },
    tickInterval: BASE_TICK_INTERVAL,
    timer: null,
  };
};

/**
 * Création d'une grille vide
 *
 * @param {*} numberOfCols
 * @returns
 */
const createEmptyGrid = (numberOfCols) => {
  return Array.from({ length: ROWS }, () => Array(numberOfCols).fill(0));
};

/**
 * Fonction pour faire pivoter une matrice 2D dans le sens horaire
 *
 * @param {*} shape
 * @returns
 */
const rotateShape = (shape) => {
  return shape[0].map((_, colIndex) =>
    shape.map((row) => row[colIndex]).reverse()
  );
};

/**
 * Pose une pièce dans une copie de la grille (si un bloc de la pièce = 1 alors on donne une valeur à la cellule de la grid)
 *
 * @param {*} grid
 * @param {*} shape
 * @param {*} row
 * @param {*} col
 * @param {*} val
 * @returns
 */
const setPieceInGrid = (grid, shape, row, col, val) => {
  const newGrid = grid.map((gridRow) => [...gridRow]);

  shape.forEach((shapeRow, pieceRowIndex) => {
    shapeRow.forEach((block, pieceColIndex) => {
      if (block === 1) {
        newGrid[row + pieceRowIndex][col + pieceColIndex] = val;
      }
    });
  });

  return newGrid;
};

/**
 * Grille à afficher par les joueurs : la grille fixe + les pièces en mouvement de tous les joueurs
 *
 * @param {*} game
 * @returns
 */
const buildGrid = (game) => {
  let grid = game.fixedGrid;

  game.players.forEach((player, playerIndex) => {
    if (player.piece) {
      const { shape, row, col } = player.piece;
      grid = setPieceInGrid(grid, shape, row, col, playerIndex + 1);
    }
  });

  return grid;
};

/**
 * L'état du jeu envoyé aux joueurs :
 * - grid : la grille complète à afficher (pièces posées + pièces en mouvement)
 * - fixedGrid et players : de quoi permettre au front de déplacer tout de suite la pièce de son joueur à l'écran
 *   (prédiction), sans attendre la réponse du back. lastSeq indique jusqu'à quelle action le back a déjà répondu
 *
 * @param {*} game
 * @returns
 */
const buildGameState = (game) => {
  return {
    grid: buildGrid(game),
    fixedGrid: game.fixedGrid,
    players: game.players.map((player) => ({
      id: player.id,
      piece: player.piece,
      lastSeq: player.lastSeq,
      nextPieces: player.nextPieces.map((pieceName) => TETROMINOES[pieceName]),
    })),
  };
};

/**
 * Vérifie si une case est occupée par la pièce en mouvement d'un AUTRE joueur
 *
 * @param {*} game
 * @param {*} playerIndex
 * @param {*} gridRow
 * @param {*} gridCol
 * @returns
 */
const isCellTakenByAnotherPlayer = (game, playerIndex, gridRow, gridCol) => {
  return game.players.some((player, otherIndex) => {
    if (otherIndex === playerIndex || !player.piece) {
      return false;
    }
    const { shape, row, col } = player.piece;
    const shapeRow = shape[gridRow - row];
    return shapeRow !== undefined && shapeRow[gridCol - col] === 1;
  });
};

/**
 * Vérifie si une pièce du joueur, placée à la position row/col (position top left), est en collision.
 * gridName vaut FIXED_GRID_NAME si on touche le sol ou les pièces posées (la pièce doit alors se fixer),
 * et MOVING_GRID_NAME si on touche un mur ou la pièce en mouvement d'un autre joueur (la pièce doit juste attendre)
 *
 * @param {*} game
 * @param {*} playerIndex
 * @param {*} shape
 * @param {*} row
 * @param {*} col
 * @returns
 */
const checkCollision = (game, playerIndex, shape, row, col) => {
  let touchesMovingPiece = false;

  for (let i = 0; i <= shape.length - 1; i++) {
    for (let j = 0; j <= shape[i].length - 1; j++) {
      if (shape[i][j] === 0) {
        continue;
      }
      const gridPositionY = row + i;
      const gridPositionX = col + j;

      // Gestion si ça dépasse la grille en bas
      if (gridPositionY > ROWS - 1) {
        return { isCollision: true, gridName: FIXED_GRID_NAME };
      }
      // Gestion si ça dépasse la grille à droite ou à gauche
      if (gridPositionX > game.numberOfCols - 1 || gridPositionX < 0) {
        return { isCollision: true, gridName: MOVING_GRID_NAME };
      }
      // Gestion collision avec la grille fixe
      if (game.fixedGrid[gridPositionY][gridPositionX] !== 0) {
        return { isCollision: true, gridName: FIXED_GRID_NAME };
      }
      // Gestion collision avec une autre pièce en mouvement (on la mémorise, la grille fixe reste prioritaire)
      if (isCellTakenByAnotherPlayer(game, playerIndex, gridPositionY, gridPositionX)) {
        touchesMovingPiece = true;
      }
    }
  }

  if (touchesMovingPiece) {
    return { isCollision: true, gridName: MOVING_GRID_NAME };
  }
  return { isCollision: false, gridName: null };
};

/**
 * Ajoute les points et les stats au joueur et à l'équipe
 *
 * @param {*} game
 * @param {*} playerIndex
 * @param {*} completedLines
 * @param {*} piecesSpawned
 */
const addScores = (game, playerIndex, completedLines, piecesSpawned) => {
  const playerPoints = SCORE_TAB[completedLines] || 0;
  const currentPlayer = game.stats.playersStats[playerIndex];

  currentPlayer.completedLines += completedLines;
  currentPlayer.score += playerPoints;
  game.stats.completedLines += completedLines;
  game.stats.numberOfPieces += piecesSpawned;
  game.stats.teamScore += playerPoints;
};

/**
 * Apparition de la prochaine pièce du joueur, placée en haut au milieu des colonnes du joueur.
 * Retourne "spawned" si c'est ok, "waiting" si une autre pièce occupe la place (on réessaiera au prochain tick),
 * et "gameOver" si la place est prise par les pièces posées => fin de partie
 *
 * @param {*} game
 * @param {*} playerIndex
 * @returns
 */
const spawnPiece = (game, playerIndex) => {
  // La pièce qui va apparaitre est la première de la liste des prochaines pièces du joueur
  const player = game.players[playerIndex];
  const pieceShape = TETROMINOES[player.nextPieces[0]];

  // Colonne de la case en haut à gauche de la pièce qui va tomber (en récupérant la largeur de la pièce : pieceShape[0])
  const newPieceStartCol = Math.floor(
    playerIndex * COLS_PER_PLAYER +
      (COLS_PER_PLAYER - pieceShape[0].length) / 2
  );

  const collisionResult = checkCollision(
    game,
    playerIndex,
    pieceShape,
    0,
    newPieceStartCol
  );

  if (collisionResult.isCollision) {
    return collisionResult.gridName === FIXED_GRID_NAME ? "gameOver" : "waiting";
  }

  player.piece = {
    shape: pieceShape,
    row: 0,
    col: newPieceStartCol,
  };
  // La pièce quitte la liste (on ne l'enlève que si elle a pu apparaitre), et une nouvelle est ajoutée à la fin
  player.nextPieces.shift();
  player.nextPieces.push(getRandomPieceName());
  addScores(game, playerIndex, 0, 1);
  return "spawned";
};

/**
 * Déplacement d'une pièce (dx = -1 ou 1 pour gauche/droite, dy = 1 pour descendre). Retourne true si la pièce a bougé
 *
 * @param {*} game
 * @param {*} playerIndex
 * @param {*} dx
 * @param {*} dy
 * @returns
 */
const movePiece = (game, playerIndex, dx, dy) => {
  const piece = game.players[playerIndex].piece;
  if (!piece) {
    return false;
  }

  const newRow = piece.row + dy;
  const newCol = piece.col + dx;
  const collisionResult = checkCollision(
    game,
    playerIndex,
    piece.shape,
    newRow,
    newCol
  );

  if (collisionResult.isCollision) {
    return false;
  }
  piece.row = newRow;
  piece.col = newCol;
  return true;
};

/**
 * Rotation d'une pièce dans le sens horaire. Retourne true si la pièce a pivoté
 *
 * @param {*} game
 * @param {*} playerIndex
 * @returns
 */
const rotatePiece = (game, playerIndex) => {
  const piece = game.players[playerIndex].piece;
  if (!piece) {
    return false;
  }

  const rotatedShape = rotateShape(piece.shape);
  const collisionResult = checkCollision(
    game,
    playerIndex,
    rotatedShape,
    piece.row,
    piece.col
  );

  if (collisionResult.isCollision) {
    return false;
  }
  piece.shape = rotatedShape;
  return true;
};

/**
 * Chute immédiate (touche espace) : la pièce descend d'un coup le plus bas possible.
 * Si elle arrive sur le sol ou sur les pièces posées, elle est fixée tout de suite et le joueur reçoit sa prochaine pièce.
 * Si elle s'arrête sur la pièce d'un autre joueur, elle attend simplement.
 * Retourne le même type de résultat qu'un tick : changed (la pièce a bougé), clearedLines et gameOver
 *
 * @param {*} game
 * @param {*} playerIndex
 * @returns
 */
const dropPiece = (game, playerIndex) => {
  const result = { changed: false, clearedLines: [], gameOver: false };
  const piece = game.players[playerIndex].piece;
  if (!piece) {
    return result;
  }

  // La pièce descend tant que la case du dessous est libre
  while (movePiece(game, playerIndex, 0, 1)) {
    result.changed = true;
  }

  // Elle ne peut plus descendre : est-ce à cause du sol / des pièces posées (on fixe) ou de la pièce d'un autre joueur (on attend) ?
  const collisionResult = checkCollision(game, playerIndex, piece.shape, piece.row + 1, piece.col);
  if (collisionResult.gridName === FIXED_GRID_NAME) {
    const lockResult = lockAndRespawn(game, playerIndex);
    if (lockResult.clearedRows.length > 0) {
      result.clearedLines.push({ playerIndex, rows: lockResult.clearedRows });
    }
    result.gameOver = lockResult.gameOver;
    result.changed = true;
  }

  return result;
};

/**
 * Transfert de la pièce du joueur vers la grille fixe, puis suppression des lignes complètes.
 * Retourne la liste des index de lignes supprimées (vide s'il n'y en a pas)
 *
 * @param {*} game
 * @param {*} playerIndex
 * @returns
 */
const lockPiece = (game, playerIndex) => {
  const { shape, row, col } = game.players[playerIndex].piece;

  game.fixedGrid = setPieceInGrid(game.fixedGrid, shape, row, col, playerIndex + 1);
  game.players[playerIndex].piece = null;

  return removeCompletedLines(game, playerIndex);
};

/**
 * Vérification qu'une ligne est complète : on retire les lignes complètes et on rajoute des lignes vides en haut
 *
 * @param {*} game
 * @param {*} playerIndex
 * @returns
 */
const removeCompletedLines = (game, playerIndex) => {
  const completedLineIndices = [];
  const linesNotCompleted = [];

  // Identifier les lignes complétées et conserver les autres
  game.fixedGrid.forEach((row, index) => {
    if (row.every((col) => col !== 0)) {
      completedLineIndices.push(index);
    } else {
      linesNotCompleted.push(row);
    }
  });

  const numberCompletedLines = completedLineIndices.length;

  if (numberCompletedLines > 0) {
    // Créer les nouvelles lignes vides en haut
    const emptyMissingLines = Array.from({ length: numberCompletedLines }, () =>
      Array(game.numberOfCols).fill(0)
    );
    game.fixedGrid = [...emptyMissingLines, ...linesNotCompleted];

    // Les points vont au joueur qui a posé la pièce
    addScores(game, playerIndex, numberCompletedLines, 0);
  }

  return completedLineIndices;
};

/**
 * Fixe la pièce du joueur dans la grille, supprime les lignes complètes, puis lui donne sa prochaine pièce.
 * Retourne les lignes supprimées (clearedRows) et si la partie est terminée (gameOver)
 *
 * @param {*} game
 * @param {*} playerIndex
 * @returns
 */
const lockAndRespawn = (game, playerIndex) => {
  const clearedRows = lockPiece(game, playerIndex);
  const gameOver = spawnPiece(game, playerIndex) === "gameOver";
  return { clearedRows, gameOver };
};

/**
 * Un "tick" du jeu : chaque pièce descend d'une case. Si elle touche le sol ou les pièces posées, elle est fixée
 * puis le joueur reçoit tout de suite sa nouvelle pièce. Un joueur sans pièce essaie d'en recevoir une.
 * Comme c'est le serveur qui fait descendre et fixer les pièces, une pièce ne peut être fixée (et remplacée) qu'une seule fois
 *
 * Retourne les lignes supprimées pendant le tick (clearedLines) et si la partie est terminée (gameOver)
 *
 * @param {*} game
 * @returns
 */
const tickGame = (game) => {
  const result = { clearedLines: [], gameOver: false };

  for (let playerIndex = 0; playerIndex < game.players.length; playerIndex++) {
    const player = game.players[playerIndex];
    if (!player.connected) {
      continue;
    }

    // Pas de pièce (début de partie ou place occupée au dernier tick) : on tente un spawn
    if (!player.piece) {
      if (spawnPiece(game, playerIndex) === "gameOver") {
        result.gameOver = true;
        break;
      }
      continue;
    }

    const collisionCheck = checkCollision(
      game,
      playerIndex,
      player.piece.shape,
      player.piece.row + 1,
      player.piece.col
    );

    if (!collisionCheck.isCollision) {
      player.piece.row += 1;
    } else if (collisionCheck.gridName === FIXED_GRID_NAME) {
      // Arrivée en bas : on fixe la pièce, on compte les lignes puis on respawn pour ce joueur
      const lockResult = lockAndRespawn(game, playerIndex);
      if (lockResult.clearedRows.length > 0) {
        result.clearedLines.push({ playerIndex, rows: lockResult.clearedRows });
      }
      if (lockResult.gameOver) {
        result.gameOver = true;
        break;
      }
    }
    // Sinon la pièce est bloquée par la pièce d'un autre joueur, elle attend
  }

  return result;
};

/**
 * Vitesse de descente en fonction du nombre de lignes complétées par l'équipe : on accélère toutes les 10 lignes
 *
 * @param {*} completedLines
 * @returns
 */
const getTickInterval = (completedLines) => {
  const threshold = Math.floor(completedLines / LINES_FOR_ACCELERATION);
  return Math.max(MIN_TICK_INTERVAL, BASE_TICK_INTERVAL - threshold * 50);
};

module.exports = {
  COLS_PER_PLAYER,
  ROWS,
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
  lockPiece,
  tickGame,
  getTickInterval,
};
