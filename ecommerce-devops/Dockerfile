FROM node:18-alpine

WORKDIR /app

# Pehle package.json copy karo — Docker cache use hoga
COPY package*.json ./

RUN npm install --production

# Baad me baaki code copy karo
COPY . .

EXPOSE 3000

CMD ["node", "server.js"]