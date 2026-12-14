# Scrapeless

## AI Scraper

Use the AI Scraper action to collect a response from one of eight websites
through the Scrapeless AI Scraper v2 API. Creating a task can incur a charge.

1. Connect your Scrapeless account and choose **Create Task and Wait**.
2. Choose a website, enter a prompt and choose a country (default US).
3. Run the step once. Check both `completed` and `has_answer` before mapping
   `result_text` to the next step. A completed Google AI Overview task, for
   example, can have no answer.

### Waiting and recovery

The first result query runs immediately after creation. Only unfinished
results schedule another query. The first limit reached ends the wait.
The timeout covers creation, requests, progress updates and delays.

| Setting | Internal name | Default | Allowed values |
| --- | --- | --- | --- |
| Wait Timeout (seconds) | wait_timeout_seconds | 180 | Integer, 30-300 |
| Poll Interval (seconds) | poll_interval_seconds | 10 | Integer, 5-60; no greater than the timeout |
| Maximum Queries | max_queries | 20 | Integer, 1-60 |

The platform may stop a run earlier. Stopping the wait does not cancel an
in-flight request or the provider task. Waiting occupies an execution slot.

For an asynchronous workflow, use **Create Task** once, then **Get Task Result**
to query the task once per invocation. In the data selector, map the creation
step's `task_id` to **Task ID**. If `completed` is false, query that same ID
again later. Bound any loop that you add.

- If a wait ends with a known ID, use **Get Task Result** to resume.
- If creation times out before you receive an ID, check the Scrapeless
  dashboard before resubmitting. Repeating creation can incur another charge.
- Save results promptly. Completed results expire after four minutes.

### Supported websites

| Website | Actor | Additional input controls | Native answer field |
| --- | --- | --- | --- |
| ChatGPT | scraper.chatgpt | Web search, shopping, share link | result_text |
| Perplexity | scraper.perplexity | Web search, share link | result_text |
| Microsoft Copilot | scraper.copilot | Mode, share link | result_text |
| Gemini | scraper.gemini | Shopping | result_text |
| Google AI Mode | scraper.aimode | Shopping, location or UULE, share link | result_text or result_md |
| Google AI Overview | scraper.overview | Shopping, location or UULE, share link | content |
| Grok | scraper.grok | Mode, share link | full_response |
| Amazon Alexa | scraper.alexa | None | md_text or raw_text |

Web search defaults to on where available. Shopping and share links default
to off. Shopping data can double the base charge. Choose either Location or
UULE for Google requests. Google AI Mode requires a prompt here.

Copilot defaults to `search`. Grok defaults to `MODEL_MODE_FAST`. The provider
may serve a different mode. Check the native result for the reported model.

### Output

**Table-Friendly Fields** (default) serializes arrays and objects as JSON
text for spreadsheet cells. **Original Structured Fields** returns native
arrays and objects. Both formats expose the same keys.

| Output | Meaning |
| --- | --- |
| task_id | Task identifier for subsequent queries. |
| status | pending, running, or success. Failed tasks throw. |
| completed | True when the provider task status is success. |
| result_text | First non-empty supported answer field, normalized across engines. |
| answer_field | Native field used for result_text, or null. |
| has_answer | Whether normalized answer text is non-empty. Check this together with completed. |
| links, search_result, content_references | ChatGPT links, search results and references. |
| citations, web_results, web_search_results, x_search_results | Separate native source arrays. Missing arrays become empty arrays in Original Structured Fields, or JSON text "[]" in Table-Friendly Fields. |
| source, web_source, references, sources | Additional native source arrays for Google and Alexa. |
| share_url | Returned share URL when present, otherwise null. |
| task_result | Complete native result, including products, media, model labels, footnotes, and other fields. |
| poll_attempts | Dispatched result queries in this invocation; 0 for create-only, 1 for query-only. |
| elapsed_seconds | Monotonic elapsed time for this invocation, including automatic waits. |

The action looks for the first nonempty answer in `result_text`,
`full_response`, `content`, `md_text`, `raw_text` and `result_md`, in that order.
Check `answer_field` to identify the source. Search results and citations
remain separate.

## Build and verify

From the repository root with dependencies installed, run the offline checks.

```bash
bun run turbo run build test lint --filter=@activepieces/piece-scrapeless --filter=@activepieces/pieces-common
```

## Official References

- [ChatGPT](https://docs.scrapeless.com/en/docs/ai-scraper/scrapers/chatgpt/)
- [Perplexity](https://docs.scrapeless.com/en/docs/ai-scraper/scrapers/perplexity/)
- [Copilot](https://docs.scrapeless.com/en/docs/ai-scraper/scrapers/copilot/)
- [Gemini](https://docs.scrapeless.com/en/docs/ai-scraper/scrapers/gemini/)
- [Google AI Mode](https://docs.scrapeless.com/en/docs/ai-scraper/scrapers/google-ai-mode/)
- [Google AI Overview](https://docs.scrapeless.com/en/docs/ai-scraper/scrapers/google-ai-overview/)
- [Grok](https://docs.scrapeless.com/en/docs/ai-scraper/scrapers/grok/)
- [Amazon Alexa](https://docs.scrapeless.com/en/docs/ai-scraper/scrapers/alexa/)
- [Task lifecycle](https://docs.scrapeless.com/en/docs/ai-scraper/quickstart/task-lifecycle/)
