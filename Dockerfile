# ── Backend Dockerfile ──────────────────────────────────
# Node.js Express API for GREEN FINANCE Expense Tracker
# ────────────────────────────────────────────────────────

FROM node:20-alpine

# Set working directory
WORKDIR /app

# Copy dependency manifests first (better layer caching)
COPY package.json package-lock.json ./

# Install only production dependencies
RUN npm ci --omit=dev

# Copy the rest of the application source
COPY . .

# Expose the API port
EXPOSE 5000

# Start the server
CMD ["node", "server.js"]
