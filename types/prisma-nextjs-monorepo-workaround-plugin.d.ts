// @prisma/nextjs-monorepo-workaround-plugin ships no type declarations.
// This is Prisma's own documented fix (https://pris.ly/d/engine-not-found-nextjs)
// for a custom-output Prisma client not being found at runtime on Vercel --
// see next.config.ts for where and why it's used.
declare module "@prisma/nextjs-monorepo-workaround-plugin" {
  import type { Compiler } from "webpack";

  export class PrismaPlugin {
    constructor(options?: Record<string, unknown>);
    apply(compiler: Compiler): void;
  }
}
