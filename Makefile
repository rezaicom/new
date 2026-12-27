.PHONY: help env up down logs migrate seed prisma-studio build-check

help:
	@echo "Parto Guard (پرتو گشت) — Developer Commands"
	@echo "  make env           Copy .env.example to .env if missing"
	@echo "  make up            Start PostGIS, Redis, Backend, Frontend PWA & Nginx"
	@echo "  make down          Stop all containers"
	@echo "  make logs          Follow container logs"
	@echo "  make migrate       Apply Prisma migrations against PostGIS"
	@echo "  make seed          Seed demo multi-tenant data (Persian/English)"
	@echo "  make prisma-studio Open Prisma Studio database explorer"

env:
	@test -f .env || cp .env.example .env

up: env
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f

migrate:
	docker compose exec backend npx prisma migrate deploy

seed:
	docker compose exec backend npx prisma db seed

prisma-studio:
	docker compose exec backend npx prisma studio
