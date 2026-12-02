FROM node:22-alpine

WORKDIR /app

COPY backend/package*.json ./backend/
RUN cd backend && npm ci

COPY backend ./backend
COPY data ./data

WORKDIR /app/backend
RUN npm run build

EXPOSE 4000
CMD ["npm", "start"]
