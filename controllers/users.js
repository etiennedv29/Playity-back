const {
  userRegister,
  getUserByEmail,
  updateUserAccount,
} = require("../repository/users");
const { guestRegister } = require("../repository/users");
const { formatUser } = require("../services/users");
const { verifyGoogleToken } = require("../services/google");

const { checkStrings, checkEmail, checkPassword } = require("../utils/string");
const bcrypt = require("bcrypt");

const registerGuest = async (req, res, next) => {
  try {
    // Generation aléatoire de userName
    const username = "Guest" + Math.floor(Math.random() * 99999999) + 1;

    // Generation aléatoire de l'avatar
    const seed = Math.random().toString(36).substring(2, 12);
    const avatar = `https://api.dicebear.com/7.x/adventurer/png?seed=${seed}`;

    // Saving the user with its avatar generated
    const userObject = await guestRegister({ avatar, username });
    res.json(formatUser(userObject));
  } catch (exception) {
    res.status(500).json({ error: "Internal Server Error" });
  }
};

const register = async (req, res, next) => {
  try {
    let newUserInfos;

    if (req.body.googleToken) {
      // Inscription avec Google : on vérifie le jeton auprès de Google et on utilise les infos de Google, jamais celles envoyées par le front
      const googleUser = await verifyGoogleToken(req.body.googleToken);
      if (!googleUser) {
        return res.status(401).json({ error: "Invalid Google token" });
      }
      newUserInfos = {
        username: googleUser.name || googleUser.email,
        firstName: googleUser.given_name || "",
        lastName: googleUser.family_name || "",
        email: googleUser.email,
        password: "",
        connectionWithSocials: true,
      };
    } else {
      // Inscription classique
      if (
        !checkStrings(req.body, [
          "username",
          "password",
          "email",
          "firstName",
          "lastName",
        ])
      ) {
        return res.status(400).json({ error: "Missing or empty fields" });
      }
      if (!checkEmail(req.body.email)) {
        return res.status(400).json({ error: "Invalid email" });
      }
      if (!checkPassword(req.body.password)) {
        return res.status(400).json({ error: "Password not strong enough" });
      }
      newUserInfos = {
        username: req.body.username,
        firstName: req.body.firstName,
        lastName: req.body.lastName,
        email: req.body.email,
        password: req.body.password,
        connectionWithSocials: false,
      };
    }

    const user = await getUserByEmail(newUserInfos.email);

    if (user === null) {
      // Generation aléatoire de l'avatar
      const seed = Math.random().toString(36).substring(2, 12);
      const avatar = `https://api.dicebear.com/7.x/adventurer/png?seed=${seed}`;

      // Saving the user with its avatar generated
      const userObject = await userRegister({ avatar, ...newUserInfos });
      res.json(formatUser(userObject));
    } else {
      res.status(409).json({ error: "User already exists" });
    }
  } catch (exception) {
    res.status(500).json({ error: "Internal Server Error" });
  }
};

const login = async (req, res, next) => {
  try {
    if (req.body.googleToken) {
      // Connexion avec Google : seul un jeton Google vérifié permet de se connecter à un compte Google
      const googleUser = await verifyGoogleToken(req.body.googleToken);
      if (!googleUser) {
        return res.status(401).json({ error: "Invalid Google token" });
      }

      const user = await getUserByEmail(googleUser.email);
      if (user && user.connectionWithSocials === true) {
        return res.json(formatUser(user));
      }
      return res.status(401).json({ error: "User not found" });
    }

    // Connexion classique
    if (!checkStrings(req.body, ["email", "password"])) {
      return res.status(400).json({ error: "Missing or empty fields" });
    }

    const user = await getUserByEmail(req.body.email);

    if (
      user &&
      user.connectionWithSocials === false &&
      bcrypt.compareSync(req.body.password, user.password)
    ) {
      res.json(formatUser(user));
    } else {
      res.status(401).json({ error: "User not found or wrong password" });
    }
  } catch (exception) {
    res.status(500).json({ error: "Internal Server Error" });
  }
};

// Modification du compte de l'utilisateur connecté (identifié par son token grâce au middleware checkSecurity)
const updateAccount = async (req, res, next) => {
  try {
    const user = req.user;
    let { username, email, name, birthday } = req.body;

    // Un compte Google garde l'email vérifié par Google
    if (user.connectionWithSocials === true) {
      email = undefined;
    }

    if (email !== undefined && email !== "") {
      if (typeof email !== "string" || !checkEmail(email)) {
        return res.status(400).json({ error: "Invalid email" });
      }
      // L'email ne doit pas déjà appartenir à un autre compte
      const existingUser = await getUserByEmail(email);
      if (existingUser && String(existingUser._id) !== String(user._id)) {
        return res.status(409).json({ error: "Email already used" });
      }
    }

    const updatedUser = await updateUserAccount(user._id, {
      username,
      email,
      name,
      birthday,
    });
    res.json(formatUser(updatedUser));
  } catch (exception) {
    res.status(500).json({ error: "Internal Server Error" });
  }
};

module.exports = { register, registerGuest, login, updateAccount };
