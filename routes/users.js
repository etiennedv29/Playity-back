var express = require("express");
var router = express.Router();
const rateLimit = require("express-rate-limit");

const {
  login,
  register,
  registerGuest,
  updateAccount,
} = require("../controllers/users");
const { checkSecurity } = require("../middlewares/security");

// Limitation du nombre de tentatives par adresse IP, pour empêcher d'essayer des milliers de mots de passe
// Connexion : 10 échecs maximum toutes les 15 minutes (les connexions réussies ne comptent pas)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: { error: "Too many attempts, try again later" },
});

// Inscription : 30 par heure (large, car plusieurs joueurs peuvent partager la même adresse IP)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  message: { error: "Too many attempts, try again later" },
});

// Création de comptes invités : 100 par heure
const guestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 100,
  message: { error: "Too many attempts, try again later" },
});

router.post("/register", registerLimiter, register);
router.post("/register-guest", guestLimiter, registerGuest);
router.post("/login", loginLimiter, login);
router.put("/updateAccount", checkSecurity, updateAccount);

module.exports = router;
