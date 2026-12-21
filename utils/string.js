//mise au format standard pour la recherche de trips
const firstLetterCapital = (string) =>
  string.slice(0, 1).toUpperCase() + string.slice(1);

//vérification que les points d'entrée du user ne sont pas nulles ou inutilisables avant de rechercher dans la db
const checkBody = (obj, keys) => {
  return keys.every((key) => !!obj[key]);
};

//vérification que les champs sont bien des textes non vides (et pas des objets envoyés pour tromper MongoDB, comme { "$ne": null })
const checkStrings = (obj, keys) => {
  return keys.every((key) => typeof obj[key] === "string" && obj[key] !== "");
};

//vérification que l'email est au format correct avant toute recherche dans la db
const checkEmail = (email) => {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(email);
};

//vérification du mot de passe : 8 caractères minimum avec une minuscule, une majuscule, un chiffre et un caractère spécial (même règle que dans le front)
const checkPassword = (password) => {
  const regex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%#*?&])[A-Za-z\d@$#!%*?&]{8,}$/;
  return regex.test(password);
};

module.exports = {
  firstLetterCapital,
  checkBody,
  checkStrings,
  checkEmail,
  checkPassword,
};
