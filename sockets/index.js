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
    // La raison indique pourquoi la connexion s'est coupée : "transport close" (réseau ou appareil en veille), "ping timeout" (connexion trop lente),
    // "client namespace disconnect" (le joueur a quitté la page ou le front a fermé la connexion), "server namespace disconnect" (le back l'a fermée)...
    socket.on("disconnect", (reason) =>
      console.log("[Socket] Déconnexion de", socket.userId, "(raison :", reason + ")")
    );

    registerLobbyHandlers(io, socket);
    gameStart(io, socket);
    playerReady(io, socket);
    playerAction(io, socket);
    playerDisconnect(io, socket);
  });
};
