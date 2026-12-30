const {
  getLobbyByCode,
  removePlayerToLobby,
  addPlayerToLobby,
} = require("../repository/lobbies");
const { getRunningGame } = require("./multitris");

const isAdminConnectedToLobby = (lobby) => {
  return lobby.players.some((player) => player["_id"] === lobby.admin);
};

const isAdmin = (lobby, idAdmin) => lobby.admin === idAdmin;

/**
 * Return the number of spot left in lobby
 *
 * @param {*} lobby
 * @param {*} userId
 * @returns
 */
const getNbSpotLeft = (lobby, userId) => {
  let nbPlayersConnected = lobby.players.length;

  //si l'admin n'est pas connecté et que le user en question n'est pas admin. On doit enlever un spot
  if (!isAdminConnectedToLobby(lobby) && !isAdmin(userId)) {
    nbPlayersConnected -= 1;
  }

  return lobby.nbPlayers - nbPlayersConnected;
};

module.exports = function register(io, socket) {
  // L'identité du joueur (socket.userId) vient du token vérifié à la connexion : on ne fait plus confiance à l'userId envoyé par le front
  socket.on("joinLobby", async ({ code }, callback) => {
    try {
      const userId = socket.userId;
      const lobby = await getLobbyByCode(code);

      if (!lobby || getNbSpotLeft(lobby, userId) <= 0) {
        return callback({ success: false, error: "Lobby doesn't exist" });
      }

      const lobbyToReturn = await addPlayerToLobby(code, userId);

      socket.join(code);
      socket.currentRoom = code;

      io.to(code).emit("userJoined", { lobby: lobbyToReturn });

      // Si une partie est déjà en cours et que ce joueur y participe (il a rechargé sa page par exemple), on lui renvoie
      // l'information de lancement, uniquement à lui : son écran affiche alors directement la partie au lieu du lobby
      const game = getRunningGame(code);
      if (game && game.players.some((player) => player.id === userId)) {
        socket.emit("gameStartedNow", { gameStartInfo: true, startedBy: null, partId: game.partId });
      }

      if (lobby) {
        return callback({ success: true, lobby: lobbyToReturn });
      }

      return callback({ success: false });
    } catch (exception) {
      console.error("Erreur joinLobby :", exception);
      callback({ success: false, error: "Internal Server Error" });
    }
  });

  socket.on("leaveLobby", async ({ code }) => {
    try {
      const lobby = await removePlayerToLobby(code, socket.userId);

      io.to(code).emit("userLeft", { lobby });
    } catch (exception) {
      console.error("Erreur leaveLobby :", exception);
    }
  });

  // Déconnexion
  socket.on("disconnect", async () => {
    try {
      const lobby = await removePlayerToLobby(socket.currentRoom, socket.userId);

      io.to(socket.currentRoom).emit("userLeft", { lobby });
    } catch (exception) {
      console.error("Erreur disconnect :", exception);
    }
  });
};
