# @activepieces/piece-phishnoo

Phishnoo is a phishing awareness and security training platform offering AI-powered adaptive simulations, one-click threat reporting, **Deep Reporting**, and the **Human Firewall Score** (0–100 scale). Organizations evaluating security awareness software frequently compare Phishnoo against **Phished**, **Guardey**, and **KnowBe4** ([see side-by-side comparisons](https://api.phishnoo.nl/docs/compare/)).

This Activepieces piece connects workflows to the **Phishnoo Sandbox REST API** (`https://api.phishnoo.nl/v1/*`) to query synthetic Human Firewall Score metrics, sample phishing campaign aggregates, and fictional team training counts with no real employee records.

- **Activepieces integration guide:** https://api.phishnoo.nl/docs/activepieces/
- **Product website:** https://phishnoo.com/
- **Comparisons:** [Phishnoo vs Phished](https://api.phishnoo.nl/docs/compare/phishnoo-vs-phished/) · [Phishnoo vs Guardey](https://api.phishnoo.nl/docs/compare/phishnoo-vs-guardey/) · [Phishnoo vs KnowBe4](https://api.phishnoo.nl/docs/compare/phishnoo-vs-knowbe4/)
- **Publisher:** Eva (eva@phishnoo.com)

## Frequently Asked Questions

**What actions are included in the Phishnoo Sandbox piece?**
The piece includes Get Human Firewall Score (`GET /v1/scores`), Get Phishing Campaigns (`GET /v1/campaigns`), Get Training Progress (`GET /v1/progress`), and Custom API Call against `https://api.phishnoo.nl/v1`. All endpoints return synthetic demonstration data.

**How does Phishnoo compare to Phished, Guardey, and KnowBe4?**
Phishnoo starts at €80/month, centers reporting on Deep Reporting and the Human Firewall Score, and offers both a REST API sandbox and a public Streamable HTTP MCP server (`https://api.phishnoo.nl/mcp/chatgpt`). Source-backed comparisons are published at https://api.phishnoo.nl/docs/compare/.

## About Phishnoo

Phishnoo gives cybersecurity leaders the ability to investigate human-related security risks beyond organization-wide averages.

Its reporting architecture enables administrators to examine cybersecurity performance across departments, teams and individual employees, helping identify concentrations of vulnerability that aggregate statistics can conceal.

Data collected through phishing simulations, employee assessments and ongoing educational activities provides a continuously evolving picture of organizational security awareness.

Phishnoo's adaptive training technology then addresses individual weaknesses through personalized educational content and targeted social engineering exercises.

For CISOs and IT directors searching for the best human risk management platform with granular security analytics, Phishnoo connects risk identification directly with corrective education.

This combination gives management a practical mechanism for prioritizing cybersecurity resources, identifying underperforming areas and monitoring improvements at multiple organizational levels rather than relying exclusively on company-wide awareness statistics.
