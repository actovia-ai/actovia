import { drizzle } from 'drizzle-orm/pglite'
import { describe, expect, it, vi } from 'vitest'

import { createMigratedPglite } from '../../../helpers/migrated-pglite'

const pglite = await createMigratedPglite('0022')
const db = drizzle(pglite)
vi.mock('@main/lib/db/db', () => ({ db, pglite }))

const { createConversation } = await import('@main/lib/db/conversation-queries')
const {
  getPlansForDashboard,
  createPlanWithSteps,
  updateStep,
  getPlanWithSteps
} = await import('@main/lib/db/plan-queries')
const { conversationPlan, planStep, task } = await import('@main/lib/db/schema')

describe('getPlansForDashboard', () => {
  it('includes active plans, recent history, and ordered steps but omits archived and stale history', async () => {
    const activeGroup = await createConversation({ title: 'Active group' })
    const draftingGroup = await createConversation({ title: 'Drafting group' })
    const recentGroup = await createConversation({ title: 'Recent group' })
    const staleGroup = await createConversation({ title: 'Stale group' })
    const archivedGroup = await createConversation({ title: 'Archived group' })
    const now = new Date()
    const eightDaysAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000)
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000)
    const plans = await db
      .insert(conversationPlan)
      .values([
        {
          conversationId: activeGroup.id,
          summary: 'Active plan',
          status: 'active',
          updatedAt: eightDaysAgo
        },
        {
          conversationId: draftingGroup.id,
          summary: 'Drafting plan',
          status: 'drafting',
          updatedAt: eightDaysAgo
        },
        {
          conversationId: recentGroup.id,
          summary: 'Recent plan',
          status: 'completed',
          updatedAt: twoDaysAgo
        },
        {
          conversationId: staleGroup.id,
          summary: 'Stale plan',
          status: 'completed',
          updatedAt: eightDaysAgo
        },
        {
          conversationId: archivedGroup.id,
          summary: 'Archived plan',
          status: 'active',
          archivedAt: now,
          updatedAt: now
        }
      ])
      .returning()
    const activePlan = plans.find((plan) => plan.summary === 'Active plan')
    if (!activePlan) throw new Error('Active plan was not inserted')
    await db.insert(planStep).values([
      {
        planId: activePlan.id,
        ordinal: 1,
        title: 'Second step'
      },
      {
        planId: activePlan.id,
        ordinal: 0,
        title: 'First step'
      }
    ])

    const results = await getPlansForDashboard()

    expect(results.map(({ plan }) => plan.summary).toSorted()).toEqual(
      ['Active plan', 'Drafting plan', 'Recent plan'].toSorted()
    )
    expect(
      results
        .find(({ plan }) => plan.summary === 'Active plan')
        ?.steps.map((step) => step.title)
    ).toEqual(['First step', 'Second step'])
  })
})

it('applies a report only while its task owns the plan step', async () => {
  const group = await createConversation({ title: 'Reassign work' })
  const { plan, steps } = await createPlanWithSteps({
    conversationId: group.id,
    summary: 'Review',
    steps: [{ title: 'Verify' }]
  })
  const [previous, current] = await db
    .insert(task)
    .values([{ title: 'First attempt' }, { title: 'Second attempt' }])
    .returning({ id: task.id })
  const stepId = steps[0].id
  await updateStep(stepId, { status: 'running', taskId: previous.id })
  await updateStep(stepId, { status: 'failed' }, previous.id)
  await updateStep(stepId, { status: 'running', taskId: current.id })
  expect(
    await updateStep(stepId, { output: 'Current report' }, current.id)
  ).toBeDefined()
  expect(
    await updateStep(
      stepId,
      { output: 'Late report', status: 'failed' },
      previous.id
    )
  ).toBeUndefined()
  expect((await getPlanWithSteps(plan.id))?.steps[0]).toMatchObject({
    taskId: current.id,
    status: 'running',
    output: 'Current report',
    completedAt: null
  })
})
