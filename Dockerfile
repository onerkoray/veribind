FROM node:24-bookworm-slim AS node
FROM rust:1.88.0-bookworm AS build
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/*
RUN rustup target add wasm32-unknown-unknown
WORKDIR /src
COPY Cargo.lock Cargo.toml ./
COPY crates crates
RUN cargo build --release --locked -p veribind-cli && cargo build --release --locked -p veribind-wasm --target wasm32-unknown-unknown
COPY adapters/package*.json adapters/
RUN node /usr/local/lib/node_modules/npm/bin/npm-cli.js ci --prefix adapters --ignore-scripts --no-fund --no-audit
COPY . .
RUN python3 scripts/build_studio.py && python3 scripts/build_site.py

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV VERIBIND_BIN=/usr/local/bin/veribind PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY team/requirements.lock /app/team/
RUN pip install --no-cache-dir -r team/requirements.lock
COPY --from=build /src/target/release/veribind /usr/local/bin/veribind
COPY --from=build /src/dist/*.html /app/dist/
COPY examples/us-brief/panel.json examples/us-brief/
COPY team team
COPY LICENSE THIRD-PARTY.txt ./
USER 10001:10001
EXPOSE 8080
CMD ["python","-m","uvicorn","team.api:app","--host","0.0.0.0","--port","8080","--no-proxy-headers"]
