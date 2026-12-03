import type { MarkupUINode } from '@actovia-ai/interactive-ui'
import {
  CheckmarkCircle02Icon,
  InformationCircleIcon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle
} from '@/components/ui/card'
import { FieldLegend, FieldSet } from '@/components/ui/field'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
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
    <Card className="min-w-0 pb-0">
      <form
        aria-labelledby={id}
        className="min-w-0"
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
        <CardHeader className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <CardTitle id={id} className="font-semibold wrap-anywhere">
            {title}
          </CardTitle>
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
        </CardHeader>
        <CardContent>
          <ol className="divide-border m-0 list-none divide-y p-0">
            {questions.map((question, index) => {
              const options = question.children.filter(
                (child) => child.type === 'Option'
              )
              const correctOption = options.findIndex(
                ({ props }) => props.correct
              )
              const isCorrect = answers.get(index) === correctOption
              const questionId = `${id}-${index}`
              const prefix = `${index + 1}. `
              const questionText = question.props.text.startsWith(prefix)
                ? question.props.text.slice(prefix.length)
                : question.props.text
              return (
                <li key={index} className="py-3">
                  <FieldSet className="min-w-0" disabled={submitted}>
                    <FieldLegend
                      id={questionId}
                      variant="label"
                      className="mb-1.5 wrap-anywhere"
                    >
                      {prefix}
                      {questionText}
                    </FieldLegend>
                    <RadioGroup
                      aria-labelledby={questionId}
                      name={questionId}
                      value={answers.get(index) ?? -1}
                      disabled={submitted}
                      onValueChange={(value: number) =>
                        setAnswers((previous) =>
                          new Map(previous).set(index, value)
                        )
                      }
                      className="gap-0.5"
                    >
                      {options.map((option, optionIndex) => {
                        const optionId = `${questionId}-${optionIndex}`
                        return (
                          <Label
                            key={optionIndex}
                            htmlFor={optionId}
                            className={cn(
                              'min-h-9 w-full items-start gap-2.5 rounded-md px-2 py-2 font-normal leading-snug wrap-anywhere',
                              !submitted &&
                                'cursor-pointer hover:bg-muted has-data-checked:bg-selected',
                              submitted &&
                                optionIndex === correctOption &&
                                'bg-emerald-500/10'
                            )}
                          >
                            <RadioGroupItem
                              id={optionId}
                              aria-labelledby={`${optionId}-label`}
                              value={optionIndex}
                              className="mt-0.5"
                            />
                            <span id={`${optionId}-label`}>
                              {option.props.text}
                            </span>
                          </Label>
                        )
                      })}
                    </RadioGroup>
                  </FieldSet>
                  {submitted && (
                    <div className="text-foreground/85 mt-2 flex items-start gap-2 text-sm wrap-anywhere">
                      <HugeiconsIcon
                        aria-hidden="true"
                        icon={
                          isCorrect
                            ? CheckmarkCircle02Icon
                            : InformationCircleIcon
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
                          {isCorrect
                            ? node.props.correct
                            : node.props.incorrect}
                        </p>
                        <p className="m-0">{question.props.explanation}</p>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        </CardContent>
        <CardFooter>
          <Button
            type="submit"
            variant={submitted ? 'outline' : 'default'}
            className="h-auto min-h-9 max-w-full wrap-anywhere whitespace-normal"
            disabled={!submitted && answers.size !== total}
          >
            {submitted ? retry : submit}
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
