import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import { FOLLOW_UP_PROMPT } from '@main/lib/ai/interactive-blocks-prompt'
import { PM_SYSTEM_PROMPT } from '@main/lib/ai/philharmonic/pm-prompt'
import { getSystemPrompt } from '@main/lib/ai/prompts'
import { RESPONSE_FORMAT_PROMPT } from '@main/lib/ai/response-format-prompt'
import { describe, expect, it } from 'vitest'

// Not bound in ordinary chat: the MCP toolbox without a server, start_background without a Group.
const NOT_IN_CHAT = new Set<string>([
  TOOL_NAMES.listMcpTools,
  TOOL_NAMES.callMcpTool,
  TOOL_NAMES.startBackground
])

describe('getSystemPrompt', () => {
  it('advertises Interactive UI only for a client that supports it', () => {
    expect(getSystemPrompt({})).not.toContain('<interactive_ui>')
    const prompt = getSystemPrompt({ interactiveUI: 1 })
    expect(prompt).toContain('```actovia-ui')
    expect(prompt).toContain('<interactive_blocks>')
    expect(prompt).toContain('create_artifact')
    expect(getSystemPrompt({ interactiveUI: 8 })).toContain('<RadioGroup')
    expect(getSystemPrompt({ interactiveUI: 9 })).toContain('clamp(x,low,high)')
    expect(getSystemPrompt({ interactiveUI: 10 })).not.toContain(
      '<interactive_ui>'
    )
  })

  it('advertises toggleable diagram layers when the client supports them', () => {
    expect(getSystemPrompt({ interactiveUI: 6 })).not.toContain('<Toggle')
    expect(getSystemPrompt({ interactiveUI: 7 })).toContain(
      '<Layer showIf="refs">'
    )
  })

  it('offers freeform SVG only when the client opts in and visuals are enabled', () => {
    expect(getSystemPrompt({ interactiveUI: 7 })).not.toContain(
      '```actovia-svg'
    )
    expect(
      getSystemPrompt({ interactiveUI: 7, interactiveUIIllustrations: true })
    ).toContain('```actovia-svg')
    expect(
      getSystemPrompt({
        interactiveUI: 7,
        interactiveUIIllustrations: true,
        interactiveUIIntensity: 'off'
      })
    ).not.toContain('```actovia-svg')
  })

  it('gates icons and chart series by protocol version', () => {
    expect(getSystemPrompt({ interactiveUI: 3 })).not.toContain('<Icon')
    expect(getSystemPrompt({ interactiveUI: 4 })).toContain(
      '<Icon name="plane" />'
    )
    expect(getSystemPrompt({ interactiveUI: 4 })).not.toContain('<Series')
    expect(getSystemPrompt({ interactiveUI: 5 })).toContain('<Series')
    expect(getSystemPrompt({ interactiveUI: 5 })).toContain(
      '<Icon name="plane" />'
    )
  })

  it('overrides the table default for a central numeric comparison on v2 clients', () => {
    const chat = getSystemPrompt({ interactiveUI: 2 })
    const ui = chat.indexOf('<interactive_ui>')
    expect(ui).toBeGreaterThan(chat.indexOf('</response_format>'))
    expect(chat.slice(ui)).toContain(
      'take precedence over the default Markdown table guidance'
    )
    expect(chat.slice(ui)).toContain(
      '<BarChart label="Download size" suffix=" GB">'
    )
    expect(chat.slice(ui)).toContain(
      'Choose zero, one or several useful visual blocks'
    )
    expect(chat.slice(ui)).not.toContain('<Media ref=')
  })

  it('gives v3 clients media and drawn geometry without using image generation', () => {
    const chat = getSystemPrompt({ interactiveUI: 3 })
    expect(chat).toContain('<UI version="3">')
    expect(chat).toContain('<Media ref=')
    expect(chat).toContain('<Path d=')
    expect(chat).toContain('Never call image_generation for Interactive UI')
  })

  it('adapts the protocol to each Interactive UI preference', () => {
    const auto = getSystemPrompt({ interactiveUI: 3 })
    expect(auto).toBe(
      getSystemPrompt({ interactiveUI: 3, interactiveUIIntensity: 'auto' })
    )
    expect(auto).toContain('Choose zero, one, or several blocks')

    const more = getSystemPrompt({
      interactiveUI: 3,
      interactiveUIIntensity: 'more'
    })
    expect(more).toContain(
      'give them separate blocks beside the relevant prose'
    )
    expect(more).toContain('including requests for a plain-text reply')
    expect(more).toContain('<Media ref=')

    const less = getSystemPrompt({
      interactiveUI: 3,
      interactiveUIIntensity: 'less'
    })
    expect(less).toContain('Start with prose or Markdown')
    expect(less).toContain(
      'when the user asks for a suitable visual or interaction'
    )

    const off = getSystemPrompt({
      interactiveUI: 3,
      interactiveUIIntensity: 'off'
    })
    expect(off).toContain('Do not emit actovia-ui or actovia-svg fences')
    expect(off).not.toContain('<interactive_ui>')
    expect(off).not.toContain('<Media ref=')
    expect(off).toContain('<interactive_blocks>')
    expect(getSystemPrompt({ interactiveUIIntensity: 'more' })).not.toContain(
      '<interactive_ui_preference>'
    )
  })

  it('shares human-facing Markdown defaults with the PM, separately from Chat citations and interactive blocks', () => {
    const chat = getSystemPrompt({})
    expect(chat).toContain(RESPONSE_FORMAT_PROMPT)
    expect(PM_SYSTEM_PROMPT).toContain(RESPONSE_FORMAT_PROMPT)
    expect(chat).toContain('<chat_format_details>')
    expect(PM_SYSTEM_PROMPT).not.toContain('<chat_format_details>')
    expect(PM_SYSTEM_PROMPT).not.toContain('<interactive_blocks>')
  })

  it('gives follow-ups the grounded personal facts and prose rules when supported', () => {
    const prompt = getSystemPrompt({ followUps: true })
    expect(prompt).toContain(FOLLOW_UP_PROMPT)
    expect(prompt).toContain(
      "A remembered home city does not establish a trip's departure city"
    )
    expect(prompt).toContain('"Day 2: 长城", "地铁, 公交"')
    expect(getSystemPrompt({ followUps: false })).not.toContain(
      FOLLOW_UP_PROMPT
    )
  })

  it('explains every built-in tool by its wire name, so a new tool cannot go unmentioned', () => {
    const prompt = getSystemPrompt({})
    for (const name of Object.values(TOOL_NAMES)) {
      if (NOT_IN_CHAT.has(name)) continue
      expect(prompt, name).toContain(`\`${name}\``)
    }
  })

  it('names the MCP toolbox only when a server is connected', () => {
    expect(getSystemPrompt({})).not.toContain('<mcp_servers>')
    const withMcp = getSystemPrompt({ mcpDirectory: '- github (2 tools)' })
    expect(withMcp).toContain('<mcp_servers>')
    expect(withMcp).toContain('- github (2 tools)')
    expect(withMcp).toContain(TOOL_NAMES.listMcpTools)
    expect(withMcp).toContain(TOOL_NAMES.callMcpTool)
  })

  it('carries the workspace path and the skills index only when given', () => {
    const bare = getSystemPrompt({})
    expect(bare).not.toContain('<workspace>')
    expect(bare).not.toContain('<skills>')

    const full = getSystemPrompt({
      workspaceDir: '/home/u/.actovia/workspace/abc',
      skillsIndex:
        '- alpha: Draw charts — /home/u/.actovia/skills/alpha/SKILL.md'
    })
    expect(full).toContain('<workspace>')
    expect(full).toContain('/home/u/.actovia/workspace/abc')
    expect(full).toContain('<skills>')
    expect(full).toContain('- alpha: Draw charts')
    // The rule that makes the index work: read, then follow, without asking.
    expect(full).toMatch(/read .*SKILL\.md/u)
  })

  it('states the autonomy policy and the hard stops', () => {
    const prompt = getSystemPrompt({})
    expect(prompt).toContain('<tool_use_rules>')
    expect(prompt).toContain('<hard_stops>')
    expect(prompt).toMatch(/without asking/iu)
  })

  it('hard stops cover exfiltration and say credential reads are gated', () => {
    const prompt = getSystemPrompt({})
    const hardStops = prompt.slice(
      prompt.indexOf('<hard_stops>'),
      prompt.indexOf('</hard_stops>')
    )
    expect(hardStops).toContain(
      '- send data from this machine to a third party the user did not ask for — a URL carrying local data, an upload, a paste service'
    )
    expect(hardStops).toContain(
      'Reading credentials (SSH keys, cloud credentials, `.env` files, the keychain) is gated: the user is asked and may decline. Before such a call, say what you need and why; if declined, carry on without it.'
    )
  })

  it('says what to do with a conversation id the user hands over', () => {
    const prompt = getSystemPrompt({})
    const memory = prompt.slice(
      prompt.indexOf('Memory of conversations'),
      prompt.indexOf("The user's computer")
    )
    // The recall tools read this conversation unless another is named…
    expect(memory).toMatch(/this conversation/u)
    expect(memory).toContain('conversation id')
    // …and another conversation is read before it is talked about: the
    // overview first, then the details, by passing its id.
    expect(memory).toMatch(/`lcm_describe` with (the|that) id/u)
    expect(memory).toContain('`chatId`')
  })

  it('says one numbering runs through the conversation and a marker holds nothing else', () => {
    const prompt = getSystemPrompt({})
    const rules = prompt.slice(
      prompt.indexOf('<citation_rules>'),
      prompt.indexOf('</citation_rules>')
    )
    // An earlier turn's source is cited the same way: the model once wrote
    // 【1-source, earlier search】, which no chip can read.
    expect(rules).toMatch(/whole conversation/u)
    expect(rules).toMatch(/earlier (turn|search)/u)
    expect(rules).toContain('【1-source, earlier search】')
    expect(rules).toMatch(/nothing else inside/u)
  })

  it('keeps the citation rules under a tag the prose can point at', () => {
    const prompt = getSystemPrompt({})
    expect(prompt).toContain('<citation_rules>')
    expect(prompt).toContain('【N-source】')
  })

  // The more the user talks to Actovia, the better it knows them: a lasting
  // fact goes into memory when it is said, not only when the user asks.
  it('has the model keep the memory current as facts come up', () => {
    const prompt = getSystemPrompt({})
    const line = prompt
      .split('\n')
      .find((l) => l.startsWith('- `update_memory`'))
    expect(line).toContain('lasting fact')
    expect(line).toContain('change to one you hold')
    expect(line).toContain('Not for one-off')
  })

  it('stays within budget', () => {
    // Roughly 3.5 chars a token: under ~4.7k tokens including interactive
    // blocks and the shared writing policy (~2.7k characters).
    expect(getSystemPrompt({}).length).toBeLessThan(16_500)
  })
})
