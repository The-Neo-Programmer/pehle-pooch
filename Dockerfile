FROM node:22-alpine
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0 TRUST_PROXY=1
WORKDIR /app
COPY package.json server.js ./
COPY src ./src
COPY public ./public
COPY data/dev.json ./data/dev.json
RUN addgroup -S app && adduser -S app -G app
USER app
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=4s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
