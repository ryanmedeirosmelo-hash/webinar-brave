FROM mcr.microsoft.com/playwright:v1.58.2-noble
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg x11vnc xauth && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY *.mjs ./
COPY login.sh /usr/local/bin/estudio-login
RUN chmod 0755 /usr/local/bin/estudio-login && install -d -o pwuser -g pwuser /profile
USER pwuser
ENV ESTUDIO_PROFILE_DIR=/profile
CMD ["xvfb-run", "-a", "node", "worker.mjs"]
