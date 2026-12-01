// Single place where every service and adapter is wired to its real,
// Postgres-backed repo. API routes import from here rather than each
// re-assembling the same services -- the services and adapters themselves
// stay framework-agnostic and testable against fakes (see each module's
// own *.test.ts), and this file is the one seam that ties them to Prisma
// and to this process's environment variables.

import { createAgentAdapter } from "@/lib/adapters/agent";
import { createLiveAgentRegistry } from "@/lib/agents/registry";
import { prismaAgentRunRepo } from "@/lib/db/prisma-agent-run-repo";
import { prismaChaseRepo } from "@/lib/db/prisma-chase-repo";
import { prismaOrchestratorRepo } from "@/lib/db/prisma-orchestrator-repo";
import { prismaRecordRepo } from "@/lib/db/prisma-record-repo";
import { prismaSettlementRepo } from "@/lib/db/prisma-settlement-repo";
import { simulatedPaymentAdapter } from "@/lib/adapters/payment/simulated";
import { consoleInAppNotificationAdapter } from "@/lib/adapters/notification/console-in-app";
import { createChaseAgent } from "@/lib/services/chase/chase-agent";
import { createOrchestratorService } from "@/lib/services/orchestrator/orchestrator-service";
import { createRecordService } from "@/lib/services/record/record-service";
import { createSettlementService } from "@/lib/services/settlement/settlement-service";
import { autonomyService } from "@/lib/services/autonomy/autonomy-service";

export const recordService = createRecordService(prismaRecordRepo);

export const settlementService = createSettlementService({
  repo: prismaSettlementRepo,
  payment: simulatedPaymentAdapter,
  recordService,
});

export const orchestratorService = createOrchestratorService({
  repo: prismaOrchestratorRepo,
  notifier: consoleInAppNotificationAdapter,
});

export const chaseAgent = createChaseAgent({ repo: prismaChaseRepo });

export const agentAdapter = createAgentAdapter({
  repo: prismaAgentRunRepo,
  registry: createLiveAgentRegistry(),
});

export { autonomyService };
