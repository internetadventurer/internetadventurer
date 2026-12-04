# AI features and MCP: the checklist

Researched December 2026 from primary sources (each item names its source). Re-check a source before quoting it as
current; when one is out of date, update this file (see the skill-upkeep skill).


**A. Prompt injection and data access**
1. Treat any third-party text the model reads (web pages, notes, place names, tool results) as untrusted data. Say so in
   the system prompt, JSON-encode it, and keep your instructions out of it. Why: indirect injection is the main way a
   trusted user's model gets hijacked. https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks
2. Never combine the lethal trifecta in one agent: private data + untrusted content + a way to send data out. After
   untrusted input, restrict consequential actions. Guardrail filters are not a fix. https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/
3. Least privilege and human approval for sensitive actions (OWASP LLM01 Prompt Injection, LLM06 Excessive Agency). https://www.hackerone.com/blog/owasp-top-10-llms-2025-how-genai-risks-are-evolving (OWASP LLM Top 10 2025 summary; official list: https://genai.owasp.org/llm-top-10/, not fetched)
4. Red-team with deliberately hostile documents before shipping; monitor outputs for successful injection. (Anthropic guardrails page, as 1.)

**B. Output handling**
5. Treat model output as untrusted (OWASP LLM05). Validate against an allowlist or schema, cap lengths, encode before render.
6. Prefer API-enforced structured outputs (`output_config` JSON schema) over "JSON only" prose plus string slicing. Check `stop_reason` (`max_tokens`, `refusal`). https://platform.claude.com/docs/en/build-with-claude/structured-outputs (linked from the guardrails page; not fetched)
7. Ground factual drafts: "use only these facts", list what the user must check, keep a human edit step. NIST GenAI Profile names confabulation as a core risk. https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.600-1.pdf (not fetched; named from search results)

**C. Evals**
8. Start with 20-50 cases drawn from real failures; test both "should happen" and "should not happen"; write a reference answer. https://www.anthropic.com/research/demystifying-evals-for-ai-agents
9. Keep a regression suite near 100% and run it on every prompt or model change. Use code graders first, model graders calibrated by humans. (same source)
10. Include injection and refusal cases in the suite. (Anthropic guardrails page.)

**D. Cost, latency, routing**
11. Hard spend caps, per-call timeouts, bounded `max_tokens` (OWASP LLM10 Unbounded Consumption: rate-limit, restrict by role). OWASP summary above.
12. Per-user limits, not just a global cap, so one user cannot drain a shared budget. (OWASP LLM10.)
13. Use prompt caching for large repeated prefixes; route cheap classification to a small model. https://platform.claude.com/docs/en/build-with-claude/prompt-caching (not fetched; URL from search)
14. Keep the price table tied to the model in use so metering stays honest.

**E. Logging, privacy, provider**
15. Log metadata (feature, model, tokens, cost, latency, stop reason, hashed user id), not prompts or outputs. OWASP LLM02 (scrub data into and out of the model). OWASP summary above.
16. Send the minimum: no names, notes, privacy-zone places unless needed; disclose the processor; run only on user request. NIST AI 600-1 (data privacy, information security).
17. No training on member data; know the provider's retention and zero-retention options. NIST AI 600-1; confirm the Anthropic commercial terms before claiming it publicly (not verified this session).
18. One module is the only door to the provider, so a swap or local model is a one-file change. (Design practice, no single source.)

**F. MCP server**
19. Return 401 with `WWW-Authenticate: Bearer resource_metadata=... [scope=...]` when no or bad token; 403 `insufficient_scope` with the needed scope. Spec MUST for status codes. https://modelcontextprotocol.io/specification/latest/basic/authorization.md
20. Validate tokens were issued for this MCP server (audience / RFC 8707 `resource`); never accept or pass through other tokens. (same; and https://modelcontextprotocol.io/specification/2025-11-25/basic/security_best_practices)
21. Scope minimisation: small default scope set, step-up on demand, no omnibus scopes, do not publish every scope in `scopes_supported`. (security best practices, "Scope Minimization")
22. Confused deputy: per-client consent, exact `redirect_uri` match, CSRF-safe state; applies mainly to proxies to third-party APIs. (security best practices)
23. Validate the `Origin` header on every request (403 if present and invalid); authenticate every request. https://modelcontextprotocol.io/specification/latest/basic/transports/streamable-http
24. Current transport (rev 2026-07-28): single POST per message, no batching, no sessions, no GET stream, `MCP-Protocol-Version` header checked against body `_meta`, `Mcp-Method` / `Mcp-Name` headers, 400 on mismatch. (same)
25. Tool annotations are untrusted hints, not security controls. Set `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint` honestly; enforce real limits with scopes and approval. https://blog.modelcontextprotocol.io/posts/2026-03-16-tool-annotations/
26. Tool descriptions come from code, not user data (no "rug pull"); mark tools that return user-authored text as carrying untrusted content (`openWorldHint`, and say so in the description).
27. Prefer a propose-then-accept path for agent writes to member data. Cap pending items, allowlist fields, validate values at proposal time.

