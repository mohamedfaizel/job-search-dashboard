import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import type { RecoveryReport } from './queue/recovery.service';
import { QueueRecovery } from './queue/recovery.service';

const HELP = `Usage: pnpm --filter @jobsearch/api queue:rebuild

rebuild  Redis lost its data (a flush, a new server): fill BullMQ again from Postgres.
         Expired jobs go back to the queue, every waiting job is published again (one copy
         per job), and the timed tasks are installed again. Safe to run twice.`;

export function describe(command: string, report: RecoveryReport): string {
  const lines = [
    `${command}: ${String(report.published)} waiting jobs published to BullMQ`,
    `${String(report.expired)} jobs with an expired lease went back to the queue`,
    `${String(report.schedulers)} timed tasks installed as BullMQ schedulers`,
  ];
  if (report.stillRunning > 0) {
    lines.push(
      `${String(report.stillRunning)} jobs are still running: their worker finishes them. If no worker runs, they come back once their lease ends.`,
    );
  }
  return lines.join('\n');
}

/** Runs one command in an app with no workers and no web port (RUN_MODE=api). */
export async function runQueueCommand(command: string | undefined): Promise<string> {
  if (command !== 'rebuild') return HELP;
  process.env['RUN_MODE'] = 'api';
  const app = await NestFactory.createApplicationContext(AppModule.boot(), {
    logger: ['error', 'warn'],
  });
  try {
    return describe(command, await app.get(QueueRecovery).republishAll());
  } finally {
    await app.close();
  }
}

if (require.main === module) {
  runQueueCommand(process.argv[2])
    .then((text) => {
      console.log(text);
    })
    .catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    });
}
