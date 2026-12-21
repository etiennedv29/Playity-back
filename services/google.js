const { OAuth2Client } = require("google-auth-library");

/**
 * Vérifie auprès de Google que le jeton reçu du front est authentique, qu'il a bien été créé pour Playity (GOOGLE_CLIENT_ID)
 * et qu'il n'est pas expiré. Retourne les infos du compte Google (email, name, given_name, family_name) ou null si le jeton n'est pas valide
 *
 * @param {*} googleToken
 * @returns
 */
const verifyGoogleToken = async (googleToken) => {
  if (typeof googleToken !== "string" || googleToken === "") {
    return null;
  }
  if (!process.env.GOOGLE_CLIENT_ID) {
    console.error("GOOGLE_CLIENT_ID manquant dans les variables d'environnement");
    return null;
  }

  try {
    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    const ticket = await client.verifyIdToken({
      idToken: googleToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const googleUser = ticket.getPayload();

    // On n'accepte que les emails que Google a lui-même vérifiés
    if (!googleUser.email || !googleUser.email_verified) {
      return null;
    }
    return googleUser;
  } catch (exception) {
    return null;
  }
};

module.exports = { verifyGoogleToken };
