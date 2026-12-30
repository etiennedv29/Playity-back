const { endPartController } = require("../controllers/parts");
const { getLobbyByCode } = require("../repository/lobbies");
const { getPartById } = require("../repository/parts");
const {
  createGame,
  buildGameState,
  movePiece,
  rotatePiece,
  dropPiece,
  tickGame,
  getTickInterval,
} = require("../services/multitris");

const START_TIMEOUT = 10000; // si un joueur n'est pas prêt au bout de 10 s, on lance quand même la partie

// Toutes les parties en cours, par code de lobby. C'est ici (et seulement ici) que vit l'état du jeu
const games = new Map();

/**
 * Envoi de l'état du jeu (grille + pièces) à tous les joueurs de la partie
 *
 * @param {*} io
 * @param {*} game
 */
function emitGameState(io, game) {
  io.to(game.code).emit("game_state", buildGameState(game));
}

/**
 * Envoi du tableau des scores à tous les joueurs de la partie
 *
 * @param {*} io
 * @param {*} game
 */
function emitPartScores(io, game) {
  io.to(game.code).emit("part_scores", game.stats);
}

/**
 * Arrêt de la boucle de jeu (descente automatique des pièces)
 *
 * @param {*} game
 */
function stopLoop(game) {
  clearInterval(game.timer);
  game.timer = null;
}

/**
 * Démarrage (ou redémarrage quand la vitesse change) de la descente automatique des pièces, pour toute la partie
 *
 * @param {*} io
 * @param {*} game
 */
function startLoop(io, game) {
  stopLoop(game);
  game.status = "running";
  game.tickInterval = getTickInterval(game.stats.completedLines);
  game.timer = setInterval(() => runTick(io, game), game.tickInterval);
}

/**
 * Un tick de la partie : le moteur fait descendre / fixer / respawn les pièces, puis on informe les joueurs
 *
 * @param {*} io
 * @param {*} game
 */
function runTick(io, game) {
  applyResult(io, game, tickGame(game));
}

/**
 * Informe les joueurs de ce qui vient de se passer dans le moteur (tick ou chute immédiate d'un joueur) :
 * lignes supprimées, nouvel état du jeu, scores, accélération et fin de partie
 *
 * @param {*} io
 * @param {*} game
 * @param {*} result
 */
function applyResult(io, game, result) {
  // Les joueurs reçoivent les lignes supprimées pour pouvoir afficher les explosions
  result.clearedLines.forEach(({ playerIndex, rows }) => {
    io.to(game.code).emit("lines_cleared", { playerIndex, rows });
  });
  emitGameState(io, game);

  if (result.clearedLines.length > 0) {
    emitPartScores(io, game);
    // Toutes les 10 lignes, le jeu accélère
    if (getTickInterval(game.stats.completedLines) !== game.tickInterval) {
      startLoop(io, game);
    }
  }

  if (result.gameOver) {
    endGame(io, game);
  }
}

/**
 * Lorsqu'il n'est pas possible de poser une pièce, le jeu s'arrête. Le back le détecte lui-même, une seule fois,
 * puis informe tous les joueurs et enregistre les scores
 *
 * @param {*} io
 * @param {*} game
 */
function endGame(io, game) {
  console.log("[Multitris] Fin de partie pour le lobby", game.code, JSON.stringify(game.stats));
  stopLoop(game);
  game.status = "finished";
  games.delete(game.code);

  emitPartScores(io, game);
  io.to(game.code).emit("end_game", game.code);
  endPartController(game.partId, game.stats);
}

/**
 * Lancement réel de la partie, quand tous les joueurs sont prêts (ou au bout du délai d'attente)
 *
 * @param {*} io
 * @param {*} game
 */
function launchGame(io, game) {
  if (game.status !== "waiting") {
    return;
  }
  clearTimeout(game.startTimeout);
  console.log("[Multitris] Partie lancée pour le lobby", game.code);
  emitPartScores(io, game);
  startLoop(io, game);
}

/**
 * Récupération de l'information que l'admin a lancé la partie : le back crée la partie en mémoire à partir du lobby
 * puis transmet à tous les joueurs dont l'admin que la partie démarre
 *
 * @param {*} io
 * @param {*} socket
 */
function gameStart(io, socket) {
  socket.on("gameStart", async ({ code, startedBy, partId }) => {
    try {
      console.log("[Multitris] gameStart reçu, lobby", code, "par", socket.userId);

      // Sécurité : si la partie existe déjà (double clic de l'admin par exemple), on ne la recrée pas
      if (games.has(code)) {
        console.log("[Multitris] gameStart ignoré : une partie existe déjà pour ce lobby");
        return;
      }

      const lobby = await getLobbyByCode(code);
      if (!lobby) {
        console.log("[Multitris] gameStart ignoré : lobby introuvable");
        return;
      }

      // Seul l'admin du lobby peut lancer la partie
      if (String(lobby.admin) !== socket.userId) {
        console.log("[Multitris] gameStart ignoré : cet utilisateur n'est pas l'admin du lobby");
        return;
      }

      // La partie (créée en base juste avant par l'admin) doit bien appartenir à ce lobby et être en cours
      const part = await getPartById(partId);
      if (!part || String(part.lobby) !== String(lobby._id) || part.status !== "ongoing") {
        console.log("[Multitris] gameStart ignoré : la partie", partId, "n'existe pas, n'est pas à ce lobby ou n'est pas en cours");
        return;
      }

      // On revérifie juste avant de créer la partie : pendant les attentes de la base de données, un 2e clic a pu arriver
      if (games.has(code)) {
        console.log("[Multitris] gameStart ignoré : une partie existe déjà pour ce lobby");
        return;
      }

      // L'ordre des joueurs du lobby donne l'index (et la couleur) de chaque joueur
      const playersIds = lobby.players.map((player) => String(player._id));
      const game = createGame(code, partId, playersIds);
      game.startTimeout = setTimeout(() => launchGame(io, game), START_TIMEOUT);
      games.set(code, game);
      console.log("[Multitris] Partie créée pour le lobby", code, "avec", playersIds.length, "joueur(s)");

      let gameStarted = { gameStartInfo: true, startedBy, partId };
      io.to(code).emit("gameStartedNow", gameStarted);
    } catch (exception) {
      console.error("Erreur gameStart :", exception);
    }
  });
}

/**
 * Un joueur prévient que son écran de jeu est affiché et prêt à recevoir la partie.
 * Il reçoit la grille actuelle, et la partie démarre quand tout le monde est prêt
 * Ce message est aussi renvoyé quand un joueur se reconnecte en cours de partie (téléphone en veille, réseau instable...) :
 * il reprend alors la partie, et reçoit une nouvelle pièce au prochain tick
 *
 * @param {*} io
 * @param {*} socket
 */
function playerReady(io, socket) {
  socket.on("player_ready", ({ code }) => {
    const game = games.get(code);
    const player = game?.players.find((p) => p.id === socket.userId);
    if (!player) {
      console.log("[Multitris] player_ready ignoré : partie introuvable pour le lobby", code, "ou joueur", socket.userId, "inconnu");
      return;
    }

    player.ready = true;
    player.connected = true; // un joueur qui se reconnecte est de nouveau dans la partie
    player.socketId = socket.id; // sa connexion actuelle (la précédente, si elle existe, ne compte plus)
    socket.join(code); // une nouvelle connexion doit être remise dans la "salle" du lobby pour recevoir les messages de la partie
    console.log("[Multitris] Joueur prêt :", socket.userId);
    socket.emit("game_state", buildGameState(game));
    socket.emit("part_scores", game.stats);

    // La partie démarre quand tous les joueurs encore connectés sont prêts
    const everyoneReady = game.players.every((p) => p.ready || !p.connected);
    if (everyoneReady) {
      launchGame(io, game);
    }
  });
}

/**
 * à chaque action d'un joueur (gauche, droite, bas, rotation, chute immédiate), le back vérifie et applique le mouvement,
 * puis renvoie la nouvelle grille à tous les joueurs. Le joueur ne dit jamais où est sa pièce, seulement ce qu'il veut faire
 * Chaque action porte un numéro (seq) : le back le mémorise puis le renvoie, pour que le front sache quelles actions
 * ont déjà été traitées (même refusées). Le front peut ainsi déplacer sa pièce tout de suite à l'écran (prédiction),
 * puis se recaler sur ce que dit le back
 *
 * @param {*} io
 * @param {*} socket
 */
function playerAction(io, socket) {
  socket.on("player_action", ({ code, action, seq }) => {
    const game = games.get(code);
    if (!game || game.status !== "running") {
      return;
    }

    // Le joueur est identifié par son userId, vérifié par le back à la connexion du socket (socket.userId)
    const playerIndex = game.players.findIndex((p) => p.id === socket.userId);
    if (playerIndex === -1) {
      return;
    }

    // On mémorise le numéro de l'action, à condition qu'il soit un entier plus grand que le précédent
    const player = game.players[playerIndex];
    if (Number.isSafeInteger(seq) && seq > player.lastSeq) {
      player.lastSeq = seq;
    }

    let hasChanged = false;
    let dropResult = null;
    switch (action) {
      case "left":
        hasChanged = movePiece(game, playerIndex, -1, 0);
        break;
      case "right":
        hasChanged = movePiece(game, playerIndex, 1, 0);
        break;
      case "down":
        hasChanged = movePiece(game, playerIndex, 0, 1);
        break;
      case "rotate":
        hasChanged = rotatePiece(game, playerIndex);
        break;
      case "drop":
        dropResult = dropPiece(game, playerIndex);
        hasChanged = dropResult.changed;
        break;
      default:
        break;
    }

    if (dropResult && hasChanged) {
      // La pièce a pu être fixée : il faut prévenir de tout ce qui change (lignes, scores, fin de partie...)
      applyResult(io, game, dropResult);
    } else if (hasChanged) {
      emitGameState(io, game);
    } else {
      // Action impossible (mur, pièce posée...) : seul le joueur concerné doit être prévenu pour annuler sa prédiction
      socket.emit("game_state", buildGameState(game));
    }
  });
}

/**
 * Si un joueur quitte la partie, ses pièces continuent à tomber (le jeu est collaboratif : la partie ne l'attend pas),
 * mais il ne peut plus les diriger. S'il revient à temps, il reprend la pièce en cours là où elle est arrivée.
 * Quand plus personne n'est connecté, la partie est supprimée de la mémoire
 *
 * @param {*} io
 * @param {*} socket
 */
function playerDisconnect(io, socket) {
  socket.on("disconnect", () => {
    games.forEach((game) => {
      const playerIndex = game.players.findIndex((p) => p.id === socket.userId);
      if (playerIndex === -1) {
        return;
      }

      // Le joueur s'est peut-être déjà reconnecté avec une nouvelle connexion : la fermeture tardive de l'ancienne ne doit pas le retirer
      const player = game.players[playerIndex];
      if (player.socketId && player.socketId !== socket.id) {
        return;
      }

      console.log("[Multitris] Joueur déconnecté :", socket.userId, "(lobby", game.code + ")");
      player.connected = false;

      if (game.players.every((p) => !p.connected)) {
        stopLoop(game);
        clearTimeout(game.startTimeout);
        games.delete(game.code);
      } else if (game.status === "waiting") {
        // Il ne manquait peut-être que ce joueur pour démarrer
        const everyoneReady = game.players.every((p) => p.ready || !p.connected);
        everyoneReady && launchGame(io, game);
      } else {
        emitGameState(io, game);
      }
    });
  });
}

/**
 * Retourne la partie en cours pour un lobby (undefined s'il n'y en a pas)
 *
 * @param {string} code
 */
function getRunningGame(code) {
  return games.get(code);
}

module.exports = {
  getRunningGame,
  gameStart,
  playerReady,
  playerAction,
  playerDisconnect,
};
