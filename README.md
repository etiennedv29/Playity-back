# Playity-back

API (Express) et sockets (Socket.IO) de Playity. Toute la logique du jeu Multitris est portée par ce back (services/multitris.js et sockets/multitris.js).

## Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `MONGODB_URI` | Adresse de la base MongoDB |
| `GOOGLE_CLIENT_ID` | Identifiant client Google (le même que `clientId` dans `pages/_app.js` du front). Sans lui, la connexion et l'inscription avec Google sont refusées |
| `PORT` | Port du serveur (3000 par défaut) |

## Sécurité en résumé

- Les routes `POST /lobbies`, `POST /parts/start` et `PUT /users/updateAccount` demandent le token de l'utilisateur dans l'en-tête `Authorization`.
- Les sockets demandent le token à la connexion (`socket.auth = { token }`). L'identité du joueur (`socket.userId`) vient du serveur.
- Google : le front envoie le jeton Google (`googleToken`), le back le vérifie auprès de Google et utilise l'email vérifié.
- Les réponses ne contiennent jamais le mot de passe, et les autres joueurs d'un lobby ne voient que le pseudo et l'avatar.
- Limitation des tentatives par adresse IP sur la connexion et l'inscription (`express-rate-limit`). Le serveur suppose un seul proxy devant lui (`trust proxy` à 1 dans `app.js`).

## Lancer les tests

```
yarn install
npx jest
```
