export const addUp = (calls) => ({
  inputTokens: calls.reduce((sum, call) => sum + call.inputTokens, 0),
  outputTokens: calls.reduce((sum, call) => sum + call.outputTokens, 0),
  costUsd: calls.reduce((sum, call) => sum + call.costUsd, 0),
});

/** Totals, and the same split by stage. */
export function usageOf(calls) {
  const stages = Map.groupBy(calls, (call) => call.stage);
  return {
    ...addUp(calls),
    stages: [...stages].map(([stage, list]) => ({ stage, model: list[0].model, calls: list.length, ...addUp(list) })),
  };
}
