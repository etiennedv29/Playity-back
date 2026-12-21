
const { getGames: getGamesDB } = require("../repository/games");

const getGames = async (req, res, next) => {
  try {
    // Seul le filtre "name" est autorisé, et il doit être un texte (on n'envoie pas à MongoDB tout ce que contient l'URL)
    const filters = {};
    if (typeof req.query.name === "string") {
      filters.name = req.query.name;
    }

    const lobby = await getGamesDB(filters);
    res.json(lobby);
  } catch (exception) {
    res.status(500).json({ error: "Internal Server Error" });
  }
};

module.exports = { getGames };
