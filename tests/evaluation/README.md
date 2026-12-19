# LongMemEval-S memory evaluation (ISSUE-437)

This opt-in evaluation replays public benchmark conversations into an isolated, migrated in-memory PGlite database using the application's memory manager. Each question starts with an empty memory store. The answer is generated in a new conversation using only the retrieved memory, the question date and the application's recall instructions.

Use the cleaned dataset at revision `98d7416` and verify SHA-256 `d6f21ea9d60a0d56f34a05b609c79c88a451d2ae03597821ea3d5a9678c3a442`.

```sh
curl -fL 'https://huggingface.co/datasets/xiaowu0162/longmemeval-cleaned/resolve/98d7416/longmemeval_s_cleaned.json' -o /tmp/longmemeval_s_cleaned.json
```

The default sample uses the same 16 question IDs as the December 16 report. It retains every annotated evidence session and chooses other sessions by a fixed hash of the question ID and session ID, up to six sessions per question. The original run's exact distractor IDs were unavailable. The new manifest and per-question snapshots fix the selection for future evaluations. Compare the earlier results with that difference in mind.

The original model is Gemini 3.1 Flash-Lite. Set `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) securely in the process environment. Start an existing Ollama service with `qwen3:8b` available for the local judge. With sufficient local context for coverage judging, run:

```sh
ACTOVIA_EVAL_DATASET=/tmp/longmemeval_s_cleaned.json \
ACTOVIA_EVAL_OUTPUT=/tmp/longmemeval-s-16.jsonl \
node_modules/.bin/vitest run --config tests/evaluation/vitest.config.ts
```

- `ACTOVIA_EVAL_IDS` accepts comma-separated question IDs for a smaller replay.
- `ACTOVIA_EVAL_FULL=1` uses full histories, for all 500 questions unless IDs are specified. This requires many model calls.
- `ACTOVIA_EVAL_EVIDENCE_ONLY=1` replays only annotated evidence sessions as a write-stage diagnostic. Report these results separately from the six-session and full-history evaluations.
- `ACTOVIA_EVAL_PROVIDER=ollama` runs the memory and answer models locally. `ACTOVIA_EVAL_MODEL` overrides their model, and `ACTOVIA_EVAL_JUDGE` and `ACTOVIA_EVAL_OLLAMA_URL` override the local judge and endpoint.
- `ACTOVIA_EVAL_REQUEST_INTERVAL_MS` sets the minimum interval between model request starts (5,000 ms for Gemini, 0 for Ollama by default). Set it according to your project's per-model rate limits.
  Temporary provider unavailability (503) and transient transport errors are retried with bounded exponential backoff; the attempted calls are retained in the evaluation snapshot.
- `ACTOVIA_EVAL_SKIP_JUDGE=1` records ungraded answers for later review.
- `ACTOVIA_EVAL_REPLAY_SNAPSHOT` points to a previous JSONL result and restores each selected question's exact saved memory rows. This isolates filter and answer changes without paying for another write replay. The source file fingerprint is recorded in the new manifest.
- `ACTOVIA_EVAL_CHAT_HISTORY=1` also seeds the original sampled chat transcripts in the isolated database and allows the answer model to use the production `search_chat_history` tool. Combine with `ACTOVIA_EVAL_FULL=1` to use the complete histories for selected questions, or with `ACTOVIA_EVAL_REPLAY_SNAPSHOT` to test history recall without repeating the expensive memory writing stage. History searches and their original source messages are saved in each question record.
- Reuse an output file to resume completed questions with the same manifest. The file records exact history session IDs, saved memory, candidates, selected entries, answer, initial judgment and usage for each successful model call. Keep manual adjudication separately in the `manualJudgment` field, including the reason.

The judge follows the [LongMemEval scoring procedure](https://github.com/xiaowu0162/LongMemEval/blob/main/src/evaluation/evaluate_qa.py). The coverage judgments measure whether the saved, candidate or selected memories contain enough facts to answer. For a quality report, review the machine judgments alongside the reference and memory entries, preserving any corrected judgments. Report answerable accuracy and unanswerable accuracy separately, plus saved/candidate/selected evidence coverage among answerable questions. Sum the recorded input, output and cache token counts and durations by stage.

The model receives the question only after writing is finished. Evidence-session annotations and reference answers are used for sampling and judging.
