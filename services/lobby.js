const codeLength = 5;

const { randomInt } = require("crypto");
const {
  createLobby: createLobbyDB,
  getLobbyByCode,
} = require("../repository/lobbies");

/**
 * Create Lobby in database
 *
 * @param {*} adminId
 * @param {*} nbPlayers
 * @returns
 */
const createLobby = async (adminId, nbPlayers) => {
  let code = generateRandomCode(codeLength);

  // Le code doit être unique : tant qu'un lobby existe déjà avec ce code, on en génère un nouveau
  while (await getLobbyByCode(code)) {
    code = generateRandomCode(codeLength);
  }

  return await createLobbyDB({ admin: adminId, nbPlayers, code });
};

/**
 * Generate random code
 *
 * @param {*} length
 * @returns
 */
function generateRandomCode(length) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < length; i++) {
    // randomInt est un tirage au sort plus sûr que Math.random (les codes sont plus difficiles à deviner)
    const randomIndex = randomInt(letters.length);
    code += letters[randomIndex];
  }
  return code;
}

module.exports = { createLobby };
