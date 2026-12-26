# Browserless

Browserless is a cloud-based browser automation platform that lets you run headless Chrome sessions remotely for scraping, screenshots, PDF generation, web crawling, AI browser agents, and file downloads without managing browser infrastructure.

## Authentication

Configure your Browserless connection in Activepieces with:

1. **API Token**: Copy your API token from your [Browserless dashboard](https://account.browserless.io/).
2. **Region**: Choose the Browserless Cloud region your account runs in:
   - **US West (San Francisco)** — `https://production-sfo.browserless.io`
   - **Europe UK (London)** — `https://production-lon.browserless.io`
   - **Europe (Amsterdam)** — `https://production-ams.browserless.io`
   - **Custom Endpoint** — For dedicated private fleets or self-hosted Browserless instances (requires **Custom Base URL**, e.g. `https://browserless.example.com`).

Your API token is automatically appended as the `?token=` query parameter on requests.

## Actions

### Scraping, Search & Content
- **Smart Scrape** (`/smart-scrape`): Read a page as LLM-ready Markdown, plain text, HTML, links, screenshot, or PDF with automatic anti-bot escalation.
- **Scrape URL** (`/scrape`): Extract structured data from a web page using CSS selectors.
- **Get Page Content** (`/content`): Fetch the rendered HTML of a page after JavaScript executes.
- **Search Web** (`/search`): Search the web and return structured search results.
- **Map Website URLs** (`/map`): Discover URLs across a website.
- **Unblock Page** (`/unblock`): Bypass bot protection and retrieve page content, cookies, or a live browser endpoint.

### Crawling & Batch Scraping
- **Start Crawl** (`POST /crawl`): Start an asynchronous website crawl following links from a starting URL.
- **Get Crawl Results** (`GET /crawl/{id}`): Poll crawl progress and retrieve paginated page results.
- **List Crawls** (`GET /crawl`): List recent crawl jobs on your account.
- **Cancel Crawl** (`DELETE /crawl/{id}`): Stop an active crawl job.
- **Start Batch Scrape** (`POST /batch-scrape`, Beta, Cloud plans): Scrape an explicit list of URLs in one asynchronous job.
- **Get Batch Scrape Results** (`GET /batch-scrape/{id}`, Beta, Cloud plans): Poll batch scrape progress and retrieve paginated results.
- **Cancel Batch Scrape** (`DELETE /batch-scrape/{id}`, Beta, Cloud plans): Stop a running batch scrape job.

### AI Browser Agent (Beta, Cloud plans)
- **Start Agent Run** (`POST /agent/run`): Run a managed AI agent that drives a real browser to complete a plain-English task.
- **Get Agent Run** (`GET /agent/run/{id}`): Poll agent status, steps, recorded actions, final data, and optional page captures.
- **List Agent Runs** (`GET /agent/run`): List recent agent runs with status filtering and pagination.
- **Cancel or Delete Agent Run** (`DELETE /agent/run/{id}`): Stop an active run or delete a finished run.

### Predefined Scrapers (Beta, Cloud plans)
- **List Predefined Scrapers** (`GET /scrapers`): Discover available predefined scrapers (such as Zillow and Google Search), API names, and fixed unit pricing.
- **Run Predefined Scraper** (`POST /scrapers/{scraper}/{api}`): Fetch validated JSON from supported sites without browser code.

### Files, Screenshots, PDFs & Audits
- **Capture Screenshot** / **Take Screenshot (File Only)** (`/screenshot`): Capture full-page or viewport screenshots.
- **Generate PDF** / **Create PDF (File Only)** (`/pdf`): Render a URL or raw HTML to PDF.
- **Export Page** (`/export`): Fetch a URL and save the file in its detected format (HTML, PDF, image) or bundle all page resources into a ZIP file.
- **Download File** (`/download`): Run Puppeteer code to trigger a browser download and save the resulting file.
- **Get Website Performance** / **Audit Page Performance** (`/performance`): Run Lighthouse audits for performance, SEO, and accessibility.

### Custom Automation
- **Run BQL Query** (`/chromium/bql`): Execute Browser Query Language (BQL) stealth and automation queries.
- **Run Puppeteer Function** (`/function`): Execute custom Puppeteer ES modules in a remote browser.
- **Custom API Call**: Make authenticated requests to any Browserless endpoint on your configured region/host.

## Documentation

- [Browserless Documentation](https://docs.browserless.io/)
- [Browserless REST API Reference](https://docs.browserless.io/rest-apis/)
