import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { checkProductionSecrets } from './startup-checks';

/**
 * Starts a worker: background jobs and timed tasks, with no web port (RUN_MODE=worker). Run it
 * with `node dist/worker.js`, or with `RUN_MODE=worker node dist/main.js`. Add more workers for
 * more background work; API copies are scaled on their own.
 *
 * On SIGTERM or SIGINT it stops taking new jobs and waits up to 30 seconds for the running ones
 * (JobRunnerService.onModuleDestroy). A job still running after that keeps its lease until it
 * runs out, then another worker takes it over.
 */
export async function startWorker(): Promise<INestApplication> {
  process.env['RUN_MODE'] = 'worker';
  const app = await NestFactory.create(AppModule.forRunMode('worker'));
  // After create: by now the .env file is read into process.env.
  checkProductionSecrets();
  app.enableShutdownHooks();
  // init, never listen: modules start (jobs, crons) but no port is opened.
  await app.init();
  console.log('Worker started (RUN_MODE=worker): background jobs and timed tasks, no web port');
  return app;
}

if (require.main === module) void startWorker();
