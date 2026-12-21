const User = require("../models/users");
const bcrypt = require("bcrypt");
const uid2 = require("uid2");

// Recherche par email exact, sans tenir compte des majuscules (collation strength 2). On n'utilise plus de regex construite avec l'email saisi
const getUserByEmail = async (email) => {
  return await User.findOne({ email }).collation({
    locale: "en",
    strength: 2,
  });
};

const userRegister = async ({
  username,
  password,
  firstName,
  lastName,
  email,
  avatar,
  connectionWithSocials,
}) => {
  let hash = "";
  if (connectionWithSocials === false) {
    hash = bcrypt.hashSync(password, 10);
  }

  const newUser = new User({
    username,
    firstName,
    lastName,
    email: email.toLowerCase(),
    password: hash,
    token: uid2(32),
    avatar,
    connectionWithSocials,
    roles: ["guest", "member"],
  });

  return await newUser.save();
};

const guestRegister = async ({ username, avatar }) => {
  let hash = "";

  const newUser = new User({
    username,
    password: hash,
    token: uid2(32),
    avatar,
    roles: ["guest"],
  });

  return await newUser.save();
};

const getUsers = async (params) => await User.find(params);

// Mise à jour du compte de l'utilisateur dont l'id est donné (l'id vient du token, jamais du front)
const updateUserAccount = async (userId, { username, email, name, birthday }) => {
  const updateFields = {};

  if (typeof username === "string" && username !== "") updateFields.username = username;
  if (typeof email === "string" && email !== "") updateFields.email = email.toLowerCase();
  if (typeof name === "string" && name !== "") updateFields.name = name;
  if (birthday) updateFields.birthday = birthday;

  const updatedUser = await User.findOneAndUpdate(
    { _id: userId },
    { $set: updateFields },
    { new: true } // renvoie le document modifié
  );
  return updatedUser;
};

module.exports = {
  userRegister,
  getUserByEmail,
  getUsers,
  guestRegister,
  updateUserAccount,
};
