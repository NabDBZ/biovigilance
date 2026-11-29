/**
 * Utilisateurs et rapport d'accès dans l'API (lot M0-14 ; REQ-M0-012).
 *
 * @packageDocumentation
 */
import { Module, type DynamicModule } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { AccessReportController } from './access-report.controller.js';
import { ACCESS_REPORT_DB } from './tokens.js';

export * from './tokens.js';
export { AccessReportController, assignmentState, csvCell } from './access-report.controller.js';

/** Module Nest des utilisateurs et du rapport d'accès. */
@Module({})
export class AccessReportModule {
  static forRoot(db: PrismaClient): DynamicModule {
    return {
      module: AccessReportModule,
      controllers: [AccessReportController],
      providers: [{ provide: ACCESS_REPORT_DB, useValue: db }],
    };
  }
}
