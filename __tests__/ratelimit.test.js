// Fichier séparé : la limitation de tentatives garde un compteur en mémoire qui ne doit pas gêner les autres tests
jest.mock("../repository/users", () => ({
  getUserByEmail: jest.fn(() => null),
  getUsers: jest.fn(),
  userRegister: jest.fn(),
  guestRegister: jest.fn(),
  updateUserAccount: jest.fn(),
}));

const request = require("supertest");
const app = require("../app");

describe("Limitation des tentatives de connexion", () => {
  it("bloque après 10 échecs de connexion depuis la même adresse", async () => {
    for (let i = 0; i < 10; i++) {
      const response = await request(app)
        .post("/users/login")
        .send({ email: "x@test.com", password: "Mauvais1!" });
      expect(response.statusCode).toBe(401);
    }

    const blocked = await request(app)
      .post("/users/login")
      .send({ email: "x@test.com", password: "Mauvais1!" });
    expect(blocked.statusCode).toBe(429);
  });
});
