import { fauxWeatherTool } from '@main/lib/ai/kernel/faux'
import { bootFauxProviderIfRequested } from '@main/lib/ai/kernel/faux-boot'
import {
  COMPARE_QUESTION,
  FAUX_GROUP_QUESTION,
  FAUX_GROUP_QUESTION_ASKED,
  compareAnswer
} from '@main/lib/ai/kernel/faux-memory-fixtures'
import { runAgent } from '@main/lib/ai/kernel/run'
import { createEscalateToUserTool } from '@main/lib/ai/philharmonic/agent-tools'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// The kernel logs through the main-process logger, which reads Electron's
// `app` at import time.
vi.mock('electron', () => ({
  app: { getPath: () => '/tmp', isPackaged: false }
}))

// The regenerate e2e (`tests/e2e/regenerate-compare.spec.ts`) asks one
// question twice and has to tell the answers apart: the request of a
// regenerate is the request of the first ask, word for word.
describe('the e2e provider chat scenarios', () => {
  let model: NonNullable<ReturnType<typeof bootFauxProviderIfRequested>>

  beforeAll(() => {
    vi.stubEnv('ACTOVIA_FAUX_PROVIDER', '1')
    model = bootFauxProviderIfRequested()!
  })
  afterAll(() => {
    vi.unstubAllEnvs()
  })

  async function ask(runId: string): Promise<string> {
    let answer = ''
    const events = runAgent({
      chatId: 'c',
      userMessage: {
        id: runId,
        runId,
        role: 'user',
        content: COMPARE_QUESTION,
        timestamp: 1
      },
      systemPrompt: 'sys',
      contextMessages: [],
      tools: [fauxWeatherTool],
      model: model.getModel(),
      apiKey: 'k'
    })
    for await (const event of events) {
      if (event.type !== 'run_end') continue
      const last = event.messages.at(-1)
      if (last?.role !== 'assistant') continue
      for (const block of last.content) {
        if (block.type === 'text') answer += block.text
      }
    }
    return answer
  }

  it('with a new take each time it is asked, and no tool call', async () => {
    expect(await ask('11111111-1111-4111-8111-111111111111')).toBe(
      compareAnswer(1)
    )
    expect(await ask('22222222-2222-4222-8222-222222222222')).toBe(
      compareAnswer(2)
    )
  })

  it('asks the owner through the current escalation tool schema', async () => {
    const answer = vi.fn(async () => 'dev')
    const runId = '33333333-3333-4333-8333-333333333333'
    const events = runAgent({
      chatId: 'c',
      userMessage: {
        id: runId,
        runId,
        role: 'user',
        content: FAUX_GROUP_QUESTION,
        timestamp: 1
      },
      systemPrompt: 'sys',
      contextMessages: [],
      tools: [createEscalateToUserTool(answer)],
      model: model.getModel(),
      apiKey: 'k'
    })
    let response = ''
    for await (const event of events) {
      if (event.type !== 'run_end') continue
      const last = event.messages.at(-1)
      if (last?.role !== 'assistant') continue
      for (const block of last.content) {
        if (block.type === 'text') response += block.text
      }
    }
    expect(answer).toHaveBeenCalledExactlyOnceWith({
      question: FAUX_GROUP_QUESTION_ASKED,
      options: ['main', 'dev']
    })
    expect(response).toBe('Going ahead — User responded: dev.')
  })
})
