# NestJS API

## Frontend repository

This repository contains only the backend. A complete frontend for it is ready in a separate repository: [picnote-client](https://github.com/BartekButrym/picnote-client). It is a React app built with Vite, and it uses this API for accounts, posts and image uploads.

## Architecture

The diagram shows the whole application, including the frontend, the backend and the AWS services. Follow the numbered arrows to trace each request and response.

[![Application architecture on AWS](docs/architecture.svg)](docs/architecture.svg)

## About the project

This is the backend of Picnote, a small app where users sign up and share posts with an image. I built it only to learn AWS and to see how its services work together in practice. The app is simple on purpose, and most of the work is in the infrastructure around it.

The project relies heavily on AWS. Image upload and processing use real S3, SQS and Lambda resources, even during local development.

What the API does:

- **Accounts:** registration, login and logout, with sessions stored in PostgreSQL and an `httpOnly` cookie.
- **Posts:** create, list, edit and delete posts.
- **Images:** the browser uploads directly to S3 with a presigned form. A Lambda function creates two WebP versions and reports the result through SQS.
- **Caching and rate limiting:** Valkey stores sessions, the post list and request counters.

## Technologies

- **Backend:** Node.js, TypeScript, NestJS, Drizzle ORM, PostgreSQL, Valkey, Zod, class-validator, Argon2, sharp
- **AWS:** ECS on Fargate, ECR, Application Load Balancer, VPC, RDS, ElastiCache, S3, SQS, Lambda, WAF, Secrets Manager, IAM, Certificate Manager, CloudWatch
- **Tools:** Docker, GitHub Actions, Vitest, Oxlint, Prettier, Cloudflare DNS

## Run locally

You need Node.js 24, Docker, and an AWS account with the AWS CLI.

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Copy `.env.template` to `.env`. The database and Valkey values already match `docker-compose.yml`.

3. Create the [AWS development resources](#aws-development-resources), then set `AWS_PROFILE`, `S3_MEDIA_BUCKET` and `SQS_IMAGE_RESULTS_QUEUE_URL` in `.env`.

4. Sign in to AWS with the same profile:

   ```bash
   aws login --profile <your-profile>
   ```

5. Start PostgreSQL and Valkey, apply the migrations and run the API:

   ```bash
   docker compose up -d
   npm run db:migrate
   npm run start:dev
   ```

The API runs at `http://localhost:3000/api`. Open `http://localhost:3000/api/health/ready` to check the database and cache connections. To use the app in a browser, also start the [frontend](https://github.com/BartekButrym/picnote-client).

### AWS development resources

Create these in one region, the same as `AWS_REGION`:

- **S3:** a private media bucket. Its CORS rules must allow `POST` from `http://localhost:5173`.
- **SQS:** a jobs queue and a results queue, ideally each with a dead-letter queue. The jobs queue policy must allow messages from the bucket.
- **S3 event notification:** send "object created" events with the `uploads/` prefix to the jobs queue.
- **Lambda:** a Node.js arm64 function with the handler `index.handler`, the code from `lambdas/image-processor` and the `RESULTS_QUEUE_URL` variable. Use the jobs queue as its trigger, with batch item failure reporting turned on.
- **IAM:** the Lambda role needs to read `uploads/*`, write `media/*`, consume the jobs queue and send to the results queue.

To build and upload the Lambda code, run the commands below. The `deploy` script expects a function named `posts-image-processor-dev`, and `package` needs the `tar` built into Windows or macOS.

```bash
cd lambdas/image-processor
npm ci
npm run build
npm run package
npm run deploy
```

AWS resources can cost money even when nobody uses the app, so delete them when you finish.

## Tests

```bash
npm test
npm run test:e2e
```

## Deployment

A push to `main` runs the tests, pushes a Docker image to ECR, applies the migrations and updates the ECS service. The Lambda function is deployed separately.

## Database migrations

1. Modify `src/database/database.schema.ts`.
2. Run `npm run db:generate`.
3. Review the generated SQL in `drizzle/`.
4. Run `npm run db:migrate`.
5. Commit the changes.

While `drizzle-kit push` (without migration files) is convenient for prototyping, only versioned migrations should be used for production.
