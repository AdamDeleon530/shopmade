import type Anthropic from '@anthropic-ai/sdk'

type Params = Omit<Anthropic.MessageCreateParamsNonStreaming, 'tool_choice' | 'system'> & {
  system: string
  /** Reference the agent reads first (the woodworking knowledge base); cached, so repeat calls are cheap */
  knowledge?: string
}

/**
 * Ask for a structured answer through one tool. Newer models reject a forced
 * tool_choice, so we let the model choose and instruct it to answer only with the tool.
 */
export async function askTool(client: Anthropic, params: Params, toolName: string): Promise<unknown> {
  const { knowledge, ...rest } = params
  const instructions = `${params.system}\n\nAnswer only by calling the ${toolName} tool, once, with your complete answer.`
  const system: Anthropic.TextBlockParam[] = [
    ...(knowledge ? [{ type: 'text' as const, text: `Shopmade woodworking reference. Use its terms and facts.\n\n${knowledge}`, cache_control: { type: 'ephemeral' as const } }] : []),
    { type: 'text', text: instructions }
  ]
  params = rest as Params
  const msg = await client.messages.create({ ...params, system, tool_choice: { type: 'auto' } })
  const block = msg.content.find(b => b.type === 'tool_use' && b.name === toolName)
  if (block && block.type === 'tool_use') return block.input
  // It answered in words (or ran out of room): give its answer back and ask for the tool call
  const said = msg.content.filter(b => b.type === 'text').map(b => (b as Anthropic.TextBlock).text).join('\n').trim()
  const retry = await client.messages.create({
    ...params, system, tool_choice: { type: 'auto' },
    max_tokens: Math.max(params.max_tokens, 3000),
    messages: [...params.messages,
      ...(said ? [{ role: 'assistant' as const, content: said }] : []),
      { role: 'user' as const, content: `Now record that answer by calling ${toolName}. Call the tool only; no other text.` }]
  })
  const again = retry.content.find(b => b.type === 'tool_use' && b.name === toolName)
  if (again && again.type === 'tool_use') return again.input
  throw new Error(`Model answered without calling ${toolName}`)
}
