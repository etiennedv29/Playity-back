const registerLobbyHandlers = require("./lobby");
const {
  gameStart,
  playerReady,
  playerAction,
  playerDisconnect,
} = require("./multitris");

module.exports = function registerSocketHandlers(io) {
  io.on("connection", (socket) => {
    // socket.userId est déjà défini par le middleware checkSocketSecurity (voir bin/www)
    console.log("[Socket] Connexion de", socket.userId);
    socket.on("disconnect", () => console.log("[Socket] Déconnexion de", socket.userId));

    registerLobbyHandlers(io, socket);
    gameStart(io, socket);
    playerReady(io, socket);
    playerAction(io, socket);
    playerDisconnect(io, socket);
  });
};
