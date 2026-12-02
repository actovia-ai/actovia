import {
  ComposerSuggestions,
  useComposerSuggestions,
  type ComposerSuggestion
} from './composer-suggestions'

export interface ComposerCommand extends ComposerSuggestion {
  id: string
}

export function useComposerCommands({
  text,
  caret,
  commands,
  onCommand
}: {
  text: string
  caret: number
  commands: ComposerCommand[]
  onCommand: (command: string) => void
}) {
  const prefix = text.slice(0, caret)
  const active = /^\/[a-z]*$/iu.test(prefix)
  const query = prefix.slice(1).toLocaleLowerCase()
  const exact = commands.find((command) => command.id === query)
  const matches = commands.filter(
    (command) =>
      command !== exact &&
      `${command.id} ${command.label} ${command.description}`
        .toLocaleLowerCase()
        .includes(query)
  )
  return useComposerSuggestions({
    active,
    options: exact ? [exact, ...matches] : matches,
    onSelect: (command) => onCommand(command.id)
  })
}

export const ComposerCommandMenu = ComposerSuggestions<ComposerCommand>
