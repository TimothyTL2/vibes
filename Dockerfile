FROM node:20-slim

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Copy source
COPY . .

# Build the Vite app
RUN npm run build

# Expose port
EXPOSE 8080

# Start the server
CMD ["npm", "run", "server"]
