# NestJS API

## Frontend repository

This repository contains only the backend. A complete frontend for it is ready in a separate repository: [picnote-client](https://github.com/BartekButrym/picnote-client). It is a React app built with Vite, and it uses this API for accounts, posts and image uploads.

## Architecture

The diagram shows the whole application, including the frontend, the backend and the AWS services. Follow the numbered arrows to trace each request and response.

[![Application architecture on AWS](docs/architecture.svg)](docs/architecture.svg)

## Database migrations

Working with migrations:
1) modify `schema.ts`
2) `npm run db:generate`
3) review the generated SQL in `drizzle/`
4) `npm run db:migrate`
5) commit

While `drizzle-kit push` (without migration files) is convenient for prototyping, only versioned migrations should be used for production.
