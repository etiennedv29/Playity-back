const { getUsers } = require("../repository/users");

/**
 * Get User with token
 *
 * @param {*} token
 * @returns
 */
const getUserByToken = async (token) => {
  // Le token doit être un texte non vide : sinon un objet comme { "$ne": null } serait interprété par MongoDB et renverrait le premier utilisateur
  if (typeof token !== "string" || token === "") {
    return null;
  }

  const users = await getUsers({ token });

  return users[0] || null;
};

/**
 * Infos de l'utilisateur à renvoyer au front. On n'envoie jamais le mot de passe (même hashé)
 *
 * @param {*} user
 * @returns
 */
const formatUser = (user) => {
  return {
    _id: user._id,
    firstName: user.firstName,
    lastName: user.lastName,
    username: user.username,
    email: user.email,
    avatar: user.avatar,
    roles: user.roles,
    connectionWithSocials: user.connectionWithSocials,
    token: user.token, // le token est renvoyé uniquement à son propriétaire, pour qu'il puisse s'identifier ensuite
  };
};

module.exports = { getUserByToken, formatUser };
