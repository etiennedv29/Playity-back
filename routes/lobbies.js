var express = require("express");
var router = express.Router();

const { createLobby } = require("../controllers/lobbies");
const { checkSecurity } = require("../middlewares/security");

router.post("/", checkSecurity, createLobby);

module.exports = router;
