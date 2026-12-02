type Operator = '+' | '-' | '*' | '/'

export type Expression =
  | { number: number }
  | { variable: string }
  | { operator: Operator; left: Expression; right: Expression }

const token = /(?:\d+(?:\.\d+)?|\.\d+)|[a-z][a-z0-9_]*|[()+*/-]/guy

/** Numeric formulas for card-local state. There are no calls or properties. */
export function parseExpression(source: string): Expression | null {
  if (source.length > 240) return null
  const tokens: string[] = []
  for (let offset = 0; offset < source.length;) {
    if (/\s/u.test(source[offset])) {
      offset++
      continue
    }
    token.lastIndex = offset
    const match = token.exec(source)
    if (!match || tokens.length >= 80) return null
    tokens.push(match[0])
    offset = token.lastIndex
  }

  let cursor = 0

  function primary(): Expression | null {
    const next = tokens[cursor++]
    if (!next) return null
    if (next === '(') {
      const value = expression(0)
      return tokens[cursor++] === ')' ? value : null
    }
    if (next === '-') {
      const right = primary()
      return right && { operator: '-', left: { number: 0 }, right }
    }
    if (/^[a-z]/u.test(next)) return { variable: next }
    const number = Number(next)
    return Number.isFinite(number) ? { number } : null
  }

  function expression(minimum: number): Expression | null {
    let left = primary()
    while (left) {
      const next = tokens[cursor]
      const priority =
        next === '+' || next === '-' ? 1 : next === '*' || next === '/' ? 2 : 0
      if (priority <= minimum) break
      cursor++
      const right = expression(priority)
      if (!right) return null
      left = { operator: next as Operator, left, right }
    }
    return left
  }

  const result = expression(0)
  return cursor === tokens.length ? result : null
}

export function expressionVariables(value: Expression): string[] {
  if ('variable' in value) return [value.variable]
  if ('number' in value) return []
  return [
    ...expressionVariables(value.left),
    ...expressionVariables(value.right)
  ]
}

export function evaluateExpression(
  value: Expression,
  state: ReadonlyMap<string, number>
): number {
  if ('number' in value) return value.number
  if ('variable' in value) return state.get(value.variable) ?? NaN
  const left = evaluateExpression(value.left, state)
  const right = evaluateExpression(value.right, state)
  switch (value.operator) {
    case '+':
      return left + right
    case '-':
      return left - right
    case '*':
      return left * right
    case '/':
      return left / right
  }
}
