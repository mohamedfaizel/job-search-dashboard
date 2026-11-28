import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';

/** The password in docker-compose.yml and .env.example: fine on your PC, never on a server. */
const DEFAULT_DB_PASSWORD = /:\/\/[^:/@]+:jobsearch@/;

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  // After create: by now the .env file is read into process.env.
  if (
    process.env['NODE_ENV'] === 'production' &&
    DEFAULT_DB_PASSWORD.test(process.env['DATABASE_URL'] ?? '')
  ) {
    throw new Error('DATABASE_URL uses the default password "jobsearch": set a strong one first');
  }
  configureApp(app);
  const port = Number(process.env['API_PORT'] ?? 3000);
  await app.listen(port);
  console.log(`API listening on http://localhost:${port} (GraphQL at /graphql)`);
}

void bootstrap();
