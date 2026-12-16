# Use Node.js 24 on Debian 12 (Bookworm) — matches Render Node 24 runtime and glibc >= 2.28
FROM node:24-bookworm-slim

# Install build toolchain (Python 3, GCC/G++, Make) and unixODBC headers/runtime
# required by msnodesqlv8 native addon compilation and runtime loading
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    python3 \
    make \
    gcc \
    g++ \
    unixodbc \
    unixodbc-dev \
    && rm -rf /var/lib/apt/lists/*

# Configure Microsoft Debian 12 (Bookworm) repository and install ODBC Driver 18 for SQL Server
RUN curl -fsSL https://packages.microsoft.com/keys/microsoft.asc \
    | gpg --dearmor -o /usr/share/keyrings/microsoft-prod.gpg \
    && chmod a+r /usr/share/keyrings/microsoft-prod.gpg \
    && curl -fsSL https://packages.microsoft.com/config/debian/12/prod.list \
    > /etc/apt/sources.list.d/mssql-release.list \
    && apt-get update \
    && ACCEPT_EULA=Y apt-get install -y --no-install-recommends msodbcsql18 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install production Node dependencies BEFORE copying app source for layer caching
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Fail build early if ODBC Driver 18 is missing or msnodesqlv8 native binding fails to load
RUN odbcinst -q -d | grep -q "ODBC Driver 18 for SQL Server" \
    && node -e "const sql = require('msnodesqlv8'); if (typeof sql.open !== 'function') { process.exit(1); } console.log('msnodesqlv8 native driver verified');"

# Copy backend source files
COPY . .

# Ensure writable directories for logs and temporary upload fallbacks
RUN mkdir -p logs uploads/avatars uploads/files uploads/images uploads/materials uploads/notes uploads/videos uploads/voice \
    && chown -R node:node /app

USER node

ENV NODE_ENV=production
EXPOSE 10000

CMD ["node", "server.js"]
