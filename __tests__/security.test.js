// Tests de sécurité : chaque test correspond à une faille qui existait et qui ne doit pas revenir
const bcrypt = require("bcrypt");

// On simule la base de données et Google : ces tests n'ont besoin ni de MongoDB ni d'internet
jest.mock("../repository/users", () => ({
  getUserByEmail: jest.fn(),
  getUsers: jest.fn(),
  userRegister: jest.fn(),
  guestRegister: jest.fn(),
  updateUserAccount: jest.fn(),
}));
jest.mock("../services/google", () => ({ verifyGoogleToken: jest.fn() }));
jest.mock("../repository/games", () => ({ getGames: jest.fn(() => []) }));
jest.mock("../services/games", () => ({ checkPlayerNumber: jest.fn(() => true) }));
jest.mock("../services/lobby", () => ({
  createLobby: jest.fn(() => ({ code: "ABCDE" })),
}));

const request = require("supertest");
const app = require("../app");
const usersRepo = require("../repository/users");
const { verifyGoogleToken } = require("../services/google");
const gamesRepo = require("../repository/games");
const { getUserByToken } = require("../services/users");
const lobbyService = require("../services/lobby");
const { checkSocketSecurity } = require("../middlewares/security");

const PASSWORD = "Passw0rd!";
const passwordUser = {
  _id: "user1",
  username: "Etienne",
  email: "etienne@test.com",
  password: bcrypt.hashSync(PASSWORD, 4),
  token: "token1",
  avatar: "avatar.png",
  roles: ["member"],
  connectionWithSocials: false,
};
const googleUser = {
  ...passwordUser,
  _id: "user2",
  email: "google@test.com",
  password: "",
  token: "token2",
  connectionWithSocials: true,
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe("Connexion", () => {
  it("refuse la connexion 'Google' sans jeton Google (ancienne faille : connectionWithSocials + email)", async () => {
    usersRepo.getUserByEmail.mockResolvedValue(googleUser);

    const response = await request(app)
      .post("/users/login")
      .send({ email: "google@test.com", connectionWithSocials: true });

    expect(response.statusCode).toBe(400);
    expect(response.body.token).toBeUndefined();
  });

  it("refuse un email envoyé sous forme d'objet (injection MongoDB)", async () => {
    const response = await request(app)
      .post("/users/login")
      .send({ email: { $ne: null }, password: PASSWORD });

    expect(response.statusCode).toBe(400);
    expect(usersRepo.getUserByEmail).not.toHaveBeenCalled();
  });

  it("connecte avec le bon mot de passe et ne renvoie jamais le mot de passe", async () => {
    usersRepo.getUserByEmail.mockResolvedValue(passwordUser);

    const response = await request(app)
      .post("/users/login")
      .send({ email: "etienne@test.com", password: PASSWORD });

    expect(response.statusCode).toBe(200);
    expect(response.body.token).toBe("token1");
    expect(response.body.password).toBeUndefined();
  });

  it("refuse un mauvais mot de passe", async () => {
    usersRepo.getUserByEmail.mockResolvedValue(passwordUser);

    const response = await request(app)
      .post("/users/login")
      .send({ email: "etienne@test.com", password: "WrongPassw0rd!" });

    expect(response.statusCode).toBe(401);
  });

  it("refuse un jeton Google invalide", async () => {
    verifyGoogleToken.mockResolvedValue(null);

    const response = await request(app)
      .post("/users/login")
      .send({ googleToken: "faux-jeton" });

    expect(response.statusCode).toBe(401);
  });

  it("connecte avec un jeton Google valide, en utilisant l'email vérifié par Google", async () => {
    verifyGoogleToken.mockResolvedValue({ email: "google@test.com" });
    usersRepo.getUserByEmail.mockResolvedValue(googleUser);

    const response = await request(app)
      .post("/users/login")
      .send({ googleToken: "vrai-jeton", email: "autre@test.com" });

    expect(response.statusCode).toBe(200);
    expect(usersRepo.getUserByEmail).toHaveBeenCalledWith("google@test.com");
    expect(response.body.password).toBeUndefined();
  });

  it("refuse un jeton Google valide pour un compte qui a un mot de passe", async () => {
    verifyGoogleToken.mockResolvedValue({ email: "etienne@test.com" });
    usersRepo.getUserByEmail.mockResolvedValue(passwordUser);

    const response = await request(app)
      .post("/users/login")
      .send({ googleToken: "vrai-jeton" });

    expect(response.statusCode).toBe(401);
  });
});

describe("Inscription", () => {
  it("refuse un mot de passe trop faible", async () => {
    const response = await request(app).post("/users/register").send({
      username: "Etienne",
      firstName: "E",
      lastName: "DV",
      email: "etienne@test.com",
      password: "faible",
    });

    expect(response.statusCode).toBe(400);
    expect(usersRepo.userRegister).not.toHaveBeenCalled();
  });

  it("inscription Google : utilise les infos vérifiées par Google et non celles envoyées", async () => {
    verifyGoogleToken.mockResolvedValue({
      email: "google@test.com",
      name: "Nom Google",
      given_name: "Prenom",
      family_name: "Nom",
    });
    usersRepo.getUserByEmail.mockResolvedValue(null);
    usersRepo.userRegister.mockResolvedValue(googleUser);

    const response = await request(app)
      .post("/users/register")
      .send({ googleToken: "vrai-jeton", email: "victime@test.com" });

    expect(response.statusCode).toBe(200);
    const savedInfos = usersRepo.userRegister.mock.calls[0][0];
    expect(savedInfos.email).toBe("google@test.com");
    expect(savedInfos.connectionWithSocials).toBe(true);
  });

  it("l'inscription renvoie 409 si l'email existe déjà", async () => {
    usersRepo.getUserByEmail.mockResolvedValue(passwordUser);

    const response = await request(app).post("/users/register").send({
      username: "Etienne",
      firstName: "E",
      lastName: "DV",
      email: "etienne@test.com",
      password: PASSWORD,
    });

    expect(response.statusCode).toBe(409);
  });
});

describe("Routes protégées par le token", () => {
  it("updateAccount refuse un appel sans token", async () => {
    const response = await request(app)
      .put("/users/updateAccount")
      .send({ userId: "user1", username: "Pirate" });

    expect(response.statusCode).toBe(401);
    expect(usersRepo.updateUserAccount).not.toHaveBeenCalled();
  });

  it("updateAccount refuse un token inconnu", async () => {
    usersRepo.getUsers.mockResolvedValue([]);

    const response = await request(app)
      .put("/users/updateAccount")
      .set("Authorization", "inconnu")
      .send({ username: "Pirate" });

    expect(response.statusCode).toBe(403);
  });

  it("updateAccount modifie uniquement le compte du token, même si le body contient l'id d'un autre", async () => {
    usersRepo.getUsers.mockResolvedValue([passwordUser]);
    usersRepo.updateUserAccount.mockResolvedValue({
      ...passwordUser,
      username: "Nouveau",
    });

    const response = await request(app)
      .put("/users/updateAccount")
      .set("Authorization", "token1")
      .send({ userId: "user2", id: "user2", username: "Nouveau" });

    expect(response.statusCode).toBe(200);
    expect(usersRepo.updateUserAccount.mock.calls[0][0]).toBe("user1");
  });

  it("un compte Google ne peut pas changer son email", async () => {
    usersRepo.getUsers.mockResolvedValue([googleUser]);
    usersRepo.updateUserAccount.mockResolvedValue(googleUser);

    await request(app)
      .put("/users/updateAccount")
      .set("Authorization", "token2")
      .send({ email: "autre@test.com" });

    expect(usersRepo.updateUserAccount.mock.calls[0][1].email).toBeUndefined();
  });

  it("updateAccount refuse un email déjà utilisé par un autre compte", async () => {
    usersRepo.getUsers.mockResolvedValue([passwordUser]);
    usersRepo.getUserByEmail.mockResolvedValue(googleUser);

    const response = await request(app)
      .put("/users/updateAccount")
      .set("Authorization", "token1")
      .send({ email: "google@test.com" });

    expect(response.statusCode).toBe(409);
  });

  it("création de lobby : accepte le nombre de joueurs en nombre ou en texte (liste déroulante du front), refuse le reste", async () => {
    usersRepo.getUsers.mockResolvedValue([passwordUser]);
    const create = (nbPlayers) =>
      request(app)
        .post("/lobbies")
        .set("Authorization", "token1")
        .send({ nbPlayers, gameId: "game1" });

    expect((await create(3)).statusCode).toBe(200);
    expect((await create("2")).statusCode).toBe(200);
    expect(lobbyService.createLobby).toHaveBeenLastCalledWith("user1", 2);
    expect((await create("abc")).statusCode).toBe(400);
    expect((await create(2.5)).statusCode).toBe(400);
    expect((await create({ $ne: 1 })).statusCode).toBe(400);
  });

  it("la création de lobby et le lancement de partie exigent un token", async () => {
    const lobby = await request(app).post("/lobbies").send({ nbPlayers: 2, gameId: "g" });
    const part = await request(app).post("/parts/start").send({ gameId: "g", lobbyId: "l" });

    expect(lobby.statusCode).toBe(401);
    expect(part.statusCode).toBe(401);
  });

  it("l'ancienne route PUT /parts/end n'existe plus", async () => {
    const response = await request(app).put("/parts/end").send({});
    expect(response.statusCode).toBe(404);
  });
});

describe("Games", () => {
  it("transmet uniquement le filtre name, et seulement s'il s'agit d'un texte", async () => {
    await request(app).get("/games?name=multitris&isPremium=true");
    expect(gamesRepo.getGames).toHaveBeenLastCalledWith({ name: "multitris" });

    await request(app).get("/games?name[$ne]=x");
    expect(gamesRepo.getGames).toHaveBeenLastCalledWith({});
  });
});

describe("Token (routes et sockets)", () => {
  it("getUserByToken refuse un token qui n'est pas un texte", async () => {
    expect(await getUserByToken({ $ne: null })).toBeNull();
    expect(await getUserByToken("")).toBeNull();
    expect(usersRepo.getUsers).not.toHaveBeenCalled();
  });

  it("une socket sans token valide est refusée", async () => {
    usersRepo.getUsers.mockResolvedValue([]);
    const next = jest.fn();

    await checkSocketSecurity({ handshake: { auth: {} } }, next);
    await checkSocketSecurity({ handshake: { auth: { token: { $ne: null } } } }, next);
    await checkSocketSecurity({ handshake: { auth: { token: "inconnu" } } }, next);

    next.mock.calls.forEach(([error]) => expect(error).toBeInstanceOf(Error));
    expect(next).toHaveBeenCalledTimes(3);
  });

  it("une socket avec un token valide reçoit son userId depuis le serveur", async () => {
    usersRepo.getUsers.mockResolvedValue([passwordUser]);
    const socket = { handshake: { auth: { token: "token1" } } };
    const next = jest.fn();

    await checkSocketSecurity(socket, next);

    expect(socket.userId).toBe("user1");
    expect(next).toHaveBeenCalledWith();
  });
});
