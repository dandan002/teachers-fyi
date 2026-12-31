import base from "./vitest.config";

export default { ...base, test: { include: ["tests/models.score.ts"], testTimeout: 1_800_000 } };
