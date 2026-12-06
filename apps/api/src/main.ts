import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { resolveRunMode, servesRequests } from './run-mode';
import { checkProductionSecrets } from './startup-checks';
import { startWorker } from './worker';

async function bootstrap(): Promise<void> {
  // RUN_MODE: all (default), api or worker. Read once here and written back, so ConfigService
  // and JobRunnerService see the same value even when it came from a .env file.
  const mode = resolveRunMode();
  process.env['RUN_MODE'] = mode;
  if (!servesRequests(mode)) {
    await startWorker();
    return;
  }
  const app = await NestFactory.create(AppModule.forRunMode(mode));
  // After create: by now the .env file is read into process.env.
  checkProductionSecrets();
  // On SIGTERM (a deploy or restart) running background jobs get up to 30 seconds to finish.
  app.enableShutdownHooks();
  configureApp(app);
  const port = Number(process.env['API_PORT'] ?? 3000);
  await app.listen(port);
  console.log(`API listening on http://localhost:${port} (GraphQL at /graphql, RUN_MODE=${mode})`);
}

void bootstrap();
