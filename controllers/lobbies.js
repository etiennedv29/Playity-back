const { createLobby: createLobbyService } = require("../services/lobby");
const { checkBody } = require("../utils/string");
const { checkPlayerNumber } = require("../services/games");

const createLobby = async (req, res, next) => {
  try {
    if (!checkBody(req.body, ["nbPlayers", "gameId"])) {
      return res.status(400).json({ error: "Missing or empty fields" });
    }

    // Le front envoie le nombre de joueurs en nombre (3 par défaut) ou en texte ("2" quand on change la liste déroulante) : on le convertit en nombre
    const nbPlayers = Number(req.body.nbPlayers);

    if (!Number.isInteger(nbPlayers) || nbPlayers < 1 || typeof req.body.gameId !== "string") {
      return res.status(400).json({ error: "Invalid fields" });
    }

    if (!(await checkPlayerNumber(req.body.gameId, nbPlayers))) {
      return res.status(400).json({ error: "Number of player exceeded" });
    }

    // L'utilisateur connecté est trouvé par le middleware checkSecurity grâce à son token
    const lobby = await createLobbyService(req.user._id, nbPlayers);

    res.json({ code: lobby.code });
  } catch (exception) {
    res.status(500).json({ error: "Internal Server Error" });
  }
};

module.exports = { createLobby };
