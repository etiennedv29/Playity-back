// Test des échanges socket de Multitris avec une fausse base de données et de faux sockets :
// on vérifie que le back renvoie le numéro (seq) des actions, même quand elles sont refusées

jest.mock("../controllers/parts", () => ({ endPartController: jest.fn() }));
jest.mock("../repository/lobbies", () => ({
  getLobbyByCode: jest.fn(async () => ({
    _id: "lobby1",
    admin: "u1",
    nbPlayers: 4,
    players: [{ _id: "u1" }, { _id: "u2" }],
  })),
  addPlayerToLobby: jest.fn(async () => ({ _id: "lobby1", players: [{ _id: "u1" }, { _id: "u2" }] })),
  removePlayerToLobby: jest.fn(),
}));
jest.mock("../repository/parts", () => ({
  getPartById: jest.fn(async () => ({ lobby: "lobby1", status: "ongoing" })),
}));

const { gameStart, playerReady, playerAction, playerDisconnect } = require("../sockets/multitris");
const registerLobby = require("../sockets/lobby");

// Faux socket : on enregistre les listeners et les messages envoyés. Chaque faux socket a son propre id de connexion
let socketNumber = 0;
const createFakeSocket = (userId) => {
  const handlers = {};
  const sent = [];
  socketNumber++;
  return {
    id: "socket" + socketNumber,
    userId,
    sent,
    join: jest.fn(),
    on: (name, fn) => {
      handlers[name] = fn;
    },
    emit: (name, data) => sent.push({ name, data }),
    trigger: (name, data, callback) => handlers[name](data, callback),
  };
};

// Fausse io : io.to(code).emit(...) est enregistré dans broadcasts
const createFakeIo = () => {
  const broadcasts = [];
  return {
    broadcasts,
    to: () => ({ emit: (name, data) => broadcasts.push({ name, data }) }),
  };
};

let testNumber = 0; // un code de lobby différent par test : les parties restent en mémoire d'un test à l'autre

describe("Sockets Multitris : numéro des actions", () => {
  let io, socket1, socket2, code;

  beforeEach(async () => {
    testNumber++;
    code = "LOBBY" + testNumber;
    jest.useFakeTimers();
    io = createFakeIo();
    socket1 = createFakeSocket("u1");
    socket2 = createFakeSocket("u2");
    [socket1, socket2].forEach((socket) => {
      gameStart(io, socket);
      playerReady(io, socket);
      playerAction(io, socket);
      playerDisconnect(io, socket);
    });

    // L'admin lance la partie, puis les 2 joueurs sont prêts : la partie démarre
    await socket1.trigger("gameStart", { code, startedBy: "u1", partId: "p1" });
    socket1.trigger("player_ready", { code });
    socket2.trigger("player_ready", { code });
    // Un tick : chaque joueur reçoit sa pièce
    jest.advanceTimersByTime(500);
    io.broadcasts.length = 0;
    socket1.sent.length = 0;
  });

  afterEach(() => {
    // Fin de partie : arrête la boucle pour ne pas laisser de timer actif
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("diffuse l'état avec le numéro de l'action quand la pièce a bougé", () => {
    socket1.trigger("player_action", { code, action: "left", seq: 3 });

    expect(io.broadcasts.length).toBe(1);
    const state = io.broadcasts[0].data;
    expect(state.players[0].lastSeq).toBe(3);
    expect(state.players[1].lastSeq).toBe(0);
    expect(state.fixedGrid).toBeDefined();
  });

  it("répond seulement au joueur concerné quand l'action est impossible, avec son numéro", () => {
    // Beaucoup de déplacements à gauche : la pièce finit contre le mur et les derniers sont refusés
    for (let seq = 1; seq <= 12; seq++) {
      socket1.trigger("player_action", { code, action: "left", seq });
    }
    io.broadcasts.length = 0;
    socket1.sent.length = 0;

    socket1.trigger("player_action", { code, action: "left", seq: 13 });

    expect(io.broadcasts.length).toBe(0); // rien pour les autres joueurs
    expect(socket1.sent.length).toBe(1);
    expect(socket1.sent[0].name).toBe("game_state");
    expect(socket1.sent[0].data.players[0].lastSeq).toBe(13);
  });

  it("ignore un numéro d'action invalide ou plus ancien", () => {
    socket1.trigger("player_action", { code, action: "right", seq: 5 });
    socket1.trigger("player_action", { code, action: "right", seq: 2 });
    socket1.trigger("player_action", { code, action: "right", seq: "abc" });
    socket1.trigger("player_action", { code, action: "right" });

    const lastState = io.broadcasts[io.broadcasts.length - 1].data;
    expect(lastState.players[0].lastSeq).toBe(5);
  });

  it("chute immédiate : la pièce est fixée, le joueur reçoit sa pièce suivante et son numéro d'action", () => {
    socket1.trigger("player_action", { code, action: "drop", seq: 4 });

    expect(io.broadcasts.length).toBe(1);
    const state = io.broadcasts[0].data;
    expect(state.players[0].lastSeq).toBe(4);
    // 4 cases posées en bas de la grille, et une nouvelle pièce en haut pour le joueur
    const fixedCells = state.fixedGrid.reduce((total, row) => total + row.filter((c) => c !== 0).length, 0);
    expect(fixedCells).toBe(4);
    expect(state.players[0].piece.row).toBe(0);
    expect(state.players[0].nextPieces.length).toBe(5);
  });

  // Dernier état du jeu diffusé aux joueurs
  const getLastState = () => {
    const states = io.broadcasts.filter((message) => message.name === "game_state");
    return states[states.length - 1].data;
  };

  // Nouvelle connexion du joueur 2, comme le fait le navigateur quand il se reconnecte
  const reconnectPlayer2 = () => {
    const newSocket = createFakeSocket("u2");
    playerReady(io, newSocket);
    playerAction(io, newSocket);
    playerDisconnect(io, newSocket);
    newSocket.trigger("player_ready", { code });
    return newSocket;
  };

  it("un joueur déconnecté garde sa pièce, qui continue à tomber, puis reçoit les suivantes", () => {
    socket2.trigger("disconnect");
    const rowAtDisconnect = getLastState().players[1].piece.row; // on retient le chiffre : l'objet pièce, lui, est modifié à chaque tick

    jest.advanceTimersByTime(500);
    expect(getLastState().players[1].piece.row).toBe(rowAtDisconnect + 1);

    // Assez longtemps pour qu'une pièce se pose : des cases du joueur 2 sont fixées et il a une nouvelle pièce
    jest.advanceTimersByTime(15000);
    const state = getLastState();
    const cellsOfPlayer2 = state.fixedGrid.reduce((total, row) => total + row.filter((c) => c === 2).length, 0);
    expect(cellsOfPlayer2).toBeGreaterThan(0);
    expect(state.players[1].piece).not.toBe(null);
  });

  it("un joueur qui se reconnecte reprend la pièce en cours là où elle est arrivée", () => {
    socket2.trigger("disconnect");
    jest.advanceTimersByTime(1000); // la pièce continue à tomber pendant l'absence
    const pieceDuringAbsence = JSON.parse(JSON.stringify(getLastState().players[1].piece)); // copie figée de la pièce

    const newSocket = reconnectPlayer2();

    expect(newSocket.join).toHaveBeenCalledWith(code); // remis dans la salle de la partie
    expect(newSocket.sent[0].name).toBe("game_state"); // il reçoit tout de suite l'état du jeu
    expect(newSocket.sent[0].data.players[1].piece).toEqual(pieceDuringAbsence);
  });

  it("la fermeture tardive de l'ancienne connexion est ignorée quand le joueur s'est déjà reconnecté", () => {
    reconnectPlayer2();
    io.broadcasts.length = 0;
    socket2.trigger("disconnect"); // le back s'aperçoit seulement maintenant que l'ancienne connexion est morte

    expect(io.broadcasts.length).toBe(0); // le joueur n'est pas considéré comme déconnecté
  });

  // Le joueur recharge sa page : nouvelle connexion, qui passe par le lobby avant d'arriver sur la partie
  const joinLobbyWithNewSocket = async (userId) => {
    const newSocket = createFakeSocket(userId);
    registerLobby(io, newSocket);
    await newSocket.trigger("joinLobby", { code }, jest.fn());
    return newSocket;
  };

  it("un joueur de la partie qui rejoint le lobby reçoit l'information que la partie est lancée", async () => {
    socket2.trigger("disconnect");
    const newSocket = await joinLobbyWithNewSocket("u2");

    const started = newSocket.sent.find((message) => message.name === "gameStartedNow");
    expect(started.data).toEqual({ gameStartInfo: true, startedBy: null, partId: "p1" });
  });

  it("un joueur qui n'est pas dans la partie ne reçoit pas l'information de lancement", async () => {
    const newSocket = await joinLobbyWithNewSocket("u3");

    expect(newSocket.sent.find((message) => message.name === "gameStartedNow")).toBeUndefined();
  });
});
