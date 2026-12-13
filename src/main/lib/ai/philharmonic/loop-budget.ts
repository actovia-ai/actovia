import type {
  AfterToolCallContext,
  BeforeToolCallContext
} from '@earendil-works/pi-agent-core'

/** A bounded run and a circuit breaker for identical failing tool calls. */
export function loopBudget(maxCalls = 80, failureLimit = 3) {
  let calls = 0
  let reason = ''
  const failures = new Map<string, number>()
  const refused = new Set<string>()
  const key = (context: { toolCall: { name: string }; args: unknown }) =>
    `${context.toolCall.name}:${JSON.stringify(context.args)}`
  return {
    get reason() {
      return reason
    },
    before(context: BeforeToolCallContext) {
      if (!reason && maxCalls > 0 && ++calls > maxCalls)
        reason = `Stopped after ${maxCalls} tool calls. The tool budget for this run is exhausted.`
      const id = key(context)
      if (
        !reason &&
        failureLimit > 0 &&
        (failures.get(id) ?? 0) >= failureLimit
      ) {
        if (!refused.has(id)) {
          refused.add(id)
          return {
            block: true,
            reason: `This operation already failed ${failureLimit} times and is blocked for this run. Investigate using other available tools or continue independent work. Respect access and permission restrictions.`
          }
        }
        reason = `Stopped after another attempt at an operation blocked following ${failureLimit} failures.`
      }
      return reason ? { block: true, terminate: true, reason } : undefined
    },
    after(context: AfterToolCallContext) {
      const details = context.result.details as
        | { error?: unknown; exitCode?: number }
        | undefined
      const failed =
        context.isError ||
        !!details?.error ||
        (typeof details?.exitCode === 'number' && details.exitCode !== 0)
      const id = key(context)
      if (failed) failures.set(id, (failures.get(id) ?? 0) + 1)
      else {
        failures.delete(id)
        refused.delete(id)
      }
      return reason ? { terminate: true } : undefined
    }
  }
}
