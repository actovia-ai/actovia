import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type {
  AgentContext,
  AgentTurnContext,
  BeforeToolCallContext
} from '@earendil-works/pi-agent-core'
import { agentLoop } from '@earendil-works/pi-agent-core'
import {
  createModels,
  fauxAssistantMessage,
  fauxProvider,
  fauxText,
  fauxToolCall,
  type Message
} from '@earendil-works/pi-ai'
import { archivePath, downloadArchive } from '@main/lib/ai/philharmonic/archive'
import { pmRunRegistry } from '@main/lib/ai/philharmonic/pm-run-registry'
import { progressGuard } from '@main/lib/ai/philharmonic/progress-guard'
import { acquireStaffSlot } from '@main/lib/ai/philharmonic/staff-slots'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'

const tick = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

const toolCall = (name: string, args: Record<string, unknown>) => ({
  type: 'toolCall' as const,
  id: 'call',
  name,
  arguments: args
})

function toolTurn(
  call: ReturnType<typeof toolCall>,
  {
    text = 'Operation failed',
    error = false
  }: { text?: string; error?: boolean }
) {
  return {
    message: { content: [call] },
    toolResults: [
      {
        toolCallId: call.id,
        content: [{ type: 'text', text }],
        isError: error
      }
    ]
  } as AgentTurnContext
}

describe('Group runtime controls', () => {
  it('prioritizes owner messages over queued employee reports', async () => {
    const order: string[] = []
    let release!: () => void
    const first = pmRunRegistry.run('priority', async () => {
      order.push('first')
      await new Promise<void>((r) => {
        release = r
      })
    })
    await tick()
    const report = pmRunRegistry.run('priority', async () => {
      order.push('report')
    })
    const owner = pmRunRegistry.run(
      'priority',
      async () => {
        order.push('owner')
      },
      true
    )
    release()
    await Promise.all([first, report, owner])
    expect(order).toEqual(['first', 'owner', 'report'])
  })
  it('drains steering once and refuses it after the final request boundary', async () => {
    pmRunRegistry.set('steering', new AbortController())
    pmRunRegistry.openSteering('steering')
    expect(
      pmRunRegistry.steer('steering', {
        text: 'Use a PDF instead',
        messageId: 'm2'
      })
    ).toBe(true)
    expect(pmRunRegistry.takeSteering('steering')).toEqual([
      { text: 'Use a PDF instead', messageId: 'm2' }
    ])
    expect(pmRunRegistry.takeSteering('steering')).toEqual([])
    pmRunRegistry.closeSteering('steering')
    expect(pmRunRegistry.steer('steering', { text: 'new request' })).toBe(false)
    pmRunRegistry.clear('steering')
  })
  it('Stop clears queued rounds instead of starting them after the abort', async () => {
    let release!: () => void
    let ran = false
    const first = pmRunRegistry.run('stop', async () => {
      await new Promise<void>((r) => {
        release = r
      })
    })
    await tick()
    const next = pmRunRegistry.run('stop', async () => {
      ran = true
    })
    pmRunRegistry.abort('stop')
    release()
    await Promise.all([first, next])
    expect(ran).toBe(false)
  })
  it('shares concurrency across agents and removes an aborted waiter', async () => {
    const release = await acquireStaffSlot(1)
    const abort = new AbortController()
    const waiting = acquireStaffSlot(1, abort.signal)
    abort.abort()
    await expect(waiting).rejects.toThrow()
    release()
    release()
    const secondRelease = await acquireStaffSlot(1)
    secondRelease()
  })
  it('allows productive work past the former call counts', () => {
    const progress = progressGuard(3)
    for (let i = 0; i < 520; i++) {
      const call = toolCall('write_file', { path: `file-${i}.md` })
      expect(
        progress.before({ toolCall: call } as BeforeToolCallContext)
      ).toBeUndefined()
      progress.finish(toolTurn(call, { text: 'Saved' }))
    }
    expect(progress.reason).toBe('')
  })

  it('blocks repeated failed operations and keeps unrelated work available', () => {
    const progress = progressGuard(1)
    const denied = toolCall('terminal', { command: 'protected' })
    progress.finish(toolTurn(denied, { error: true }))
    expect(
      progress.before({ toolCall: denied } as BeforeToolCallContext)
    ).toMatchObject({ block: true })
    expect(
      progress.nextTurn({} as AgentContext)?.messages[0]?.content
    ).toContain('different permitted approach')
    const independent = toolCall('read_file', { path: 'report.md' })
    expect(
      progress.before({ toolCall: independent } as BeforeToolCallContext)
    ).toBeUndefined()
    progress.finish(toolTurn(independent, { text: '# Report' }))
    expect(progress.reason).toBe('')
  })

  it('stops after several different failures and lets the model report without tools', async () => {
    const progress = progressGuard(2)
    const faux = fauxProvider()
    const models = createModels()
    models.setProvider(faux.provider)
    faux.setResponses([
      ...Array.from({ length: 4 }, (_, i) =>
        fauxAssistantMessage(
          [fauxToolCall('try_work', { approach: i }, { id: `call-${i}` })],
          { stopReason: 'toolUse' }
        )
      ),
      ({ messages }) => {
        expect(messages).toContainEqual(
          expect.objectContaining({
            role: 'system',
            toolsRemoved: [{ name: 'try_work' }],
            content: expect.stringContaining('verified progress')
          })
        )
        return fauxAssistantMessage([
          fauxText(
            'Work could not continue. The required access was unavailable.'
          )
        ])
      }
    ])
    const execution = agentLoop(
      [{ role: 'user', content: 'Finish the work', timestamp: 1 }],
      {
        messages: [],
        tools: [
          {
            name: 'try_work',
            label: 'Try work',
            description: 'Try an approach',
            parameters: {
              type: 'object',
              properties: { approach: { type: 'number' } }
            },
            execute: async () => {
              throw new Error('Required access unavailable')
            }
          }
        ]
      },
      {
        model: faux.getModel(),
        apiKey: 'test',
        convertToLlm: (messages) => messages as Message[],
        beforeToolCall: (context) => Promise.resolve(progress.before(context)),
        finishTurn: (turn) => progress.finish(turn),
        prepareNextTurn: ({ context }) => progress.nextTurn(context)
      },
      undefined,
      (model, context, options) => models.streamSimple(model, context, options)
    )
    const messages = await execution.result()
    const last = messages.at(-1) as Message
    if (last.role === 'assistant') expect(last.errorMessage).toBeUndefined()
    expect(messages.at(-1)).toMatchObject({
      role: 'assistant',
      content: [
        {
          type: 'text',
          text: 'Work could not continue. The required access was unavailable.'
        }
      ]
    })
    expect(progress.reason).toContain('without progress')
  })

  it('recognizes unchanged desktop snapshots even when refs are refreshed', () => {
    const progress = progressGuard(2)
    const call = toolCall('computer_use', {
      target: 'Notes',
      command: 'snapshot'
    })
    for (let i = 0; i < 5; i++) {
      progress.finish(toolTurn(call, { text: `Button Draft @session-${i}:e1` }))
    }
    expect(progress.reason).toContain('unchanged observations')
  })

  it('leaves the guard and staff concurrency configurable', async () => {
    const progress = progressGuard(0)
    const call = toolCall('terminal', { command: 'fail' })
    for (let i = 0; i < 12; i++) {
      expect(
        progress.before({ toolCall: call } as BeforeToolCallContext)
      ).toBeUndefined()
      progress.finish(toolTurn(call, { error: true }))
    }
    expect(progress.reason).toBe('')
    const releases = await Promise.all(
      Array.from({ length: 12 }, () => acquireStaffSlot(0))
    )
    releases.forEach((release) => release())
  })
  it('registers only workspace deliverables and downloads a folder as a zip', async () => {
    const root = await mkdtemp(join(tmpdir(), 'actovia-archive-'))
    try {
      const work = join(root, 'work')
      await mkdir(work)
      await writeFile(join(work, 'report.md'), '# Verified result')
      await writeFile(join(root, 'outside.md'), 'outside')
      await symlink(join(root, 'outside.md'), join(work, 'escape.md'))
      await mkdir(join(work, '.actovia'))
      await writeFile(join(work, '.actovia', 'secret'), 'metadata')
      await expect(archivePath(work, 'escape.md')).rejects.toThrow('inside')
      await expect(archivePath(work, '.actovia/secret')).rejects.toThrow(
        'metadata'
      )
      const item = await archivePath(work, '.')
      const file = await downloadArchive(item)
      const zip = await JSZip.loadAsync(file.data)
      expect(Object.keys(zip.files)).toEqual(['report.md'])
      expect(await zip.file('report.md')!.async('string')).toBe(
        '# Verified result'
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
