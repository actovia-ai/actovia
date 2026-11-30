import { describe, expect, it, vi } from 'vitest'

const saveArtifact = vi.hoisted(() => vi.fn())
vi.mock('@main/lib/ai/artifacts', () => ({ saveArtifact }))

const { createArtifact } =
  await import('@main/lib/ai/calling-tools/create-artifact')

const tool = createArtifact('chat-1')
const contract = (
  tool.parameters.properties as { code: { description: string } }
).code.description

describe('create_artifact design contract', () => {
  it('lets each artifact choose its visual style and components', () => {
    expect(contract).toContain('Use shadcn components when they help')
    expect(contract).toContain("need not match Actovia's accent tone")
    expect(contract).toContain('more expressive custom layout')
  })

  it('supports both themes and artifact-specific palettes', () => {
    expect(contract).toContain('Support both light and dark')
    expect(contract).toContain('artifact-specific palette')
    expect(contract).toContain('Check text and data contrast in both themes')
  })

  it('documents the phone layout and sandbox module boundaries', () => {
    expect(contract).toContain('340–430px on a phone')
    expect(contract).toContain('isolated iframe with no network access')
    expect(contract).toContain('only external modules the sandbox provides')
  })
})

describe('create_artifact persistence', () => {
  it('reports success only after the source is saved', async () => {
    const saved = Promise.withResolvers<string>()
    saveArtifact.mockReturnValueOnce(saved.promise)
    const created = tool.execute('call-1', { title: 'Chart', code: 'source' })
    const onCreated = vi.fn()
    void created.then(onCreated)
    await Promise.resolve()

    expect(onCreated).not.toHaveBeenCalled()
    saved.resolve('/artifacts/chart.tsx')
    const { details } = await created
    expect(saveArtifact).toHaveBeenCalledWith(
      'chat-1',
      details.artifactId,
      'Chart',
      'source'
    )
  })

  it('surfaces a failed source write as a tool error', async () => {
    saveArtifact.mockRejectedValueOnce(new Error('disk unavailable'))
    await expect(
      tool.execute('call-1', { title: 'Chart', code: 'source' })
    ).rejects.toThrow('disk unavailable')
  })
})
