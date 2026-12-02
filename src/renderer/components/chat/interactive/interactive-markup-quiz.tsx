import type { MarkupUINode } from '@actovia-ai/interactive-ui'
import {
  CheckmarkCircle02Icon,
  InformationCircleIcon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Quiz = Extract<MarkupUINode, { type: 'Quiz' }>

export function InteractiveMarkupQuiz({ node }: { node: Quiz }) {
  const id = useId()
  const [answers, setAnswers] = useState<ReadonlyMap<number, number>>(
    () => new Map()
  )
  const [submitted, setSubmitted] = useState(false)
  const questions = node.children.filter((child) => child.type === 'Question')
  const { title, submit, retry, progress, score } = node.props
  const total = questions.length
  const correct = submitted
    ? questions.filter((question, index) => {
        const selection = question.children[answers.get(index) ?? -1]
        return selection?.type === 'Option' && selection.props.correct
      }).length
    : 0

  return (
    <form
      aria-labelledby={id}
      className="bg-card min-w-0 rounded-xl border p-4 @sm:p-5"
      onSubmit={(event) => {
        event.preventDefault()
        if (submitted) {
          setSubmitted(false)
          setAnswers(new Map())
        } else if (answers.size === total) {
          setSubmitted(true)
        }
      }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p id={id} className="m-0 font-semibold wrap-anywhere">
          {title}
        </p>
        <div className="text-sm tabular-nums">
          {!submitted && (
            <span className="text-muted-foreground">
              {progress} {answers.size}/{total}
            </span>
          )}
          <span role="status" className="font-medium">
            {submitted ? `${score} ${correct}/${total}` : ''}
          </span>
        </div>
      </div>
      <ol className="divide-border mt-1 list-none divide-y p-0">
        {questions.map((question, index) => {
          const options = question.children.filter(
            (child) => child.type === 'Option'
          )
          const correctOption = options.findIndex(({ props }) => props.correct)
          const isCorrect = answers.get(index) === correctOption
          const prefix = `${index + 1}. `
          const questionText = question.props.text.startsWith(prefix)
            ? question.props.text.slice(prefix.length)
            : question.props.text
          return (
            <li key={index} className="py-4">
              <fieldset className="min-w-0" disabled={submitted}>
                <legend className="mb-1 font-medium wrap-anywhere">
                  {prefix}
                  {questionText}
                </legend>
                {options.map((option, optionIndex) => (
                  <label
                    key={optionIndex}
                    className={cn(
                      'flex min-h-9 items-start gap-2.5 rounded-md px-2 py-1.5 text-sm wrap-anywhere',
                      !submitted &&
                        'hover:bg-muted has-checked:bg-primary/10 cursor-pointer',
                      submitted &&
                        optionIndex === correctOption &&
                        'bg-emerald-500/10'
                    )}
                  >
                    <input
                      type="radio"
                      className="border-muted-foreground checked:border-primary-ink checked:before:bg-primary-ink focus-visible:outline-primary-ink disabled:border-muted-foreground/50 disabled:checked:before:bg-muted-foreground mt-0.5 grid size-4 shrink-0 appearance-none place-items-center rounded-full border bg-transparent before:size-2 before:rounded-full before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 forced-colors:appearance-auto forced-colors:before:hidden"
                      name={`${id}-${index}`}
                      checked={answers.get(index) === optionIndex}
                      onChange={() =>
                        setAnswers((previous) =>
                          new Map(previous).set(index, optionIndex)
                        )
                      }
                    />
                    <span>{option.props.text}</span>
                  </label>
                ))}
              </fieldset>
              {submitted && (
                <div className="text-foreground/85 mt-2 flex items-start gap-2 text-sm wrap-anywhere">
                  <HugeiconsIcon
                    aria-hidden="true"
                    icon={
                      isCorrect ? CheckmarkCircle02Icon : InformationCircleIcon
                    }
                    className={cn(
                      'mt-0.5 size-4 shrink-0',
                      isCorrect
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-muted-foreground'
                    )}
                  />
                  <div className="min-w-0">
                    <p className="m-0 font-medium">
                      {isCorrect ? node.props.correct : node.props.incorrect}
                    </p>
                    <p className="m-0">{question.props.explanation}</p>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <Button
        type="submit"
        variant={submitted ? 'outline' : 'default'}
        className="h-auto min-h-9 max-w-full wrap-anywhere whitespace-normal"
        disabled={!submitted && answers.size !== total}
      >
        {submitted ? retry : submit}
      </Button>
    </form>
  )
}
