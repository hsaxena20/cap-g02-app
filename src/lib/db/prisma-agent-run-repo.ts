import type { AgentRunRepo } from "@/lib/adapters/agent/types";
import { prisma } from "./client";

/**
 * The real, Postgres-backed implementation of AgentRunRepo. See
 * src/lib/adapters/agent/types.ts for why this is an interface rather than
 * a direct Prisma import in the two AgentAdapter implementations.
 */
export const prismaAgentRunRepo: AgentRunRepo = {
  async createAgentRun(input) {
    const row = await prisma.agentRun.create({
      data: {
        agentName: input.agentName,
        rfqId: input.rfqId,
        actorUserId: input.actorUserId,
        input: input.input as object,
        output: input.output as object,
        model: input.model,
        gateRequired: input.gateRequired,
      },
      select: { id: true },
    });
    return row;
  },
};
