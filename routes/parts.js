var express = require("express");
var router = express.Router();

const { createPartController } = require("../controllers/parts");
const { checkSecurity } = require("../middlewares/security");

router.post("/start", checkSecurity, createPartController);

module.exports = router;
