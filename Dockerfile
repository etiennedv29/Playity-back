FROM node:22-slim

WORKDIR /app

COPY package*.json ./
COPY yarn.lock ./

# --frozen-lockfile : installe exactement les versions du yarn.lock (le build est identique à chaque fois)
# --production : n'installe pas les outils de test (jest, supertest)
RUN yarn install --frozen-lockfile --production

COPY --chown=node:node . .

EXPOSE 3000

# L'application tourne avec l'utilisateur "node" (droits limités) et non en root
USER node

CMD [ "yarn", "start" ]
