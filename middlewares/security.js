const { getUserByToken } = require("../services/users");

// Vérification du token pour les routes HTTP. L'utilisateur trouvé est stocké dans req.user pour la suite
const checkSecurity = async (req, res, next) => {
  const token = req.headers.authorization;
  if (!token) {
    return res.status(401).json({ error: "missing token" });
  }

  try {
    const user = await getUserByToken(token);
    if (!user) {
      return res.status(403).json({ error: "Unauthorized" });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(403).json({ error: "Unauthorized" });
  }
};

// Vérification du token pour les sockets : le front l'envoie à la connexion (socket.auth = { token }).
// L'identité du joueur (socket.userId) vient donc du serveur et ne peut plus être choisie par le front
const checkSocketSecurity = async (socket, next) => {
  try {
    const user = await getUserByToken(socket.handshake.auth?.token);
    if (!user) {
      return next(new Error("Unauthorized"));
    }
    socket.userId = String(user._id);
    next();
  } catch (err) {
    next(new Error("Unauthorized"));
  }
};

module.exports = { checkSecurity, checkSocketSecurity };
