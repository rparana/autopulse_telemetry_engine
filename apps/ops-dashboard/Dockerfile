FROM node:22-alpine AS builder
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/ops-dashboard/package.json apps/ops-dashboard/

RUN pnpm install --frozen-lockfile --config.strict-dep-builds=false --filter @autopulse/ops-dashboard...

COPY packages/shared packages/shared
COPY apps/ops-dashboard apps/ops-dashboard

RUN pnpm --filter @autopulse/shared build && pnpm --filter @autopulse/ops-dashboard build

FROM nginx:alpine AS runner
COPY apps/ops-dashboard/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/ops-dashboard/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
