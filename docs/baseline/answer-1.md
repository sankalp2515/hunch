I can't give you 5 real people with links and exact quotes, because every search tool I tried was blocked. I didn't want to make up quotes, so the list is empty.

**What was blocked**
- Firecrawl search and scrape (both servers) returned "permission not granted".
- The Skyvern browser session was also denied.
- I have no other web access in this session.

**What I need from you:** grant permission for Firecrawl, or for Skyvern's browser. Then rerun this, and I'll search HN (via the Algolia API) and Reddit, and open each thread to copy the exact wording.

**Where to look yourself in the meantime**
- **HN:** search hn.algolia.com for "generative UI", "chat UI components", "LLM structured output UI" and "tool call render component". Check the comments on Vercel AI SDK, CopilotKit, assistant-ui, Thesys C1 and OpenAI Apps SDK/MCP UI launch threads. Complaints about text-only chat tend to show up there.
- **Reddit:** r/LocalLLaMA, r/LangChain, r/nextjs, r/reactjs, r/AI_Agents and r/SaaS. Search "render components from LLM", "chatbot returns text instead of UI" and "generative UI".

**Is it worth building?** I can't say from evidence yet. Here is what I'd test once the search works:
- **Crowded space:** Vercel AI SDK (RSC/tool UI), CopilotKit, assistant-ui, Thesys, MCP-UI and OpenAI Apps SDK already do much of this. The question is whether people complain that these fall short, or just that they don't know about them.
- **Strong signal:** people building their own components-from-JSON layer and saying it's brittle or costly to maintain.
- **Weak signal:** people only saying "I wish chat had UI". That is a feature request, not a purchase.
