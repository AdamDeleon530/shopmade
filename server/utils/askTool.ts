import type Anthropic from '@anthropic-ai/sdk'

type Params = Omit<Anthropic.MessageCreateParamsNonStreaming, 'tool_choice' | 'system'> & { system: string }

/**
 * Ask for a structured answer through one tool. Newer models reject a forced
 * tool_choice, so we let the model choose and instruct it to answer only with the tool.
 */
export async function askTool(client: Anthropic, params: Params, toolName: string): Promise<unknown> {
  const msg = await client.messages.create({
    ...params,
    system: `${params.system}\n\nAnswer only by calling the ${toolName} tool, once, with your complete answer.`,
    tool_choice: { type: 'auto' }
  })
  const block = msg.content.find(b => b.type === 'tool_use' && b.name === toolName)
  if (!block || block.type !== 'tool_use') throw new Error(`Model answered without calling ${toolName}`)
  return block.input
}
