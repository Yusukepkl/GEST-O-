# thinkui-anti-slop

**A finish gate for UI built by agents. It stops the screen that looks finished and says nothing.**

```
npx skills add Dionisselami/thinkui-anti-slop -y
```

No dependencies, no install script, no background process — one `SKILL.md`, plain text.

## What it changes

An agent asked to build a screen reproduces the median of everything it has seen: a hero, three
feature cards, a gradient headline, a testimonial from nobody. It is not ugly, which is what
makes it hard to argue with. It is *undecided* — no element wins, no state exists, no number is
real.

The skill puts six things in front of the agent before it is allowed to say the UI is done:

1. **One evidence call first** — settle the decision in front of it with a query shaped like the
   problem ("how a paywall frames the free trial"), not "design inspiration". Read what each
   reference demonstrates; stop when the question is answered.
2. **Four states before the happy path** — empty, loading, error, overflow, each seen with real
   content.
3. **Real content, not placeholders** — a 34-character name, a negative balance, an emoji in a
   display name.
4. **One element that wins** — if two things are the same weight, neither is the answer.
5. **Tokens before raw values** — extend the design system, don't invent a parallel one.
6. **Render it and look** — a passing build is not a looked-at page.

Then the gate: *Specific · Evidence · States · Content · Hierarchy · Honest limits*, answered in
one line each, with "no" treated as the remaining work rather than a reason to lower the bar.

The single test it puts in front of the agent: **would this screen make sense for a competitor's
product unchanged?** If yes, nothing in it is about this product yet.

## With or without the server

The evidence step queries [ThinkUI](https://thinkui.xyz) — real captured screens from shipped
products, over MCP. The gate itself runs on judgement alone: with no key or no server the skill
still enforces the six checks, and it says plainly that the evidence step was skipped instead of
inventing a reference it never saw.

```json
{
  "mcpServers": {
    "thinkui": {
      "url": "https://thinkui.xyz/mcp",
      "headers": { "Authorization": "Bearer ${THINKUI_KEY}" }
    }
  }
}
```

Keys at https://thinkui.xyz/account · docs at https://thinkui.xyz/docs · the server also supports
OAuth, so clients that discover `.well-known` need nothing pasted.

## Also available from the domain

```
npx skills add https://thinkui.xyz --skill thinkui-anti-slop -y
```

The archive is served content-addressed with a published sha256 in
`https://thinkui.xyz/.well-known/skills/index.json`, so the bytes can be checked before use.

## Licence

MIT. See `LICENSE`.
